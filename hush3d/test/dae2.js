'use strict';
const { spawn } = require('child_process');
const path = require('path');
const { chromium } = require('/tmp/shots/node_modules/playwright-core');
const PORT = 4342, BASE = 'http://localhost:' + PORT;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const server = spawn('node', ['server.js'], { cwd: path.join(__dirname, '..'), env: Object.assign({}, process.env, { PORT: String(PORT) }), stdio: ['ignore', 'pipe', 'pipe'] });
  for (let i = 0; i < 60; i += 1) { try { const r = await fetch(BASE + '/healthz'); if (r.ok) break; } catch (e) {} await sleep(200); }
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await p.goto(BASE + '/_model.html', { waitUntil: 'load' });
  await p.waitForFunction(() => window.__ready === true, { timeout: 20000 });
  const info = await p.evaluate(async () => {
    const r = await window.__dae('/models/aj/Walking.dae', 1);
    const scene = window.__scene();
    const THREE = window.__three;
    const root = scene.children[scene.children.length - 1];
    root.updateMatrixWorld(true);
    const out = { dae: r, rootScale: root.scale.toArray(), rootPos: root.position.toArray(), meshes: [] };
    root.traverse((o) => {
      if (o.isSkinnedMesh || o.isMesh) {
        if (out.meshes.length < 3) {
          const wp = new THREE.Vector3(); o.getWorldPosition(wp);
          out.meshes.push({ type: o.type, world: [Number(wp.x.toFixed(2)), Number(wp.y.toFixed(2)), Number(wp.z.toFixed(2))], mat: o.material && o.material.type, map: !!(o.material && o.material.map), color: o.material && o.material.color ? o.material.color.getHexString() : null });
        }
      }
    });
    const cam = window.__cam();
    out.cam = [cam.position.x, cam.position.y, cam.position.z];
    return out;
  });
  console.log(JSON.stringify(info));
  await browser.close(); server.kill('SIGKILL'); process.exit(0);
})().catch((e) => { console.error('FAIL', e.message.slice(0,200)); process.exit(1); });
