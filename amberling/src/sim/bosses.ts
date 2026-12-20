/**
 * Bosses. Each boss is one or more "bodies" sharing a health pool. Every attack is telegraphed (Telegraph zones,
 * Shocklines or Fx.Telegraph) and has a movement-based answer.
 */
import { Fx } from '../core/fx.ts';
import { clamp, distSqPointSeg } from '../core/math.ts';
import { PK, ZK } from './stores.ts';
import type { BossDef } from '../data/enemies.ts';
import type { World } from './world.ts';
import { ENEMY_INDEX } from '../data/enemies.ts';

export interface Body {
  x: number; y: number; px: number; py: number; vx: number; vy: number; r: number;
  heading: number;
  segs: number[]; // x,y pairs (devourer)
  segR: number;
  state: number; t: number; aux: number; ax: number; ay: number;
}

const mkBody = (x: number, y: number, r: number): Body => ({ x, y, px: x, py: y, vx: 0, vy: 0, r, heading: 0, segs: [], segR: r, state: 0, t: 1.5, aux: 0, ax: 0, ay: 0 });

export class Boss {
  readonly def: BossDef;
  hp: number;
  maxHp: number;
  phase = 1;
  alive = true;
  introT = 2.2;
  flash = 0;
  bodies: Body[] = [];
  timerA = 2;
  timerB = 4;
  cycle = 0;
  cdOrbit = 0;
  enrage = 0;
  age = 0;
  scale: number;
  dying = 0;
  splitState = 0; // first drop split cycle
  splitT = 0;
  mimicKind = 'projectile';

  constructor(def: BossDef, x: number, y: number, hpMul: number) {
    this.def = def;
    this.hp = this.maxHp = def.hp * hpMul;
    this.scale = hpMul;
    const b = mkBody(x, y, def.radius);
    if (def.id === 'devourer') {
      for (let k = 0; k < 12; k++) b.segs.push(x, y + k * 0.8);
      b.segR = def.radius * 0.9;
    }
    this.bodies.push(b);
  }

  get x() { return this.bodies[0]?.x ?? 0; }
  get y() { return this.bodies[0]?.y ?? 0; }

  savePrev() { for (const b of this.bodies) { b.px = b.x; b.py = b.y; } }

  nearestPoint(x: number, y: number): { x: number; y: number } {
    let best = Infinity, bx = this.x, by = this.y;
    for (const b of this.bodies) {
      const d = (b.x - x) ** 2 + (b.y - y) ** 2;
      if (d < best) { best = d; bx = b.x; by = b.y; }
      for (let k = 0; k < b.segs.length; k += 2) {
        const ds = (b.segs[k] - x) ** 2 + (b.segs[k + 1] - y) ** 2;
        if (ds < best) { best = ds; bx = b.segs[k]; by = b.segs[k + 1]; }
      }
    }
    return { x: bx, y: by };
  }

  private applyDamage(w: World, dmg: number, src: number, hx: number, hy: number) {
    if (!this.alive || this.introT > 0 || this.dying > 0) return;
    let d = dmg * (src < 200 ? w.dmgMul() : 1);
    if (w.rng.chance(w.critChance(this.def.kind))) d *= w.stats.critMult;
    this.hp -= d;
    this.flash = 1;
    const key = src < 200 ? (w.abilities.find((a) => a.gidx === src)?.def.id ?? 'other') : 'other';
    w.run.damageBy[key] = (w.run.damageBy[key] ?? 0) + d;
    w.fx.push(Fx.Hit, hx, hy, d, 0, src);
    if (this.hp <= 0) this.die(w);
  }

  hitCircle(w: World, x: number, y: number, r: number, dmg: number, src: number, single = false): boolean {
    if (!this.alive || this.introT > 0) return false;
    for (const b of this.bodies) {
      if ((b.x - x) ** 2 + (b.y - y) ** 2 < (b.r + r) ** 2) { this.applyDamage(w, dmg, src, x, y); return true; }
      for (let k = 0; k < b.segs.length; k += 2) {
        if ((b.segs[k] - x) ** 2 + (b.segs[k + 1] - y) ** 2 < (b.segR + r) ** 2) { this.applyDamage(w, dmg * (single ? 1 : 0.6), src, x, y); return true; }
      }
    }
    return false;
  }

