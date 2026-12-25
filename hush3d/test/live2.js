'use strict';
const path = require('path');
const { chromium } = require('/tmp/shots/node_modules/playwright-core');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' });
  const p = await ctx.newPage();
  const t0 = Date.now();
  p.on('pageerror', (e) => console.log('ERR', e.message.slice(0, 200)));
  await p.goto('https://hush3d.onrender.com/?v=6', { waitUntil: 'domcontentloaded', timeout: 90000 });
  await p.waitForSelector('#name-create', { timeout: 90000 });
  await p.fill('#name-create', 'Joey');
  await p.click('[data-action="solo"]');
  let state = null;
  for (let i = 0; i < 60; i += 1) {
    state = await p.evaluate(() => {
      const h = window.__house && window.__house();
      const scene = window.__scene ? window.__scene() : null;
      let sk = 0;
      if (scene) scene.traverse((o) => { if (o.isSkinnedMesh) sk += 1; });
      const g = h && h.group.children[h.group.children.length - 1];
      return { doors: h ? h.doors.length : 0, furn: g && g.children ? g.children.length : 0, sk: sk };
    });
    if (state && state.furn > 4 && state.sk > 0) break;
    await sleep(1000);
  }
  console.log('live', JSON.stringify(state), 'after', ((Date.now() - t0) / 1000).toFixed(1) + 's');
  const near = await p.evaluate(() => {
    const st = window.__hunt.state;
    const lvl = st.round.level;
    const self = st.snap.self;
    let best = null;
    lvl.doors.forEach((d) => {
      const dist = Math.hypot(d.x + 0.5 - self.x, d.y + 0.5 - self.y);
      if (!best || dist < best.dist) best = { id: d.id, dist: Number(dist.toFixed(2)) };
    });
    return best;
  });
  console.log('nearest door', JSON.stringify(near));
  await p.screenshot({ path: '/downloads/hush-3d/150-live-furnished.png' });
  await browser.close();
  process.exit(0);
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
