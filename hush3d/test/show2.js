'use strict';
const { spawn } = require('child_process');
const path = require('path');
const { chromium } = require('/tmp/shots/node_modules/playwright-core');
const PORT = 4346, BASE = 'http://localhost:' + PORT, OUT = '/downloads/hush-3d';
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
  await sleep(5000);
  for (let i = 0; i < 40; i += 1) {
    const n = await p.evaluate(() => { const h = window.__house && window.__house(); if (!h) return 0; const g = h.group.children[h.group.children.length - 1]; return g && g.children ? g.children.length : 0; });
    if (n > 4) break;
    await sleep(500);
  }
  const rooms = await p.evaluate(() => window.__hunt.state.round.level.rooms.map((r) => ({ x: r.x, y: r.y, w: r.w, h: r.h, a: r.w * r.h })));
  const order = ['living', 'bedroom', 'kitchen', 'bathroom'];
  const picks = [];
  rooms.forEach((r, i) => {
    const kind = (r.w * r.h) < 18 ? 'bathroom' : order[i % 4];
    picks.push({ r: r, kind: kind });
  });
  const chosen = [];
  ['living', 'bedroom', 'kitchen', 'bathroom'].forEach((k) => {
    const hit = picks.filter((x) => x.kind === k).sort((a, b) => b.r.a - a.r.a)[0];
    if (hit) chosen.push(hit);
  });
  console.log('chosen', JSON.stringify(chosen.map((c) => ({ k: c.kind, r: c.r }))));
  const c = chosen[0];
  const r = c.r;
  const cx = r.x + r.w / 2;
  const camZ = r.y + Math.min(r.h - 0.7, 3.1);
  await p.evaluate(([x, z]) => { window.__forcePos = { x: x, y: z }; }, [cx, camZ]);
  await sleep(300);
  await p.evaluate((a) => { if (window.HushScene) window.HushScene.setYaw(a); }, 0);
  await sleep(800);
  await p.evaluate(([x, z]) => { window.__forceOpponent = { x: x, z: z, id: 'hoodie' }; }, [cx + 0.15, r.y + 1.35]);
  await sleep(1500);
  await p.screenshot({ path: path.join(OUT, '140-character-furnished.png') });
  await browser.close(); server.kill('SIGKILL'); process.exit(0);
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
