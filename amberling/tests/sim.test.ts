import { describe, it, expect } from 'vitest';
import { World } from '../src/sim/world.ts';
import { simulate } from '../src/sim/headless.ts';
import type { RunConfig } from '../src/sim/types.ts';
import { RUN, xpForLevel, enemyHpMul, enemyDmgMul } from '../src/data/balance.ts';
import { ENEMY_INDEX } from '../src/data/enemies.ts';
import { Rng } from '../src/core/rng.ts';

const cfg = (o: Partial<RunConfig> = {}): RunConfig => ({
  seed: 'test', character: 'pip', biome: 'mossgrave', mode: 'normal', meta: {}, attune: {}, unlockedAbilities: ['well', 'mimic', 'volatile'], ...o,
});
const DT = 1 / RUN.tickRate;

describe('determinism', () => {
  it('same seed + profile → identical run', () => {
    const a = simulate('expert', 'det-1', { maxTime: 120 });
    const b = simulate('expert', 'det-1', { maxTime: 120 });
    expect(b.time).toBe(a.time);
    expect(b.kills).toBe(a.kills);
    expect(b.level).toBe(a.level);
    expect(b.damageTaken).toBe(a.damageTaken);
    expect(b.abilities).toEqual(a.abilities);
  });
  it('different seeds diverge', () => {
    const a = simulate('expert', 'det-a', { maxTime: 90 });
    const b = simulate('expert', 'det-b', { maxTime: 90 });
    expect(a.kills === b.kills && a.damageTaken === b.damageTaken).toBe(false);
  });
  it('rng state round-trips', () => {
    const r = new Rng(42);
    r.next(); r.next();
    const s = r.getState();
    const x = [r.next(), r.next(), r.next()];
    r.setState(s);
    expect([r.next(), r.next(), r.next()]).toEqual(x);
  });
});

