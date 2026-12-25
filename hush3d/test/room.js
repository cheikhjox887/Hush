'use strict';
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const { chromium } = require('/tmp/shots/node_modules/playwright-core');
const PORT = 4326;
const BASE = 'http://localhost:' + PORT;
const OUT = '/downloads/hush-3d';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const server = spawn('node', ['server.js'], { cwd: path.join(__dirname, '..'), env: Object.assign({}, process.env, { PORT: String(PORT), HUSH_ROUND_SECONDS: '300' }), stdio: ['ignore', 'pipe', 'pipe'] });
  server.stderr.on('data', (d) => console.log('srv', String(d).slice(0, 140)));
  for (let i = 0; i < 80; i += 1) { try { const r = await fetch(BASE + '/healthz'); if (r.ok) break; } catch (e) {} await sleep(200); }
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })).newPage();
  page.on('pageerror', (e) => console.log('ERR', e.message.slice(0, 200)));
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#name-create');
  await page.fill('#name-create', 'Joey');
  await page.click('[data-action="solo"]');
  await sleep(6000);
  const info = await page.evaluate(() => {
    const st = window.__hunt.state;
    const map = st.round.level;
    return { rooms: (map.rooms || []).length, spots: map.spots.length, room0: (map.rooms || [])[0], self: st.snap.self };
  });
  console.log('MAP', JSON.stringify(info));
  for (let k = 0; k < 4; k += 1) {
    await page.evaluate((a) => { window.HushScene.setYaw(a); }, k * Math.PI / 2);
    await sleep(700);
    await page.screenshot({ path: path.join(OUT, '20-room-' + k + '.png') });
  }
  await browser.close();
  server.kill('SIGKILL');
  process.exit(0);
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
