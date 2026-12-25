'use strict';
const { spawn } = require('child_process');
const path = require('path');
const { chromium } = require('/tmp/shots/node_modules/playwright-core');
const PORT = 4335, BASE = 'http://localhost:' + PORT, OUT = '/downloads/hush-3d';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const server = spawn('node', ['server.js'], { cwd: path.join(__dirname, '..'), env: Object.assign({}, process.env, { PORT: String(PORT), HUSH_ROUND_SECONDS: '300' }), stdio: ['ignore', 'pipe', 'pipe'] });
  for (let i = 0; i < 80; i += 1) { try { const r = await fetch(BASE + '/healthz'); if (r.ok) break; } catch (e) {} await sleep(200); }
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => console.log('ERR', e.message.slice(0, 200)));
  await p.goto(BASE, { waitUntil: 'domcontentloaded' });
  await p.waitForSelector('#name-create', { timeout: 20000 });
  await p.fill('#name-create', 'Joey');
  await p.click('[data-action="solo"]');
  // wait for the rigged DAE character to finish loading and replace the box figures
  let rig = null;
  for (let i = 0; i < 60; i += 1) {
    rig = await p.evaluate(() => {
      const scene = window.__scene ? window.__scene() : null;
      if (!scene) return null;
      let sk = 0, head = null;
      scene.traverse((o) => { if (o.isSkinnedMesh) sk += 1; });
      return sk > 0 ? { sk } : null;
    });
    if (rig) break;
    await sleep(1000);
  }
  console.log('rigged', JSON.stringify(rig));
  await sleep(1500);
  await p.evaluate(() => {
    window.__tp = (x, y) => { window.__tpPos = { x, y }; };
    const loop = () => {
      const st = window.__hunt.state;
      if (window.__tpPos && st && st.snap && st.snap.self) { st.snap.self.x = window.__tpPos.x; st.snap.self.y = window.__tpPos.y; }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  });
  const info = await p.evaluate(() => {
    const lvl = window.__hunt.state.round.level;
    const rooms = (lvl.rooms || []).filter((r) => r.w >= 3 && r.h >= 3);
    const spawns = [lvl.hunterSpawn, lvl.hiderSpawn].filter(Boolean);
    const order = ['living', 'bedroom', 'kitchen', 'bathroom', 'bedroom', 'living'];
    return rooms.map((r, i) => ({ r, kind: (r.w * r.h) < 18 ? 'bathroom' : order[i % order.length] }))
      .filter((x) => x.kind === 'bedroom' || x.kind === 'living')
      .map((x) => ({ kind: x.kind, r: x.r, d: Math.min(...spawns.map((s) => Math.hypot(s.x - (x.r.x + x.r.w / 2), s.y - (x.r.y + x.r.h / 2)))) }))
      .sort((a, b) => b.d - a.d);
  });
  const bed = info.find((x) => x.kind === 'bedroom');
  const r = bed.r;
  // stand in the far corner of the room, look at where the bed is built
  const camX = r.x + r.w - 1.1, camY = r.y + r.h - 1.1;
  const targetX = r.x + 1.95, targetY = r.y + 2.2;
  await p.evaluate(([x, y]) => window.__tp(x, y), [camX, camY]);
  await sleep(1600);
  const yaw = Math.atan2(-(targetX - camX), -(targetY - camY));
  await p.evaluate((a) => { if (window.HushScene) window.HushScene.setYaw(a); }, yaw);
  await sleep(700);
  await p.screenshot({ path: path.join(OUT, '81-room-no-character.png') });
  await p.evaluate(() => {
    const cam = window.__cam();
    const d = cam.getWorldDirection(new (window.__vec3)());
    const st = window.__hunt.state.snap;
    window.__forceOpponent = { x: st.self.x + d.x * 2.4 + d.z * 0.6, z: st.self.y + d.z * 2.4 - d.x * 0.6, id: 'hoodie' };
  });
  await sleep(400);
  await p.evaluate(() => {
    const cam = window.__cam();
    const d = cam.getWorldDirection(new (window.__vec3)());
    const st = window.__hunt.state.snap;
    window.__forceOpponent = { x: st.self.x + d.x * 2.4, z: st.self.y + d.z * 2.4, id: 'hoodie' };
  });
  await sleep(1200);
  await p.screenshot({ path: path.join(OUT, '81-room-no-character.png') });
  console.log('bed room', JSON.stringify(r), 'cam', camX.toFixed(1), camY.toFixed(1));
  await browser.close(); server.kill('SIGKILL'); process.exit(0);
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
