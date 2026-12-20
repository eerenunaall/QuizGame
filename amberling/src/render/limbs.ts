import * as THREE from 'three';

/**
 * RESIN LIMBS — what turns the Amberling from "a blob that hops" into a creature that *walks*.
 *
 * Six liquid-resin tentacle legs with procedural foot placement (planted feet stay glued to the world, each foot
 * steps on an eased arc when the body has moved too far from it, tripod groups alternate so the gait reads as a
 * rhythm), sticky strands that stretch between a lifting foot and the ground until they snap into a droplet, and a
 * verlet-simulated tail strand that trails, swings on turns and occasionally drips.
 *
 * Everything is rebuilt every frame into ONE dynamic tube buffer (≈1.4k vertices, one draw call). All motion is
 * eased or physically simulated — nothing is keyframed, so it never loops visibly and never pops.
 */

const SEG = 18;            // rings per leg
const RAD = 8;             // vertices per ring
const TAIL_N = 10;         // verlet points in the tail
const STRAND_SEG = 6;      // rings per sticky strand
const LEGS = 6;

const smooth = (t: number) => t * t * (3 - 2 * t);
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

interface Foot {
  side: number; idx: number; group: number;
  px: number; pz: number;            // planted world position (or current position while stepping)
  sx: number; sz: number;            // step start
  t: number;                         // step progress 0..1, −1 = planted
  dur: number; lift: number;
  y: number;                         // current height
  strand: number;                    // strand age (−1 = none)
  ax: number; az: number;            // strand anchor on the ground
  snapLen: number;
  curl: number;                      // tip curl while lifting
}

export interface LimbState {
  x: number; z: number;     // root (world)
  yaw: number;
  vx: number; vz: number;
  r: number;                // creature radius
  bodyY: number;            // body centre height (world)
  bodyScale: number;        // visual body radius
  dead: boolean;
}

export class ResinLimbs {
  readonly mesh: THREE.Mesh;
  /** a foot landed (world x, z, size, impact 0..1) — footprints, dust, body squash */
  onPlant: ((x: number, z: number, size: number, impact: number) => void) | null = null;
  /** a sticky strand or tail drip let go of a droplet (world x, y, z, size) */
  onDrip: ((x: number, y: number, z: number, size: number) => void) | null = null;
  /** −1..1: summed lift of the stepping feet — the body rises and falls with it */
  bob = 0;

  private feet: Foot[] = [];
  private tail: Float32Array = new Float32Array(TAIL_N * 3);
  private tailPrev: Float32Array = new Float32Array(TAIL_N * 3);
  private tailInit = false;
  private pos: THREE.BufferAttribute;
  private nor: THREE.BufferAttribute;
  private ringCenters = new Float32Array((LEGS * (SEG + 1) + TAIL_N + LEGS * (STRAND_SEG + 1)) * 3);
  private ringRadii = new Float32Array(LEGS * (SEG + 1) + TAIL_N + LEGS * (STRAND_SEG + 1));
  private still = 0;
  private fidget = 3;
  private dripT = 2;
  private time = 0;
  private lastR = 0.62;
  // scratch
  private tmpA = new THREE.Vector3(); private tmpB = new THREE.Vector3(); private tmpN = new THREE.Vector3(); private tmpT = new THREE.Vector3();
  private tmpPrevN = new THREE.Vector3();

