// Deterministic frame capture of showcase/game scenes → PNG frames (+ optional GIF via ffmpeg).
// usage: node scripts/capture.mjs <url-path-with-query> <outName> <frames> <stepsPerFrame> <w> <h>
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
const [, , path = 'showcase.html?scene=walk', name = 'walk', frames = '1', steps = '2', w = '960', h = '540'] = process.argv;
const base = process.env.BASE ?? 'http://localhost:5173/';
const out = `qa-out/${name}`;
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1 });
const seen = new Set();
page.on('console', (m) => { if (m.type() !== 'error' && m.type() !== 'warning') return; const k = m.text().slice(0, 400); if (seen.has(k)) return; seen.add(k); console.log('[page]', m.type(), k); });
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
const sep = path.includes('?') ? '&' : '?';
await page.goto(base + path + sep + 'manual=1', { waitUntil: 'load' });
await page.waitForFunction(() => window.__ready === true, null, { timeout: 120000 });
const t0 = Date.now();
for (let i = 0; i < +frames; i++) {
  await page.evaluate(([n]) => window.__step(n, 1 / 60), [+steps]);
  if (process.env.WAIT) await page.waitForTimeout(+process.env.WAIT);
  await page.screenshot({ timeout: 180000, path: `${out}/f${String(i).padStart(4, '0')}.png` });
}
console.log(`captured ${frames} frames in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
await browser.close();
if (+frames > 1 && process.env.MP4) {
  // smooth deliverable: H.264 at the real sampling rate (no 128-colour GIF dithering)
  const fps = Math.max(1, Math.round(60 / +steps));
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(fps), '-i', `${out}/f%04d.png`,
    '-c:v', 'libx264', '-preset', 'slow', '-crf', process.env.CRF ?? '18', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', `qa-out/${name}.mp4`]);
  console.log(`mp4: qa-out/${name}.mp4 ${(fs.statSync(`qa-out/${name}.mp4`).size / 1024).toFixed(0)} KB @ ${fps}fps`);
} else if (+frames > 1) {
  const fps = Math.max(1, Math.round(60 / +steps));
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(fps), '-i', `${out}/f%04d.png`,
    '-vf', `scale=${process.env.GIFW ?? 560}:-1:flags=lanczos,split[s0][s1];[s0]palettegen=max_colors=128:stats_mode=diff[p];[s1][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle`,
    `qa-out/${name}.gif`]);
  console.log(`gif: qa-out/${name}.gif ${(fs.statSync(`qa-out/${name}.gif`).size / 1024).toFixed(0)} KB`);
}
