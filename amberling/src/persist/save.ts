import type { Lifetime, RunSummary } from '../data/quests.ts';
import { QUESTS } from '../data/quests.ts';
import { ABILITIES } from '../data/abilities.ts';
import { CHARACTERS, SKINS, ACCESSORIES } from '../data/characters.ts';
import { BIOMES } from '../data/biomes.ts';
import { META_UPGRADES } from '../data/balance.ts';
import type { QualityName } from '../render/stage.ts';

/**
 * Versioned local save. Everything stays on the device (localStorage); nothing is uploaded.
 *  - Corrupt or unparsable data is backed up under a separate key and replaced with defaults (never a crash).
 *  - Each version bump has a migration step.
 *  - All numbers are sanitized on load (NaN / negative / absurd values are clamped).
 */

export const SAVE_KEY = 'amberling.save';
export const SAVE_VERSION = 2;

export interface Settings {
  lang: 'tr' | 'en';
  quality: QualityName | 'auto';
  master: number; sfx: number; music: number;
  shake: number; // 0..1
  damageNumbers: boolean;
  reducedFlashes: boolean;
  showFps: boolean;
  autoPauseOnBlur: boolean;
}

export interface SaveData {
  version: number;
  fossils: number;
  lifetime: Lifetime;
  quests: string[]; // completed quest ids
  meta: Record<string, number>;
  selected: { character: string; skin: string; accessory: string; biome: string };
  settings: Settings;
  seenTutorial: boolean;
  history: { t: number; time: number; won: boolean; kills: number; level: number; character: string; biome: string; mode: string }[];
}

export function defaultLifetime(): Lifetime {
  return {
    kills: 0, runs: 0, wins: 0, timePlayed: 0, bestTime: 0, bestLevel: 0, maxMass: 0, damageByAbility: {}, evolved: [], synergies: [],
    bossesKilled: {}, bossesSeen: [], freezes: 0, poisons: 0, enemiesSeen: [], mutationsSeen: [], abilitiesSeen: [], endlessBest: 0, recalls: 0, bestRecallKills: 0,
  };
}

export function defaultSave(): SaveData {
  const lang = 'tr'; // Turkish first (project requirement); English is one tap away
  return {
    version: SAVE_VERSION, fossils: 0, lifetime: defaultLifetime(), quests: [], meta: {},
    selected: { character: 'pip', skin: 'amber', accessory: 'sprout', biome: 'mossgrave' },
    settings: { lang: lang as 'tr' | 'en', quality: 'auto', master: 0.8, sfx: 0.8, music: 0.55, shake: 1, damageNumbers: true, reducedFlashes: false, showFps: false, autoPauseOnBlur: true },
    seenTutorial: false, history: [],
  };
}

const num = (v: unknown, def: number, min = 0, max = 1e12) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : def);
const strArr = (v: unknown) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, 500) : []);
const numRec = (v: unknown) => {
  const out: Record<string, number> = {};
  if (v && typeof v === 'object') for (const [k, x] of Object.entries(v as Record<string, unknown>)) if (typeof x === 'number' && Number.isFinite(x) && x >= 0) out[k] = x;
  return out;
};

