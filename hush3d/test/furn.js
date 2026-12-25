'use strict';
const { spawn } = require('child_process');
const path = require('path');
const { chromium } = require('/tmp/shots/node_modules/playwright-core');
const PORT = 4337, BASE = 'http://localhost:' + PORT;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const server = spawn('node', ['server.js'], { cwd: path.join(__dirname, '..'), env: Object.assign({}, process.env, { PORT: String(PORT) }), stdio: ['ignore', 'pipe', 'pipe'] });
  for (let i = 0; i < 80; i += 1) { try { const r = await fetch(BASE + '/healthz'); if (r.ok) break; } catch (e) {} await sleep(200); }
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  p.on('pageerror', (e) => console.log('ERR', e.message.slice(0, 300)));
  p.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', m.text().slice(0, 200)); });
  await p.goto(BASE + '/_furn.html', { waitUntil: 'domcontentloaded' });
  for (let i = 0; i < 40; i += 1) { if (await p.evaluate(() => window.__ready === true)) break; await sleep(500); }
  const info = await p.evaluate(() => ({ n: window.__count, rows: window.__rows }));
  console.log('models', JSON.stringify(info));
  const cols = 8, stepX = 2.6;
  const cx = (cols - 1) * stepX / 2;
  await p.evaluate(([cx]) => window.__view(cx, 6.5, 5.5, cx, 0.4, 1.5), [cx]);
  await p.screenshot({ path: '/downloads/hush-3d/95-furniture-a.png' });
  await p.evaluate(([cx]) => window.__view(cx, 6.5, 11.5, cx, 0.4, 7.5), [cx]);
  await p.screenshot({ path: '/downloads/hush-3d/96-furniture-b.png' });
  await p.evaluate(([cx]) => window.__view(cx, 6.5, 17.5, cx, 0.4, 13.5), [cx]);
  await p.screenshot({ path: '/downloads/hush-3d/97-furniture-c.png' });
  await browser.close(); server.kill('SIGKILL'); process.exit(0);
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
