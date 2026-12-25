'use strict';
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const { chromium } = require('/tmp/shots/node_modules/playwright-core');

const PORT = 4325;
const BASE = 'http://localhost:' + PORT;
const OUT = '/downloads/hush-3d';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const server = spawn('node', ['server.js'], { cwd: path.join(__dirname, '..'), env: Object.assign({}, process.env, { PORT: String(PORT), HUSH_ROUND_SECONDS: '300' }), stdio: ['ignore', 'pipe', 'pipe'] });
  server.stderr.on('data', (d) => console.log('srv', String(d).slice(0, 160)));
  for (let i = 0; i < 80; i += 1) { try { const r = await fetch(BASE + '/healthz'); if (r.ok) break; } catch (e) {} await sleep(200); }

  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const ctxA = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: IPHONE });
  const ctxB = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: IPHONE });
  const A = await ctxA.newPage();
  const B = await ctxB.newPage();
  A.on('pageerror', (e) => console.log('A ERR', e.message.slice(0, 160)));
  B.on('pageerror', (e) => console.log('B ERR', e.message.slice(0, 160)));

  await A.goto(BASE, { waitUntil: 'domcontentloaded' });
  await A.waitForSelector('#name-create');
  await A.screenshot({ path: path.join(OUT, '10-home-picker.png') });
  await A.fill('#name-create', 'Joey');
  await A.click('[data-action="create"]');
  await A.waitForSelector('.code-row');
  const code = await A.evaluate(() => window.__hunt.state.snap.code);
  await B.goto(BASE, { waitUntil: 'domcontentloaded' });
  await B.waitForSelector('#join-code');
  await B.fill('#join-code', code);
  await B.fill('#name-join', 'Maya');
  await B.click('button[type="submit"]');
  await sleep(1200);
  await A.waitForSelector('[data-action="start"]:not([disabled])');
  await A.click('[data-action="start"]');
  await sleep(5000);

  // who is who
  const roleA = await A.evaluate(() => window.__hunt.state.snap.role);
  console.log('A role', roleA);
  const hider = roleA === 'hider' ? A : B;
  const hunter = roleA === 'hunter' ? A : B;

  let seen = false;
  for (let i = 0; i < 90; i += 1) {
    const target = await hunter.evaluate(() => ({ x: window.__hunt.state.snap.self.x, y: window.__hunt.state.snap.self.y }));
    const info = await hider.evaluate((t) => {
      const st = window.__hunt.state;
      const s = st.snap;
      const map = st.round.level;
      const d = Math.hypot(t.x - s.self.x, t.y - s.self.y);
      if (s.opponentVisible && s.opponent && d < 5.0) {
        st.input = { x: 0, y: 0 };
        const yaw = Math.atan2(-(s.opponent.x - s.self.x), -(s.opponent.y - s.self.y));
        if (window.HushScene) window.HushScene.setYaw(yaw);
        return { d, visible: true };
      }
      if (s.opponentVisible && s.opponent) {
        const yaw2 = Math.atan2(-(s.opponent.x - s.self.x), -(s.opponent.y - s.self.y));
        if (window.HushScene) window.HushScene.setYaw(yaw2);
      }
      const from = { x: Math.floor(s.self.x), y: Math.floor(s.self.y) };
      const to = { x: Math.floor(t.x), y: Math.floor(t.y) };
      const key = (c) => c.x + ',' + c.y;
      const seen = {}; seen[key(from)] = true;
      const queue = [from];
      const came = {};
      let found = null;
      while (queue.length) {
        const cur = queue.shift();
        if (cur.x === to.x && cur.y === to.y) { found = cur; break; }
        const around = [[1,0],[-1,0],[0,1],[0,-1]];
        for (let i = 0; i < 4; i += 1) {
          const nx = cur.x + around[i][0];
          const ny = cur.y + around[i][1];
          if (nx < 1 || ny < 1 || nx >= map.w - 1 || ny >= map.h - 1) continue;
          if (map.grid[ny][nx] !== 0) continue;
          const k = nx + ',' + ny;
          if (seen[k]) continue;
          seen[k] = true;
          came[k] = cur;
          queue.push({ x: nx, y: ny });
        }
      }
      if (!found) { st.input = { x: 0, y: 0 }; return { d, visible: false, path: false }; }
      const back = [];
      let step = found;
      while (came[key(step)] && key(step) !== key(from)) { back.unshift(step); step = came[key(step)]; }
      const next = back.length ? back[0] : found;
      const yaw = Math.atan2(-(next.x + 0.5 - s.self.x), -(next.y + 0.5 - s.self.y));
      if (window.HushScene) window.HushScene.setYaw(yaw);
      st.input = { x: 0, y: -1 };
      return { d, visible: false };
    }, target);
    if (i % 10 === 0) console.log('walk', JSON.stringify(info));
    if (info.visible) { seen = true; break; }
    await sleep(300);
  }
  console.log('seen', seen);
  for (let k = 0; k < 14; k += 1) {
    await hider.evaluate(() => {
      const s = window.__hunt.state.snap;
      if (s && s.opponent && s.self) {
        const yaw = Math.atan2(-(s.opponent.x - s.self.x), -(s.opponent.y - s.self.y));
        if (window.HushScene) window.HushScene.setYaw(yaw);
      }
    });
    await sleep(150);
  }
  await sleep(400);
  await hider.screenshot({ path: path.join(OUT, '11-hider-sees-hunter.png') });
  await hunter.screenshot({ path: path.join(OUT, '12-hunter-view.png') });

  await browser.close();
  server.kill('SIGKILL');
  process.exit(0);
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
