'use strict';
const { spawn } = require('child_process');
const path = require('path');
const { chromium } = require('/tmp/shots/node_modules/playwright-core');
const PORT = 4333, BASE = 'http://localhost:' + PORT, OUT = '/downloads/hush-3d';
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
  await sleep(6000);
  await p.evaluate(() => {
    window.__tp = (x, y) => { window.__tpPos = { x, y }; };
    const loop = () => {
      const st = window.__hunt.state;
      if (window.__tpPos && st && st.snap && st.snap.self) { st.snap.self.x = window.__tpPos.x; st.snap.self.y = window.__tpPos.y; }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  });
  const rooms = await p.evaluate(() => (window.__hunt.state.round.level.rooms || []).filter((r) => r.w >= 3 && r.h >= 3));
  const order = ['living', 'bedroom', 'kitchen', 'bathroom', 'bedroom', 'living'];
  const picks = [];
  rooms.forEach((r, i) => { const kind = (r.w * r.h) < 18 ? 'bathroom' : order[i % order.length]; if (kind === 'living' || kind === 'bedroom') picks.push({ kind, r }); });
  const spawns = [await p.evaluate(() => window.__hunt.state.round.level.hunterSpawn), await p.evaluate(() => window.__hunt.state.round.level.hiderSpawn)].filter(Boolean);
  const far = picks.map((it) => {
    const cx = it.r.x + it.r.w / 2, cy = it.r.y + it.r.h / 2;
    const d = Math.min(...spawns.map((s) => Math.hypot(s.x - cx, s.y - cy)));
    return Object.assign({}, it, { d, cx, cy });
  }).sort((a, b) => b.d - a.d);
  const chosen = [far[0], far.find((x) => x.kind !== far[0].kind)].filter(Boolean);
  console.log('chosen', chosen.map((c) => c.kind + '@' + c.cx.toFixed(1) + ',' + c.cy.toFixed(1) + ' d=' + c.d.toFixed(1)).join(' | '));
  let n = 40;
  for (const item of chosen) {
    const cx = item.cx, cy = item.cy;
    await p.evaluate(([x, y]) => window.__tp(x, y), [cx, cy]);
    await sleep(1500);
    for (let k = 0; k < 4; k += 1) {
      const yaw = k * Math.PI / 2;
      await p.evaluate((a) => { if (window.HushScene) window.HushScene.setYaw(a); }, yaw);
      await sleep(600);
      await p.screenshot({ path: path.join(OUT, `${n}-${item.kind}-${k}.png`) });
    }
    n += 1;
  }
  console.log('rooms', JSON.stringify(rooms.length), 'kinds', picks.map((x) => x.kind).join(','));
  await browser.close(); server.kill('SIGKILL'); process.exit(0);
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
