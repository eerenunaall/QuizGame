/**
 * Balance configuration. Every tunable that the balance laboratory touches lives here and is versioned.
 * Bump BALANCE_VERSION whenever numbers change so simulation reports stay traceable.
 */
import type { L } from './abilities.ts';
import type { Stats } from './mutations.ts';

export const BALANCE_VERSION = 'b11';

export const RUN = {
  bossTimes: [270, 540, 810] as const, // 4:30, 9:00, 13:30
  bossIds: ['gardener', 'devourer', 'firstdrop'] as const,
  tickRate: 60,
  maxEnemies: 900,
  maxEnemiesMobile: 450,
  maxProjectiles: 1400,
  maxHostile: 400,
  maxPickups: 1600,
  maxZones: 220,
  maxFragments: 16,
  maxProcDepth: 2,
  procBudgetPerTick: 96,
};

export const PLAYER = {
  invuln: 0.45,
  accelSmall: 22,
  accelLarge: 9,
  // slime handling: speeding up is quick, letting go glides; heading rotates at a capped rate (arcs, not snaps)
  glide: 0.6,        // braking accel as a fraction of accel
  turnSmall: 17,     // rad/s at low mass
  turnLarge: 8,      // rad/s at max mass
  crawlPulse: 0.07,  // amoeboid surge: ±7 % speed rhythm along the path
  baseRadius: 0.62,
  massCap: 420,
  massDecay: 0.022, // fraction of excess mass lost per second
  slamBase: 4,
  slamPerMass: 0.34,
  slamInterval: 0.42,
  pickupBase: 1.7,
  hpPerMass: 0.55,
  absorbMassPerXp: 0.75,
  biomassMass: 2.6,
  splitMinExcess: 5,
  splitCooldown: 0.9,
  fragmentLife: 10,
  fragmentSpeed: 7.5,
  recallSpeed: 30,
  recallReturn: 0.92,
  recallBase: 10,
  recallPerMass: 2.4,
  pathBase: 7,
  pathPerMass: 1.6,
};

export function xpForLevel(level: number): number {
  const k = level - 1;
  return Math.round(5 + 6 * k + 0.36 * k * k);
}

export function enemyHpMul(t: number): number {
  return 1 + t / 360 + (t / 700) ** 2;
}

export function enemyDmgMul(t: number): number {
  return 1 + t / 700;
}

export interface Phase {
  t: number;          // phase start time (s)
  pop: number;        // target active population at phase start
  rate: number;       // spawns per second at phase start
  weights: Record<string, number>;
}

/** Population and composition timeline. Values interpolate between consecutive phases. */
export const PHASES: Phase[] = [
  { t: 0, pop: 16, rate: 1.6, weights: { mite: 1 } },
  { t: 45, pop: 40, rate: 3, weights: { mite: 1, skitter: 0.25 } },
  { t: 100, pop: 55, rate: 3.6, weights: { mite: 0.9, skitter: 0.4, twin: 0.18 } },
  { t: 150, pop: 72, rate: 4.5, weights: { mite: 0.8, skitter: 0.4, spitter: 0.15, twin: 0.22 } },
  { t: 200, pop: 95, rate: 5.5, weights: { mite: 0.7, skitter: 0.4, spitter: 0.18, twin: 0.2, ram: 0.22, popcap: 0.18, bloat: 0.08 } },
  { t: 270, pop: 85, rate: 4.5, weights: { mite: 0.8, skitter: 0.5, popcap: 0.25, weaver: 0.15 } },
  { t: 330, pop: 135, rate: 7, weights: { mite: 0.6, skitter: 0.45, spitter: 0.25, ram: 0.25, bloat: 0.14, shell: 0.2, weaver: 0.15, moth: 0.08 } },
  { t: 420, pop: 170, rate: 8.5, weights: { mite: 0.5, skitter: 0.45, spitter: 0.3, ram: 0.3, bloat: 0.18, shell: 0.25, weaver: 0.18, moth: 0.12, leech: 0.12, twin: 0.2 } },
  { t: 540, pop: 140, rate: 7, weights: { skitter: 0.6, mite: 0.4, shell: 0.3, popcap: 0.25, leech: 0.12 } },
  { t: 600, pop: 230, rate: 11, weights: { mite: 0.45, skitter: 0.5, spitter: 0.32, ram: 0.32, bloat: 0.25, shell: 0.3, weaver: 0.2, moth: 0.15, leech: 0.18, popcap: 0.25, twin: 0.25 } },
  { t: 720, pop: 300, rate: 14, weights: { mite: 0.4, skitter: 0.5, spitter: 0.35, ram: 0.35, bloat: 0.3, shell: 0.32, weaver: 0.22, moth: 0.18, leech: 0.22, popcap: 0.3, twin: 0.3 } },
  { t: 810, pop: 180, rate: 9, weights: { mite: 0.5, skitter: 0.5, popcap: 0.3, leech: 0.2 } },
  { t: 900, pop: 360, rate: 18, weights: { mite: 0.4, skitter: 0.5, spitter: 0.35, ram: 0.35, bloat: 0.35, shell: 0.35, weaver: 0.25, moth: 0.2, leech: 0.25, popcap: 0.3, twin: 0.3 } },
  { t: 1500, pop: 600, rate: 30, weights: { mite: 0.3, skitter: 0.5, spitter: 0.4, ram: 0.4, bloat: 0.45, shell: 0.4, weaver: 0.3, moth: 0.25, leech: 0.3, popcap: 0.35, twin: 0.3 } },
];