  constructor(material: THREE.Material) {
    for (let i = 0; i < LEGS; i++) {
      const side = i < 3 ? -1 : 1, idx = i % 3;
      // tripod gait: L-front, L-back, R-mid step together; then R-front, R-back, L-mid
      const group = side < 0 ? (idx === 1 ? 1 : 0) : (idx === 1 ? 0 : 1);
      this.feet.push({ side, idx, group, px: 0, pz: 0, sx: 0, sz: 0, t: -1, dur: 0.2, lift: 0.2, y: 0, strand: -1, ax: 0, az: 0, snapLen: 0.4, curl: 0 });
    }
    const rings = LEGS * (SEG + 1) + TAIL_N + LEGS * (STRAND_SEG + 1);
    const g = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(rings * RAD * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.nor = new THREE.BufferAttribute(new Float32Array(rings * RAD * 3), 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.pos);
    g.setAttribute('normal', this.nor);
    // aU: 0 at the root of every tube → 1 at its tip (static — ring indices never move)
    const aU = new Float32Array(rings * RAD);
    const idx: number[] = [];
    let ring = 0;
    const tube = (n: number) => {
      for (let s = 0; s < n; s++) for (let k = 0; k < RAD; k++) aU[(ring + s) * RAD + k] = s / (n - 1);
      for (let s = 0; s < n - 1; s++) for (let k = 0; k < RAD; k++) {
        const a = (ring + s) * RAD + k, b = (ring + s) * RAD + ((k + 1) % RAD);
        const c = a + RAD, d = b + RAD;
        idx.push(a, b, c, b, d, c);
      }
      ring += n;
    };
    for (let i = 0; i < LEGS; i++) tube(SEG + 1);
    tube(TAIL_N);
    for (let i = 0; i < LEGS; i++) tube(STRAND_SEG + 1);
    g.setIndex(idx);
    g.setAttribute('aU', new THREE.BufferAttribute(aU, 1));
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
  }

  /** Teleport every foot under the body (run start, revive). */
  reset(s: LimbState) {
    for (const f of this.feet) {
      const [ix, iz] = this.ideal(f, s, 0);
      f.px = ix; f.pz = iz; f.t = -1; f.y = 0; f.strand = -1;
    }
    this.tailInit = false;
  }

  /** Where a foot wants to be: its rest spot around the body, led ahead by the velocity. */
  private ideal(f: Foot, s: LimbState, lead: number): [number, number] {
    const reach = s.r * 1.32;
    const lx = f.side * reach * (f.idx === 1 ? 1.08 : 0.92);
    const lz = (0.82 - f.idx * 0.82) * s.r * 1.05;
    const c = Math.cos(s.yaw), sn = Math.sin(s.yaw);
    // local +z = forward; yaw rotates local → world the same way the body group does
    const wx = lx * c + lz * sn, wz = -lx * sn + lz * c;
    return [s.x + wx + s.vx * lead, s.z + wz + s.vz * lead];
  }

  update(dt: number, s: LimbState) {
    this.time += dt;
    const r = s.r;
    const speed = Math.hypot(s.vx, s.vz);
    if (Math.abs(r - this.lastR) > r * 0.5) this.reset(s);
    this.lastR = r;
    this.still = speed < 0.3 ? this.still + dt : 0;

    // ------------------------------------------------------------------ gait
    const baseThresh = r * 0.5 + Math.min(r * 0.35, speed * 0.05);
    const settle = this.still > 0.18;
    let stepping0 = 0, stepping1 = 0;
    for (const f of this.feet) if (f.t >= 0) { if (f.group === 0) stepping0++; else stepping1++; }
    // feet sorted by how badly they want to move (largest error steps first)
    const errs = this.feet.map((f) => { const [ix, iz] = this.ideal(f, s, 0.12); return Math.hypot(ix - f.px, iz - f.pz); });
    const order = [0, 1, 2, 3, 4, 5].sort((a, b) => errs[b] - errs[a]);
    for (const i of order) {
      const f = this.feet[i];
      if (f.t >= 0 || s.dead) continue;
      const err = errs[i];
      if (err > r * 7) { const [ix, iz] = this.ideal(f, s, 0); f.px = ix; f.pz = iz; continue; } // teleported
      const thresh = settle ? r * 0.16 : baseThresh;
      const otherBusy = f.group === 0 ? stepping1 > 0 : stepping0 > 0;
      const emergency = err > baseThresh * 2.1;
      if (err > thresh && (!otherBusy || emergency)) {
        this.startStep(f, s, speed);
        if (f.group === 0) stepping0++; else stepping1++;
      }
    }
    // idle life: a foot occasionally lifts, taps and re-plants (weight shifting)
    if (this.still > 0.6 && !s.dead) {
      this.fidget -= dt;
      if (this.fidget <= 0) {
        this.fidget = 1.6 + Math.random() * 3.2;
        const f = this.feet[(Math.random() * LEGS) | 0];
        if (f.t < 0) { this.startStep(f, s, 0); f.lift *= 0.7; f.dur *= 1.5; }
      }
    }

    let bob = 0;
    for (const f of this.feet) {
      if (f.t < 0) { f.y += (0 - f.y) * Math.min(1, dt * 20); f.curl *= Math.exp(-dt * 10); continue; }
      f.t = Math.min(1, f.t + dt / f.dur);
      // the target keeps following the body during the swing, so direction changes bend the step instead of
      // finishing a stale one
      const [ix, iz] = this.ideal(f, s, f.dur * 0.55 + 0.1);
      const e = easeInOut(f.t);
      f.px = f.sx + (ix - f.sx) * e;
      f.pz = f.sz + (iz - f.sz) * e;
      const arc = Math.sin(Math.PI * Math.min(1, f.t * 1.08));
      f.y = arc * f.lift;
      f.curl = arc;
      bob += arc;
      if (f.t >= 1) {
        f.t = -1; f.y = 0;
        f.strand = -1;
        this.onPlant?.(f.px, f.pz, r * 0.42, Math.min(1, 0.4 + speed * 0.08));
      }
    }
    this.bob = Math.min(1, bob / 3);

    // ------------------------------------------------------------------ build geometry (root-local space)
    const P = this.pos.array as Float32Array, N = this.nor.array as Float32Array;
    let ring = 0;
    const c = Math.cos(s.yaw), sn = Math.sin(s.yaw);
    const toWorld = (lx: number, ly: number, lz: number, out: THREE.Vector3) =>
      out.set(lx * c + lz * sn, ly, -lx * sn + lz * c);

    for (let li = 0; li < LEGS; li++) {
      const f = this.feet[li];
      // hip: on the belly, under the body's equator
      const bs = s.bodyScale;
      toWorld(f.side * bs * 0.5, -bs * 0.28, (0.55 - f.idx * 0.55) * bs, this.tmpA);
      const hx = this.tmpA.x, hy = s.bodyY + this.tmpA.y, hz = this.tmpA.z;
      const fx = f.px - s.x, fy = f.y + 0.02, fz = f.pz - s.z;
      let ox = fx - hx, oz = fz - hz;
      const span = Math.hypot(ox, oz) || 1e-3;
      ox /= span; oz /= span;
      // cubic bezier: rise out of the hip, arch, come down onto the foot from above (tentacle-knee silhouette)
      const knee = r * (0.42 + f.curl * 0.25);
      const p1x = hx + ox * span * 0.38, p1y = hy + knee * 0.55, p1z = hz + oz * span * 0.38;
      const p2x = fx - ox * span * (0.05 + f.curl * 0.18), p2y = fy + knee * 0.9 + f.curl * r * 0.15, p2z = fz - oz * span * (0.05 + f.curl * 0.18);
      // living undulation: a slow wave travels down each tentacle, faster when running
      const waveA = r * (0.035 + Math.min(0.05, speed * 0.006));
      const wph = this.time * (3.2 + speed * 0.6) + li * 1.7;
      for (let k = 0; k <= SEG; k++) {
        const u = k / SEG, iu = 1 - u;
        const b0 = iu * iu * iu, b1 = 3 * iu * iu * u, b2 = 3 * iu * u * u, b3 = u * u * u;
        const wave = Math.sin(wph - u * 5) * waveA * Math.sin(Math.PI * u);
        const x = b0 * hx + b1 * p1x + b2 * p2x + b3 * fx - oz * wave;
        const y = b0 * hy + b1 * p1y + b2 * p2y + b3 * fy;
        const z = b0 * hz + b1 * p1z + b2 * p2z + b3 * fz + ox * wave;
        // radius: thick root → slender shin → a sticky pad bulb → pinched tip
        let rad = r * (0.05 + 0.13 * Math.pow(iu, 0.75));
        rad += r * 0.055 * Math.exp(-Math.pow((u - 0.9) / 0.05, 2));
        rad *= smooth(Math.min(1, (1 - u) / 0.035 + 0.15));
        this.ring(ring + k, x, y, z, rad);
      }
      this.emitTube(P, N, ring, SEG + 1);
      ring += SEG + 1;
    }

    // ---- tail strand (verlet)
    toWorld(0, -s.bodyScale * 0.05, -s.bodyScale * 0.92, this.tmpA);
    const ax = s.x + this.tmpA.x, ay = s.bodyY + this.tmpA.y, az = s.z + this.tmpA.z;
    const seg = r * 0.17;
    const T = this.tail, TP = this.tailPrev;
    // teleport guard: if the body jumped (run start, fast-forward, revive) rebuild the tail where it is
    if (this.tailInit && Math.hypot(T[3] - ax, T[5] - az) > seg * TAIL_N * 1.5) this.tailInit = false;
    if (!this.tailInit) {
      for (let i = 0; i < TAIL_N; i++) {
        toWorld(0, 0, -i * seg, this.tmpB);
        T[i * 3] = ax + this.tmpB.x; T[i * 3 + 1] = Math.max(0.05, ay - i * seg * 0.3); T[i * 3 + 2] = az + this.tmpB.z;
      }
      TP.set(T);
      this.tailInit = true;
    }
    const h = Math.min(dt, 1 / 30);
    for (let i = 1; i < TAIL_N; i++) {
      const o = i * 3;
      const vx = (T[o] - TP[o]) * 0.9, vy = (T[o + 1] - TP[o + 1]) * 0.9, vz = (T[o + 2] - TP[o + 2]) * 0.9;
      TP[o] = T[o]; TP[o + 1] = T[o + 1]; TP[o + 2] = T[o + 2];
      T[o] += vx; T[o + 1] += vy - 9 * h * h; T[o + 2] += vz;
      // a gentle curl so it never hangs dead straight
      T[o] += Math.sin(this.time * 2.3 + i * 0.7) * r * 0.0025;
    }
    T[0] = ax; T[1] = ay; T[2] = az;
    for (let it = 0; it < 4; it++) {
      for (let i = 1; i < TAIL_N; i++) {
        const a = (i - 1) * 3, b = i * 3;
        const dx = T[b] - T[a], dy = T[b + 1] - T[a + 1], dz = T[b + 2] - T[a + 2];
        const d = Math.hypot(dx, dy, dz) || 1e-5;
        const k = (d - seg) / d;
        if (i === 1) { T[b] -= dx * k; T[b + 1] -= dy * k; T[b + 2] -= dz * k; }
        else { T[a] += dx * k * 0.5; T[a + 1] += dy * k * 0.5; T[a + 2] += dz * k * 0.5; T[b] -= dx * k * 0.5; T[b + 1] -= dy * k * 0.5; T[b + 2] -= dz * k * 0.5; }
        if (T[b + 1] < 0.04) T[b + 1] = 0.04;
      }
      T[0] = ax; T[1] = ay; T[2] = az;
    }
    for (let i = 0; i < TAIL_N; i++) {
      const u = i / (TAIL_N - 1);
      let rad = r * (0.12 * (1 - u) + 0.025);
      rad += r * 0.04 * Math.exp(-Math.pow((u - 0.93) / 0.06, 2)); // the drip forming at the end
      if (i === TAIL_N - 1) rad *= 0.3;
      this.ring(ring + i, T[i * 3] - s.x, T[i * 3 + 1], T[i * 3 + 2] - s.z, rad);
    }
    this.emitTube(P, N, ring, TAIL_N);
    ring += TAIL_N;
    this.dripT -= dt * (0.5 + Math.min(1.5, speed * 0.2));
    if (this.dripT <= 0 && !s.dead) {
      this.dripT = 1.5 + Math.random() * 2.5;
      const e = (TAIL_N - 1) * 3;
      this.onDrip?.(T[e], T[e + 1], T[e + 2], r * 0.12);
    }

    // ---- sticky strands between lifting feet and the ground
    for (let li = 0; li < LEGS; li++) {
      const f = this.feet[li];
      let alive = false;
      if (f.strand >= 0 && f.t >= 0) {
        f.strand += dt;
        const dx = f.px - f.ax, dz = f.pz - f.az, dy = f.y;
        const L = Math.hypot(dx, dy, dz);
        if (L > f.snapLen) {
          f.strand = -1;
          this.onDrip?.((f.ax + f.px) / 2, f.y * 0.35, (f.az + f.pz) / 2, r * 0.07);
        } else {
          alive = true;
          const thin = Math.sqrt(Math.max(0, 1 - L / f.snapLen));
          for (let k = 0; k <= STRAND_SEG; k++) {
            const u = k / STRAND_SEG;
            const sag = Math.sin(Math.PI * u) * L * 0.22 * (0.5 + 0.5 * thin);
            const x = f.ax + dx * u, z = f.az + dz * u, y = 0.02 + dy * u - sag;
            const rad = r * 0.032 * thin * (0.35 + 0.65 * Math.abs(2 * u - 1)) + 0.002;
            this.ring(ring + k, x - s.x, Math.max(0.01, y), z - s.z, rad);
          }
        }
      }
      if (!alive) for (let k = 0; k <= STRAND_SEG; k++) this.ring(ring + k, 0, -1, 0, 0);
      this.emitTube(P, N, ring, STRAND_SEG + 1);
      ring += STRAND_SEG + 1;
    }

    this.pos.needsUpdate = true;
    this.nor.needsUpdate = true;
    this.mesh.geometry.computeBoundingSphere();
  }

  private startStep(f: Foot, s: LimbState, speed: number) {
    const r = s.r;
    f.t = 0;
    f.sx = f.px; f.sz = f.pz;
    f.dur = Math.max(0.1, Math.min(0.26, 0.25 - speed * 0.016)) * (0.85 + 0.22 * Math.sqrt(r));
    f.lift = r * (0.3 + Math.min(0.22, speed * 0.03));
    // resin is sticky: the pad drags a strand up with it before it lets go
    f.strand = 0; f.ax = f.px; f.az = f.pz;
    f.snapLen = r * (0.35 + Math.random() * 0.3);
  }

  private ring(i: number, x: number, y: number, z: number, rad: number) {
    this.ringCenters[i * 3] = x; this.ringCenters[i * 3 + 1] = y; this.ringCenters[i * 3 + 2] = z;
    this.ringRadii[i] = rad;
  }

  /** Sweep RAD-gons along consecutive ring centres with a parallel-transported frame (no twisting). */
  private emitTube(P: Float32Array, N: Float32Array, start: number, n: number) {
    const C = this.ringCenters, R = this.ringRadii;
    const t = this.tmpT, nrm = this.tmpN, bin = this.tmpB, prevN = this.tmpPrevN;
    for (let k = 0; k < n; k++) {
      const i = start + k;
      const a = Math.max(start, i - 1), b = Math.min(start + n - 1, i + 1);
      t.set(C[b * 3] - C[a * 3], C[b * 3 + 1] - C[a * 3 + 1], C[b * 3 + 2] - C[a * 3 + 2]);
      if (t.lengthSq() < 1e-10) t.set(0, 1, 0);
      t.normalize();
      if (k === 0) {
        nrm.set(0, 1, 0);
        if (Math.abs(t.y) > 0.9) nrm.set(1, 0, 0);
        nrm.addScaledVector(t, -nrm.dot(t)).normalize();
      } else {
        nrm.copy(prevN).addScaledVector(t, -prevN.dot(t));
        if (nrm.lengthSq() < 1e-8) nrm.set(1, 0, 0).addScaledVector(t, -t.x);
        nrm.normalize();
      }
      prevN.copy(nrm);
      bin.crossVectors(t, nrm);
      const cx = C[i * 3], cy = C[i * 3 + 1], cz = C[i * 3 + 2], rad = R[i];
      for (let v = 0; v < RAD; v++) {
        const ang = (v / RAD) * Math.PI * 2;
        const ca = Math.cos(ang), sa = Math.sin(ang);
        const ox = nrm.x * ca + bin.x * sa, oy = nrm.y * ca + bin.y * sa, oz = nrm.z * ca + bin.z * sa;
        const o = (i * RAD + v) * 3;
        P[o] = cx + ox * rad; P[o + 1] = cy + oy * rad; P[o + 2] = cz + oz * rad;
        N[o] = ox; N[o + 1] = oy; N[o + 2] = oz;
      }
    }
  }
}
