import * as THREE from 'three';
import { makeRadialTexture } from './textures.ts';

/**
 * Presentation-only effects: CPU-simulated particle pools (additive sparks + lit goo), shockwave rings, ground decals,
 * flash lights. Everything is pooled and capped; nothing allocates per frame. The simulation never reads any of it.
 */

const PARTICLE_VS = /* glsl */ `
  attribute vec3 aColor; attribute float aSize; attribute float aAlpha;
  uniform float uScale;
  varying vec3 vColor; varying float vAlpha;
  void main(){
    vColor = aColor; vAlpha = aAlpha;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * uScale / max(0.1, -mv.z);
    gl_Position = projectionMatrix * mv;
  }`;

const SPARK_FS = /* glsl */ `
  varying vec3 vColor; varying float vAlpha;
  void main(){
    vec2 c = gl_PointCoord - 0.5;
    float d = dot(c, c) * 4.0;
    float a = exp(-d * 3.0) * vAlpha;
    if (a < 0.01) discard;
    gl_FragColor = vec4(vColor * a, a);
  }`;

// fake-lit glossy droplet: dark rim, bright specular dot — reads as sticky liquid, not as a light
const GOO_FS = /* glsl */ `
  varying vec3 vColor; varying float vAlpha;
  void main(){
    vec2 c = gl_PointCoord - 0.5;
    float d = length(c) * 2.0;
    if (d > 1.0) discard;
    float z = sqrt(1.0 - d * d);
    vec3 n = vec3(c.x * 2.0, -c.y * 2.0, z);
    float lam = clamp(dot(n, normalize(vec3(-0.4, 0.6, 0.7))), 0.0, 1.0);
    float spec = pow(clamp(dot(n, normalize(vec3(-0.3, 0.5, 1.0))), 0.0, 1.0), 24.0);
    vec3 col = vColor * (0.35 + 0.75 * lam) + spec * 0.9;
    gl_FragColor = vec4(col, vAlpha * smoothstep(1.0, 0.8, d));
  }`;

export class Particles {
  readonly points: THREE.Points;
  readonly cap: number;
  private n = 0;
  private x: Float32Array; private y: Float32Array; private z: Float32Array;
  private vx: Float32Array; private vy: Float32Array; private vz: Float32Array;
  private life: Float32Array; private max: Float32Array; private size: Float32Array;
  private grav: Float32Array; private drag: Float32Array; private ground: Uint8Array;
  private pos: THREE.BufferAttribute; private col: THREE.BufferAttribute; private sz: THREE.BufferAttribute; private al: THREE.BufferAttribute;
  readonly uniforms = { uScale: { value: 400 } };
  /** called when a goo particle lands (x, z, size) — used to leave decals */
  onLand: ((x: number, z: number, s: number, r: number, g: number, b: number) => void) | null = null;

