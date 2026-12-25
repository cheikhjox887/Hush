'use strict';
const { spawn } = require('child_process');
const path = require('path');
const { chromium } = require('/tmp/shots/node_modules/playwright-core');
const PORT = 4343, BASE = 'http://localhost:' + PORT;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const server = spawn('node', ['server.js'], { cwd: path.join(__dirname, '..'), env: Object.assign({}, process.env, { PORT: String(PORT) }), stdio: ['ignore', 'pipe', 'pipe'] });
  for (let i = 0; i < 80; i += 1) { try { const r = await fetch(BASE + '/healthz'); if (r.ok) break; } catch (e) {} await sleep(200); }
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
  p.on('pageerror', (e) => console.log('ERR', e.message.slice(0, 200)));
  await p.goto(BASE, { waitUntil: 'domcontentloaded' });
  await p.waitForSelector('#name-create', { timeout: 20000 });
  await p.fill('#name-create', 'Joey');
  await p.click('[data-action="solo"]');
  await sleep(12000);
  const out = await p.evaluate(() => {
    const THREE = window.__three;
    const scene = window.__scene();
    const res = [];
    scene.children.forEach((c) => {
      let sk = 0, head = null, hips = null, bones = 0;
      c.traverse((o) => {
        if (o.isSkinnedMesh) sk += 1;
        if (o.isBone) { bones += 1; const n = (o.name || '').toLowerCase(); if (!head && n.indexOf('head') >= 0) head = o; if (!hips && n.indexOf('hips') >= 0) hips = o; }
      });
      if (!sk) return;
      const wp = (b) => { if (!b) return null; const v = new THREE.Vector3(); b.getWorldPosition(v); return [Number(v.x.toFixed(2)), Number(v.y.toFixed(2)), Number(v.z.toFixed(2))]; };
      res.push({ sk, bones, vis: c.visible, scale: Number(c.scale.x.toFixed(4)), rootPos: [Number(c.position.x.toFixed(2)), Number(c.position.y.toFixed(2)), Number(c.position.z.toFixed(2))], head: wp(head), hips: wp(hips) });
    });
    return { n: res.length, first: res[0], cam: window.__cam().position.toArray().map((v) => Number(v.toFixed(2))) };
  });
  console.log(JSON.stringify(out));
  await browser.close(); server.kill('SIGKILL'); process.exit(0);
})().catch((e) => { console.error('FAIL', e.message.slice(0,200)); process.exit(1); });
