'use strict';
const { spawn } = require('child_process');
const path = require('path');
const { chromium } = require('/tmp/shots/node_modules/playwright-core');
const PORT = 4342, BASE = 'http://localhost:' + PORT;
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
  const out = await p.evaluate(() => {
    const st = window.__hunt.state;
    const lvl = st.round.level;
    const grid = lvl.grid;
    const cam = window.__cam();
    const rows = [];
    // how big is the biggest open area the camera can see in each direction
    for (let k = 0; k < 4; k += 1) {
      const dx = Math.round(Math.sin(k * Math.PI / 2));
      const dy = -Math.round(Math.cos(k * Math.PI / 2));
      let d = 0;
      for (let i = 1; i < 20; i += 1) {
        const x = Math.floor(cam.position.x) + dx * i;
        const y = Math.floor(cam.position.z) + dy * i;
        if (!grid[y] || grid[y][x] !== 0) break;
        d = i;
      }
      rows.push({ k: k, dx: dx, dy: dy, open: d });
    }
    return {
      cam: [Number(cam.position.x.toFixed(2)), Number(cam.position.y.toFixed(2)), Number(cam.position.z.toFixed(2))],
      self: st.snap.self,
      cell: [Math.floor(cam.position.x), Math.floor(cam.position.z)],
      walls: rows,
      rooms: lvl.rooms,
      grid0: grid.length,
      gridW: grid[0] ? grid[0].length : 0
    };
  });
  console.log(JSON.stringify(out));
  await browser.close(); server.kill('SIGKILL'); process.exit(0);
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
