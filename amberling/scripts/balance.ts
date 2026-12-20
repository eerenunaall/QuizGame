/**
 * Balance laboratory: batches of seeded headless runs across bot profiles, in parallel worker threads.
 * usage: node --experimental-strip-types scripts/balance.ts <runsPerProfile> [profiles,comma] [character] [label]
 */
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import fs from 'node:fs';
import os from 'node:os';
import { simulate } from '../src/sim/headless.ts';
import { BOT_PROFILES, type SimResult, type BotProfile } from '../src/sim/bot.ts';
import { BALANCE_VERSION } from '../src/data/balance.ts';

if (!isMainThread) {
  const { jobs } = workerData as { jobs: { profile: BotProfile; seed: string; character: string }[] };
  const out: SimResult[] = [];
  for (const j of jobs) out.push(simulate(j.profile, j.seed, { character: j.character, maxTime: 1000 }));
  parentPort!.postMessage(out);
} else {
  const n = Number(process.argv[2] ?? 10);
  const profiles = (process.argv[3] && process.argv[3] !== 'all' ? process.argv[3].split(',') : BOT_PROFILES) as BotProfile[];
  const character = process.argv[4] ?? 'pip';
  const label = process.argv[5] ?? '';
  const jobs: { profile: BotProfile; seed: string; character: string }[] = [];
  for (const p of profiles) for (let i = 0; i < n; i++) jobs.push({ profile: p, seed: `bal-${i}`, character });
  const W = Math.max(1, Math.min(os.cpus().length, 4));
  const t0 = Date.now();
  const chunks: typeof jobs[] = Array.from({ length: W }, () => []);
  jobs.forEach((j, i) => chunks[i % W].push(j));
  const results = (await Promise.all(chunks.map((c) => new Promise<SimResult[]>((res, rej) => {
    const w = new Worker(new URL(import.meta.url), { workerData: { jobs: c }, execArgv: ['--experimental-strip-types', '--no-warnings'] });
    w.on('message', res); w.on('error', rej);
  })))).flat();
  const secs = (Date.now() - t0) / 1000;
  const med = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0; };
  const fmt = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
  const lines: string[] = [];
  lines.push(`### Balance run ${BALANCE_VERSION}${label ? ' — ' + label : ''} (${results.length} simulations, ${character}, ${secs.toFixed(0)}s wall)`);
  lines.push('');
  lines.push('| profile | runs | win% | median survival | median level | kills/min | boss kills (G/D/F) | top death causes | NaN |');
  lines.push('|---|---|---|---|---|---|---|---|---|');
  for (const p of profiles) {
    const r = results.filter((x) => x.profile === p);
    if (!r.length) continue;
    const wins = r.filter((x) => x.won).length;
    const causes: Record<string, number> = {};
    r.filter((x) => !x.won && x.deathCause).forEach((x) => (causes[x.deathCause] = (causes[x.deathCause] ?? 0) + 1));
    const top = Object.entries(causes).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${k} ${v}`).join(', ');
    const bk = (id: string) => r.filter((x) => x.bossesKilled.includes(id)).length;
    lines.push(`| ${p} | ${r.length} | ${((wins / r.length) * 100).toFixed(0)}% | ${fmt(med(r.map((x) => x.time)))} | ${med(r.map((x) => x.level))} | ${med(r.map((x) => x.kills / Math.max(1, x.time / 60))).toFixed(0)} | ${bk('gardener')}/${bk('devourer')}/${bk('firstdrop')} | ${top || '—'} | ${r.filter((x) => x.nanFound).length} |`);
  }
  // ability contribution (share of total damage) among skilled profiles
  const skilled = results.filter((x) => ['expert', 'optimizer', 'kiter', 'collector'].includes(x.profile));
  const dmg: Record<string, number> = {}, picked: Record<string, number> = {};
  for (const r of skilled) {
    for (const [k, v] of Object.entries(r.damageBy)) dmg[k] = (dmg[k] ?? 0) + v;
    for (const a of r.abilities) picked[a] = (picked[a] ?? 0) + 1;
  }
  const total = Object.values(dmg).reduce((a, b) => a + b, 0) || 1;
  lines.push('');
  lines.push('Damage share (skilled profiles): ' + Object.entries(dmg).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${((v / total) * 100).toFixed(1)}%`).join(' · '));
  lines.push('');
  lines.push('Ability pick counts: ' + Object.entries(picked).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(' · '));
  const evo: Record<string, number[]> = {};
  for (const r of skilled) for (const [k, t] of Object.entries(r.evolvedAt)) (evo[k] ??= []).push(t);
  lines.push('');
  lines.push('Evolutions (count, median time): ' + (Object.entries(evo).map(([k, v]) => `${k} ${v.length}× @${fmt(med(v))}`).join(' · ') || 'none'));
  const lt = skilled.map((r) => r.levelTimes);
  const lvlAt = (t: number) => med(lt.map((x) => x.filter((y) => y <= t).length + 1));
  lines.push('');
  lines.push(`Median level at 1:00 ${lvlAt(60)} · 3:00 ${lvlAt(180)} · 5:00 ${lvlAt(300)} · 9:00 ${lvlAt(540)} · 13:30 ${lvlAt(810)}`);
  lines.push(`Peak enemies (median/max): ${med(results.map((r) => r.peakEnemies))}/${Math.max(...results.map((r) => r.peakEnemies))} · peak projectiles max ${Math.max(...results.map((r) => r.peakProjectiles))} · procs dropped total ${results.reduce((a, r) => a + r.procsDropped, 0)}`);
  lines.push(`Synergies seen: ${[...new Set(results.flatMap((r) => r.synergies))].join(', ') || 'none'}`);
  const md = lines.join('\n');
  console.log(md);
  fs.mkdirSync('qa-out', { recursive: true });
  fs.appendFileSync('qa-out/balance-log.md', md + '\n\n');
  fs.writeFileSync(`qa-out/balance-${BALANCE_VERSION}-${character}.json`, JSON.stringify(results));
}
