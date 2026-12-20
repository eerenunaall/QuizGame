import { describe, it, expect } from 'vitest';
import { ABILITIES, ABILITY_BY_ID, abilityStatsAt, maxLevelFor } from '../src/data/abilities.ts';
import { MUTATIONS, MUTATION_BY_ID, SYNERGIES } from '../src/data/mutations.ts';
import { ENEMIES, ENEMY_BY_ID, BOSSES } from '../src/data/enemies.ts';
import { CHARACTERS, SKINS, ACCESSORIES } from '../src/data/characters.ts';
import { BIOMES } from '../src/data/biomes.ts';
import { QUESTS, QUEST_BY_ID } from '../src/data/quests.ts';
import { PHASES, FORMATIONS, META_UPGRADES, RUN } from '../src/data/balance.ts';

const L = (x: { en: string; tr: string }) => x && x.en.trim().length > 0 && x.tr.trim().length > 0;

describe('content integrity', () => {
  it('ability evolution graph is consistent', () => {
    const base = ABILITIES.filter((a) => !a.evolved);
    const evo = ABILITIES.filter((a) => a.evolved);
    expect(base.length).toBe(12);
    expect(evo.length).toBe(12);
    for (const a of base) {
      expect(MUTATION_BY_ID[a.evolvesWith!], a.id).toBeTruthy();
      expect(ABILITY_BY_ID[a.evolvesInto!]?.evolved, a.id).toBe(true);
      expect(a.levels.length).toBeGreaterThanOrEqual(7); // 5 normal + 2 attuned deltas
    }
  });

  it('ability stats stay finite and sane at every level (incl. attuned)', () => {
    for (const a of ABILITIES) {
      const max = maxLevelFor(a, 2);
      for (let l = 1; l <= max; l++) {
        const s = abilityStatsAt(a, l);
        for (const [k, v] of Object.entries(s)) expect(Number.isFinite(v), `${a.id} L${l} ${k}`).toBe(true);
        expect(s.cooldown).toBeGreaterThan(0.04);
        expect(s.amount).toBeGreaterThanOrEqual(1);
      }
    }
  });

  it('28 passives (24 + 4 medicines) + 6 rares, 8+ synergies with valid references', () => {
    expect(MUTATIONS.filter((m) => !m.rare).length).toBe(28);
    // each medicine raises crit against exactly one class of microbe, and explains itself
    const meds = MUTATIONS.filter((m) => m.medicine);
    expect(meds.length).toBe(4);
    for (const m of meds) {
      expect(Object.keys(m.perLevel).filter((k) => k.startsWith('crit')).length).toBe(1);
      expect(m.fact?.tr && m.fact?.en).toBeTruthy();
    }
    expect(MUTATIONS.filter((m) => m.rare).length).toBe(6);
    expect(SYNERGIES.length).toBeGreaterThanOrEqual(8);
    const ids = new Set([...ABILITIES.map((a) => a.id), ...MUTATIONS.map((m) => m.id)]);
    for (const s of SYNERGIES) for (const n of s.needs) for (const alt of n.split('|')) expect(ids.has(alt), `${s.id}:${alt}`).toBe(true);
  });

  it('director only references real enemies', () => {
    for (const p of PHASES) for (const id of Object.keys(p.weights)) expect(ENEMY_BY_ID[id], id).toBeTruthy();
    for (const f of FORMATIONS) expect(ENEMY_BY_ID[f.enemy], f.enemy).toBeTruthy();
    for (const b of RUN.bossIds) expect(BOSSES.some((x) => x.id === b)).toBe(true);
    for (let i = 1; i < PHASES.length; i++) expect(PHASES[i].t).toBeGreaterThan(PHASES[i - 1].t);
  });

  it('quest rewards point at real content and every unlock has a quest', () => {
    for (const q of QUESTS) {
      const r = q.reward;
      if (r.skin) expect(SKINS.some((s) => s.id === r.skin), q.id).toBe(true);
      if (r.character) expect(CHARACTERS.some((s) => s.id === r.character), q.id).toBe(true);
      if (r.accessory) expect(ACCESSORIES.some((s) => s.id === r.accessory), q.id).toBe(true);
      if (r.biome) expect(BIOMES.some((s) => s.id === r.biome), q.id).toBe(true);
      if (r.ability) expect(ABILITY_BY_ID[r.ability], q.id).toBeTruthy();
      if (r.attune) expect(ABILITY_BY_ID[r.attune], q.id).toBeTruthy();
    }
    for (const x of [...CHARACTERS, ...SKINS, ...ACCESSORIES, ...BIOMES]) if (x.unlock) expect(QUEST_BY_ID[x.unlock], x.id).toBeTruthy();
    for (const a of ABILITIES) if (!a.unlockedByDefault && !a.evolved) expect(QUESTS.some((q) => q.reward.ability === a.id), a.id).toBe(true);
  });

  it('every player-facing string is localized (TR + EN)', () => {
    for (const a of ABILITIES) { expect(L(a.name), a.id).toBe(true); expect(L(a.desc), a.id).toBe(true); }
    for (const m of MUTATIONS) { expect(L(m.name), m.id).toBe(true); expect(L(m.desc), m.id).toBe(true); }
    for (const s of SYNERGIES) { expect(L(s.name)).toBe(true); expect(L(s.desc)).toBe(true); }
    for (const x of [...CHARACTERS, ...SKINS, ...ACCESSORIES, ...BIOMES, ...BOSSES, ...META_UPGRADES]) expect(L(x.name), x.id).toBe(true);
    for (const q of QUESTS) { expect(L(q.name), q.id).toBe(true); expect(L(q.desc), q.id).toBe(true); }
  });

  it('enough enemy archetypes and 3 bosses', () => {
    expect(ENEMIES.length).toBeGreaterThanOrEqual(12);
    expect(BOSSES.length).toBe(3);
    expect(CHARACTERS.length).toBeGreaterThanOrEqual(4);
    expect(SKINS.length).toBeGreaterThanOrEqual(12);
  });
});
