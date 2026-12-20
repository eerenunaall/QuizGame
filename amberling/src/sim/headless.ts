import { World } from './world.ts';
import { Bot, type BotProfile, type SimResult } from './bot.ts';
import type { RunConfig } from './types.ts';
import { RUN } from '../data/balance.ts';
import { hashString } from '../core/rng.ts';

/** Run one complete headless game with a bot. Deterministic for a given seed/profile. */
export function simulate(profile: BotProfile, seed: string, opts: Partial<RunConfig> & { maxTime?: number } = {}): SimResult {
  const cfg: RunConfig = {
    seed, character: opts.character ?? 'pip', biome: opts.biome ?? 'mossgrave', mode: opts.mode ?? 'normal',
    meta: opts.meta ?? {}, attune: opts.attune ?? {}, unlockedAbilities: opts.unlockedAbilities ?? ['well', 'mimic', 'volatile'],
    mobile: opts.mobile, startTime: opts.startTime,
  };
  const w = new World(cfg);
  const bot = new Bot(profile, hashString(seed + profile));
  const dt = 1 / RUN.tickRate;
  const maxTime = opts.maxTime ?? 1000;
  let nan = false;
  let guard = 0;
  while (!w.over && w.time < maxTime && guard++ < maxTime * RUN.tickRate * 1.5) {
    bot.act(w, dt);
    w.step(dt);
    w.fx.clear();
    if (w.choices || w.chestRewards) w.autoResolve((c) => bot.pick(w, c));
    if ((guard & 255) === 0) {
      const p = w.player;
      if (!Number.isFinite(p.x) || !Number.isFinite(p.hp) || !Number.isFinite(p.mass)) nan = true;
      for (let i = 0; i < w.enemies.count; i++) if (!Number.isFinite(w.enemies.x[i]) || !Number.isFinite(w.enemies.hp[i])) { nan = true; break; }
    }
  }
  return {
    profile, seed, character: cfg.character, won: w.won, time: w.time, level: w.player.level, kills: w.run.kills,
    damageTaken: w.run.damageTaken, deathCause: w.run.deathCause, evolvedAt: w.run.evolvedAt, damageBy: w.run.damageBy,
    peakEnemies: w.run.peakEnemies, peakProjectiles: w.run.peakProjectiles, levelTimes: w.run.levelTimes, bossesKilled: w.run.bossesKilled,
    maxMass: w.run.maxMass, abilities: w.abilities.map((a) => a.def.id), synergies: [...w.synergies], splits: w.run.splits, recalls: w.run.recalls,
    nanFound: nan, procsDropped: w.run.procsDropped,
  };
}
