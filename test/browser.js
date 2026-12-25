'use strict';

/**
 * Two real browsers at phone size, the whole game.
 *
 *   node test/browser.js
 *
 * Chrome runs with a fake microphone so the voice link can be checked end to
 * end without a real device.
 */

const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const { chromium } = require('/tmp/shots/node_modules/playwright-core');

const PROJECT = path.join(__dirname, '..');
const PORT = Number(process.env.PORT) || 4321;
const BASE = `http://localhost:${PORT}`;
const SHOTS = '/downloads/hunt-shots';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

let passed = 0;
const failures = [];

function ok(label, fn) {
  try {
    fn();
    passed += 1;
    console.log(`  ok   ${label}`);
  } catch (err) {
    failures.push({ label, err });
    console.log(`  FAIL ${label}: ${err.message}`);
  }
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function shot(page, name) {
  return page.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: false });
}

// installed in the page: steers toward a cell with a BFS over the real map
const DRIVE = `
window.__drive = function (tx, ty, stopDistance) {
  var st = window.__hunt.state;
  var s = st.snap;
  var round = st.round;
  if (!s || !s.self || !round) return 'nostate';
  var map = round.level;
  var self = s.self;
  var stop = stopDistance || 0.4;
  if (Math.hypot(self.x - tx, self.y - ty) < stop) { st.input = { x: 0, y: 0 }; return 'arrived'; }
  var from = { x: Math.floor(self.x), y: Math.floor(self.y) };
  var to = { x: Math.floor(tx), y: Math.floor(ty) };
  var key = function (c) { return c.x + ',' + c.y; };
  var seen = {}; seen[key(from)] = true;
  var queue = [from];
  var came = {};
  var found = null;
  while (queue.length) {
    var cur = queue.shift();
    if (cur.x === to.x && cur.y === to.y) { found = cur; break; }
    var around = [[1,0],[-1,0],[0,1],[0,-1]];
    for (var i = 0; i < 4; i += 1) {
      var nx = cur.x + around[i][0];
      var ny = cur.y + around[i][1];
      if (nx < 0 || ny < 0 || nx >= map.w || ny >= map.h) continue;
      if (map.grid[ny][nx] === 1) continue;
      var k2 = nx + ',' + ny;
      if (seen[k2]) continue;
      seen[k2] = true;
      came[k2] = cur;
      queue.push({ x: nx, y: ny });
    }
  }
  if (!found) { st.input = { x: 0, y: 0 }; return 'nopath'; }
  var step = found;
  var back = [];
  while (came[key(step)] && key(step) !== key(from)) {
    back.unshift(step);
    step = came[key(step)];
  }
  var next = back.length ? back[0] : found;
  st.input = { x: next.x + 0.5 - self.x, y: next.y + 0.5 - self.y };
  return 'moving';
};
window.__vibes = window.__vibes || [];
`;

