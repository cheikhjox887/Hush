'use strict';
const { spawn } = require('child_process');
const path = require('path');
const { chromium } = require('/tmp/shots/node_modules/playwright-core');
const PORT = 4338, BASE = 'http://localhost:' + PORT, OUT = '/downloads/hush-3d';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const server = spawn('node', ['server.js'], { cwd: path.join(__dirname, '..'), env: Object.assign({}, process.env, { PORT: String(PORT), HUSH_ROUND_SECONDS: '300' }), stdio: ['ignore', 'pipe', 'pipe'] });
  for (let i = 0; i < 80; i += 1) { try { const r = await fetch(BASE + '/healthz'); if (r.ok) break; } catch (e) {} await sleep(200); }
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => console.log('ERR', e.message.slice(0, 200)));
  await p.goto(BASE, { waitUntil: 'domcontentloaded' });
  await p.waitForSelector('#name-create', { timeout: 20000 });
  await p.fill('#name-create', 'Joey');
  await p.click('[data-action="solo"]');
  await sleep(4000);
  await p.evaluate(() => {
    window.__tp = (x, y) => { window.__tpPos = { x: x, y: y }; };
    const loop = () => {
      const st = window.__hunt.state;
      if (window.__tpPos && st && st.snap && st.snap.self) { st.snap.self.x = window.__tpPos.x; st.snap.self.y = window.__tpPos.y; }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  });
  // wait for furniture
  let ready = null;
  for (let i = 0; i < 60; i += 1) {
    ready = await p.evaluate(() => {
      const h = window.__house && window.__house();
      if (!h) return null;
      const g = h.group.children[h.group.children.length - 1];
      return { doors: h.doors.length, furn: g && g.children ? g.children.length : 0 };
    });
    if (ready && ready.furn > 4) break;
    await sleep(1000);
  }
  console.log('house', JSON.stringify(ready));
  const rooms = await p.evaluate(() => {
    const lvl = window.__hunt.state.round.level;
    return { rooms: lvl.rooms, doors: lvl.doors, spawn: lvl.hiderSpawn };
  });
  console.log('doors', rooms.doors.length, JSON.stringify(rooms.doors.slice(0, 4)));
  const list = rooms.rooms.slice().sort((a, b) => (b.w * b.h) - (a.w * a.h));
  for (let i = 0; i < Math.min(3, list.length); i += 1) {
    const r = list[i];
    const camX = r.x + r.w / 2 + 0.2, camY = r.y + r.h - 0.9;
    await p.evaluate(([x, y]) => window.__tp(x, y), [camX, camY]);
    await sleep(500);
    const yaw = Math.atan2(-((r.x + r.w / 2) - camX), -((r.y + 1.1) - camY));
    await p.evaluate((a) => { if (window.HushScene) window.HushScene.setYaw(a); }, yaw);
    await sleep(900);
    await p.screenshot({ path: path.join(OUT, '100-room-' + i + '.png') });
  }
  await browser.close(); server.kill('SIGKILL'); process.exit(0);
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