  hitSegment(w: World, ax: number, ay: number, bx: number, by: number, width: number, dmg: number, src: number): boolean {
    if (!this.alive || this.introT > 0) return false;
    for (const b of this.bodies) {
      if (distSqPointSeg(b.x, b.y, ax, ay, bx, by) < (b.r + width) ** 2) { this.applyDamage(w, dmg, src, b.x, b.y); return true; }
      for (let k = 0; k < b.segs.length; k += 2) {
        if (distSqPointSeg(b.segs[k], b.segs[k + 1], ax, ay, bx, by) < (b.segR + width) ** 2) { this.applyDamage(w, dmg, src, b.segs[k], b.segs[k + 1]); return true; }
      }
    }
    return false;
  }

  private die(w: World) {
    this.hp = 0;
    this.dying = 1.6;
    w.fx.push(Fx.BossDeath, this.x, this.y, this.def.radius, 0, 0, this.def.id);
  }

  update(w: World, dt: number) {
    this.age += dt;
    this.flash = Math.max(0, this.flash - dt * 6);
    this.cdOrbit -= dt;
    if (this.dying > 0) {
      this.dying -= dt;
      if (this.dying <= 0) { this.alive = false; w.bossDefeated(this); }
      return;
    }
    if (this.introT > 0) { this.introT -= dt; return; }
    if (this.age > 150) this.enrage = Math.min(1, (this.age - 150) / 30);
    const p = w.player;
    if (this.phase === 1 && this.hp < this.maxHp * 0.5) { this.phase = 2; w.fx.push(Fx.BossPhase, this.x, this.y, 2, 0, 0, this.def.id); this.onPhase2(w); }
    if (this.def.id === 'devourer' && this.phase === 2 && this.bodies.length < 4 && this.hp < this.maxHp * 0.25) this.fracture(w, 4);
    switch (this.def.id) {
      case 'gardener': this.gardener(w, dt); break;
      case 'devourer': this.devourer(w, dt); break;
      case 'firstdrop': this.firstDrop(w, dt); break;
    }
    // contact damage + keep crowds out of the boss
    for (const b of this.bodies) {
      const rr = b.r + p.radius;
      if ((p.x - b.x) ** 2 + (p.y - b.y) ** 2 < rr * rr) w.hurtPlayer(22 * (1 + this.enrage * 0.5) * (this.scale > 1 ? 1.3 : 1), b.x, b.y, this.def.id);
      for (let k = 0; k < b.segs.length; k += 2) {
        if ((p.x - b.segs[k]) ** 2 + (p.y - b.segs[k + 1]) ** 2 < (b.segR + p.radius) ** 2) w.hurtPlayer(16, b.segs[k], b.segs[k + 1], this.def.id);
      }
      // the player body pushes back a little (mass matters)
      const d = Math.hypot(p.x - b.x, p.y - b.y);
      if (d < rr && d > 0.01) { const push = (rr - d) * 0.6; p.x += ((p.x - b.x) / d) * push; p.y += ((p.y - b.y) / d) * push; }
    }
  }

  private onPhase2(w: World) {
    if (this.def.id === 'devourer') this.fracture(w, 2);
    if (this.def.id === 'gardener') {
      for (let k = 0; k < 6; k++) { const pt = w.spawnPoint(1); w.spawnEnemy(ENEMY_INDEX.mite, pt.x, pt.y); }
    }
    if (this.def.id === 'firstdrop') { this.splitState = 0; this.splitT = 3; }
  }

  private seek(b: Body, tx: number, ty: number, speed: number, dt: number, turn = 4) {
    const dx = tx - b.x, dy = ty - b.y, d = Math.hypot(dx, dy) || 1;
    const k = 1 - Math.exp(-dt * turn);
    b.vx += ((dx / d) * speed - b.vx) * k;
    b.vy += ((dy / d) * speed - b.vy) * k;
    b.x += b.vx * dt; b.y += b.vy * dt;
    b.heading = Math.atan2(b.vy, b.vx);
  }

