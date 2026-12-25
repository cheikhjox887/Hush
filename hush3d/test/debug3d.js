'use strict';
const { spawn } = require('child_process');
const path = require('path');
const { chromium } = require('/tmp/shots/node_modules/playwright-core');
const PORT = 4324;
const BASE = 'http://localhost:' + PORT;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const server = spawn('node', ['server.js'], { cwd: path.join(__dirname, '..'), env: Object.assign({}, process.env, { PORT: String(PORT) }), stdio: ['ignore', 'pipe', 'pipe'] });
  server.stdout.on('data', () => {});
  server.stderr.on('data', (d) => console.log('srv', String(d).slice(0, 200)));
  for (let i = 0; i < 60; i += 1) { try { const r = await fetch(BASE + '/healthz'); if (r.ok) break; } catch (e) {} await sleep(200); }
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.on('console', (m) => console.log('LOG', m.type(), m.text().slice(0, 300)));
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message.slice(0, 300)));
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#name-create', { timeout: 15000 });
  await page.fill('#name-create', 'Joey');
  await page.click('[data-action="solo"]');
  await sleep(5000);
  const info = await page.evaluate(() => (window.__hush3d ? window.__hush3d() : 'no hook'));
  console.log('INFO', JSON.stringify(info));
  const canvas = await page.evaluate(() => {
    const c = document.getElementById('board');
    if (!c) return 'no canvas';
    const g = c.getContext('webgl2') || c.getContext('webgl');
    return { w: c.width, h: c.height, cw: c.clientWidth, ch: c.clientHeight, gl: !!g, err: g ? g.getError() : null };
  });
  console.log('CANVAS', JSON.stringify(canvas));
  await page.screenshot({ path: '/downloads/hush-3d/debug.png' });
  const probe = await page.evaluate(() => {
    const scene = window.__scene();
    const level = window.__level();
    const torch = window.__torch();
    let meshes = 0; let spots = 0;
    if (level) level.traverse((c) => { if (c.isMesh) meshes += 1; });
    const state = window.__hunt.state;
    spots = state.round ? state.round.level.spots.length : -1;
    return { meshes, spots, torchIntensity: torch.intensity, castShadow: torch.castShadow, spotPos: torch.position.toArray(), spotTarget: torch.target.position.toArray(), camPos: window.__cam().position.toArray(), camRot: [window.__cam().rotation.x, window.__cam().rotation.y] };
  });
  console.log('PROBE', JSON.stringify(probe));
  await page.evaluate(() => { const t = window.__torch(); t.castShadow = false; t.intensity = 40; });
  await sleep(800);
  await page.screenshot({ path: '/downloads/hush-3d/debug-noshadow.png' });
  await page.evaluate(() => { const t = window.__torch(); t.castShadow = true; t.intensity = 40; });
  await sleep(800);
  await page.screenshot({ path: '/downloads/hush-3d/debug-shadow40.png' });
  const probe2 = await page.evaluate(() => {
    const THREE = window.__three;
    const scene = window.__scene();
    const cam = window.__cam();
    const dir = cam.getWorldDirection(new (window.__vec3 || Object)());
    const level = window.__level();
    const out = { dir: [dir.x, dir.y, dir.z], meshes: [] };
    level.traverse((c) => {
      if (c.isMesh && out.meshes.length < 6) {
        const bs = c.geometry.boundingSphere;
        out.meshes.push({ type: c.type, mat: c.material.type, color: c.material.color ? c.material.color.getHexString() : null, hasMap: !!c.material.map, frustum: c.frustumCulled, vis: c.visible, pos: c.position.toArray(), bs: bs ? { r: bs.radius, c: bs.center.toArray() } : null });
      }
    });
    return out;
  });
  console.log('PROBE2', JSON.stringify(probe2));
  await page.evaluate(() => {
    const scene = window.__scene();
    const cam = window.__cam();
    const g = new (window.__boxGeo)(0.6, 0.6, 0.6);
    const m = new (window.__basicMat)(0xff0000);
    const mesh = new (window.__mesh)(g, m);
    const d = cam.getWorldDirection(new (window.__vec3)());
    mesh.position.set(cam.position.x + d.x * 2, 1.2, cam.position.z + d.z * 2);
    scene.add(mesh);
  });
  await sleep(600);
  await page.screenshot({ path: '/downloads/hush-3d/debug-box.png' });
  // unlit the level: if the walls show now, the geometry is fine and the light is the problem
  await page.evaluate(() => {
    const THREE = window.__three;
    const level = window.__level();
    level.traverse((c) => {
      if (c.isMesh) {
        c.material = new THREE.MeshBasicMaterial({ color: 0x8888ff });
      }
    });
  });
  await sleep(600);
  await page.screenshot({ path: '/downloads/hush-3d/debug-unlit.png' });
  // put a strong point light at the camera and restore lambert-ish materials
  await page.evaluate(() => {
    const THREE = window.__three;
    const scene = window.__scene();
    const cam = window.__cam();
    const level = window.__level();
    level.traverse((c) => {
      if (c.isMesh) {
        c.material = new THREE.MeshLambertMaterial({ color: 0xcccccc });
      }
    });
    const p = new THREE.PointLight(0xffffff, 60, 25, 1);
    p.position.copy(cam.position);
    scene.add(p);
  });
  await sleep(600);
  await page.screenshot({ path: '/downloads/hush-3d/debug-point.png' });
  const ray = await page.evaluate(() => {
    const THREE = window.__three;
    const cam = window.__cam();
    const level = window.__level();
    const rc = new THREE.Raycaster();
    const out = [];
    [[0, 0], [0.3, 0], [-0.3, 0], [0, -0.3], [0, 0.3]].forEach((o) => {
      const dir = new THREE.Vector3(o[0], o[1], -1).normalize().applyEuler(cam.rotation);
      rc.set(cam.position, dir);
      const hits = rc.intersectObject(level, true);
      out.push({ dir: [dir.x.toFixed(2), dir.y.toFixed(2), dir.z.toFixed(2)], hit: hits.length ? hits[0].distance.toFixed(2) : null, type: hits.length ? hits[0].object.type : null });
    });
    const st = window.__hunt.state;
    const map = st.round.level;
    const cx = Math.floor(st.snap.self.x);
    const cy = Math.floor(st.snap.self.y);
    const rows = [];
    for (let y = cy - 2; y <= cy + 2; y += 1) {
      let row = '';
      for (let x = cx - 4; x <= cx + 4; x += 1) {
        row += map.grid[y] && map.grid[y][x] === 1 ? '#' : '.';
      }
      rows.push(row);
    }
    return { rays: out, rows, cam: [st.snap.self.x, st.snap.self.y] };
  });
  console.log('RAY', JSON.stringify(ray));
  const hit = await page.evaluate(() => {
    const THREE = window.__three;
    const cam = window.__cam();
    const scene = window.__scene();
    const rc = new THREE.Raycaster();
    const dir = new THREE.Vector3(0, 0, -1).applyEuler(cam.rotation);
    rc.set(cam.position, dir);
    const hits = rc.intersectObject(scene, true).filter((h) => h.object.isMesh).slice(0, 3);
    return hits.map((h) => ({ d: h.distance.toFixed(2), mat: h.object.material.type, color: h.object.material.color ? h.object.material.color.getHexString() : null, map: !!h.object.material.map, parent: h.object.parent ? h.object.parent.type : null }));
  });
  console.log('HIT', JSON.stringify(hit));
  await browser.close();
  server.kill('SIGKILL');
  process.exit(0);
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
