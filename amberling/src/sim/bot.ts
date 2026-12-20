/**
 * Behaviour profiles for automated play (balance laboratory + regression tests).
 * Bots read only simulation state the player could see. They are a proxy for skill, not for enjoyment.
 */
import type { World } from './world.ts';
import type { Choice } from './types.ts';
import { PU, ZK } from './stores.ts';
import { ABILITY_BY_ID } from '../data/abilities.ts';
import { Rng } from '../core/rng.ts';

export type BotProfile = 'stationary' | 'beginner' | 'random' | 'kiter' | 'collector' | 'expert' | 'optimizer';
export const BOT_PROFILES: BotProfile[] = ['stationary', 'beginner', 'random', 'kiter', 'collector', 'expert', 'optimizer'];

export class Bot {
  readonly profile: BotProfile;
  private rng: Rng;
  private dirT = 0;
  private dx = 0;
  private dy = 0;
  private orbitSign = 1;
  constructor(profile: BotProfile, seed: number) { this.profile = profile; this.rng = new Rng(seed); this.orbitSign = this.rng.sign(); }

  pick(w: World, choices: Choice[]): number {
    if (this.profile === 'stationary' || this.profile === 'random' || this.profile === 'beginner') return Math.floor(this.rng.next() * choices.length);
    // score choices: evolutions first, then levelling owned abilities, then the passive that evolves something we own
    let best = 0, bestS = -1e9;
    choices.forEach((c, i) => {
      let s = this.rng.next() * 0.5;
      if (c.kind === 'evolve') s += 100;
      if (c.kind === 'ability') s += c.level > 1 ? 6 : w.abilities.length < 4 ? 5 : 2;
      if (c.kind === 'mutation') {
        if (w.abilities.some((a) => a.def.evolvesWith === c.id)) s += this.profile === 'optimizer' ? 8 : 4;
        if (c.id === 'might' || c.id === 'haste') s += 3;
        if (c.id === 'bulk' || c.id === 'membrane' || c.id === 'regen') s += this.profile === 'expert' ? 3.5 : 2;
        if (c.rare) s += 5;
        // medicines: worth it against the microbes that are actually on the field (bacteria are the most common)
        if (c.id === 'penicillin') s += 2.5;
        if (c.id === 'oseltamivir') s += 1.5;
      }
      if (this.profile === 'optimizer' && c.kind === 'ability' && c.level === 1) {
        const d = ABILITY_BY_ID[c.id];
        if (d && w.mutations[d.evolvesWith ?? ''] ) s += 4;
      }
      if (s > bestS) { bestS = s; best = i; }
    });
    return best;
  }