  // ------------------------------------------------------------------ THE HOLLOW GARDENER
  private gardener(w: World, dt: number) {
    const p = w.player, b = this.bodies[0];
    const fast = this.phase === 2 ? 1.35 : 1;
    this.seek(b, p.x, p.y, 1.35 * fast * (1 + this.enrage), dt, 2);
    this.timerA -= dt; this.timerB -= dt;
    if (this.timerA <= 0) {
      // ROOT ERUPTION: telegraphed circles on and around the player
      this.timerA = (this.phase === 2 ? 2.6 : 3.6) / (1 + this.enrage);
      const n = this.phase === 2 ? 5 : 3;
      for (let k = 0; k < n; k++) {
        const lead = k === 0 ? 0 : 0.6 + k * 0.25;
        const a = w.rng.angle();
        const x = p.x + p.vx * lead + (k ? Math.cos(a) * 1.5 : 0), y = p.y + p.vy * lead + (k ? Math.sin(a) * 1.5 : 0);
        const z = w.zones.add(ZK.Telegraph, x, y, 1.6, 1.15, 24 * this.dmgScale(), 0, 1);
        if (z >= 0) w.zones.flags[z] = 1; // leaves grasping roots
      }
    }
    if (this.timerB <= 0) {
      // SEED VOLLEY
      this.timerB = this.phase === 2 ? 4 : 5.2;
      const n = this.phase === 2 ? 22 : 14;
      const off = w.rng.angle();
      for (let k = 0; k < n; k++) {
        const a = off + (k / n) * Math.PI * 2;
        w.hostile.add(PK.Seed, b.x + Math.cos(a) * b.r, b.y + Math.sin(a) * b.r, Math.cos(a) * 5.5, Math.sin(a) * 5.5, 4, 12 * this.dmgScale(), 0.3);
      }
      w.fx.push(Fx.EnemyShoot, b.x, b.y, 1, 0);
      if (this.phase === 2) {
        // BRAMBLE CAGE: a ring of thorns around the player with one gap — find it
        this.cycle++;
        if (this.cycle % 2 === 0) {
          const R = 6.5, n2 = 16, gap = w.rng.int(0, n2 - 1);
          for (let k = 0; k < n2; k++) {
            if (k === gap || k === (gap + 1) % n2) continue;
            const a = (k / n2) * Math.PI * 2;
            w.zones.add(ZK.Bramble, p.x + Math.cos(a) * R, p.y + Math.sin(a) * R, 0.9, 5, 10 * this.dmgScale(), 0, 1);
          }
          w.fx.push(Fx.Telegraph, p.x, p.y, 3, 0, R);
        }
      }
    }
  }

  // ------------------------------------------------------------------ THE GLASS DEVOURER
  private fracture(w: World, into: number) {
    // split the remaining segments across `into` worms
    const all: number[] = [];
    for (const b of this.bodies) { all.push(b.x, b.y, ...b.segs); }
    const per = Math.max(2, Math.floor(all.length / 2 / into));
    const bodies: Body[] = [];
    for (let k = 0; k < into; k++) {
      const s = k * per * 2;
      if (s + 1 >= all.length) break;
      const nb = mkBody(all[s], all[s + 1], this.def.radius * (into > 2 ? 0.7 : 0.85));
      nb.segs = all.slice(s + 2, s + per * 2);
      nb.segR = nb.r * 0.85;
      nb.t = 0.5 + k * 0.4;
      nb.heading = w.rng.angle();
      bodies.push(nb);
    }
    if (bodies.length) this.bodies = bodies;
    w.fx.push(Fx.Explosion, this.x, this.y, 3, 5);
    for (let k = 0; k < 10; k++) {
      const a = w.rng.angle();
      w.hostile.add(PK.Crystal, this.x, this.y, Math.cos(a) * 6, Math.sin(a) * 6, 2, 10 * this.dmgScale(), 0.22);
    }
  }

