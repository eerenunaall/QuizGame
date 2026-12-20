import type { AbilityDef, AbilityStats } from '../data/abilities.ts';

export type ChoiceKind = 'ability' | 'mutation' | 'evolve' | 'heal' | 'fossil';

export interface Choice {
  kind: ChoiceKind;
  id: string;
  level: number; // level after taking it
  rare?: boolean;
}

export interface OwnedAbility {
  def: AbilityDef;
  level: number;
  cd: number;
  gidx: number; // global index in ABILITIES (damage attribution)
  st: AbilityStats; // raw level stats (before player modifiers)
  rt: { a: number; b: number; c: number; d: number; active: number; t: number };
  casts: number;
}

export type RunMode = 'normal' | 'endless' | 'challenge' | 'daily';

export interface RunConfig {
  seed: string;
  character: string;
  biome: string;
  mode: RunMode;
  meta: Record<string, number>;
  attune: Record<string, number>;
  unlockedAbilities: string[];
  mobile?: boolean;
  /** headless runs can skip straight to a time for testing (enemy timeline only) */
  startTime?: number;
}

export interface Bud { x: number; y: number; life: number; cd: number; ang: number; px: number; py: number }
export interface BeamVis { x: number; y: number; ang: number; len: number; width: number; life: number; color: number; abil: number }

/** Special damage source ids (abilities use their global index 0..N). */
export const SRC = { Slam: 240, Recall: 241, Bite: 242, Thorns: 243, Env: 244, Network: 245, Supernova: 246, Status: 247, None: 255 } as const;

/** Damage flags. */
export const DF = { Crit: 1, Poison: 2, Burn: 4, Slow: 8, Stun: 16, Drain: 32, Shatter: 64, Root: 128 } as const;