/** Bring any older/partial/hostile object up to the current shape. */
export function sanitize(raw: unknown): SaveData {
  const d = defaultSave();
  if (!raw || typeof raw !== 'object') return d;
  const r = raw as Record<string, unknown>;
  // ---- migrations
  let v = num(r.version, 1, 1, 999);
  if (v < 2) {
    // v1 stored completed quests as an object map { id: true }
    if (r.quests && !Array.isArray(r.quests) && typeof r.quests === 'object') r.quests = Object.keys(r.quests as object).filter((k) => (r.quests as Record<string, unknown>)[k]);
    v = 2;
  }
  d.fossils = Math.floor(num(r.fossils, 0, 0, 1e9));
  const L = (r.lifetime ?? {}) as Record<string, unknown>;
  const lt = d.lifetime;
  for (const k of ['kills', 'runs', 'wins', 'timePlayed', 'bestTime', 'bestLevel', 'maxMass', 'freezes', 'poisons', 'endlessBest', 'recalls', 'bestRecallKills'] as const) lt[k] = num(L[k], 0);
  lt.damageByAbility = numRec(L.damageByAbility);
  lt.bossesKilled = numRec(L.bossesKilled);
  for (const k of ['evolved', 'synergies', 'bossesSeen', 'enemiesSeen', 'mutationsSeen', 'abilitiesSeen'] as const) lt[k] = strArr(L[k]);
  d.quests = strArr(r.quests).filter((id) => QUESTS.some((q) => q.id === id));
  const meta = numRec(r.meta);
  for (const m of META_UPGRADES) if (meta[m.id]) d.meta[m.id] = Math.min(m.ranks, Math.floor(meta[m.id]));
  const sel = (r.selected ?? {}) as Record<string, unknown>;
  if (typeof sel.character === 'string' && CHARACTERS.some((c) => c.id === sel.character)) d.selected.character = sel.character;
  if (typeof sel.skin === 'string' && SKINS.some((c) => c.id === sel.skin)) d.selected.skin = sel.skin;
  if (typeof sel.accessory === 'string' && ACCESSORIES.some((c) => c.id === sel.accessory)) d.selected.accessory = sel.accessory;
  if (typeof sel.biome === 'string' && BIOMES.some((c) => c.id === sel.biome)) d.selected.biome = sel.biome;
  const s = (r.settings ?? {}) as Record<string, unknown>;
  if (s.lang === 'en' || s.lang === 'tr') d.settings.lang = s.lang;
  if (typeof s.quality === 'string' && ['auto', 'ultra', 'high', 'medium', 'low', 'battery'].includes(s.quality)) d.settings.quality = s.quality as Settings['quality'];
  d.settings.master = num(s.master, d.settings.master, 0, 1);
  d.settings.sfx = num(s.sfx, d.settings.sfx, 0, 1);
  d.settings.music = num(s.music, d.settings.music, 0, 1);
  d.settings.shake = num(s.shake, 1, 0, 1);
  for (const k of ['damageNumbers', 'reducedFlashes', 'showFps', 'autoPauseOnBlur'] as const) if (typeof s[k] === 'boolean') d.settings[k] = s[k] as boolean;
  d.seenTutorial = r.seenTutorial === true;
  if (Array.isArray(r.history)) d.history = (r.history as SaveData['history']).filter((h) => h && typeof h === 'object' && Number.isFinite(h.time)).slice(-30);
  d.version = SAVE_VERSION;
  // locked selections fall back to defaults
  if (!isUnlocked(d, 'character', d.selected.character)) d.selected.character = 'pip';
  if (!isUnlocked(d, 'skin', d.selected.skin)) d.selected.skin = 'amber';
  if (!isUnlocked(d, 'accessory', d.selected.accessory)) d.selected.accessory = 'sprout';
  if (!isUnlocked(d, 'biome', d.selected.biome)) d.selected.biome = 'mossgrave';
  return d;
}

export function load(storage: Storage | null = safeStorage()): SaveData {
  if (!storage) return defaultSave();
  let txt: string | null = null;
  try { txt = storage.getItem(SAVE_KEY); } catch { return defaultSave(); }
  if (!txt) return defaultSave();
  try {
    return sanitize(JSON.parse(txt));
  } catch {
    try { storage.setItem(SAVE_KEY + '.corrupt.' + Date.now(), txt.slice(0, 200000)); } catch { /* storage full — nothing else to do */ }
    return defaultSave();
  }
}

export function store(d: SaveData, storage: Storage | null = safeStorage()): boolean {
  if (!storage) return false;
  try { storage.setItem(SAVE_KEY, JSON.stringify(d)); return true; } catch { return false; }
}

function safeStorage(): Storage | null {
  try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; }
}

