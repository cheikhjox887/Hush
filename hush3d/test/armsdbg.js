'use strict';
const { spawn } = require('child_process');
const path = require('path');
const { chromium } = require('/tmp/shots/node_modules/playwright-core');
const PORT = 4336, BASE = 'http://localhost:' + PORT;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const server = spawn('node', ['server.js'], { cwd: path.join(__dirname, '..'), env: Object.assign({}, process.env, { PORT: String(PORT) }), stdio: ['ignore', 'pipe', 'pipe'] });
  for (let i = 0; i < 80; i += 1) { try { const r = await fetch(BASE + '/healthz'); if (r.ok) break; } catch (e) {} await sleep(200); }
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
  p.on('pageerror', (e) => console.log('ERR', e.message.slice(0, 160)));
  await p.goto(BASE, { waitUntil: 'domcontentloaded' });
  await p.waitForSelector('#name-create', { timeout: 20000 });
  await p.fill('#name-create', 'Joey');
  await p.click('[data-action="solo"]');
  await sleep(8000);
  const out = await p.evaluate(() => {
    const THREE = window.__three || {};
    const cam = window.__cam();
    const arms = window.__arms();
    const w = window.innerWidth, h = window.innerHeight;
    const res = [];
    arms.children.forEach((c, i) => {
      const wp = new (c.position.constructor)();
      c.getWorldPosition(wp);
      const geo = c.geometry;
      if (geo && geo.computeBoundingSphere) geo.computeBoundingSphere();
      const r = geo && geo.boundingSphere ? geo.boundingSphere.radius : 0;
      const v = wp.clone().project(cam);
      res.push({ i, type: c.type, g: geo ? geo.type : '', z: Number(wp.z.toFixed(3)), x: Number(wp.x.toFixed(3)), y: Number(wp.y.toFixed(3)), r: Number(r.toFixed(3)), sx: Math.round((v.x * 0.5 + 0.5) * w), sy: Math.round((-v.y * 0.5 + 0.5) * h), vis: c.visible });
    });
    return { fov: cam.fov, aspect: Number(cam.aspect.toFixed(3)), n: arms.children.length, res };
  });
  console.log(JSON.stringify(out, null, 1));
  await browser.close(); server.kill('SIGKILL'); process.exit(0);
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
