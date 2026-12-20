// End-to-end smoke test against the PRODUCTION build (dist/).
// Serves dist with `vite preview`, drives the real game in headless Chromium and fails on any page error.
// usage: npm run build && npm run e2e
// NOTE: the cloud container renders WebGL with SwiftShader (CPU). Nothing here measures GPU performance.
import { createRequire } from 'node:module';
import { preview } from 'vite';
const { chromium } = createRequire(import.meta.url)('playwright');

// E2E_PORT lets several checkouts run their e2e at the same time
const port = +(process.env.E2E_PORT ?? 4174);
const server = await preview({ preview: { port, strictPort: true }, logLevel: 'silent' });
const base = `http://localhost:${port}/`;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errors = [];
let failed = 0;
const check = (ok, msg) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`); if (!ok) failed++; };

async function open(query, viewport = { width: 960, height: 540 }) {
  const page = await browser.newPage({ viewport });
  page.on('pageerror', (e) => errors.push(`${query}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${query}: ${m.text().slice(0, 300)}`); });
  await page.goto(base + '?manual=1&q=low&' + query, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 120000 });
  return page;
}
const state = (p) => p.evaluate(() => window.__state());
const step = (p, n) => p.evaluate((k) => window.__step(k, 1 / 60), n);

try {
  // 1. Title screen boots, defaults to Turkish, menu buttons exist.
  let p = await open('');
  check((await state(p)).state === 'menu', 'boots into the title menu');
  check(await p.evaluate(() => document.documentElement.lang === 'tr' || document.body.innerText.includes('OYNA')), 'default language is Turkish');
  const buttons = await p.locator('#ui button').count();
  check(buttons >= 4, `title has menu buttons (${buttons})`);
  await p.close();

  // 2. A bot plays a seeded run: time advances, enemies spawn, kills happen, level goes up, no NaN.
  p = await open('autoplay=expert&seed=e2e');
  await step(p, 60 * 40);
  let s = await state(p);
  check(s.time > 30, `run time advances (${s.time.toFixed(1)}s)`);
  check(s.enemies > 0 && s.kills > 0, `enemies spawn and die (${s.enemies} alive, ${s.kills} kills)`);
  check(s.level >= 2, `player levels up (lv ${s.level})`);
  check(Number.isFinite(s.hp), 'player hp is finite');
  await p.close();

  // 3. Manual run: level-up overlay appears and keyboard choice resumes play.
  p = await open('play=1&seed=e2e2');
  for (let i = 0; i < 120 && (await state(p)).state !== 'levelup'; i++) await step(p, 60);
  s = await state(p);
  if (s.state === 'levelup') {
    check((await p.locator('.lu-card').count()) >= 3, 'level-up shows at least 3 choices');
    await p.keyboard.press('1');
    await step(p, 30);
    check((await state(p)).state !== 'levelup', 'choosing with key 1 closes the level-up');
  } else check(s.state === 'results', `manual run reached level-up or ended (${s.state})`);
  await p.close();

  // 4. Pause with Escape.
  p = await open('play=1&seed=e2e3');
  await step(p, 30);
  await p.keyboard.press('Escape');
  await step(p, 2);
  check((await state(p)).state === 'paused', 'Escape pauses the run');
  await p.close();

  // 5. Phone portrait layout boots without errors.
  p = await open('', { width: 390, height: 844 });
  check((await state(p)).state === 'menu', 'boots on a phone-sized viewport');
  await p.close();

  // 6. A corrupt save does not brick the game.
  p = await browser.newPage();
  p.on('pageerror', (e) => errors.push(`corrupt-save: ${e.message}`));
  await p.addInitScript(() => localStorage.setItem('amberling.save', '{not json'));
  await p.goto(base + '?manual=1&q=low', { waitUntil: 'load' });
  await p.waitForFunction(() => window.__ready === true, null, { timeout: 120000 });
  check((await state(p)).state === 'menu', 'corrupt save is recovered');
  check(await p.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith('amberling.save.corrupt.'))), 'corrupt save is backed up');
  await p.close();
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
}
check(errors.length === 0, `no page errors${errors.length ? ':\n  ' + errors.join('\n  ') : ''}`);
console.log(failed ? `\n${failed} check(s) failed` : '\nall e2e checks passed');
process.exit(failed ? 1 : 0);
