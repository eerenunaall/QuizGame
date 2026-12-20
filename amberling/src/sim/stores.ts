/**
 * Structure-of-arrays entity stores. Dense packing with swap-remove keeps iteration cache friendly and makes
 * instanced rendering a straight copy. No per-entity objects are ever allocated during play.
 */

function f32(n: number) { return new Float32Array(n); }
function i32(n: number) { return new Int32Array(n); }
function u8(n: number) { return new Uint8Array(n); }

type Arr = Float32Array | Int32Array | Uint8Array;

abstract class Store {
  count = 0;
  readonly cap: number;
  protected cols: Arr[] = [];
  constructor(cap: number) { this.cap = cap; }
  protected reg<T extends Arr>(a: T): T { this.cols.push(a); return a; }
  /** Remove index i by moving the last element into it. Returns the index that was moved (or -1). */
  remove(i: number): number {
    const last = --this.count;
    if (i !== last) {
      for (const c of this.cols) c[i] = c[last];
      this.onMove(last, i);
      return last;
    }
    return -1;
  }
  protected onMove(_from: number, _to: number): void {}
  clear(): void { this.count = 0; }
}

export class EnemyStore extends Store {
  x = this.reg(f32(this.cap)); y = this.reg(f32(this.cap));
  px = this.reg(f32(this.cap)); py = this.reg(f32(this.cap));
  vx = this.reg(f32(this.cap)); vy = this.reg(f32(this.cap)); // external (knockback) velocity
  fx = this.reg(f32(this.cap)); fy = this.reg(f32(this.cap)); // facing
  hp = this.reg(f32(this.cap)); maxHp = this.reg(f32(this.cap));
  type = this.reg(u8(this.cap)); uid = this.reg(i32(this.cap));
  speed = this.reg(f32(this.cap)); dmg = this.reg(f32(this.cap));
  radius = this.reg(f32(this.cap)); weight = this.reg(f32(this.cap));
  elite = this.reg(u8(this.cap)); state = this.reg(u8(this.cap));
  timer = this.reg(f32(this.cap)); aux = this.reg(f32(this.cap));
  slowT = this.reg(f32(this.cap)); slowAmt = this.reg(f32(this.cap));
  burnT = this.reg(f32(this.cap)); burnDps = this.reg(f32(this.cap));
  poisonT = this.reg(f32(this.cap)); poisonDps = this.reg(f32(this.cap));
  freezeT = this.reg(f32(this.cap)); shockT = this.reg(f32(this.cap)); stunT = this.reg(f32(this.cap));
  slamCd = this.reg(f32(this.cap)); flash = this.reg(f32(this.cap));
  buffT = this.reg(f32(this.cap)); age = this.reg(f32(this.cap));
  dotTick = this.reg(f32(this.cap));
  cdA = this.reg(f32(this.cap)); cdB = this.reg(f32(this.cap)); cdC = this.reg(f32(this.cap));
  grow = this.reg(f32(this.cap));
  stamp = this.reg(i32(this.cap)); // dedupe stamp for area queries
  recallStamp = this.reg(i32(this.cap));
  xp = this.reg(f32(this.cap));
  nextUid = 1;

  add(type: number, x: number, y: number): number {
    if (this.count >= this.cap) return -1;
    const i = this.count++;
    this.x[i] = x; this.y[i] = y; this.px[i] = x; this.py[i] = y;
    this.vx[i] = 0; this.vy[i] = 0; this.fx[i] = 1; this.fy[i] = 0;
    this.type[i] = type; this.uid[i] = this.nextUid++;
    this.elite[i] = 0; this.state[i] = 0; this.timer[i] = 0; this.aux[i] = 0;
    this.slowT[i] = 0; this.slowAmt[i] = 0; this.burnT[i] = 0; this.burnDps[i] = 0;
    this.poisonT[i] = 0; this.poisonDps[i] = 0; this.freezeT[i] = 0; this.shockT[i] = 0; this.stunT[i] = 0;
    this.slamCd[i] = 0; this.flash[i] = 0; this.buffT[i] = 0; this.age[i] = 0; this.dotTick[i] = 0;
    this.stamp[i] = 0; this.recallStamp[i] = 0; this.xp[i] = 1;
    this.cdA[i] = 0; this.cdB[i] = 0; this.cdC[i] = 0; this.grow[i] = 1;
    return i;
  }
}

export const PK = { Spit: 0, Spine: 1, Homing: 2, Shard: 3, Bud: 4, Glob: 5, Seed: 6, Crystal: 7, Ember: 8 } as const;

export class ProjectileStore extends Store {
  static readonly HITS = 6;
  x = this.reg(f32(this.cap)); y = this.reg(f32(this.cap));
  px = this.reg(f32(this.cap)); py = this.reg(f32(this.cap));
  vx = this.reg(f32(this.cap)); vy = this.reg(f32(this.cap));
  life = this.reg(f32(this.cap)); dmg = this.reg(f32(this.cap)); radius = this.reg(f32(this.cap));
  pierce = this.reg(u8(this.cap)); bounce = this.reg(u8(this.cap));
  kind = this.reg(u8(this.cap)); abil = this.reg(u8(this.cap)); depth = this.reg(u8(this.cap));
  flags = this.reg(u8(this.cap)); target = this.reg(i32(this.cap)); speed = this.reg(f32(this.cap));
  knock = this.reg(f32(this.cap));
  hitN = this.reg(u8(this.cap));
  hits = new Int32Array(this.cap * ProjectileStore.HITS);