  constructor(cap: number, goo: boolean) {
    this.cap = cap;
    const f = () => new Float32Array(cap);
    this.x = f(); this.y = f(); this.z = f(); this.vx = f(); this.vy = f(); this.vz = f();
    this.life = f(); this.max = f(); this.size = f(); this.grav = f(); this.drag = f(); this.ground = new Uint8Array(cap);
    const g = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(cap * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.col = new THREE.BufferAttribute(new Float32Array(cap * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.sz = new THREE.BufferAttribute(new Float32Array(cap), 1).setUsage(THREE.DynamicDrawUsage);
    this.al = new THREE.BufferAttribute(new Float32Array(cap), 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.pos); g.setAttribute('aColor', this.col); g.setAttribute('aSize', this.sz); g.setAttribute('aAlpha', this.al);
    g.setDrawRange(0, 0);
    const m = new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader: PARTICLE_VS, fragmentShader: goo ? GOO_FS : SPARK_FS,
      transparent: true, depthWrite: false, blending: goo ? THREE.NormalBlending : THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(g, m);
    this.points.frustumCulled = false;
    this.points.renderOrder = goo ? 1 : 3;
  }

  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, color: THREE.Color, gravity = 0, drag = 1, landDecal = false) {
    let i = this.n;
    if (i >= this.cap) { i = (Math.random() * this.cap) | 0; } else this.n++;
    this.x[i] = x; this.y[i] = y; this.z[i] = z; this.vx[i] = vx; this.vy[i] = vy; this.vz[i] = vz;
    this.life[i] = life; this.max[i] = life; this.size[i] = size; this.grav[i] = gravity; this.drag[i] = drag;
    this.ground[i] = landDecal ? 1 : 0;
    this.col.setXYZ(i, color.r, color.g, color.b);
  }

  /** Radial burst on the ground plane with an upward bias. */
  burst(x: number, z: number, n: number, speed: number, color: THREE.Color, size: number, life: number, opts: { y?: number; up?: number; gravity?: number; drag?: number; dir?: number; spread?: number; jitter?: number; decal?: boolean } = {}) {
    const y = opts.y ?? 0.5, up = opts.up ?? 0.5, spread = opts.spread ?? Math.PI * 2, jit = opts.jitter ?? 0.5;
    for (let k = 0; k < n; k++) {
      const a = (opts.dir ?? 0) + (Math.random() - 0.5) * spread;
      const s = speed * (1 - jit + Math.random() * jit * 2);
      this.emit(x, y, z, Math.cos(a) * s, (up + Math.random() * up) * speed * 0.6, Math.sin(a) * s,
        life * (0.6 + Math.random() * 0.8), size * (0.6 + Math.random() * 0.8), color, opts.gravity ?? 0, opts.drag ?? 2, opts.decal ?? false);
    }
  }

  update(dt: number) {
    const P = this.pos.array as Float32Array, S = this.sz.array as Float32Array, A = this.al.array as Float32Array, C = this.col.array as Float32Array;
    for (let i = 0; i < this.n; i++) {
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        const last = --this.n;
        if (i !== last) {
          this.x[i] = this.x[last]; this.y[i] = this.y[last]; this.z[i] = this.z[last];
          this.vx[i] = this.vx[last]; this.vy[i] = this.vy[last]; this.vz[i] = this.vz[last];
          this.life[i] = this.life[last]; this.max[i] = this.max[last]; this.size[i] = this.size[last];
          this.grav[i] = this.grav[last]; this.drag[i] = this.drag[last]; this.ground[i] = this.ground[last];
          C[i * 3] = C[last * 3]; C[i * 3 + 1] = C[last * 3 + 1]; C[i * 3 + 2] = C[last * 3 + 2];
        }
        i--;
        continue;
      }
      const k = Math.exp(-this.drag[i] * dt);
      this.vx[i] *= k; this.vz[i] *= k; this.vy[i] = this.vy[i] * k - this.grav[i] * dt;
      this.x[i] += this.vx[i] * dt; this.y[i] += this.vy[i] * dt; this.z[i] += this.vz[i] * dt;
      if (this.y[i] < 0.04 && this.vy[i] < 0) {
        if (this.ground[i] && this.onLand) { this.onLand(this.x[i], this.z[i], this.size[i], C[i * 3], C[i * 3 + 1], C[i * 3 + 2]); this.ground[i] = 0; this.life[i] = Math.min(this.life[i], 0.12); }
        this.y[i] = 0.04; this.vy[i] *= -0.3; this.vx[i] *= 0.5; this.vz[i] *= 0.5;
      }
      const t = this.life[i] / this.max[i];
      P[i * 3] = this.x[i]; P[i * 3 + 1] = this.y[i]; P[i * 3 + 2] = this.z[i];
      S[i] = this.size[i] * (0.4 + 0.6 * Math.min(1, t * 2.5));
      A[i] = Math.min(1, t * 3);
    }
    this.points.geometry.setDrawRange(0, this.n);
    this.pos.needsUpdate = true; this.sz.needsUpdate = true; this.al.needsUpdate = true; this.col.needsUpdate = true;
  }

  get count() { return this.n; }
  clear() { this.n = 0; this.points.geometry.setDrawRange(0, 0); }
}

// ---------------------------------------------------------------------------------------------------------------
// shockwave rings
// ---------------------------------------------------------------------------------------------------------------
const RING_FS = /* glsl */ `
  uniform float uT; uniform vec3 uColor; uniform float uSoft; uniform float uTime;
  varying vec2 vUv;
  void main(){
    vec2 c = vUv - 0.5; float d = length(c) * 2.0;
    float edge = 1.0 - uT * 0.15;
    float w = mix(0.14, 0.03, uT) * uSoft;
    float ring = smoothstep(edge - w, edge, d) * (1.0 - smoothstep(edge, edge + 0.015, d));
    // faint inner haze hugging the wavefront only (no flat flood-filled disc)
    float haze = smoothstep(edge - 0.35, edge, d) * step(d, edge) * 0.12;
    float a = (ring + haze) * pow(1.0 - uT, 1.5);
    float ang = atan(c.y, c.x);
    a *= 0.75 + 0.25 * sin(ang * 9.0 + uTime * 4.0);
    if (a < 0.005) discard;
    gl_FragColor = vec4(uColor * a, a);
  }`;

interface Ring { mesh: THREE.Mesh; t: number; dur: number; r: number; u: { uT: { value: number }; uColor: { value: THREE.Color }; uSoft: { value: number }; uTime: { value: number } } }

export class Rings {
  readonly group = new THREE.Group();
  private pool: Ring[] = [];
  constructor(n = 28) {
    const geo = new THREE.PlaneGeometry(2, 2); geo.rotateX(-Math.PI / 2);
    for (let i = 0; i < n; i++) {
      const u = { uT: { value: 1 }, uColor: { value: new THREE.Color() }, uSoft: { value: 1 }, uTime: { value: 0 } };
      const m = new THREE.ShaderMaterial({ uniforms: u, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }', fragmentShader: RING_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
      const mesh = new THREE.Mesh(geo, m);
      mesh.visible = false; mesh.renderOrder = 2; mesh.frustumCulled = false;
      this.group.add(mesh);
      this.pool.push({ mesh, t: 1, dur: 1, r: 1, u });
    }
  }
  spawn(x: number, z: number, r: number, color: THREE.Color | number, dur = 0.45, soft = 1, y = 0.06) {
    let best = this.pool[0];
    for (const p of this.pool) { if (!p.mesh.visible) { best = p; break; } if (p.t > best.t) best = p; }
    best.t = 0; best.dur = dur; best.r = r;
    best.u.uColor.value.set(color as THREE.Color);
    best.u.uSoft.value = soft;
    best.mesh.position.set(x, y, z);
    best.mesh.visible = true;
  }
  update(dt: number, time: number) {
    for (const p of this.pool) {
      if (!p.mesh.visible) continue;
      p.t += dt / p.dur;
      if (p.t >= 1) { p.mesh.visible = false; continue; }
      const e = 1 - (1 - p.t) ** 3;
      p.mesh.scale.setScalar(Math.max(0.01, p.r * (0.25 + 0.75 * e)));
      p.u.uT.value = p.t; p.u.uTime.value = time;
    }
  }
}

// ---------------------------------------------------------------------------------------------------------------
// ground decals (amber splats, ichor, scorch) — instanced quads that fade slowly
// ---------------------------------------------------------------------------------------------------------------
export class Decals {
  readonly mesh: THREE.InstancedMesh;
  private life: Float32Array;
  private base: Float32Array; // base scale
  private colors: THREE.Color[] = [];
  private next = 0;
  private m4 = new THREE.Matrix4(); private q = new THREE.Quaternion(); private v = new THREE.Vector3(); private s = new THREE.Vector3();
  private aLife: THREE.InstancedBufferAttribute;
  constructor(readonlyCap = 160) {
    const cap = readonlyCap;
    const geo = new THREE.PlaneGeometry(1, 1); geo.rotateX(-Math.PI / 2);
    this.aLife = new THREE.InstancedBufferAttribute(new Float32Array(cap), 1);
    geo.setAttribute('aLife', this.aLife);
    const tex = makeSplatTexture();
    const m = new THREE.MeshStandardMaterial({ map: tex, transparent: true, depthWrite: false, roughness: 0.15, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2 });
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aLife; varying float vLife;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLife = aLife;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vLife;')
        .replace('#include <map_fragment>', `#include <map_fragment>
          diffuseColor.a *= smoothstep(0.0, 0.3, vLife) * 0.85;
          if (diffuseColor.a < 0.01) discard;`);
    };
    this.mesh = new THREE.InstancedMesh(geo, m, cap);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1;
    this.mesh.receiveShadow = true;
    this.life = new Float32Array(cap);
    this.base = new Float32Array(cap);
    for (let i = 0; i < cap; i++) { this.m4.makeScale(0, 0, 0); this.mesh.setMatrixAt(i, this.m4); this.colors.push(new THREE.Color()); }
  }
  add(x: number, z: number, size: number, color: THREE.Color, life = 14) {
    const i = this.next; this.next = (this.next + 1) % this.life.length;
    this.life[i] = life; this.base[i] = size;
    this.q.setFromAxisAngle(this.v.set(0, 1, 0), Math.random() * Math.PI * 2);
    this.m4.compose(this.v.set(x, 0.025 + (i % 7) * 0.0015, z), this.q, this.s.set(size, 1, size * (0.8 + Math.random() * 0.4)));
    this.mesh.setMatrixAt(i, this.m4);
    this.mesh.setColorAt(i, color);
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
  update(dt: number) {
    const L = this.aLife.array as Float32Array;
    for (let i = 0; i < this.life.length; i++) { if (this.life[i] > 0) this.life[i] -= dt; L[i] = Math.max(0, this.life[i] / 4); }
    this.aLife.needsUpdate = true;
  }
}

function makeSplatTexture(): THREE.DataTexture {
  const S = 64, d = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S - 0.5, v = y / S - 0.5;
    const a = Math.atan2(v, u), r = Math.hypot(u, v) * 2;
    const edge = 0.62 + 0.18 * Math.sin(a * 5 + 1) + 0.1 * Math.sin(a * 11 + 2) + 0.06 * Math.sin(a * 17);
    // satellite droplets
    let blob = r < edge ? 1 : 0;
    for (let k = 0; k < 6; k++) { const ba = k * 1.13 + 0.4, br = 0.78 + (k % 3) * 0.06; const bx = Math.cos(ba) * br * 0.5, by = Math.sin(ba) * br * 0.5; if (Math.hypot(u - bx, v - by) < 0.045 + (k % 2) * 0.02) blob = 1; }
    const i = (y * S + x) * 4;
    const shade = 200 + 55 * (1 - r);
    d[i] = shade; d[i + 1] = shade; d[i + 2] = shade; d[i + 3] = blob * 255;
  }
  const t = new THREE.DataTexture(d, S, S);
  t.needsUpdate = true; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------------------------------------------------------------------------------------------------------------
// flash lights: fixed count (changing light counts recompiles every shader), intensities animate
// ---------------------------------------------------------------------------------------------------------------
export class FlashLights {
  readonly lights: THREE.PointLight[] = [];
  private t: number[] = [];
  private peak: number[] = [];
  private i = 0;
  constructor(n: number, group: THREE.Object3D) {
    for (let k = 0; k < n; k++) {
      const l = new THREE.PointLight(0xffaa55, 0, 9, 1.6);
      l.position.set(0, -50, 0);
      group.add(l); this.lights.push(l); this.t.push(1); this.peak.push(0);
    }
  }
  flash(x: number, z: number, color: THREE.Color | number, intensity: number, dist = 8) {
    if (!this.lights.length) return;
    const k = this.i++ % this.lights.length;
    const l = this.lights[k];
    l.position.set(x, 1.2, z); l.color.set(color as THREE.Color); l.distance = dist;
    this.t[k] = 0; this.peak[k] = intensity * 0.45;
  }
  update(dt: number) {
    for (let k = 0; k < this.lights.length; k++) {
      this.t[k] = Math.min(1, this.t[k] + dt * 5);
      this.lights[k].intensity = this.peak[k] * (1 - this.t[k]) ** 2;
    }
  }
}

export const glowTex = () => makeRadialTexture(64, 2.4);

// ---------------------------------------------------------------------------------------------------------------
// gibs: sewn-on button eyes and tufts of stuffing that fly off popped critters, bounce, settle and shrink away
// ---------------------------------------------------------------------------------------------------------------
export class Gibs {
  readonly group = new THREE.Group();
  private buttons: THREE.InstancedMesh;
  private chunks: THREE.InstancedMesh;
  private cap: number;
  private kind: Uint8Array; private x: Float32Array; private y: Float32Array; private z: Float32Array;
  private vx: Float32Array; private vy: Float32Array; private vz: Float32Array; private rx: Float32Array; private ry: Float32Array;
  private wx: Float32Array; private wy: Float32Array; private life: Float32Array; private size: Float32Array;
  private col: THREE.Color[] = [];
  private n = 0;
  private m4 = new THREE.Matrix4(); private q = new THREE.Quaternion(); private e = new THREE.Euler(); private v = new THREE.Vector3(); private s = new THREE.Vector3();
  constructor(cap = 160) {
    this.cap = cap;
    const f = () => new Float32Array(cap);
    this.kind = new Uint8Array(cap); this.x = f(); this.y = f(); this.z = f(); this.vx = f(); this.vy = f(); this.vz = f();
    this.rx = f(); this.ry = f(); this.wx = f(); this.wy = f(); this.life = f(); this.size = f();
    for (let i = 0; i < cap; i++) this.col.push(new THREE.Color());
    const disc = new THREE.CylinderGeometry(1, 1, 0.32, 14);
    this.buttons = new THREE.InstancedMesh(disc, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25, metalness: 0.1 }), cap);
    this.chunks = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7, flatShading: true }), cap);
    for (const m of [this.buttons, this.chunks]) {
      m.count = 0; m.frustumCulled = false; m.castShadow = false;
      m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3);
      this.group.add(m);
    }
  }
  /** kind 0 = button eye, 1 = stuffing chunk */
  spawn(kind: number, x: number, z: number, size: number, color: THREE.Color) {
    let i = this.n;
    if (i >= this.cap) i = (Math.random() * this.cap) | 0; else this.n++;
    const a = Math.random() * Math.PI * 2, sp = 2 + Math.random() * 3.5;
    this.kind[i] = kind; this.x[i] = x; this.y[i] = 0.5; this.z[i] = z;
    this.vx[i] = Math.cos(a) * sp; this.vz[i] = Math.sin(a) * sp; this.vy[i] = 4 + Math.random() * 4;
    this.rx[i] = Math.random() * 6; this.ry[i] = Math.random() * 6; this.wx[i] = (Math.random() - 0.5) * 24; this.wy[i] = (Math.random() - 0.5) * 24;
    this.life[i] = 2.2 + Math.random() * 1.2; this.size[i] = size;
    this.col[i].copy(color);
  }
  update(dt: number) {
    let nb = 0, nc = 0;
    for (let i = 0; i < this.n; i++) {
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        const l = --this.n;
        if (i !== l) {
          this.kind[i] = this.kind[l]; this.x[i] = this.x[l]; this.y[i] = this.y[l]; this.z[i] = this.z[l];
          this.vx[i] = this.vx[l]; this.vy[i] = this.vy[l]; this.vz[i] = this.vz[l]; this.rx[i] = this.rx[l]; this.ry[i] = this.ry[l];
          this.wx[i] = this.wx[l]; this.wy[i] = this.wy[l]; this.life[i] = this.life[l]; this.size[i] = this.size[l]; this.col[i].copy(this.col[l]);
        }
        i--; continue;
      }
      const r = this.size[i] * (this.kind[i] === 0 ? 0.32 : 0.8);
      this.vy[i] -= 18 * dt;
      this.x[i] += this.vx[i] * dt; this.y[i] += this.vy[i] * dt; this.z[i] += this.vz[i] * dt;
      this.rx[i] += this.wx[i] * dt; this.ry[i] += this.wy[i] * dt;
      if (this.y[i] < r) {
        this.y[i] = r;
        if (this.vy[i] < -1.5) { this.vy[i] *= -0.38; this.wx[i] *= 0.6; this.wy[i] *= 0.6; }
        else { this.vy[i] = 0; this.wx[i] *= 0.8; this.wy[i] *= 0.8; this.rx[i] += (Math.round(this.rx[i] / Math.PI) * Math.PI - this.rx[i]) * Math.min(1, dt * 8); }
        this.vx[i] *= Math.exp(-dt * 6); this.vz[i] *= Math.exp(-dt * 6);
      }
      const fade = Math.min(1, this.life[i] / 0.45);
      const sz = this.size[i] * fade;
      this.q.setFromEuler(this.e.set(this.rx[i], this.ry[i], 0));
      this.m4.compose(this.v.set(this.x[i], this.y[i], this.z[i]), this.q, this.s.set(sz, sz, sz));
      if (this.kind[i] === 0) { this.buttons.setMatrixAt(nb, this.m4); this.buttons.setColorAt(nb++, this.col[i]); }
      else { this.chunks.setMatrixAt(nc, this.m4); this.chunks.setColorAt(nc++, this.col[i]); }
    }
    for (const [m, c] of [[this.buttons, nb], [this.chunks, nc]] as const) {
      m.count = c; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }
  clear() { this.n = 0; this.buttons.count = 0; this.chunks.count = 0; }
}
