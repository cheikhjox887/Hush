'use strict';

/**
 * End-to-end test: two real sockets, one server, three rounds.
 *
 *   node test/smoke.js
 */

const assert = require('assert');
const { io } = require('socket.io-client');
const { createApp } = require('../server');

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

function connect(url) {
  return new Promise((resolve, reject) => {
    const sock = io(url, { transports: ['websocket'], forceNew: true, reconnection: false });
    sock.once('connect', () => resolve(sock));
    sock.once('connect_error', reject);
  });
}

async function ask(sock, event, payload) {
  const result = await new Promise((resolve) => {
    let done = false;
    const timer = setTimeout(() => {
      if (done) return;
      done = true;
      resolve({ ok: false, error: `timeout waiting for ${event}` });
    }, 5000);
    sock.emit(event, payload || {}, (res) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(res);
    });
  });
  await sleep(30);
  return result;
}

const EVENTS = ['round', 'huntStarted', 'roundEnded', 'matchEnded', 'caught', 'searchEmpty', 'hiderHid', 'partnerJoined', 'partnerLeft', 'partnerBack', 'roomClosed', 'voiceState', 'rtc-offer', 'rtc-answer'];

function track(sock) {
  const box = { state: null, events: [] };
  sock.on('state', (s) => {
    box.state = s;
  });
  EVENTS.forEach((ev) => sock.on(ev, (p) => box.events.push({ ev, p, at: Date.now() })));
  return box;
}

async function waitFor(box, ev, ms = 6000) {
  const start = Date.now();
  while (Date.now() - start < ms) {
    const hit = box.events.find((e) => e.ev === ev);
    if (hit) return hit.p;
    await sleep(15);
  }
  throw new Error(`no ${ev} within ${ms}ms`);
}

function clear(box) {
  box.events.length = 0;
}

function cellOf(pos) {
  return { x: Math.floor(pos.x), y: Math.floor(pos.y) };
}

function bfs(map, from, to) {
  const key = (c) => `${c.x},${c.y}`;
  const seen = new Set([key(from)]);
  const queue = [from];
  const came = new Map();
  while (queue.length) {
    const cur = queue.shift();
    if (cur.x === to.x && cur.y === to.y) {
      const path = [cur];
      let node = cur;
      while (came.has(key(node))) {
        node = came.get(key(node));
        path.unshift(node);
      }
      return path;
    }
    const around = [
      { x: cur.x + 1, y: cur.y },
      { x: cur.x - 1, y: cur.y },
      { x: cur.x, y: cur.y + 1 },
      { x: cur.x, y: cur.y - 1 }
    ];
    for (const next of around) {
      if (next.x < 0 || next.y < 0 || next.x >= map.w || next.y >= map.h) continue;
      if (map.grid[next.y][next.x] === 1) continue;
      if (seen.has(key(next))) continue;
      seen.add(key(next));
      came.set(key(next), cur);
      queue.push(next);
    }
  }
  return null;
}

async function walkTo(sock, box, map, target, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const self = box.state && box.state.self;
    if (!self) {
      await sleep(50);
      continue;
    }
    if (Math.hypot(self.x - target.x, self.y - target.y) < 0.45) {
      sock.emit('input', { x: 0, y: 0 });
      return true;
    }
    const path = bfs(map, cellOf(self), cellOf(target));
    if (!path || path.length < 2) return false;
    const next = path[1];
    sock.emit('input', { x: next.x + 0.5 - self.x, y: next.y + 0.5 - self.y });
    await sleep(45);
  }
  return false;
}

async function chase(sock, hunterBox, targetBox, map, timeoutMs) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (hunterBox.state && hunterBox.state.status !== 'hunt') return true;
    const me = hunterBox.state && hunterBox.state.self;
    const them = targetBox.state && targetBox.state.self;
    if (!me || !them) {
      await sleep(50);
      continue;
    }
    if (Math.hypot(them.x - me.x, them.y - me.y) < 0.5) {
      sock.emit('input', { x: 0, y: 0 });
      await sleep(60);
      continue;
    }
    const path = bfs(map, cellOf(me), cellOf(them));
    if (!path || path.length < 2) {
      await sleep(50);
      continue;
    }
    sock.emit('input', { x: path[1].x + 0.5 - me.x, y: path[1].y + 0.5 - me.y });
    await sleep(45);
  }
  return false;
}

