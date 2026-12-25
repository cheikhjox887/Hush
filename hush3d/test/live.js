'use strict';
const { spawn } = require('child_process');
const path = require('path');
const { chromium } = require('/tmp/shots/node_modules/playwright-core');
const PORT = 4334, BASE = 'http://localhost:' + PORT, OUT = '/downloads/hush-3d';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' });
  const p = await ctx.newPage();
  const t0 = Date.now();
  p.on('pageerror', (e) => console.log('ERR', e.message.slice(0, 200)));
  await p.goto('https://hush3d.onrender.com/?v=5', { waitUntil: 'domcontentloaded', timeout: 90000 });
  await p.waitForSelector('#name-create', { timeout: 90000 });
  await p.fill('#name-create', 'Joey');
  await p.click('[data-action="solo"]');
  let rig = null;
  for (let i = 0; i < 60; i += 1) {
    rig = await p.evaluate(() => {
      const scene = window.__scene ? window.__scene() : null;
      if (!scene) return null;
      let sk = 0;
      scene.traverse((o) => { if (o.isSkinnedMesh) sk += 1; });
      return sk > 0 ? { sk } : null;
    });
    if (rig) break;
    await sleep(1000);
  }
  console.log('live rigged', JSON.stringify(rig), 'after', ((Date.now() - t0) / 1000).toFixed(1) + 's');
  await sleep(1500);
  await p.screenshot({ path: '/downloads/hush-3d/90-live-boot.png' });
  await browser.close();
  process.exit(0);
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