  private devourer(w: World, dt: number) {
    const p = w.player;
    for (const b of this.bodies) {
      b.t -= dt;
      if (b.state === 0) {
        // sinuous pursuit
        const wob = Math.sin(this.age * 3 + b.aux * 7) * 0.9;
        const a = Math.atan2(p.y - b.y, p.x - b.x) + wob;
        this.seek(b, b.x + Math.cos(a) * 5, b.y + Math.sin(a) * 5, 4.1 * (1 + this.enrage * 0.6) * (this.bodies.length > 1 ? 0.9 : 1), dt, 3);
        if (b.t <= 0 && Math.hypot(p.x - b.x, p.y - b.y) < 11) {
          b.state = 1; b.t = 0.8;
          b.aux = Math.atan2(p.y + p.vy * 0.3 - b.y, p.x + p.vx * 0.3 - b.x);
          const len = 12;
          const z = w.zones.add(ZK.Shockline, b.x, b.y, b.r * 0.8, 0.8, 0, 0, 1);
          if (z >= 0) { w.zones.ax[z] = b.x + Math.cos(b.aux) * len; w.zones.ay[z] = b.y + Math.sin(b.aux) * len; }
        }
      } else if (b.state === 1) {
        // wind-up: coil back
        b.vx *= 0.85; b.vy *= 0.85;
        b.x -= Math.cos(b.aux) * dt * 1.2; b.y -= Math.sin(b.aux) * dt * 1.2;
        if (b.t <= 0) { b.state = 2; b.t = 0.7; }
      } else if (b.state === 2) {
        // LUNGE
        b.vx = Math.cos(b.aux) * 16; b.vy = Math.sin(b.aux) * 16;
        b.x += b.vx * dt; b.y += b.vy * dt; b.heading = b.aux;
        if (b.t <= 0) {
          b.state = 0; b.t = this.phase === 2 ? 2.2 + w.rng.range(0, 1) : 3;
          const n = 8;
          for (let k = 0; k < n; k++) {
            const a = (k / n) * Math.PI * 2;
            w.hostile.add(PK.Crystal, b.x, b.y, Math.cos(a) * 6.5, Math.sin(a) * 6.5, 2.2, 11 * this.dmgScale(), 0.22);
          }
          w.fx.push(Fx.Explosion, b.x, b.y, 1.5, 5);
        }
      }
      // segments follow (rope constraint)
      let lx = b.x, ly = b.y;
      const gap = b.r * 0.95;
      for (let k = 0; k < b.segs.length; k += 2) {
        const dx = b.segs[k] - lx, dy = b.segs[k + 1] - ly, d = Math.hypot(dx, dy) || 1;
        if (d > gap) { b.segs[k] = lx + (dx / d) * gap; b.segs[k + 1] = ly + (dy / d) * gap; }
        lx = b.segs[k]; ly = b.segs[k + 1];
      }
    }
  }

  // ------------------------------------------------------------------ THE FIRST DROP
  private firstDrop(w: World, dt: number) {
    const p = w.player;
    // mimic the player's primary ability family
    const primary = w.abilities[0]?.def.kind ?? 'projectile';
    this.mimicKind = primary;
    if (this.phase === 2 && this.splitState === 0) this.tickSplitClock(w, dt);
    if (this.phase === 2 && this.splitState > 0) { this.firstDropSplit(w, dt); return; }
    const b = this.bodies[0];
    this.seek(b, p.x, p.y, 1.8 * (1 + this.enrage), dt, 2.5);
    this.timerA -= dt; this.timerB -= dt;
    if (this.timerA <= 0) {
      this.timerA = 2.8 / (1 + this.enrage * 0.5);
      const ang = Math.atan2(p.y - b.y, p.x - b.x);
      if (primary === 'pulse' || primary === 'lash' || primary === 'orbit') {
        // mimics your pulse: an expanding ring with a telegraph
        w.zones.add(ZK.Telegraph, b.x, b.y, 5.2, 1.1, 26 * this.dmgScale(), 0, 1);
      } else if (primary === 'chain' || primary === 'beam') {
        for (let k = 0; k < 3; k++) {
          const a = ang + (k - 1) * 0.5;
          const z = w.zones.add(ZK.Shockline, b.x, b.y, 0.7, 0.9, 22 * this.dmgScale(), 0, 1);
          if (z >= 0) { w.zones.ax[z] = b.x + Math.cos(a) * 14; w.zones.ay[z] = b.y + Math.sin(a) * 14; }
        }
      } else {
        const n = this.phase === 2 ? 9 : 7;
        for (let k = 0; k < n; k++) {
          const a = ang + (k - (n - 1) / 2) * 0.16;
          w.hostile.add(PK.Glob, b.x + Math.cos(a) * b.r, b.y + Math.sin(a) * b.r, Math.cos(a) * 8, Math.sin(a) * 8, 3, 14 * this.dmgScale(), 0.35);
        }
      }
      w.fx.push(Fx.EnemyShoot, b.x, b.y, 2, ang);
    }
    if (this.timerB <= 0) {
      // MASS PULL then SLAM
      this.timerB = 7.5;
      b.state = 1; b.t = 1.8;
      w.fx.push(Fx.Telegraph, b.x, b.y, 4, 0, 4.6);
    }
    if (b.state === 1) {
      b.t -= dt;
      const dx = b.x - p.x, dy = b.y - p.y, d = Math.hypot(dx, dy) || 1;
      if (d < 14) { p.pullX += (dx / d) * 9 * dt * 6; p.pullY += (dy / d) * 9 * dt * 6; }
      if (b.t <= 0) { b.state = 0; w.zones.add(ZK.Telegraph, b.x, b.y, 4.6, 0.7, 36 * this.dmgScale(), 0, 1); }
    }
  }