describe('stability (red team)', () => {
  it('no NaN across all bot profiles', () => {
    for (const p of ['stationary', 'random', 'kiter', 'expert', 'optimizer'] as const) {
      const r = simulate(p, 'nan-' + p, { maxTime: 240 });
      expect(r.nanFound, p).toBe(false);
      expect(Number.isFinite(r.time)).toBe(true);
    }
  });

  it('late endless swarm never exceeds pool caps', () => {
    const w = new World(cfg({ mode: 'endless', startTime: 1450, seed: 'swarm' }));
    w.player.invuln = 1e9; // keep the player alive to stress the director (hp is re-derived from mass every tick)
    for (let i = 0; i < 60 * 40; i++) {
      w.input.x = Math.cos(i / 90); w.input.y = Math.sin(i / 90);
      w.step(DT); w.fx.clear();
      if (w.choices || w.chestRewards) w.autoResolve();
      expect(w.enemies.count).toBeLessThanOrEqual(w.enemies.cap);
      expect(w.proj.count).toBeLessThanOrEqual(w.proj.cap);
      expect(w.pickups.count).toBeLessThanOrEqual(w.pickups.cap);
      expect(w.zones.count).toBeLessThanOrEqual(w.zones.cap);
    }
    expect(w.enemies.count).toBeGreaterThan(100);
  });

  it('store add() at capacity returns -1 instead of overflowing', () => {
    const w = new World(cfg());
    let last = 0;
    for (let i = 0; i < w.enemies.cap + 50; i++) last = w.enemies.add(0, i, 0);
    expect(last).toBe(-1);
    expect(w.enemies.count).toBe(w.enemies.cap);
  });

  it('action spam every tick is safe and respects the split cooldown', () => {
    const w = new World(cfg({ seed: 'spam' }));
    w.player.mass = 200; w.player.coreMass = 10;
    let splits = 0;
    for (let i = 0; i < 60 * 20; i++) {
      w.input.action = true;
      const before = w.run.splits;
      w.step(DT); w.fx.clear();
      if (w.run.splits > before) splits++;
      if (w.choices || w.chestRewards) w.autoResolve();
      expect(Number.isFinite(w.player.x) && Number.isFinite(w.player.mass)).toBe(true);
    }
    expect(splits).toBeLessThan(20 * 3);
  });

  it('garbage input vectors are sanitized', () => {
    const w = new World(cfg({ seed: 'garbage' }));
    const bad = [NaN, Infinity, -Infinity, 1e30, -1e30];
    for (let i = 0; i < 300; i++) {
      w.input.x = bad[i % bad.length]; w.input.y = bad[(i + 2) % bad.length];
      w.step(DT); w.fx.clear();
      if (w.choices || w.chestRewards) w.autoResolve();
    }
    expect(Number.isFinite(w.player.x)).toBe(true);
    expect(Number.isFinite(w.player.y)).toBe(true);
  });

  it('simulation is paused while a level-up choice is open, and death during pending levels is safe', () => {
    const w = new World(cfg({ seed: 'lvl' }));
    w.gainXp(500);
    w.step(DT);
    expect(w.choices).not.toBeNull();
    const t = w.time;
    for (let i = 0; i < 30; i++) w.step(DT);
    expect(w.time).toBe(t);
    // kill the player while choices are pending, then resolve: nothing throws, run is over
    w.player.invuln = 0;
    w.hurtPlayer(1e6, w.player.x + 1, w.player.y, 'test');
    expect(w.over).toBe(true);
    w.choose(0);
    w.skip();
    expect(() => w.step(DT)).not.toThrow();
  });

  it('reroll/banish/skip respect their counters', () => {
    const w = new World(cfg({ seed: 'rb', meta: { m_banish: 1 } }));
    w.gainXp(30); w.step(DT);
    expect(w.choices).not.toBeNull();
    expect(w.reroll()).toBe(true);
    expect(w.reroll()).toBe(false);
    const idx = w.choices!.findIndex((c) => c.level === 1);
    if (idx >= 0) { expect(w.banish(idx)).toBe(true); expect(w.banish(idx)).toBe(false); }
    w.skip();
  });

  it('revival triggers exactly once', () => {
    const w = new World(cfg({ seed: 'rev', meta: { m_revive: 1 } }));
    expect(w.player.revives).toBe(1);
    w.player.invuln = 0; w.hurtPlayer(1e6, 0, 1, 'x');
    expect(w.player.alive).toBe(true);
    expect(w.player.revives).toBe(0);
    w.player.invuln = 0; w.hurtPlayer(1e6, 0, 1, 'x');
    expect(w.player.alive).toBe(false);
  });

  it('proc budget bounds chain reactions in a packed crowd', () => {
    const w = new World(cfg({ seed: 'procs' }));
    for (const id of ['volatile', 'static', 'pulse', 'spines']) w.addAbility(id);
    for (const m of ['echo', 'supernova', 'fever', 'frost', 'toxin']) w.addMutation(m);
    for (let i = 0; i < 600; i++) { const a = i * 0.37, r = 1 + (i % 30) * 0.3; w.spawnEnemy(ENEMY_INDEX.mite, Math.cos(a) * r, Math.sin(a) * r); }
    w.player.invuln = 1e9;
    for (let i = 0; i < 600; i++) { w.step(DT); w.fx.clear(); if (w.choices || w.chestRewards) w.autoResolve(); }
    expect(w.procBudget).toBeGreaterThanOrEqual(0);
    expect(Number.isFinite(w.run.kills)).toBe(true);
  });

  it('every boss can be spawned, damaged and killed without errors', () => {
    for (const t of RUN.bossTimes) {
      const w = new World(cfg({ seed: 'boss' + t, startTime: t - 1 }));
      w.player.invuln = 1e9;
      for (let i = 0; i < 60 * 4; i++) { w.step(DT); w.fx.clear(); if (w.choices || w.chestRewards) w.autoResolve(); }
      expect(w.bosses.length).toBeGreaterThan(0);
      const b = w.bosses[0];
      for (let i = 0; i < 60 * 30 && b.alive; i++) {
        if (b.introT <= 0 && b.dying <= 0) b.hitCircle(w, b.x, b.y, 50, b.maxHp / 300, 255);
        w.step(DT); w.fx.clear();
        if (w.choices || w.chestRewards) w.autoResolve();
      }
      expect(b.alive).toBe(false);
    }
  });
});

describe('curves', () => {
  it('xp requirement and enemy scaling are monotonic and finite', () => {
    let prev = 0;
    for (let l = 1; l < 200; l++) { const x = xpForLevel(l); expect(x).toBeGreaterThan(prev); prev = x; }
    let ph = 0, pd = 0;
    for (let t = 0; t < 3600; t += 10) {
      const h = enemyHpMul(t), d = enemyDmgMul(t);
      expect(h).toBeGreaterThanOrEqual(ph); expect(d).toBeGreaterThanOrEqual(pd);
      expect(Number.isFinite(h) && Number.isFinite(d)).toBe(true);
      ph = h; pd = d;
    }
  });
});
