'use strict';
const { spawn } = require('child_process');
const path = require('path');
const { chromium } = require('/tmp/shots/node_modules/playwright-core');
const PORT = 4340, BASE = 'http://localhost:' + PORT, OUT = '/downloads/hush-3d';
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
  await p.evaluate(() => {
    window.__tp = (x, y) => { window.__tpPos = { x: x, y: y }; };
    const loop = () => {
      const st = window.__hunt.state;
      if (window.__tpPos && st && st.snap && st.snap.self) { st.snap.self.x = window.__tpPos.x; st.snap.self.y = window.__tpPos.y; }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  });
  const info = await p.evaluate(() => {
    const lvl = window.__hunt.state.round.level;
    const grid = lvl.grid;
    const floor = (x, y) => grid[y] && grid[y][x] === 0;
    for (let k = 0; k < lvl.doors.length; k += 1) {
      const d = lvl.doors[k];
      const dx = d.dir === 'w' ? -1 : d.dir === 'e' ? 1 : 0;
      const dy = d.dir === 'n' ? -1 : d.dir === 's' ? 1 : 0;
      let step = 0;
      let x = d.x, y = d.y;
      for (let i = 1; i <= 4; i += 1) {
        const nx = d.x + dx * i;
        const ny = d.y + dy * i;
        if (!floor(nx, ny)) break;
        x = nx; y = ny; step = i;
      }
      if (step >= 2) return { door: d, back: { x: x, y: y }, step: step };
    }
    return null;
  });
  console.log('pick', JSON.stringify(info));
  const camX = info.back.x + 0.5, camY = info.back.y + 0.5;
  await p.evaluate(([x, y]) => window.__tp(x, y), [camX, camY]);
  await sleep(400);
  const yaw = Math.atan2(-((info.door.x + 0.5) - camX), -((info.door.y + 0.5) - camY));
  await p.evaluate((a) => { if (window.HushScene) window.HushScene.setYaw(a); }, yaw);
  await sleep(900);
  await p.screenshot({ path: path.join(OUT, '112-door-shut.png') });
  await p.keyboard.down('w');
  for (let i = 0; i < 40; i += 1) {
    const near = await p.evaluate(() => window.__hunt.state.snap.nearDoor || null);
    if (near) break;
    await sleep(250);
  }
  await p.keyboard.up('w');
  await sleep(400);
  let btn = null;
  for (let i = 0; i < 12; i += 1) {
    btn = await p.$('[data-action="door"]');
    if (btn) break;
    await sleep(300);
  }
  console.log('door button', Boolean(btn));
  if (btn) await btn.click();
  await sleep(1200);
  const openNow = await p.evaluate(() => window.__hunt.state.snap.nearDoor);
  console.log('server door', JSON.stringify(openNow));
  await p.keyboard.down('s');
  await sleep(1300);
  await p.keyboard.up('s');
  await sleep(900);
  await p.screenshot({ path: path.join(OUT, '113-door-opened.png') });
  await browser.close(); server.kill('SIGKILL'); process.exit(0);
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