  private firstDropSplit(w: World, dt: number) {
    const p = w.player;
    this.splitT -= dt;
    if (this.splitState === 1) {
      // fragments orbit the player at distance, spitting
      for (let k = 0; k < this.bodies.length; k++) {
        const b = this.bodies[k];
        const a = (k / this.bodies.length) * Math.PI * 2 + this.age * 0.4;
        this.seek(b, p.x + Math.cos(a) * 8.5, p.y + Math.sin(a) * 8.5, 7, dt, 3);
        b.t -= dt;
        if (b.t <= 0) {
          b.t = 1.4;
          const ang = Math.atan2(p.y - b.y, p.x - b.x);
          w.hostile.add(PK.Glob, b.x, b.y, Math.cos(ang) * 7.5, Math.sin(ang) * 7.5, 3, 12 * this.dmgScale(), 0.3);
        }
      }
      if (this.splitT <= 0) {
        // RECOMBINE telegraph: lines from each fragment to the player's current spot
        this.splitState = 2; this.splitT = 1.25;
        const cx = p.x, cy = p.y;
        for (const b of this.bodies) {
          b.ax = cx; b.ay = cy;
          const z = w.zones.add(ZK.Shockline, b.x, b.y, 1.0, 1.25, 30 * this.dmgScale(), 0, 1);
          if (z >= 0) { w.zones.ax[z] = cx; w.zones.ay[z] = cy; }
        }
        w.zones.add(ZK.Telegraph, cx, cy, 4.5, 1.6, 40 * this.dmgScale(), 0, 1);
      }
    } else if (this.splitState === 2) {
      for (const b of this.bodies) { b.vx *= 0.8; b.vy *= 0.8; }
      if (this.splitT <= 0) {
        // rush & merge
        this.splitState = 3; this.splitT = 0.4;
      }
    } else if (this.splitState === 3) {
      for (const b of this.bodies) { const k = clamp(1 - this.splitT / 0.4, 0, 1); b.x += (b.ax - b.x) * k; b.y += (b.ay - b.y) * k; }
      if (this.splitT <= 0) {
        const cx = this.bodies[0].ax, cy = this.bodies[0].ay;
        const nb = mkBody(cx, cy, this.def.radius);
        this.bodies = [nb];
        w.fx.push(Fx.RecallImpact, cx, cy, 4.5, 60);
        this.splitState = 0; this.timerA = 1.5; this.timerB = 9; this.cycle++;
        this.splitT = 9; // time until next split
      }
    }
  }

  dmgScale() { return (1 + this.enrage * 0.5) * (this.scale > 1 ? 1 + (this.scale - 1) * 0.5 : 1); }

  /** Called from World.step via firstDrop when in phase 2 and normal state. */
  tickSplitClock(w: World, dt: number) {
    if (this.def.id !== 'firstdrop' || this.phase !== 2 || this.splitState !== 0) return;
    this.splitT -= dt;
    if (this.splitT <= 0) {
      const b = this.bodies[0];
      this.bodies = [];
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * Math.PI * 2;
        const nb = mkBody(b.x + Math.cos(a) * 1.5, b.y + Math.sin(a) * 1.5, this.def.radius * 0.55);
        nb.vx = Math.cos(a) * 10; nb.vy = Math.sin(a) * 10; nb.t = 0.8 + k * 0.3;
        this.bodies.push(nb);
      }
      this.splitState = 1; this.splitT = 4.5;
      w.fx.push(Fx.Split, b.x, b.y, 4, 0, 1);
    }
  }
}

export function spawnBoss(w: World, def: BossDef, x: number, y: number, hpMul: number): Boss {
  const b = new Boss(def, x, y, hpMul * (1 + Math.max(0, w.player.level - 20) * 0.02));
  return b;
}