async function main() {
  fs.mkdirSync(SHOTS, { recursive: true });

  const server = spawn('node', ['server.js'], {
    cwd: PROJECT,
    env: Object.assign({}, process.env, { PORT: String(PORT) }),
    stdio: ['ignore', 'pipe', 'pipe']
  });
  server.stdout.on('data', (d) => process.stdout.write('  [server] ' + d));
  server.stderr.on('data', (d) => process.stdout.write('  [server:err] ' + d));

  for (let i = 0; i < 80; i += 1) {
    try {
      const res = await fetch(BASE + '/healthz');
      if (res.ok) break;
    } catch (err) {}
    await sleep(200);
  }

  const browser = await chromium.launch({
    executablePath: '/usr/bin/google-chrome',
    args: [
      '--no-sandbox',
      '--disable-dev-shm-usage',
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
      '--autoplay-policy=no-user-gesture-required'
    ]
  });

  const problems = [];

  async function phone(label, opts) {
    const options = opts || {};
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
      userAgent: IPHONE,
      locale: 'en-US',
      permissions: options.denyMic ? [] : ['microphone']
    });
    const page = await ctx.newPage();
    page.on('console', (m) => {
      if (m.type() === 'error') problems.push(label + ': ' + m.text().slice(0, 160));
    });
    page.on('pageerror', (e) => problems.push(label + ' pageerror: ' + e.message.slice(0, 160)));
    await page.addInitScript(() => {
      window.__vibes = [];
      if (navigator.vibrate) {
        navigator.vibrate = function (ms) {
          window.__vibes.push(ms);
          return true;
        };
      } else {
        Object.defineProperty(navigator, 'vibrate', {
          value: function (ms) {
            window.__vibes.push(ms);
            return true;
          },
          configurable: true
        });
      }
    });
    if (options.denyMic) {
      await page.addInitScript(() => {
        if (navigator.mediaDevices) {
          navigator.mediaDevices.getUserMedia = function () {
            var err = new Error('Permission denied');
            err.name = 'NotAllowedError';
            return Promise.reject(err);
          };
        }
      });
    }
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#name-create', { timeout: 25000 });
    await page.evaluate(DRIVE);
    return page;
  }

  const snap = (page) => page.evaluate(() => {
    const s = window.__hunt.state.snap;
    const r = window.__hunt.state.round;
    return {
      status: s && s.status,
      role: s && s.role,
      self: s && s.self,
      heartbeat: s && s.heartbeat,
      signal: s && s.signal,
      proximity: s && s.proximity,
      hidden: s && s.hidden,
      nearSpot: s && s.nearSpot,
      scores: s && s.scores,
      roundNumber: s && s.roundNumber,
      startLevel: s && s.startLevel,
      matchWinner: s && s.matchWinner,
      hunterVisible: s && s.hunterVisible,
      voice: s && s.voice,
      level: r ? { id: r.level.id, name: r.level.name, w: r.level.w, h: r.level.h, spots: r.level.spots.length } : null
    };
  });

  const A = await phone('A');
  const B = await phone('B');
  await shot(A, '01-home');
  console.log('home loaded');

  // ---------------------------------------------------------------- lobby
  await A.fill('#name-create', 'Yara');
  await A.click('[data-action="create"]');
  await A.waitForSelector('.code-row', { timeout: 25000 });
  const code = (await A.$$eval('.letter', (els) => els.map((e) => e.textContent.trim()))).join('');
  await B.fill('#join-code', code);
  await B.fill('#name-join', 'Joey');
  await B.click('[data-form="join"] button[type="submit"]');
  await B.waitForSelector('.code-row', { timeout: 25000 });
  await A.waitForFunction(() => {
    const el = document.querySelectorAll('.player .name')[1];
    return el && !/not here yet/.test(el.textContent);
  }, null, { timeout: 25000 });
  await sleep(400);
  await shot(A, '02-lobby-levels');

  ok('both phones are in the room', () => {
    if (!code || code.length !== 4) throw new Error('no room code');
  });

  // level select: all three are pickable and both phones see the choice
  for (const levelId of [2, 3, 1]) {
    await A.click('[data-action="level"][data-value="' + levelId + '"]');
    await sleep(350);
    const bState = await snap(B);
    ok('host can pick level ' + levelId + ' and the partner sees it', () => {
      if (bState.startLevel !== levelId) throw new Error('partner saw ' + bState.startLevel);
    });
  }
  const lobbyCards = await A.$$eval('.level', (els) => els.length);
  ok('the lobby lists three levels', () => {
    if (lobbyCards !== 3) throw new Error('found ' + lobbyCards);
  });

  // ---------------------------------------------------------------- voice
  console.log('\nvoice');
  await A.click('[data-action="voice"]');
  await B.click('[data-action="voice"]');
  await sleep(4000);
  const voiceA = await A.evaluate(() => window.__hunt.voice.state());
  const voiceB = await B.evaluate(() => window.__hunt.voice.state());
  const connA = await A.evaluate(() => window.__hunt.voice.connectionState());
  const connB = await B.evaluate(() => window.__hunt.voice.connectionState());
  ok('the voice link connects on both phones', () => {
    if (voiceA !== 'on' || voiceB !== 'on') throw new Error('states ' + voiceA + '/' + voiceB);
    if (connA !== 'connected' || connB !== 'connected') throw new Error('rtc ' + connA + '/' + connB);
  });

  await sleep(2500);
  const bytesA = await A.evaluate(() => window.__hunt.voice.inboundBytes());
  const bytesB = await B.evaluate(() => window.__hunt.voice.inboundBytes());
  ok('audio is actually arriving in both directions', () => {
    if (!(bytesA > 0)) throw new Error('A received ' + bytesA + ' bytes');
    if (!(bytesB > 0)) throw new Error('B received ' + bytesB + ' bytes');
  });
  console.log('  voice bytes A=' + bytesA + ' B=' + bytesB);

  await A.click('#mute');
  const muted = await A.evaluate(() => window.__hunt.voice.isMuted());
  ok('the mute button mutes the mic', () => {
    if (muted !== true) throw new Error('not muted');
  });
  await A.click('#mute');

  await A.screenshot({ path: path.join(SHOTS, '02b-lobby-voice.png') });

  // ---------------------------------------------------------------- round 2
  console.log('\nround 1: the hunter catches');
  await A.click('[data-action="start"]');
  await A.waitForSelector('#board', { timeout: 20000 });
  await B.waitForSelector('#board', { timeout: 20000 });
  await sleep(700);
  await shot(A, '03-countdown-hunter');
  await A.waitForFunction(() => window.__hunt.state.snap.status === 'hunt', null, { timeout: 20000 });
  await sleep(500);
  await shot(A, '04-hunter-view');
  await shot(B, '05-hider-view');

  const hunterStart = await snap(A);
  ok('the host hunts in round one, on the first level', () => {
    if (hunterStart.role !== 'hunter') throw new Error('role ' + hunterStart.role);
    if (hunterStart.level.id !== 1) throw new Error('level ' + hunterStart.level.id);
  });

  const minimapVisible = await A.evaluate(() => {
    const el = document.getElementById('minimap');
    return el && getComputedStyle(el).display !== 'none';
  });
  const minimapOnHider = await B.evaluate(() => {
    const el = document.getElementById('minimap');
    return el && getComputedStyle(el).display !== 'none';
  });
  ok('the hunter has a mini-map and the hider does not', () => {
    if (!minimapVisible) throw new Error('no mini-map for the hunter');
    if (minimapOnHider) throw new Error('the hider got a mini-map');
  });

  const signalShown = await A.evaluate(() => {
    const el = document.getElementById('signal');
    return el && getComputedStyle(el).display !== 'none';
  });
  ok('the hunter has a proximity signal', () => {
    if (!signalShown) throw new Error('no signal bar');
  });

  const hiderStart = await snap(B);
  ok('the hider starts with no sight of the hunter', () => {
    if (hiderStart.hunterVisible) throw new Error('hunter visible at spawn');
  });

  const target = hiderStart.self;
  const catchStart = Date.now();
  let vibesSeen = false;
  let proximitySeen = 0;
  while (Date.now() - catchStart < 30000) {
    const status = await A.evaluate(() => window.__hunt.state.snap.status);
    if (status !== 'hunt') break;
    await A.evaluate(([x, y]) => window.__drive(x, y, 0.3), [target.x, target.y]);
    const bNow = await snap(B);
    proximitySeen = Math.max(proximitySeen, bNow.proximity || 0);
    if ((bNow.proximity || 0) > 0.4 && !vibesSeen) {
      const vibes = await B.evaluate(() => window.__vibes.slice());
      const hv = await A.evaluate(() => window.__vibes.slice());
      if (vibes.length && !hv.length) vibesSeen = true;
    }
    await sleep(130);
  }
  await sleep(700);

  ok('the hunter closes in and the signal rises', () => {
    if (proximitySeen < 0.4) throw new Error('proximity only reached ' + proximitySeen);
  });
  ok('vibration fires on the hider only', () => {
    if (!vibesSeen) throw new Error('no hider vibration while the hunter was close');
  });

  const afterCatchA = await snap(A);
  ok('the catch ends the round and scores it', () => {
    if (afterCatchA.status !== 'roundEnd' && afterCatchA.status !== 'matchEnd') throw new Error('status ' + afterCatchA.status);
    if (afterCatchA.scores.you !== 1) throw new Error('score ' + afterCatchA.scores.you);
  });
  await shot(A, '06-round-end-caught');

  console.log('\nround 2: hider hides, hunter searches');
  await A.waitForFunction(() => window.__hunt.state.snap.status === 'hunt' && window.__hunt.state.snap.roundNumber === 2, null, { timeout: 25000 });
  await sleep(500);
  const r2 = await snap(A);
  ok('roles swap for round two and the level steps up', () => {
    if (r2.role !== 'hider') throw new Error('A role ' + r2.role);
    if (r2.level.id !== 2) throw new Error('level ' + r2.level.id);
  });

  const spots = await A.evaluate(() => window.__hunt.state.round.level.spots);
  const me = (await snap(A)).self;
  let nearest = spots[0];
  let bestD = Infinity;
  for (const spot of spots) {
    const d = Math.hypot(spot.x + 0.5 - me.x, spot.y + 0.5 - me.y);
    if (d < bestD) {
      bestD = d;
      nearest = spot;
    }
  }
  const hideStart = Date.now();
  while (Date.now() - hideStart < 20000) {
    const res = await A.evaluate(([x, y]) => window.__drive(x, y, 0.3), [nearest.x + 0.5, nearest.y + 0.5]);
    if (res === 'arrived') break;
    await sleep(140);
  }
  await A.evaluate(() => { window.__hunt.state.input = { x: 0, y: 0 }; });
  await sleep(300);
  const nearInfo = await snap(A);
  ok('the hider can reach a hiding spot', () => {
    if (!nearInfo.nearSpot) throw new Error('no spot in reach');
  });

  await A.waitForSelector('[data-action="hide"]', { timeout: 8000 });
  await A.click('[data-action="hide"]');
  await sleep(600);
  const hiddenState = await snap(A);
  ok('hiding goes silent', () => {
    if (hiddenState.hidden !== true) throw new Error('not hidden');
  });
  await shot(A, '07-hiding-spot');

  const hunterTarget = { x: nearest.x + 0.5, y: nearest.y + 0.5 };
  const searchStart = Date.now();
  while (Date.now() - searchStart < 25000) {
    const status = await B.evaluate(() => window.__hunt.state.snap.status);
    if (status !== 'hunt') break;
    const res = await B.evaluate(([x, y]) => window.__drive(x, y, 1.1), [hunterTarget.x, hunterTarget.y]);
    if (res === 'arrived') break;
    await sleep(140);
  }
  await B.evaluate(() => { window.__hunt.state.input = { x: 0, y: 0 }; });
  await sleep(400);
  const searchButton = await B.$('[data-action="search"]');
  ok('the hunter gets a search button at the spot', () => {
    if (!searchButton) throw new Error('no search button');
  });
  await B.click('[data-action="search"]');
  await sleep(900);
  const r2end = await snap(B);
  ok('searching the right spot catches the hider', () => {
    if (r2end.scores.you !== 1) throw new Error('B score ' + r2end.scores.you);
    if (r2end.status !== 'roundEnd' && r2end.status !== 'matchEnd') throw new Error('status ' + r2end.status);
  });

  console.log('\nround 3: the hider survives');
  await A.waitForFunction(() => window.__hunt.state.snap.status === 'hunt' && window.__hunt.state.snap.roundNumber === 3, null, { timeout: 25000 });
  await sleep(400);
  const r3 = await snap(A);
  ok('the decider runs on the biggest map', () => {
    if (r3.role !== 'hunter') throw new Error('A role ' + r3.role);
    if (r3.level.id !== 3) throw new Error('level ' + r3.level.id);
    if (r3.level.spots < 20) throw new Error('only ' + r3.level.spots + ' spots');
  });

  const r3spots = await B.evaluate(() => window.__hunt.state.round.level.spots);
  const bSelf = (await snap(B)).self;
  let far = r3spots[0];
  let farD = -1;
  for (const spot of r3spots) {
    const d = Math.hypot(spot.x + 0.5 - bSelf.x, spot.y + 0.5 - bSelf.y);
    if (d > farD && d < 12) { farD = d; far = spot; }
  }
  const runStart = Date.now();
  while (Date.now() - runStart < 25000) {
    const res = await B.evaluate(([x, y]) => window.__drive(x, y, 0.3), [far.x + 0.5, far.y + 0.5]);
    if (res === 'arrived') break;
    await sleep(140);
  }
  await B.evaluate(() => { window.__hunt.state.input = { x: 0, y: 0 }; });
  await sleep(300);
  const hideBtn = await B.$('[data-action="hide"]');
  if (hideBtn) await B.click('[data-action="hide"]');
  await sleep(500);

  await A.waitForFunction(
    () => window.__hunt.state.snap.status === 'matchEnd' || window.__hunt.state.snap.status === 'roundEnd',
    null,
    { timeout: 40000 }
  );
  await sleep(600);
  const endState = await snap(B);
  ok('the hider wins the round by surviving the clock', () => {
    if (endState.status !== 'matchEnd' && endState.status !== 'roundEnd') throw new Error('status ' + endState.status);
    if (endState.scores.you !== 2) throw new Error('B score ' + endState.scores.you);
  });
  await shot(B, '08-round-summary');

  const finalA = await snap(A);
  ok('best of three ends the match at two wins', () => {
    if (finalA.status !== 'matchEnd') throw new Error('status ' + finalA.status);
    if (finalA.matchWinner !== 'B') throw new Error('winner ' + finalA.matchWinner);
  });
  await shot(A, '09-match-end');

  console.log('\nmic denied');
  const C = await phone('C', { denyMic: true });
  await C.fill('#name-create', 'Sam');
  await C.click('[data-action="create"]');
  await C.waitForSelector('.code-row', { timeout: 25000 });
  await C.click('[data-action="voice"]');
  await sleep(1200);
  const deniedState = await C.evaluate(() => window.__hunt.voice.state());
  const voiceCopy = await C.textContent('.voice-copy');
  ok('a refused mic is reported and does not break anything', () => {
    if (deniedState !== 'denied') throw new Error('state ' + deniedState);
    if (!/Voice is off/i.test(voiceCopy)) throw new Error('copy: ' + voiceCopy);
  });

  const D = await phone('D');
  const codeC = (await C.$$eval('.letter', (els) => els.map((e) => e.textContent.trim()))).join('');
  await D.fill('#join-code', codeC);
  await D.fill('#name-join', 'Nour');
  await D.click('[data-form="join"] button[type="submit"]');
  await D.waitForSelector('.code-row', { timeout: 25000 });
  await C.waitForFunction(() => {
    const el = document.querySelectorAll('.player .name')[1];
    return el && !/not here yet/.test(el.textContent);
  }, null, { timeout: 20000 });
  await C.click('[data-action="start"]');
  await C.waitForSelector('#board', { timeout: 20000 });
  await C.waitForFunction(() => window.__hunt.state.snap.status === 'hunt', null, { timeout: 20000 });
  await sleep(800);
  const miclessPlay = await snap(C);
  ok('the game still plays with the mic off', () => {
    if (miclessPlay.status !== 'hunt') throw new Error('status ' + miclessPlay.status);
    if (miclessPlay.role !== 'hunter') throw new Error('role ' + miclessPlay.role);
  });
  await shot(C, '10-mic-denied-play');

  await browser.close();
  server.kill('SIGTERM');

  if (problems.length) {
    console.log('\nBROWSER PROBLEMS:');
    problems.forEach((p) => console.log('  ' + p));
  }

  console.log(`\n${passed} passed, ${failures.length} failed`);
  if (failures.length) {
    failures.forEach((f) => console.log(`\n${f.label}\n${f.err.stack}`));
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('\nharness crashed:', err);
  process.exit(1);
});
