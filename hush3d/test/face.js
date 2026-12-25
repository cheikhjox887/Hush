'use strict';
const { spawn } = require('child_process');
const path = require('path');
const { chromium } = require('/tmp/shots/node_modules/playwright-core');
const PORT = 4332, BASE = 'http://localhost:' + PORT, OUT = '/downloads/hush-3d';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const server = spawn('node', ['server.js'], { cwd: path.join(__dirname, '..'), env: Object.assign({}, process.env, { PORT: String(PORT) }), stdio: ['ignore', 'pipe', 'pipe'] });
  for (let i = 0; i < 80; i += 1) { try { const r = await fetch(BASE + '/healthz'); if (r.ok) break; } catch (e) {} await sleep(200); }
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => console.log('ERR', e.message.slice(0, 200)));
  await p.goto(BASE + '/_face.html', { waitUntil: 'load' });
  await p.waitForFunction(() => window.__ready === true, { timeout: 20000 });
  await p.evaluate(() => window.__one('hoodie'));
  await sleep(900);
  await p.screenshot({ path: path.join(OUT, '30-character-face.png') });
  await p.evaluate(() => window.__one('coat'));
  await sleep(700);
  await p.screenshot({ path: path.join(OUT, '31-character-coat.png') });
  await p.evaluate(() => window.__row());
  await sleep(700);
  await p.screenshot({ path: path.join(OUT, '32-characters-row.png') });
  await browser.close(); server.kill('SIGKILL'); process.exit(0);
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