  add(kind: number, x: number, y: number, vx: number, vy: number, life: number, dmg: number, radius: number): number {
    if (this.count >= this.cap) return -1;
    const i = this.count++;
    this.x[i] = x; this.y[i] = y; this.px[i] = x; this.py[i] = y;
    this.vx[i] = vx; this.vy[i] = vy; this.life[i] = life; this.dmg[i] = dmg; this.radius[i] = radius;
    this.pierce[i] = 0; this.bounce[i] = 0; this.kind[i] = kind; this.abil[i] = 255; this.depth[i] = 0;
    this.flags[i] = 0; this.target[i] = 0; this.speed[i] = Math.hypot(vx, vy); this.knock[i] = 0.5; this.hitN[i] = 0;
    return i;
  }

  hasHit(i: number, uid: number): boolean {
    const n = this.hitN[i], o = i * ProjectileStore.HITS;
    for (let k = 0; k < n; k++) if (this.hits[o + k] === uid) return true;
    return false;
  }

  markHit(i: number, uid: number): void {
    const o = i * ProjectileStore.HITS;
    if (this.hitN[i] < ProjectileStore.HITS) this.hits[o + this.hitN[i]++] = uid;
    else { // ring buffer — oldest forgotten
      for (let k = 1; k < ProjectileStore.HITS; k++) this.hits[o + k - 1] = this.hits[o + k];
      this.hits[o + ProjectileStore.HITS - 1] = uid;
    }
  }

  protected override onMove(from: number, to: number): void {
    const H = ProjectileStore.HITS;
    this.hits.copyWithin(to * H, from * H, from * H + H);
  }
}

export const PU = { Xp: 0, Biomass: 1, Heal: 2, Vacuum: 3, Chest: 4, Fossil: 5, Pod: 6 } as const;

export class PickupStore extends Store {
  x = this.reg(f32(this.cap)); y = this.reg(f32(this.cap));
  px = this.reg(f32(this.cap)); py = this.reg(f32(this.cap));
  vx = this.reg(f32(this.cap)); vy = this.reg(f32(this.cap));
  kind = this.reg(u8(this.cap)); state = this.reg(u8(this.cap));
  value = this.reg(f32(this.cap)); age = this.reg(f32(this.cap));

  add(kind: number, x: number, y: number, value: number): number {
    if (this.count >= this.cap) return -1;
    const i = this.count++;
    this.x[i] = x; this.y[i] = y; this.px[i] = x; this.py[i] = y; this.vx[i] = 0; this.vy[i] = 0;
    this.kind[i] = kind; this.state[i] = 0; this.value[i] = value; this.age[i] = 0;
    return i;
  }
}

export const ZK = { Trail: 0, Well: 1, Mold: 2, Bramble: 3, Telegraph: 4, Bomb: 5, Root: 6, Shockline: 7 } as const;

export class ZoneStore extends Store {
  x = this.reg(f32(this.cap)); y = this.reg(f32(this.cap));
  r = this.reg(f32(this.cap)); life = this.reg(f32(this.cap)); maxLife = this.reg(f32(this.cap));
  kind = this.reg(u8(this.cap)); hostile = this.reg(u8(this.cap));
  dmg = this.reg(f32(this.cap)); tick = this.reg(f32(this.cap)); tickT = this.reg(f32(this.cap));
  abil = this.reg(u8(this.cap)); flags = this.reg(u8(this.cap)); depth = this.reg(u8(this.cap));
  ax = this.reg(f32(this.cap)); ay = this.reg(f32(this.cap)); // aux (line end for shocklines)

  add(kind: number, x: number, y: number, r: number, life: number, dmg: number, tick: number, hostile = 0): number {
    if (this.count >= this.cap) return -1;
    const i = this.count++;
    this.x[i] = x; this.y[i] = y; this.r[i] = r; this.life[i] = life; this.maxLife[i] = life;
    this.kind[i] = kind; this.hostile[i] = hostile; this.dmg[i] = dmg; this.tick[i] = tick; this.tickT[i] = 0;
    this.abil[i] = 255; this.flags[i] = 0; this.depth[i] = 0; this.ax[i] = 0; this.ay[i] = 0;
    return i;
  }
}

export class FragmentStore extends Store {
  x = this.reg(f32(this.cap)); y = this.reg(f32(this.cap));
  px = this.reg(f32(this.cap)); py = this.reg(f32(this.cap));
  vx = this.reg(f32(this.cap)); vy = this.reg(f32(this.cap));
  mass = this.reg(f32(this.cap)); hp = this.reg(f32(this.cap));
  state = this.reg(u8(this.cap)); life = this.reg(f32(this.cap)); cd = this.reg(f32(this.cap));
  shoot = this.reg(f32(this.cap));
  id = this.reg(i32(this.cap));
  nextId = 1;

  add(x: number, y: number, vx: number, vy: number, mass: number, life: number): number {
    if (this.count >= this.cap) return -1;
    const i = this.count++;
    this.x[i] = x; this.y[i] = y; this.px[i] = x; this.py[i] = y; this.vx[i] = vx; this.vy[i] = vy;
    this.mass[i] = mass; this.hp[i] = 10 + mass * 3; this.state[i] = 0; this.life[i] = life; this.cd[i] = 0; this.shoot[i] = 0.5;
    this.id[i] = this.nextId++;
    return i;
  }
}
