'use strict';
const { spawn } = require('child_process');
const path = require('path');
const { chromium } = require('/tmp/shots/node_modules/playwright-core');
const PORT = 4344, BASE = 'http://localhost:' + PORT;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const server = spawn('node', ['server.js'], { cwd: path.join(__dirname, '..'), env: Object.assign({}, process.env, { PORT: String(PORT), HUSH_ROUND_SECONDS: '300' }), stdio: ['ignore', 'pipe', 'pipe'] });
  for (let i = 0; i < 80; i += 1) { try { const r = await fetch(BASE + '/healthz'); if (r.ok) break; } catch (e) {} await sleep(200); }
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
  p.on('pageerror', (e) => console.log('ERR', e.message.slice(0, 200)));
  await p.goto(BASE, { waitUntil: 'domcontentloaded' });
  await p.waitForSelector('#name-create', { timeout: 20000 });
  await p.fill('#name-create', 'Joey');
  await p.click('[data-action="solo"]');
  await sleep(6000);
  await p.evaluate(() => { window.__forcePos = { x: 14.5, y: 10.5 }; if (window.HushScene) window.HushScene.setYaw(0); });
  await sleep(1200);
  const out = await p.evaluate(() => {
    const THREE = window.__three;
    const cam = window.__cam();
    const scene = window.__scene();
    const ray = new THREE.Raycaster();
    const hits = [];
    for (let i = 0; i < 5; i += 1) {
      ray.setFromCamera(new THREE.Vector2((i - 2) * 0.25, 0), cam);
      const hit = ray.intersectObject(window.__house().group, true).filter((h) => h.object.visible)[0];
      if (!hit) { hits.push(null); continue; }
      const o = hit.object;
      hits.push({
        dist: Number(hit.distance.toFixed(2)),
        type: o.type,
        geo: o.geometry && o.geometry.type,
        mat: o.material && (o.material.name || (o.material.map ? 'textured' : 'plain')),
        color: o.material && o.material.color ? o.material.color.getHexString() : null,
        pos: o.getWorldPosition(new THREE.Vector3()).toArray().map((v) => Number(v.toFixed(2))),
        parentChildren: o.parent ? o.parent.children.length : 0
      });
    }
    return { cam: cam.position.toArray().map((v) => Number(v.toFixed(2))), hits };
  });
  console.log(JSON.stringify(out, null, 1));
  await browser.close(); server.kill('SIGKILL'); process.exit(0);
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
