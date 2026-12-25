'use strict';
const { spawn } = require('child_process');
const path = require('path');
const { chromium } = require('/tmp/shots/node_modules/playwright-core');
const PORT = 4339, BASE = 'http://localhost:' + PORT, OUT = '/downloads/hush-3d';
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
  await sleep(6000);
  const start = await p.evaluate(() => {
    const st = window.__hunt.state;
    const lvl = st.round.level;
    const self = st.snap.self;
    let best = null;
    lvl.doors.forEach((d) => {
      const dist = Math.hypot(d.x + 0.5 - self.x, d.y + 0.5 - self.y);
      if (!best || dist < best.dist) best = { d: d, dist: dist };
    });
    return { self: self, door: best.d, dist: best.dist, doors: lvl.doors.length };
  });
  console.log('nearest door', JSON.stringify(start));
  const yaw = Math.atan2(-((start.door.x + 0.5) - start.self.x), -((start.door.y + 0.5) - start.self.y));
  await p.evaluate((a) => { if (window.HushScene) window.HushScene.setYaw(a); }, yaw);
  await sleep(400);
  await p.keyboard.down('w');
  let near = null;
  for (let i = 0; i < 40; i += 1) {
    near = await p.evaluate(() => window.__hunt.state.snap.nearDoor || null);
    if (near) break;
    await sleep(250);
  }
  await p.keyboard.up('w');
  console.log('nearDoor', JSON.stringify(near));
  await sleep(500);
  await p.screenshot({ path: path.join(OUT, '110-door-closed.png') });
  const btn = await p.$('[data-action="door"]');
  console.log('button', Boolean(btn));
  if (btn) { await btn.click(); }
  await sleep(1400);
  const after = await p.evaluate(() => ({ near: window.__hunt.state.snap.nearDoor }));
  console.log('after', JSON.stringify(after && after.near));
  await p.screenshot({ path: path.join(OUT, '111-door-open.png') });
  await browser.close(); server.kill('SIGKILL'); process.exit(0);
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