async function main() {
  const app = createApp({ roundSeconds: 25, countdownMs: 300, roundEndMs: 500 });
  await new Promise((resolve) => app.httpServer.listen(0, resolve));
  const port = app.httpServer.address().port;
  const url = `http://localhost:${port}`;
  console.log(`server on ${url}\n`);

  const aSock = await connect(url);
  const bSock = await connect(url);
  const A = track(aSock);
  const B = track(bSock);

  console.log('lobby');
  const created = await ask(aSock, 'create', { name: 'Yara' });
  ok('host creates a room with a four-letter code', () => {
    assert.strictEqual(created.ok, true, created.error);
    assert.match(created.code, /^[A-Z]{4}$/);
  });
  const code = created.code;

  const joined = await ask(bSock, 'join', { code, name: 'Joey' });
  ok('partner joins', () => {
    assert.strictEqual(joined.ok, true, joined.error);
    assert.strictEqual(joined.playerId, 'B');
  });

  const badCode = await ask(bSock, 'join', { code: 'ZZZZ', name: 'Nobody' });
  ok('a wrong code is refused', () => {
    assert.strictEqual(badCode.ok, false);
  });

  ok('three levels are offered, growing in size', () => {
    assert.strictEqual(A.state.levels.length, 3);
    const l1 = A.state.levels[0];
    const l2 = A.state.levels[1];
    const l3 = A.state.levels[2];
    assert.ok(l2.w > l1.w && l3.w > l2.w, 'levels do not grow');
    assert.ok(l3.spots > l2.spots && l2.spots > l1.spots, 'hiding spots do not grow');
  });

  const bLevel = await ask(bSock, 'level', { levelId: 2 });
  ok('only the host picks the level', () => {
    assert.strictEqual(bLevel.ok, false);
  });
  const aLevel = await ask(aSock, 'level', { levelId: 1 });
  ok('host picks the level', () => {
    assert.strictEqual(aLevel.ok, true, aLevel.error);
    assert.strictEqual(B.state.startLevel, 1);
  });

  const bStart = await ask(bSock, 'start', {});
  ok('only the host starts', () => {
    assert.strictEqual(bStart.ok, false);
  });

  console.log('\nround 1');
  clear(A);
  clear(B);
  const start = await ask(aSock, 'start', {});
  const roundA = await waitFor(A, 'round');
  const roundB = await waitFor(B, 'round');
  ok('round one starts with opposite roles', () => {
    assert.strictEqual(start.ok, true, start.error);
    assert.strictEqual(roundA.role, 'hunter');
    assert.strictEqual(roundB.role, 'hider');
    assert.strictEqual(roundA.round, 1);
    assert.strictEqual(roundA.level.id, 1);
    assert.ok(roundA.level.spots.length >= 8, 'not enough hiding spots');
    const kinds = new Set(roundA.level.spots.map((s) => s.kind));
    assert.ok(kinds.size >= 4, 'hiding spots are not varied: ' + Array.from(kinds).join(','));
  });

  await waitFor(A, 'huntStarted');
  await sleep(200);

  ok('the hunter gets a signal, never the hider position', () => {
    const s = A.state;
    assert.strictEqual(s.role, 'hunter');
    assert.strictEqual(typeof s.heartbeat, 'number');
    assert.strictEqual(typeof s.signal, 'number');
    assert.strictEqual(s.hider, undefined, 'hunter received the hider position');
    assert.ok(s.heartbeat >= 0 && s.heartbeat <= 1);
  });

  ok('the hider sees the hunter only inside the torch', () => {
    const s = B.state;
    assert.strictEqual(s.role, 'hider');
    assert.strictEqual(s.hunterVisible, false);
    assert.strictEqual(s.hunter, undefined);
    assert.strictEqual(typeof s.proximity, 'number');
    assert.strictEqual(s.hidden, false);
  });

  const map = roundB.level;
  const hiderPos = B.state.self;
  let nearest = null;
  for (const spot of map.spots) {
    const d = Math.hypot(spot.x + 0.5 - hiderPos.x, spot.y + 0.5 - hiderPos.y);
    if (!nearest || d < nearest.d) nearest = { spot, d };
  }
  const reached = await walkTo(bSock, B, map, { x: nearest.spot.x + 0.5, y: nearest.spot.y + 0.5 }, 15000);
  ok('the hider can walk to a hiding spot', () => {
    assert.strictEqual(reached, true, 'hider never reached the spot');
    assert.ok(B.state.nearSpot, 'no spot reported as nearby');
    assert.strictEqual(B.state.nearSpot.id, nearest.spot.id);
  });

  const hid = await ask(bSock, 'hide', { spotId: nearest.spot.id });
  ok('the hider hides and goes silent', () => {
    assert.strictEqual(hid.ok, true, hid.error);
    assert.strictEqual(B.state.hidden, true);
    assert.strictEqual(B.state.spotId, nearest.spot.id);
    assert.strictEqual(A.state.heartbeat, 0, 'the hunter still senses a hidden hider');
  });

  const out = await ask(bSock, 'unhide', {});
  ok('the hider can come back out', () => {
    assert.strictEqual(out.ok, true, out.error);
    assert.strictEqual(B.state.hidden, false);
  });
  await ask(bSock, 'hide', { spotId: nearest.spot.id });

  const emptySpot = map.spots.find((s) => s.id !== nearest.spot.id);
  await walkTo(aSock, A, map, { x: emptySpot.x + 0.5, y: emptySpot.y + 0.5 }, 20000);
  const emptySearch = await ask(aSock, 'search', { spotId: emptySpot.id });
  ok('searching an empty spot finds nothing', () => {
    assert.strictEqual(emptySearch.ok, true, emptySearch.error);
    assert.strictEqual(emptySearch.found, false);
    assert.strictEqual(A.state.status, 'hunt');
  });

  const cooldown = await ask(aSock, 'search', { spotId: emptySpot.id });
  ok('search has a cooldown', () => {
    assert.strictEqual(cooldown.ok, false);
  });

  clear(A);
  clear(B);
  await sleep(1500);
  await walkTo(aSock, A, map, { x: nearest.spot.x + 0.5, y: nearest.spot.y + 0.5 }, 20000);
  const found = await ask(aSock, 'search', { spotId: nearest.spot.id });
  const roundEnd1 = await waitFor(A, 'roundEnded');
  ok('searching the right spot catches the hider', () => {
    assert.strictEqual(found.ok, true, found.error);
    assert.strictEqual(found.found, true);
    assert.strictEqual(roundEnd1.winnerRole, 'hunter');
    assert.strictEqual(roundEnd1.reason, 'caught');
    assert.strictEqual(A.state.scores.you, 1);
  });
  await waitFor(B, 'caught');

  console.log('\nround 2');
  clear(A);
  clear(B);
  const round2A = await waitFor(A, 'round', 8000);
  const round2B = await waitFor(B, 'round', 8000);
  ok('roles swap and the level steps up', () => {
    assert.strictEqual(round2A.round, 2);
    assert.strictEqual(round2A.role, 'hider');
    assert.strictEqual(round2B.role, 'hunter');
    assert.strictEqual(round2A.level.id, 2);
    assert.ok(round2A.level.w > 40, 'level 2 is not bigger');
  });

  await waitFor(A, 'huntStarted', 8000);
  const survived = await waitFor(A, 'roundEnded', 30000);
  ok('the hider wins by surviving the timer', () => {
    assert.strictEqual(survived.winnerRole, 'hider');
    assert.strictEqual(survived.reason, 'survived');
    assert.strictEqual(A.state.scores.you, 2);
    assert.strictEqual(A.state.scores.partner, 0);
  });
  ok('two round wins end the match', () => {
    assert.strictEqual(A.state.status, 'matchEnd');
    assert.strictEqual(A.state.matchWinner, 'A');
    assert.strictEqual(B.state.status, 'matchEnd');
  });

  const bAgain = await ask(bSock, 'again', {});
  ok('only the host can start a new match', () => {
    assert.strictEqual(bAgain.ok, false);
  });
  const again = await ask(aSock, 'again', {});
  ok('play again returns to the lobby with the score wiped', () => {
    assert.strictEqual(again.ok, true, again.error);
    assert.strictEqual(A.state.status, 'lobby');
    assert.strictEqual(A.state.scores.you, 0);
    assert.strictEqual(A.state.scores.partner, 0);
  });

  console.log('\nmatch two: all three rounds');
  await ask(aSock, 'level', { levelId: 1 });
  clear(A);
  clear(B);
  await ask(aSock, 'start', {});
  const m2r1 = await waitFor(A, 'round', 8000);
  ok('match two opens on level one with the host hunting', () => {
    assert.strictEqual(m2r1.round, 1);
    assert.strictEqual(m2r1.level.id, 1);
    assert.strictEqual(m2r1.role, 'hunter');
  });

  await waitFor(A, 'huntStarted', 8000);
  await chase(aSock, A, B, m2r1.level, 25000);
  const end1 = await waitFor(A, 'roundEnded', 8000);
  ok('walking into the hider catches them', () => {
    assert.strictEqual(end1.winnerRole, 'hunter');
    assert.strictEqual(end1.reason, 'caught');
    assert.strictEqual(end1.scores.A, 1);
  });

  clear(A);
  clear(B);
  const m2r2 = await waitFor(A, 'round', 8000);
  ok('round two swaps roles and steps up a level', () => {
    assert.strictEqual(m2r2.round, 2);
    assert.strictEqual(m2r2.role, 'hider');
    assert.strictEqual(m2r2.level.id, 2);
  });

  await waitFor(A, 'huntStarted', 8000);
  await chase(bSock, B, A, m2r2.level, 25000);
  const end2 = await waitFor(A, 'roundEnded', 8000);
  ok('the other player can catch too, so the match is level', () => {
    assert.strictEqual(end2.winnerRole, 'hunter');
    assert.strictEqual(end2.scores.A, 1);
    assert.strictEqual(end2.scores.B, 1);
  });

  clear(A);
  clear(B);
  const m2r3 = await waitFor(A, 'round', 8000);
  ok('the decider uses the biggest map', () => {
    assert.strictEqual(m2r3.round, 3);
    assert.strictEqual(m2r3.level.id, 3);
    assert.strictEqual(m2r3.role, 'hunter');
    assert.ok(m2r3.level.spots.length > 30, 'the big map is short on hiding spots');
  });

  await waitFor(A, 'huntStarted', 8000);
  await chase(aSock, A, B, m2r3.level, 25000);
  const matchEnd = await waitFor(A, 'matchEnded', 10000);
  ok('best of three ends when someone reaches two rounds', () => {
    assert.strictEqual(matchEnd.scores.A + matchEnd.scores.B, 3, 'the match did not run three rounds');
    assert.strictEqual(Math.max(matchEnd.scores.A, matchEnd.scores.B), 2);
    assert.strictEqual(matchEnd.winnerId, matchEnd.scores.A === 2 ? 'A' : 'B');
  });

  console.log('\nvoice signalling');
  clear(A);
  clear(B);
  await ask(aSock, 'voice', { ready: true });
  const voiceSeen = await waitFor(B, 'voiceState');
  ok('the other phone is told voice is on', () => {
    assert.strictEqual(voiceSeen.ready, true);
    assert.strictEqual(B.state.voice.partnerReady, true);
  });

  bSock.emit('rtc-offer', { sdp: 'v=0 fake offer' });
  const offer = await waitFor(A, 'rtc-offer');
  ok('an offer is relayed to the other phone', () => {
    assert.strictEqual(offer.sdp, 'v=0 fake offer');
  });
  aSock.emit('rtc-answer', { sdp: 'v=0 fake answer' });
  const answer = await waitFor(B, 'rtc-answer');
  ok('an answer is relayed back', () => {
    assert.strictEqual(answer.sdp, 'v=0 fake answer');
  });

  console.log('\nleaving');
  clear(A);
  const left = await ask(bSock, 'leave', {});
  await waitFor(A, 'roomClosed');
  ok('leaving closes the room for the other phone', () => {
    assert.strictEqual(left.ok, true);
    assert.strictEqual(left.closed, true);
  });

  aSock.close();
  bSock.close();
  app.io.close();
  await new Promise((resolve) => app.httpServer.close(resolve));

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