  act(w: World, dt: number) {
    const p = w.player;
    const inp = w.input;
    if (this.profile === 'stationary') { inp.x = 0; inp.y = 0; return; }
    if (this.profile === 'random') {
      this.dirT -= dt;
      if (this.dirT <= 0) { this.dirT = this.rng.range(0.5, 1.8); const a = this.rng.angle(); this.dx = Math.cos(a); this.dy = Math.sin(a); if (this.rng.chance(0.2)) { this.dx = 0; this.dy = 0; } }
      inp.x = this.dx; inp.y = this.dy;
      return;
    }
    // threat field: repulsion from enemies, hostile shots and telegraphs; attraction to pickups
    const E = w.enemies;
    let fx = 0, fy = 0;
    const reaction = this.profile === 'beginner' ? 0.55 : 1;
    const look = this.profile === 'beginner' ? 4 : 6.5;
    w.grid.query(p.x, p.y, look, (j) => {
      if (E.hp[j] <= 0) return;
      const dx = p.x - E.x[j], dy = p.y - E.y[j];
      const d = Math.hypot(dx, dy) || 0.01;
      const danger = (E.elite[j] ? 3 : 1) * E.dmg[j] / 8;
      const w2 = danger / Math.max(0.3, d - p.radius - E.radius[j] + 0.5) ** 2;
      fx += (dx / d) * w2; fy += (dy / d) * w2;
    });
    for (const b of w.bosses) {
      if (!b.alive) continue;
      for (const body of b.bodies) {
        const dx = p.x - body.x, dy = p.y - body.y, d = Math.hypot(dx, dy) || 0.01;
        const w2 = 12 / Math.max(0.5, d - body.r) ** 2;
        fx += (dx / d) * w2; fy += (dy / d) * w2;
      }
    }
    const H = w.hostile;
    for (let i = 0; i < H.count; i++) {
      const dx = p.x - H.x[i], dy = p.y - H.y[i], d = Math.hypot(dx, dy);
      if (d > 4) continue;
      // sidestep perpendicular to the shot
      const vx = H.vx[i], vy = H.vy[i], vl = Math.hypot(vx, vy) || 1;
      const side = (dx * -vy + dy * vx) > 0 ? 1 : -1;
      fx += (-vy / vl) * side * 3 / (d + 0.5); fy += (vx / vl) * side * 3 / (d + 0.5);
    }
    const Z = w.zones;
    if (this.profile !== 'beginner') for (let z = 0; z < Z.count; z++) {
      if (!Z.hostile[z]) continue;
      const dx = p.x - Z.x[z], dy = p.y - Z.y[z], d = Math.hypot(dx, dy) || 0.01;
      const r = Z.r[z] + p.radius + 0.6;
      if (Z.kind[z] === ZK.Shockline) continue;
      if (d < r) { fx += (dx / d) * 8 * (1 - d / r + 0.3); fy += (dy / d) * 8 * (1 - d / r + 0.3); }
    }
    fx *= reaction; fy *= reaction;
    // pickups
    const P = w.pickups;
    let best = -1, bestD = 1e9;
    const greed = this.profile === 'collector' ? 2.2 : this.profile === 'beginner' ? 0.6 : 1;
    for (let i = 0; i < P.count; i++) {
      const k = P.kind[i];
      const d = Math.hypot(P.x[i] - p.x, P.y[i] - p.y);
      let pr = k === PU.Chest ? 0.2 : k === PU.Heal && p.hp < p.maxHp * 0.6 ? 0.3 : k === PU.Pod ? 0.6 : k === PU.Xp ? 1 : 0.8;
      pr *= d;
      if (pr < bestD && d < 14) { bestD = pr; best = i; }
    }
    const threat = Math.hypot(fx, fy);
    let mx = fx, my = fy;
    if (best >= 0) {
      const dx = P.x[best] - p.x, dy = P.y[best] - p.y, d = Math.hypot(dx, dy) || 1;
      const pull = greed * (threat < 1.5 ? 1.2 : 0.35);
      mx += (dx / d) * pull; my += (dy / d) * pull;
    }
    // circle-strafe to keep moving (static players get swarmed)
    const ml = Math.hypot(mx, my);
    if (ml < 0.4) { this.dirT -= dt; if (this.dirT <= 0) { this.dirT = 2; this.orbitSign = -this.orbitSign; } const a = Math.atan2(p.y, p.x) + Math.PI / 2 * this.orbitSign; mx += Math.cos(a) * 0.6; my += Math.sin(a) * 0.6; }
    const l = Math.hypot(mx, my) || 1;
    inp.x = mx / l; inp.y = my / l;
    // split & recall for advanced profiles
    if (this.profile === 'expert' || this.profile === 'optimizer') {
      let near = 0;
      w.grid.query(p.x, p.y, 5, (j) => { if (E.hp[j] > 0) near++; });
      if (w.frags.count === 0 && near > 14 && p.mass > p.coreMass * 0.7 + 8) inp.action = true;
      else if (w.frags.count > 0 && !w.recallActive && near > 10 && this.rng.chance(dt * 1.5)) inp.action = true;
    }
  }
}

export interface SimResult {
  profile: BotProfile; seed: string; character: string; won: boolean; time: number; level: number; kills: number;
  damageTaken: number; deathCause: string; evolvedAt: Record<string, number>; damageBy: Record<string, number>;
  peakEnemies: number; peakProjectiles: number; levelTimes: number[]; bossesKilled: string[]; maxMass: number;
  abilities: string[]; synergies: string[]; splits: number; recalls: number; nanFound: boolean; procsDropped: number;
}
