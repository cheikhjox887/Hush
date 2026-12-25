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
  p.on('pageerror', (e) => console.log('ERR', e.message.slice(0, 300)));
  await p.goto(BASE, { waitUntil: 'domcontentloaded' });
  await p.waitForSelector('#name-create', { timeout: 20000 });
  await p.fill('#name-create', 'Joey');
  await p.click('[data-action="solo"]');
  await sleep(8000);
  const ok = await p.evaluate(() => {
    const st = window.__hunt.state;
    const real = st.snap;
    if (window.HushScene) window.HushScene.setYaw(0);
    const cam = window.__cam();
    const d = cam.getWorldDirection(new (window.__vec3)());
    const fake = Object.assign({}, real, {
      self: { x: real.self.x, y: real.self.y },
      opponent: { x: real.self.x + d.x * 2.5, y: real.self.y + d.z * 2.5 },
      opponentVisible: true,
      opponentCharacter: 'hoodie',
      hidden: false
    });
    Object.defineProperty(st, 'snap', { get: () => fake, set: () => {}, configurable: true });
    return { self: fake.self, opp: fake.opponent };
  });
  console.log('FORCED', JSON.stringify(ok));
  for (let k = 0; k < 4; k += 1) {
    await p.evaluate((a) => { if (window.HushScene) window.HushScene.setYaw(a); }, k * Math.PI / 2);
    await sleep(1400);
    await p.screenshot({ path: path.join(OUT, '61-rig-' + k + '.png') });
  }
  await browser.close(); server.kill('SIGKILL'); process.exit(0);
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
