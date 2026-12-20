import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ENEMIES } from '../data/enemies.ts';
import type { World } from '../sim/world.ts';
import { Rng } from '../core/rng.ts';

/**
 * Cute-creepy procedural critters (button eyes, stitches, too many legs). One InstancedMesh per archetype; animation
 * is entirely in the vertex shader (gait, bob, wing flaps, breathing) driven by per-instance attributes, so 900
 * enemies cost 13 draw calls.
 *
 * Vertex attributes: color, aPart (0 body, 1 leg, 2 wing, 3 eye/glow, 4 tail), aSide (−1/1, gait phase offset).
 */

const C = (h: number) => new THREE.Color(h);

interface PartOpts { part?: number; side?: number; color: THREE.Color | ((p: THREE.Vector3) => THREE.Color) }

function part(g: THREE.BufferGeometry, o: PartOpts): THREE.BufferGeometry {
  const ng = g.index ? g.toNonIndexed() : g;
  ng.computeVertexNormals();
  const n = ng.attributes.position.count;
  const col = new Float32Array(n * 3), pa = new Float32Array(n), sd = new Float32Array(n);
  const v = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(ng.attributes.position, i);
    const c = typeof o.color === 'function' ? o.color(v) : o.color;
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    pa[i] = o.part ?? 0; sd[i] = o.side ?? 0;
  }
  ng.setAttribute('color', new THREE.BufferAttribute(col, 3));
  ng.setAttribute('aPart', new THREE.BufferAttribute(pa, 1));
  ng.setAttribute('aSide', new THREE.BufferAttribute(sd, 1));
  for (const k of Object.keys(ng.attributes)) if (!['position', 'normal', 'color', 'aPart', 'aSide'].includes(k)) ng.deleteAttribute(k);
  return ng;
}

const sphere = (r: number, w = 14, h = 10) => new THREE.SphereGeometry(r, w, h);
const at = (g: THREE.BufferGeometry, x: number, y: number, z: number) => { g.translate(x, y, z); return g; };
const sc = (g: THREE.BufferGeometry, x: number, y: number, z: number) => { g.scale(x, y, z); return g; };

function fuzz(g: THREE.BufferGeometry, amt: number, seed: number) {
  const r = new Rng(seed);
  const pos = g.attributes.position;
  const v = new THREE.Vector3();
  const cache = new Map<string, number>();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const k = `${v.x.toFixed(3)},${v.y.toFixed(3)},${v.z.toFixed(3)}`;
    let f = cache.get(k);
    if (f === undefined) { f = 1 + (r.next() - 0.5) * amt; cache.set(k, f); }
    pos.setXYZ(i, v.x * f, v.y * f, v.z * f);
  }
  return g;
}

/** A sewn-on button eye: dark disc with four holes; the other eye is a normal beady one. Classic creepy-cute. */
function buttonEye(x: number, y: number, z: number, r: number, color: number) {
  const disc = new THREE.CylinderGeometry(r, r, r * 0.35, 16);
  disc.rotateX(Math.PI / 2);
  const parts = [part(at(disc, x, y, z), { part: 3, color: C(color) })];
  for (let k = 0; k < 4; k++) {
    const h = sphere(r * 0.16, 6, 4);
    parts.push(part(at(h, x + (k % 2 ? 1 : -1) * r * 0.32, y + (k < 2 ? 1 : -1) * r * 0.32, z + r * 0.16), { part: 3, color: C(0x050505) }));
  }
  // cross stitch holding it on
  const s1 = new THREE.BoxGeometry(r * 2.2, r * 0.12, r * 0.12); s1.rotateZ(0.7);
  const s2 = new THREE.BoxGeometry(r * 2.2, r * 0.12, r * 0.12); s2.rotateZ(-0.7);
  parts.push(part(at(s1, x, y, z + r * 0.2), { color: C(0x201010) }), part(at(s2, x, y, z + r * 0.2), { color: C(0x201010) }));
  return parts;
}

function beadyEye(x: number, y: number, z: number, r: number, pupil = 0x050505, white = 0xf4efe6) {
  return [
    part(at(sphere(r, 12, 8), x, y, z), { part: 3, color: C(white) }),
    part(at(sc(sphere(r * 0.55, 10, 6), 1, 1, 0.6), x, y, z + r * 0.62), { part: 3, color: C(pupil) }),
    part(at(sphere(r * 0.18, 6, 4), x + r * 0.25, y + r * 0.3, z + r * 0.85), { part: 3, color: C(0xffffff) }),
  ];
}

