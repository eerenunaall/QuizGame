import { describe, it, expect } from 'vitest';
import { load, store, sanitize, defaultSave, recordRun, buyMeta, refundMeta, isUnlocked, attunements, unlockedAbilities, SAVE_KEY, SAVE_VERSION } from '../src/persist/save.ts';
import type { RunSummary } from '../src/data/quests.ts';
import { META_UPGRADES } from '../src/data/balance.ts';

class MemStorage implements Storage {
  m = new Map<string, string>();
  get length() { return this.m.size; }
  clear() { this.m.clear(); }
  getItem(k: string) { return this.m.has(k) ? this.m.get(k)! : null; }
  key(i: number) { return [...this.m.keys()][i] ?? null; }
  removeItem(k: string) { this.m.delete(k); }
  setItem(k: string, v: string) { this.m.set(k, String(v)); }
}

const run = (o: Partial<RunSummary> = {}): RunSummary => ({
  won: false, endless: false, time: 100, kills: 50, level: 5, maxMass: 20, damageTaken: 10, firstHitAt: 5, evolved: [], synergies: [],
  bossesKilled: [], bossesSeen: [], biome: 'mossgrave', character: 'pip', splits: 0, recalls: 0, bestRecallKills: 0, fossils: 10, seed: 's',
  damageByAbility: { spit: 1000 }, freezes: 0, poisons: 0, ...o,
});

describe('save robustness (red team)', () => {
  it('round-trips', () => {
    const st = new MemStorage();
    const d = defaultSave(); d.fossils = 123; d.quests.push('q_survive5');
    expect(store(d, st)).toBe(true);
    const back = load(st);
    expect(back.fossils).toBe(123);
    expect(back.quests).toContain('q_survive5');
    expect(back.version).toBe(SAVE_VERSION);
  });

  it('corrupt JSON → defaults + backup copy, never throws', () => {
    const st = new MemStorage();
    st.setItem(SAVE_KEY, '{"fossils": 99, broken');
    const d = load(st);
    expect(d.fossils).toBe(0);
    expect([...st.m.keys()].some((k) => k.startsWith(SAVE_KEY + '.corrupt.'))).toBe(true);
  });

  it('hostile values are clamped / dropped', () => {
    const d = sanitize({
      version: 2, fossils: -5, lifetime: { kills: NaN, bestTime: 'lots', damageByAbility: { spit: -1, lash: 50, bad: Infinity }, evolved: [1, 'barrage', null] },
      quests: ['q_win', 'not_a_quest', 7], meta: { m_might: 99, m_fake: 3 }, settings: { lang: 'xx', master: 7, quality: 'insane', shake: -1 },
      selected: { character: 'clot', skin: 'nope' }, history: 'x',
    });
    expect(d.fossils).toBe(0);
    expect(d.lifetime.kills).toBe(0);
    expect(d.lifetime.bestTime).toBe(0);
    expect(d.lifetime.damageByAbility).toEqual({ lash: 50 });
    expect(d.lifetime.evolved).toEqual(['barrage']);
    expect(d.quests).toEqual(['q_win']);
    expect(d.meta.m_might).toBe(META_UPGRADES.find((m) => m.id === 'm_might')!.ranks);
    expect(d.meta.m_fake).toBeUndefined();
    expect(d.settings.lang).toBe('tr');
    expect(d.settings.master).toBe(1);
    expect(d.settings.quality).toBe('auto');
    expect(d.settings.shake).toBe(0);
    expect(d.selected.character).toBe('pip'); // clot is locked without its quest
    expect(d.selected.skin).toBe('amber');
    expect(Array.isArray(d.history)).toBe(true);
  });

  it('non-object roots fall back to defaults', () => {
    for (const x of [null, 42, 'str', [], true]) expect(sanitize(x).version).toBe(SAVE_VERSION);
  });

  it('migrates v1 quest maps', () => {
    const d = sanitize({ version: 1, quests: { q_survive5: true, q_level20: false } });
    expect(d.quests).toEqual(['q_survive5']);
  });

  it('storage that throws is survivable', () => {
    const st = new MemStorage();
    st.setItem = () => { throw new Error('QuotaExceeded'); };
    st.getItem = () => { throw new Error('SecurityError'); };
    expect(store(defaultSave(), st)).toBe(false);
    expect(load(st).version).toBe(SAVE_VERSION);
  });
});

describe('progression', () => {
  it('starter content is unlocked, unknown ids are locked', () => {
    const d = defaultSave();
    expect(isUnlocked(d, 'character', 'pip')).toBe(true);
    expect(isUnlocked(d, 'skin', 'amber')).toBe(true);
    expect(isUnlocked(d, 'accessory', 'sprout')).toBe(true);
    expect(isUnlocked(d, 'biome', 'mossgrave')).toBe(true);
    expect(isUnlocked(d, 'ability', 'spit')).toBe(true);
    expect(isUnlocked(d, 'character', 'molasses')).toBe(false);
    expect(isUnlocked(d, 'skin', 'does-not-exist')).toBe(false);
  });

  it('quests complete once and grant rewards', () => {
    const d = defaultSave();
    const fresh = recordRun(d, run({ time: 320 }), 'normal');
    expect(fresh).toContain('q_survive5');
    expect(isUnlocked(d, 'character', 'molasses')).toBe(true);
    const again = recordRun(d, run({ time: 320 }), 'normal');
    expect(again).not.toContain('q_survive5');
  });

  it('mastery quests attune abilities (quest-driven stat expansion)', () => {
    const d = defaultSave();
    recordRun(d, run({ damageByAbility: { spit: 25000 } }), 'normal');
    expect(attunements(d).spit).toBe(1);
  });

  it('locked abilities unlock through quests', () => {
    const d = defaultSave();
    expect(unlockedAbilities(d)).not.toContain('volatile');
    recordRun(d, run({ bossesKilled: ['gardener'], bossesSeen: ['gardener'] }), 'normal');
    expect(unlockedAbilities(d)).toContain('volatile');
  });

  it('meta shop: costs, caps and free refund', () => {
    const d = defaultSave();
    expect(buyMeta(d, 'm_might')).toBe(false);
    d.fossils = 10000;
    let bought = 0;
    while (buyMeta(d, 'm_might')) bought++;
    expect(bought).toBe(5);
    const spent = 10000 - d.fossils;
    refundMeta(d);
    expect(d.fossils).toBe(10000);
    expect(spent).toBeGreaterThan(0);
    expect(buyMeta(d, 'nope')).toBe(false);
  });

  it('run fossils are never negative / NaN', () => {
    const d = defaultSave();
    recordRun(d, run({ fossils: NaN }), 'normal');
    recordRun(d, run({ fossils: -50 }), 'normal');
    expect(Number.isFinite(d.fossils)).toBe(true);
    expect(d.fossils).toBeGreaterThanOrEqual(0);
  });
});
