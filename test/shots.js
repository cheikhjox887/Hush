'use strict';
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const { chromium } = require('/tmp/shots/node_modules/playwright-core');

const PROJECT = path.join(__dirname, '..');
const PORT = Number(process.env.PORT) || 4322;
const BASE = 'http://localhost:' + PORT;
const OUT = process.env.OUT || '/downloads/hush-v2';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const server = spawn('node', ['server.js'], {
    cwd: PROJECT,
    env: Object.assign({}, process.env, { PORT: String(PORT), HUSH_ROUND_SECONDS: '180' }),
    stdio: ['ignore', 'pipe', 'pipe']
  });
  server.stdout.on('data', (d) => process.stdout.write('[s] ' + d));
  server.stderr.on('data', (d) => process.stdout.write('[s!] ' + d));
  for (let i = 0; i < 80; i += 1) {
    try { const r = await fetch(BASE + '/healthz'); if (r.ok) break; } catch (e) {}
    await sleep(200);
  }
  const browser = await chromium.launch({
    executablePath: '/usr/bin/google-chrome',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required']
  });

  async function phone(w, h) {
    const ctx = await browser.newContext({
      viewport: { width: w || 390, height: h || 844 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
      userAgent: IPHONE,
      permissions: ['microphone']
    });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
    page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', m.text().slice(0, 200)); });
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#name-create', { timeout: 20000 });
    return page;
  }

  const A = await phone();
  const B = await phone();
  await A.fill('#name-create', 'Joey');
  await A.click('[data-action="create"]');
  await A.waitForSelector('.code-row', { timeout: 10000 });
  const code = await A.evaluate(() => window.__hunt.state.snap.code);
  await sleep(600);
  await A.screenshot({ path: path.join(OUT, '01-lobby.png') });
  await B.fill('#join-code', code);
  await B.fill('#name-join', 'Maya');
  await B.click('button[type="submit"]');
  await sleep(1200);
  await A.waitForSelector('[data-action="start"]:not([disabled])', { timeout: 10000 });
  await A.click('[data-action="start"]');
  await sleep(1500);
  await A.screenshot({ path: path.join(OUT, '02-countdown.png') });
  await sleep(4200);
  await A.screenshot({ path: path.join(OUT, '03-hunter.png') });
  await B.screenshot({ path: path.join(OUT, '04-hider.png') });

  await B.evaluate(() => {
    const st = window.__hunt.state;
    const s = st.snap;
    const map = st.round.level;
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (const d of dirs) {
      const nx = Math.floor(s.self.x) + d[0];
      const ny = Math.floor(s.self.y) + d[1];
      if (map.grid[ny] && map.grid[ny][nx] === 0) {
        st.input = { x: d[0], y: d[1] };
        break;
      }
    }
  });
  await sleep(1400);
  await B.evaluate(() => { window.__hunt.state.input = { x: 0, y: 0 }; });
  await sleep(500);
  await B.screenshot({ path: path.join(OUT, '05-hider-walked.png') });

  // walk the hider up to the nearest hiding spot so the furniture is in frame
  for (let i = 0; i < 26; i += 1) {
    const done = await B.evaluate(() => {
      const st = window.__hunt.state;
      const s = st.snap;
      const map = st.round.level;
      const spots = map.spots.slice().sort((a, b) => Math.hypot(a.x - s.self.x, a.y - s.self.y) - Math.hypot(b.x - s.self.x, b.y - s.self.y));
      const target = spots[0];
      const d = Math.hypot(target.x + 0.5 - s.self.x, target.y + 0.5 - s.self.y);
      if (d < 1.5) { st.input = { x: 0, y: 0 }; return true; }
      st.input = { x: target.x + 0.5 - s.self.x, y: target.y + 0.5 - s.self.y };
      return false;
    });
    if (done) break;
    await sleep(260);
  }
  await sleep(600);
  await B.screenshot({ path: path.join(OUT, '06-spot.png') });
  await A.screenshot({ path: path.join(OUT, '07-hunter-late.png') });

  await browser.close();
  server.kill('SIGKILL');
  console.log('shots done');
  process.exit(0);
})().catch((err) => {
  console.error('FAILED', err);
  process.exit(1);
});
