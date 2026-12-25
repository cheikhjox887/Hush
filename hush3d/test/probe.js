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
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => console.log('ERR', e.message.slice(0, 200)));
  await p.goto(BASE, { waitUntil: 'domcontentloaded' });
  await p.waitForSelector('#name-create', { timeout: 20000 });
  await p.fill('#name-create', 'Joey');
  await p.click('[data-action="solo"]');
  await sleep(8000);
  const out = await p.evaluate(() => {
    const THREE = window.__three;
    const scene = window.__scene();
    const res = [];
    scene.children.forEach((c) => {
      let sk = 0;
      c.traverse((o) => { if (o.isSkinnedMesh) sk += 1; });
      if (!sk) return;
      const box = new THREE.Box3().setFromObject(c);
      res.push({ sk, visible: c.visible, scale: c.scale.x, pos: [Number(c.position.x.toFixed(2)), Number(c.position.y.toFixed(2)), Number(c.position.z.toFixed(2))], h: Number((box.max.y - box.min.y).toFixed(3)), minY: Number(box.min.y.toFixed(2)) });
    });
    return { res, snapOpp: window.__hunt.state.snap.opponent, oppVisible: window.__hunt.state.snap.opponentVisible, char: window.__hunt.state.snap.opponentCharacter };
  });
  console.log(JSON.stringify(out, null, 1));
  await browser.close(); server.kill('SIGKILL'); process.exit(0);
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
