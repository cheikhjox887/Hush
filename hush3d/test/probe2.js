'use strict';
const { spawn } = require('child_process');
const path = require('path');
const { chromium } = require('/tmp/shots/node_modules/playwright-core');
const PORT = 4340, BASE = 'http://localhost:' + PORT;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const server = spawn('node', ['server.js'], { cwd: path.join(__dirname, '..'), env: Object.assign({}, process.env, { PORT: String(PORT) }), stdio: ['ignore', 'pipe', 'pipe'] });
  for (let i = 0; i < 80; i += 1) { try { const r = await fetch(BASE + '/healthz'); if (r.ok) break; } catch (e) {} await sleep(200); }
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
  p.on('pageerror', (e) => console.log('ERR', e.message.slice(0, 200)));
  p.on('console', (m) => { if (m.type() === 'error') console.log('CON', m.text().slice(0, 160)); });
  await p.goto(BASE, { waitUntil: 'domcontentloaded' });
  await p.waitForSelector('#name-create', { timeout: 20000 });
  await p.fill('#name-create', 'Joey');
  await p.click('[data-action="solo"]');
  await sleep(11000);
  const out = await p.evaluate(() => {
    const THREE = window.__three;
    const scene = window.__scene();
    const res = [];
    scene.children.forEach((c) => {
      let sk = 0, mesh = 0;
      c.traverse((o) => { if (o.isSkinnedMesh) sk += 1; if (o.isMesh) mesh += 1; });
      if (!sk) return;
      const box = new THREE.Box3().setFromObject(c);
      res.push({ sk, mesh, vis: c.visible, scale: Number(c.scale.x.toFixed(3)), y: Number(c.position.y.toFixed(2)), h: Number((box.max.y - box.min.y).toFixed(2)), minY: Number(box.min.y.toFixed(2)), type: c.type });
    });
    return { n: res.length, res: res.slice(0, 3) };
  });
  console.log(JSON.stringify(out));
  await browser.close(); server.kill('SIGKILL'); process.exit(0);
})().catch((e) => { console.error('FAIL', e.message.slice(0,200)); process.exit(1); });