function legs(n: number, len: number, thick: number, spread: number, y: number, color: THREE.Color, bend = 0.9) {
  const out: THREE.BufferGeometry[] = [];
  for (let i = 0; i < n; i++) {
    const side = i % 2 ? 1 : -1;
    const row = Math.floor(i / 2);
    const rows = Math.ceil(n / 2);
    const zOff = rows > 1 ? (row / (rows - 1) - 0.5) * spread : 0;
    const upper = new THREE.CylinderGeometry(thick, thick * 0.7, len, 5);
    upper.translate(0, len / 2, 0);
    upper.rotateZ(-side * bend);
    const lower = new THREE.CylinderGeometry(thick * 0.7, thick * 0.3, len * 1.1, 5);
    lower.translate(0, -len * 0.55, 0);
    lower.translate(side * Math.sin(bend) * len, Math.cos(bend) * len, 0);
    const leg = mergeGeometries([upper.toNonIndexed(), lower.toNonIndexed()])!;
    leg.translate(side * 0.2, y, zOff);
    out.push(part(leg, { part: 1, side: side * (row % 2 ? 1 : -1), color }));
  }
  return out;
}

function build(shape: string, body: number, accent: number): THREE.BufferGeometry {
  const B = C(body), A = C(accent);
  const shade = (base: THREE.Color, k = 0.5) => (p: THREE.Vector3) => base.clone().multiplyScalar(0.55 + Math.max(0, p.y) * k + 0.25);
  const P: THREE.BufferGeometry[] = [];
  switch (shape) {
    case 'mite': {
      P.push(part(fuzz(sc(sphere(0.5, 16, 12), 1, 0.85, 1), 0.18, 3), { color: shade(B) }));
      P.push(...buttonEye(0.16, 0.2, 0.42, 0.14, accent), ...beadyEye(-0.18, 0.22, 0.4, 0.1));
      P.push(...legs(6, 0.28, 0.035, 0.5, 0.05, B.clone().multiplyScalar(0.5)));
      // stitched smile
      for (let k = 0; k < 5; k++) P.push(part(at(new THREE.BoxGeometry(0.03, 0.09, 0.03), -0.12 + k * 0.06, -0.02 - Math.sin(k / 4 * Math.PI) * 0.04, 0.46), { color: C(0x1a0a0a) }));
      break;
    }
    case 'skitter': {
      P.push(part(sc(sphere(0.32, 12, 8), 1, 0.7, 1.2), { color: shade(B) }));
      P.push(part(at(sc(sphere(0.26, 10, 8), 1, 0.8, 1.1), 0, 0.05, -0.38), { color: shade(B.clone().multiplyScalar(0.7)) }));
      for (const s of [-1, 1]) for (const k of [0, 1]) P.push(part(at(sphere(0.045, 6, 4), s * (0.07 + k * 0.08), 0.14 + k * 0.04, 0.32), { part: 3, color: A }));
      P.push(...legs(8, 0.48, 0.025, 0.6, 0.05, B.clone().multiplyScalar(0.6), 0.7));
      break;
    }
    case 'bloat': {
      for (let k = 0; k < 4; k++) {
        const r = 0.55 - k * 0.1;
        P.push(part(at(sphere(r, 16, 12), 0, r * 0.85, 0.2 - k * 0.5), { color: shade(B.clone().lerp(C(0xffe0c0), 0.15 * (k % 2))) }));
      }
      // many little eyes on the head
      const r = new Rng(9);
      for (let k = 0; k < 7; k++) P.push(...beadyEye(r.range(-0.3, 0.3), r.range(0.5, 0.85), 0.62 + r.range(-0.05, 0.02), r.range(0.05, 0.09)));
      P.push(part(at(sc(sphere(0.2, 12, 8), 1.4, 0.6, 0.5), 0, 0.28, 0.65), { color: C(0x2a0808) }));
      break;
    }
    case 'ram': {
      P.push(part(at(sc(sphere(0.55, 16, 12, ), 1, 0.65, 1.25), 0, 0.35, -0.05), { color: (p) => B.clone().multiplyScalar(0.5 + p.y * 0.9).lerp(C(0x8a6a4a), Math.max(0, p.y - 0.5)) }));
      const horn = new THREE.ConeGeometry(0.14, 0.7, 8); horn.rotateX(Math.PI / 2 - 0.4);
      P.push(part(at(horn, 0, 0.55, 0.62), { color: C(0xe8d8b0) }));
      P.push(part(at(sc(sphere(0.28, 12, 8), 1, 0.8, 0.9), 0, 0.3, 0.55), { color: shade(B.clone().multiplyScalar(0.7)) }));
      P.push(...beadyEye(-0.15, 0.4, 0.72, 0.07, 0xff3a1a, 0xffe0a0), ...beadyEye(0.15, 0.4, 0.72, 0.07, 0xff3a1a, 0xffe0a0));
      P.push(...legs(6, 0.3, 0.05, 0.7, 0.15, B.clone().multiplyScalar(0.4)));
      break;
    }
    case 'spitter': {
      P.push(part(at(sc(sphere(0.5, 16, 12), 1.2, 0.7, 1), 0, 0.32, 0), { color: (p) => B.clone().lerp(A.clone().multiplyScalar(0.6), Math.max(0, p.y - 0.4) * 0.6).multiplyScalar(0.6 + p.y * 0.6) }));
      for (const s of [-1, 1]) P.push(part(at(sphere(0.17, 12, 8), s * 0.24, 0.62, 0.15), { color: shade(B) }), ...beadyEye(s * 0.24, 0.66, 0.26, 0.11, 0x0a0a0a, 0xfff0a0));
      P.push(part(at(sc(sphere(0.36, 14, 6), 1, 0.2, 0.5), 0, 0.25, 0.4), { color: C(0x1a0505) }));
      P.push(...legs(4, 0.28, 0.07, 0.6, 0.12, B.clone().multiplyScalar(0.5), 1.1));
      break;
    }
    case 'twin':
    case 'twinlet': {
      const small = shape === 'twinlet';
      const heads = small ? [0] : [-0.27, 0.27];
      for (const hx of heads) {
        P.push(part(at(fuzz(sphere(0.38, 14, 10), 0.08, 5), hx, 0.38, 0), { color: shade(B) }));
        P.push(...beadyEye(hx - 0.1, 0.5, 0.3, 0.09), ...buttonEye(hx + 0.12, 0.48, 0.32, 0.08, accent));
      }
      if (!small) for (let k = 0; k < 6; k++) P.push(part(at(new THREE.BoxGeometry(0.12, 0.025, 0.03), 0, 0.15 + k * 0.1, 0.33), { color: C(0x1a0505) }));
      P.push(...legs(4, 0.22, 0.04, 0.4, 0.1, B.clone().multiplyScalar(0.5)));
      break;
    }
    case 'shell': {
      P.push(part(at(sc(sphere(0.5, 14, 10), 1, 0.75, 1), 0, 0.35, -0.05), { color: shade(B) }));
      // front shell plates (frontal armour reads instantly)
      for (let k = 0; k < 3; k++) {
        const plate = new THREE.SphereGeometry(0.62 - k * 0.06, 16, 8, -1.1, 2.2, 0.3 + k * 0.35, 0.45);
        P.push(part(at(plate, 0, 0.32, 0.02), { color: (p) => A.clone().multiplyScalar(0.55 + p.y * 0.4) }));
      }
      P.push(...beadyEye(-0.12, 0.3, 0.55, 0.06), ...beadyEye(0.12, 0.3, 0.55, 0.06));
      P.push(...legs(4, 0.24, 0.06, 0.6, 0.12, B.clone().multiplyScalar(0.4)));
      break;
    }
    case 'popcap': {
      const stem = new THREE.CylinderGeometry(0.2, 0.26, 0.45, 10); stem.translate(0, 0.25, 0);
      P.push(part(stem, { color: C(0xe8d8c0) }));
      const cap = new THREE.SphereGeometry(0.48, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2); cap.scale(1, 0.75, 1); cap.translate(0, 0.45, 0);
      P.push(part(cap, { part: 4, color: (p) => (Math.sin(p.x * 18) * Math.sin(p.z * 18) > 0.6 ? C(0xfff0c0) : B.clone().multiplyScalar(0.8 + p.y * 0.3)) }));
      P.push(...beadyEye(-0.09, 0.3, 0.2, 0.06), ...beadyEye(0.09, 0.3, 0.2, 0.06));
      P.push(part(at(sc(sphere(0.07, 8, 6), 1.3, 0.6, 0.5), 0, 0.18, 0.24), { color: C(0x3a0a0a) }));
      break;
    }
    case 'weaver': {
      P.push(part(at(sc(fuzz(sphere(0.42, 14, 10), 0.25, 7), 1, 0.9, 1.3), 0, 0.42, -0.35), { color: (p) => (Math.sin(p.z * 12) > 0.7 ? A.clone() : B.clone().multiplyScalar(0.6 + p.y * 0.4)) }));
      P.push(part(at(sphere(0.25, 12, 8), 0, 0.35, 0.2), { color: shade(B) }));
      for (let k = 0; k < 4; k++) P.push(part(at(sphere(0.045, 6, 4), (k - 1.5) * 0.07, 0.45, 0.42), { part: 3, color: A }));
      P.push(...legs(8, 0.42, 0.03, 0.5, 0.25, B.clone().multiplyScalar(0.5), 0.6));
      break;
    }
    case 'moth': {
      P.push(part(at(sc(fuzz(sphere(0.22, 12, 8), 0.2, 2), 1, 1, 1.8), 0, 0.8, 0), { color: shade(C(0xd8d0c0)) }));
      for (const s of [-1, 1]) {
        const wing = new THREE.CircleGeometry(0.55, 16);
        wing.rotateX(-Math.PI / 2);
        wing.scale(1.1, 1, 0.8);
        wing.translate(s * 0.6, 0.82, 0.05);
        P.push(part(wing, { part: 2, side: s, color: (p) => {
          const dx = Math.abs(p.x) - 0.65, dz = p.z - 0.05;
          const eye = Math.hypot(dx, dz);
          return eye < 0.12 ? C(0x0a0a0a) : eye < 0.2 ? A.clone() : B.clone().multiplyScalar(0.7 + Math.abs(p.x) * 0.3);
        } }));
      }
      P.push(...beadyEye(-0.07, 0.86, 0.3, 0.06, 0x200030), ...beadyEye(0.07, 0.86, 0.3, 0.06, 0x200030));
      break;
    }
    case 'leech': {
      for (let k = 0; k < 6; k++) {
        const r = 0.34 - Math.abs(k - 2) * 0.04;
        P.push(part(at(sphere(r, 12, 8), 0, r * 0.8, 0.5 - k * 0.28), { part: k > 2 ? 4 : 0, color: shade(B.clone().lerp(C(0x5a1a2a), (k % 2) * 0.3)) }));
      }
      // round mouth full of teeth
      P.push(part(at(sc(sphere(0.24, 14, 8), 1, 1, 0.3), 0, 0.3, 0.8), { color: C(0x3a0508) }));
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2;
        const t = new THREE.ConeGeometry(0.03, 0.1, 4); t.rotateX(Math.PI / 2);
        P.push(part(at(t, Math.cos(a) * 0.17, 0.3 + Math.sin(a) * 0.17, 0.86), { color: C(0xfff0e0) }));
      }
      break;
    }
    case 'stalker': {
      const body = new THREE.CylinderGeometry(0.22, 0.4, 1.4, 10, 6);
      body.translate(0, 1.0, 0);
      P.push(part(fuzz(body, 0.12, 11), { color: (p) => B.clone().multiplyScalar(0.5 + p.y * 0.25) }));
      // bone mask
      const mask = new THREE.SphereGeometry(0.36, 14, 10, -1.2, 2.4, 0.2, 2.2);
      mask.scale(1, 1.25, 0.9);
      P.push(part(at(mask, 0, 1.75, 0.05), { color: C(0xe8e0d0) }));
      for (const s of [-1, 1]) P.push(part(at(sphere(0.07, 8, 6), s * 0.12, 1.8, 0.33), { part: 3, color: A }));
      // spikes along the back
      for (let k = 0; k < 5; k++) { const sp = new THREE.ConeGeometry(0.06, 0.4, 5); sp.rotateX(-0.6); P.push(part(at(sp, 0, 0.7 + k * 0.22, -0.3), { color: C(0x1a1010) })); }
      P.push(...legs(4, 0.55, 0.06, 0.4, 0.45, B.clone().multiplyScalar(0.4), 0.5));
      // long arms
      for (const s of [-1, 1]) { const arm = new THREE.CylinderGeometry(0.05, 0.03, 1.1, 5); arm.rotateZ(s * 0.25); P.push(part(at(arm, s * 0.42, 0.95, 0.15), { part: 1, side: s, color: B.clone().multiplyScalar(0.4) })); }
      break;
    }
    default:
      P.push(part(sphere(0.5), { color: B }));
  }
  const g = mergeGeometries(P, false)!;
  g.computeBoundingSphere();
  return g;
}

