// Red Team perf probe: renders the real game at several quality presets and reports what a frame costs in draw
// calls, triangles and shader programs (renderer.info), plus the CPU time of a simulated+rendered frame.
// The container renders WebGL with SwiftShader on the CPU, so the ms column is NOT a GPU number; it is only useful
// to compare builds against each other on this machine.
// usage: BASE=http://localhost:5173/ node scripts/perf.mjs [seconds=60] [presets=low,medium,high,ultra]
import { createRequire } from 'node:module';
import fs from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const base = process.env.BASE ?? 'http://localhost:5173/';
const secs = +(process.argv[2] ?? 60);
const presets = (process.argv[3] ?? 'low,medium,high,ultra').split(',');
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const rows = [];
for (const q of presets) {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(`${base}?manual=1&q=${q}&autoplay=expert&seed=perf&lang=tr`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 120000 });
  // simulate without drawing to reach a busy moment, then measure a few drawn frames
  await page.evaluate((n) => { for (let i = 0; i < n; i++) window.__step(1, 1 / 60); }, secs * 60);
  const samples = [];
  for (let k = 0; k < 5; k++) {
    const t0 = Date.now();
    samples.push(await page.evaluate(() => window.__perf()));
    samples[samples.length - 1].ms = Date.now() - t0;
  }
  const med = (key) => samples.map((s) => s[key]).sort((a, b) => a - b)[2];
  rows.push({ q, calls: med('calls'), tris: med('triangles'), programs: med('programs'), geos: med('geometries'), tex: med('textures'), enemies: med('enemies'), ms: med('ms'), errs: errs.length });
  await page.close();
}
await browser.close();
let md = `| preset | draw calls | triangles | programs | geometries | textures | enemies | CPU ms/frame (SwiftShader, relative only) | page errors |\n|---|---|---|---|---|---|---|---|---|\n`;
for (const r of rows) md += `| ${r.q} | ${r.calls} | ${r.tris} | ${r.programs} | ${r.geos} | ${r.tex} | ${r.enemies} | ${r.ms} | ${r.errs} |\n`;
fs.mkdirSync('qa-out', { recursive: true });
fs.writeFileSync('qa-out/perf.md', md);
console.log(md);
