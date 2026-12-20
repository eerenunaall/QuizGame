/**
 * Simulation → presentation event bus. The simulation pushes compact, allocation-free events; the renderer,
 * audio and UI drain them once per frame. Headless runs simply clear the queue.
 */
export const Fx = {
  Hit: 1,
  Crit: 2,
  Kill: 3,
  Absorb: 4,
  XpPickup: 5,
  PlayerHurt: 6,
  LevelUp: 7,
  Split: 8,
  RecallStart: 9,
  RecallImpact: 10,
  Explosion: 11,
  Shoot: 12,
  Lash: 13,
  Pulse: 14,
  Chain: 15,
  Beam: 16,
  Splat: 17,
  ChestOpen: 18,
  BossIntro: 19,
  BossPhase: 20,
  BossDeath: 21,
  Telegraph: 22,
  EliteSpawn: 23,
  Heal: 24,
  PodPop: 25,
  Evolve: 26,
  Death: 27,
  Victory: 28,
  Thorns: 29,
  Freeze: 30,
  Synergy: 31,
  Slam: 32,
  Vacuum: 33,
  Revive: 34,
  EnemyShoot: 35,
} as const;
export type Fx = (typeof Fx)[keyof typeof Fx];

export interface FxEvent {
  type: Fx;
  x: number;
  y: number;
  a: number; // primary scalar (damage, radius…)
  b: number; // secondary scalar (direction, color id…)
  c: number; // tertiary
  s: string; // optional id (ability id, boss id)
}

export class FxQueue {
  readonly items: FxEvent[] = [];
  private pool: FxEvent[] = [];
  count = 0;
  readonly cap: number;

  constructor(cap = 4096) {
    this.cap = cap;
    for (let i = 0; i < cap; i++) this.pool.push({ type: Fx.Hit, x: 0, y: 0, a: 0, b: 0, c: 0, s: '' });
  }

  push(type: Fx, x: number, y: number, a = 0, b = 0, c = 0, s = ''): void {
    if (this.count >= this.cap) return; // presentation events are droppable; gameplay never depends on them
    const e = this.pool[this.count++];
    e.type = type; e.x = x; e.y = y; e.a = a; e.b = b; e.c = c; e.s = s;
  }

  forEach(fn: (e: FxEvent) => void): void {
    for (let i = 0; i < this.count; i++) fn(this.pool[i]);
  }

  clear(): void { this.count = 0; }
}