export class CreatureRenderer {
  readonly group = new THREE.Group();
  private meshes: THREE.InstancedMesh[] = [];
  private aFx: THREE.InstancedBufferAttribute[] = [];
  private shadows: THREE.InstancedMesh;
  readonly uniforms = { uTime: { value: 0 } };
  private m4 = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private s = new THREE.Vector3();
  private t = new THREE.Vector3();
  private up = new THREE.Vector3(0, 1, 0);
  private col = new THREE.Color();
  private cap: number;
  private corpses: { ty: number; x: number; z: number; yaw: number; s: number; t: number }[] = [];
  private lastTime = 0;

  /** Death pop: the body squashes flat and swells for a beat before it bursts (the burst itself is particles). */
  kill(ty: number, x: number, z: number, yaw: number) {
    if (this.corpses.length >= 64) this.corpses.shift();
    const def = ENEMIES[ty];
    if (!def) return;
    this.corpses.push({ ty, x, z, yaw, s: def.radius / 0.5, t: 0 });
  }

  constructor(cap: number, shadowTex: THREE.Texture) {
    this.cap = cap;
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.05 });
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = this.uniforms.uTime;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>
          attribute float aPart; attribute float aSide; attribute vec4 aFx; // flash, phase, moveSpeed, elite
          uniform float uTime;
          varying float vFlash; varying float vElite; varying float vPart;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vFlash = aFx.x; vElite = aFx.w; vPart = aPart;
          float ph = aFx.y + uTime * (6.0 + aFx.z * 3.0);
          float mv = clamp(aFx.z, 0.0, 1.5);
          if (aPart > 0.5 && aPart < 1.5) { // legs: alternating scuttle
            float sw = sin(ph * 1.6 + aSide * 1.7);
            transformed.z += sw * 0.12 * mv * clamp(transformed.y + 0.3, 0.0, 1.0);
            transformed.y += max(0.0, sw) * 0.05 * mv;
          }
          if (aPart > 1.5 && aPart < 2.5) { // wings: flap around the body axis
            float fl = sin(uTime * 14.0 + aFx.y * 3.0) * 0.9;
            float d = abs(transformed.x) - 0.15;
            transformed.y += fl * d * 0.9;
            transformed.x *= 1.0 - abs(fl) * 0.15;
          }
          if (aPart > 3.5) { // tails / caps sway
            transformed.x += sin(ph + transformed.z * 3.0) * 0.06;
          }
          // body bob + squash
          float bob = abs(sin(ph)) * 0.08 * mv;
          transformed.y *= 1.0 + sin(ph * 2.0) * 0.06 * mv + sin(uTime * 2.0 + aFx.y) * 0.025;
          transformed.y += bob;
          // hit reaction: swell
          transformed *= 1.0 + aFx.x * 0.18;`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uTime; varying float vFlash; varying float vElite; varying float vPart;')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          totalEmissiveRadiance += vec3(1.0, 0.95, 0.9) * vFlash * 1.4;
          totalEmissiveRadiance += diffuseColor.rgb * step(2.5, vPart) * step(vPart, 3.5) * 0.35; // eyes catch light
          totalEmissiveRadiance += vec3(1.0, 0.15, 0.1) * vElite * (0.25 + 0.15 * sin(uTime * 6.0));
          // cool moonlight rim: silhouettes separate from the ground even in a 300-critter crowd
          {
            float ndv = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
            totalEmissiveRadiance += vec3(0.32, 0.42, 0.62) * pow(1.0 - ndv, 3.0) * 0.55 * (1.0 - step(2.5, vPart) * step(vPart, 3.5));
          }`);
    };
    mat.customProgramCacheKey = () => 'creature';
    for (const def of ENEMIES) {
      const geo = build(def.shape, def.color, def.accent);
      const im = new THREE.InstancedMesh(geo, mat, cap);
      im.count = 0;
      im.castShadow = false;
      im.receiveShadow = false;
      im.frustumCulled = false;
      const fx = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
      fx.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('aFx', fx);
      im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3);
      this.meshes.push(im);
      this.aFx.push(fx);
      this.group.add(im);
    }
    // soft contact shadows (cheaper and softer than shadow-mapping hundreds of critters)
    const sm = new THREE.MeshBasicMaterial({ map: shadowTex, color: 0x000000, transparent: true, opacity: 0.55, depthWrite: false });
    const sg = new THREE.PlaneGeometry(1, 1); sg.rotateX(-Math.PI / 2);
    this.shadows = new THREE.InstancedMesh(sg, sm, cap);
    this.shadows.count = 0; this.shadows.frustumCulled = false; this.shadows.renderOrder = -0.5;
    this.group.add(this.shadows);
  }

  update(w: World, alpha: number, time: number, cullX: number, cullZ: number, cullR: number) {
    this.uniforms.uTime.value = time;
    const dt = Math.max(0, Math.min(0.1, time - this.lastTime));
    this.lastTime = time;
    const E = w.enemies;
    for (const m of this.meshes) m.count = 0;
    let sc = 0;
    for (let i = 0; i < E.count; i++) {
      if (E.hp[i] <= 0) continue;
      const x = E.px[i] + (E.x[i] - E.px[i]) * alpha, z = E.py[i] + (E.y[i] - E.py[i]) * alpha;
      if (Math.abs(x - cullX) > cullR || Math.abs(z - cullZ) > cullR * 0.85) continue;
      const ty = E.type[i];
      const m = this.meshes[ty];
      const k = m.count++;
      const r = E.radius[i];
      const def = ENEMIES[ty];
      const scale = r / def.radius * (def.radius / 0.5) ;
      this.q.setFromAxisAngle(this.up, Math.atan2(E.fx[i], E.fy[i]));
      // charging telegraph: rear back
      const wind = E.state[i] === 1 && (def.behavior === 'charge' || def.behavior === 'stalker') ? 1 : 0;
      this.s.set(scale * (1 + wind * 0.15), scale * (1 - wind * 0.2), scale * (1 + wind * 0.1));
      this.t.set(x, 0, z);
      this.m4.compose(this.t, this.q, this.s);
      m.setMatrixAt(k, this.m4);
      const sp = Math.hypot(E.x[i] - E.px[i], E.y[i] - E.py[i]) * 60 / Math.max(0.5, E.speed[i]);
      const fx = this.aFx[ty];
      fx.setXYZW(k, Math.min(1, E.flash[i]), (E.uid[i] % 97) * 0.37, E.freezeT[i] > 0 ? 0 : sp, E.elite[i]);
      // status tints
      if (E.freezeT[i] > 0) this.col.setRGB(0.55, 0.8, 1.4);
      else if (E.burnT[i] > 0) this.col.setRGB(1.4, 0.75, 0.45);
      else if (E.poisonT[i] > 0) this.col.setRGB(0.7, 1.3, 0.5);
      else if (E.shockT[i] > 0) this.col.setRGB(1.1, 1.1, 1.5);
      else if (E.buffT[i] > 0) this.col.setRGB(1.3, 0.9, 1.3);
      else this.col.setRGB(1, 1, 1);
      m.setColorAt(k, this.col);
      if (sc < this.cap) {
        this.t.set(x, 0.03, z);
        this.s.set(r * 2.6, 1, r * 2.2);
        this.q.identity();
        this.m4.compose(this.t, this.q, this.s);
        this.shadows.setMatrixAt(sc++, this.m4);
      }
    }
    for (let i = this.corpses.length - 1; i >= 0; i--) {
      const c = this.corpses[i];
      c.t += dt / 0.13;
      if (c.t >= 1) { this.corpses.splice(i, 1); continue; }
      const m = this.meshes[c.ty];
      if (m.count >= this.cap) continue;
      const k = m.count++;
      const e = Math.sin(c.t * Math.PI * 0.5);
      this.q.setFromAxisAngle(this.up, c.yaw);
      this.s.set(c.s * (1 + 0.5 * e), c.s * (1 - 0.55 * e), c.s * (1 + 0.5 * e));
      this.m4.compose(this.t.set(c.x, 0, c.z), this.q, this.s);
      m.setMatrixAt(k, this.m4);
      this.aFx[c.ty].setXYZW(k, 1, 0, 0, 0);
      m.setColorAt(k, this.col.setRGB(1.3, 1.2, 1.2));
    }
    this.shadows.count = sc;
    this.shadows.instanceMatrix.needsUpdate = true;
    for (let t = 0; t < this.meshes.length; t++) {
      const m = this.meshes[t];
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      this.aFx[t].needsUpdate = true;
    }
  }

  /** Geometry for a given archetype (used for the bestiary/journal previews). */
  static geometryFor(shape: string, body: number, accent: number) { return build(shape, body, accent); }
}