// --------------------------------------------------------------------------------------------- unlocks
export function isUnlocked(d: SaveData, kind: 'character' | 'skin' | 'accessory' | 'biome' | 'ability', id: string): boolean {
  // unknown ids are locked; `unlock: null` means available from the start
  const done = (x: { unlock: string | null } | undefined) => !!x && (!x.unlock || d.quests.includes(x.unlock));
  switch (kind) {
    case 'character': return done(CHARACTERS.find((c) => c.id === id));
    case 'skin': return done(SKINS.find((c) => c.id === id));
    case 'accessory': return done(ACCESSORIES.find((c) => c.id === id));
    case 'biome': return done(BIOMES.find((c) => c.id === id));
    case 'ability': {
      const a = ABILITIES.find((x) => x.id === id);
      if (!a) return false;
      if (a.unlockedByDefault || a.evolved) return true;
      return QUESTS.some((q) => q.reward.ability === id && d.quests.includes(q.id));
    }
  }
}

export function attunements(d: SaveData): Record<string, number> {
  const out: Record<string, number> = {};
  for (const q of QUESTS) if (q.reward.attune && d.quests.includes(q.id)) out[q.reward.attune] = (out[q.reward.attune] ?? 0) + 1;
  return out;
}

export function unlockedAbilities(d: SaveData): string[] {
  return ABILITIES.filter((a) => !a.evolved && isUnlocked(d, 'ability', a.id)).map((a) => a.id);
}

/** Fold a finished run into the lifetime record and complete quests. Returns newly completed quest ids. */
export function recordRun(d: SaveData, s: RunSummary, mode: string): string[] {
  const L = d.lifetime;
  L.runs++;
  L.kills += s.kills;
  if (s.won) L.wins++;
  L.timePlayed += s.time;
  if (!s.endless) L.bestTime = Math.max(L.bestTime, s.time);
  else { L.endlessBest = Math.max(L.endlessBest, s.time); L.bestTime = Math.max(L.bestTime, s.time); }
  L.bestLevel = Math.max(L.bestLevel, s.level);
  L.maxMass = Math.max(L.maxMass, s.maxMass);
  for (const [k, v] of Object.entries(s.damageByAbility)) if (Number.isFinite(v)) L.damageByAbility[k] = (L.damageByAbility[k] ?? 0) + v;
  const addAll = (arr: string[], items: string[]) => { for (const x of items) if (!arr.includes(x)) arr.push(x); };
  addAll(L.evolved, s.evolved); addAll(L.synergies, s.synergies); addAll(L.bossesSeen, s.bossesSeen);
  for (const b of s.bossesKilled) L.bossesKilled[b] = (L.bossesKilled[b] ?? 0) + 1;
  L.freezes += s.freezes; L.poisons += s.poisons; L.recalls += s.recalls;
  L.bestRecallKills = Math.max(L.bestRecallKills, s.bestRecallKills);
  d.fossils += Number.isFinite(s.fossils) ? Math.max(0, Math.floor(s.fossils)) : 0;
  d.history.push({ t: Date.now(), time: s.time, won: s.won, kills: s.kills, level: s.level, character: s.character, biome: s.biome, mode });
  if (d.history.length > 30) d.history.splice(0, d.history.length - 30);
  const fresh: string[] = [];
  for (const q of QUESTS) {
    if (d.quests.includes(q.id)) continue;
    const [cur, target] = q.progress(L, s);
    if (cur >= target) { d.quests.push(q.id); fresh.push(q.id); d.fossils += q.reward.fossils ?? 0; }
  }
  return fresh;
}

export function buyMeta(d: SaveData, id: string): boolean {
  const m = META_UPGRADES.find((x) => x.id === id);
  if (!m) return false;
  const rank = d.meta[id] ?? 0;
  if (rank >= m.ranks) return false;
  const cost = m.cost[rank];
  if (d.fossils < cost) return false;
  d.fossils -= cost;
  d.meta[id] = rank + 1;
  return true;
}

/** Full refund — respec is free so experimenting never feels punishing. */
export function refundMeta(d: SaveData) {
  for (const m of META_UPGRADES) {
    const r = d.meta[m.id] ?? 0;
    for (let k = 0; k < r; k++) d.fossils += m.cost[k];
  }
  d.meta = {};
}
