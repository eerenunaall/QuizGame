import { simulate } from '../src/sim/headless.ts';
const prof = (process.argv[2] ?? 'expert') as any;
const seed = process.argv[3] ?? 's1';
const t0 = performance.now();
const r = simulate(prof, seed, { maxTime: Number(process.argv[4] ?? 900) });
const ms = performance.now() - t0;
console.log(JSON.stringify({ ...r, levelTimes: r.levelTimes.slice(0, 8).map((x) => +x.toFixed(0)), damageBy: Object.fromEntries(Object.entries(r.damageBy).map(([k, v]) => [k, Math.round(v as number)])) }, null, 0));
console.log(`wall ${ms.toFixed(0)}ms for ${r.time.toFixed(0)}s game time`);