export interface Formation { t: number; kind: 'ring' | 'stampede' | 'swarm' | 'pincer'; enemy: string; count: number }
export const FORMATIONS: Formation[] = [
  { t: 75, kind: 'ring', enemy: 'mite', count: 22 },
  { t: 165, kind: 'swarm', enemy: 'skitter', count: 26 },
  { t: 225, kind: 'stampede', enemy: 'ram', count: 7 },
  { t: 375, kind: 'ring', enemy: 'twin', count: 22 },
  { t: 455, kind: 'pincer', enemy: 'skitter', count: 40 },
  { t: 505, kind: 'stampede', enemy: 'ram', count: 14 },
  { t: 640, kind: 'ring', enemy: 'bloat', count: 18 },
  { t: 700, kind: 'swarm', enemy: 'popcap', count: 26 },
  { t: 770, kind: 'pincer', enemy: 'leech', count: 22 },
];

export const ELITES = { firstAt: 130, every: 62, stalkerEvery: 3, hpMul: 7, sizeMul: 1.55 };

export interface MetaUpgradeDef { id: string; name: L; ranks: number; cost: number[]; perRank: Partial<Stats>; extra?: 'reroll' | 'banish' | 'skip' }
/** Permanent upgrades are intentionally small and capped — a first run must be winnable with none. */
export const META_UPGRADES: MetaUpgradeDef[] = [
  { id: 'm_might', ranks: 5, cost: [30, 60, 110, 180, 280], perRank: { might: 0.03 }, name: { en: 'Old Venom', tr: 'Eski Zehir' } },
  { id: 'm_hp', ranks: 5, cost: [25, 50, 90, 150, 240], perRank: { maxHp: 0.05 }, name: { en: 'Plasma Reserves', tr: 'Plazma Rezervi' } },
  { id: 'm_haste', ranks: 4, cost: [40, 90, 160, 260], perRank: { cooldown: 0.02 }, name: { en: 'Heartbeat', tr: 'Kalp Atışı' } },
  { id: 'm_speed', ranks: 3, cost: [30, 70, 140], perRank: { moveSpeed: 0.03 }, name: { en: 'Slick Path', tr: 'Kaygan Yol' } },
  { id: 'm_magnet', ranks: 3, cost: [20, 50, 100], perRank: { magnet: 0.1 }, name: { en: 'Scent Trail', tr: 'Koku İzi' } },
  { id: 'm_greed', ranks: 4, cost: [35, 75, 140, 230], perRank: { greed: 0.04 }, name: { en: 'Old Hunger', tr: 'Kadim Açlık' } },
  { id: 'm_armor', ranks: 2, cost: [80, 200], perRank: { armor: 1 }, name: { en: 'Hardened Rind', tr: 'Sertleşmiş Kabuk' } },
  { id: 'm_growth', ranks: 3, cost: [40, 90, 170], perRank: { growth: 0.06 }, name: { en: 'Deep Roots', tr: 'Derin Kökler' } },
  { id: 'm_reroll', ranks: 3, cost: [50, 120, 220], perRank: {}, extra: 'reroll', name: { en: 'Second Thoughts', tr: 'İkinci Düşünce' } },
  { id: 'm_banish', ranks: 3, cost: [60, 140, 260], perRank: {}, extra: 'banish', name: { en: 'Spit It Out', tr: 'Tükür Gitsin' } },
  { id: 'm_revive', ranks: 1, cost: [400], perRank: { revival: 1 }, name: { en: 'Fossil Heart', tr: 'Fosil Kalp' } },
];
