import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ENEMIES, KIND_COLOR } from '../data/enemies.ts';
import type { World } from '../sim/world.ts';
import { Rng } from '../core/rng.ts';

/**
 * Cartoon microbes (viruses, bacteria, fungi, parasites) with angry faces, built from code. One InstancedMesh per archetype; animation
 * is entirely in the vertex shader (gait, bob, wing flaps, breathing) driven by per-instance attributes, so 900
 * enemies cost 13 draw calls.
 *
 * Vertex attributes: color, aPart (0 body, 1 leg, 2 wing, 3 eye/glow, 4 tail), aSide (−1/1, gait phase offset).
 */

const C = (h: number) => new THREE.Color(h);

interface PartOpts { part?: number; side?: number; color: THREE.Color | ((p: THREE.Vector3) => THREE.Color) }

function part(g: THREE.BufferGeometry, o: PartOpts): THREE.BufferGeometry {
  // smooth normals: computed on the indexed mesh (shared vertices) before un-indexing, so gummy microbes stay round
  if (g.index) g.computeVertexNormals();
  const ng = g.index ? g.toNonIndexed() : g;
  if (!g.index && !ng.attributes.normal) ng.computeVertexNormals();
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

// ---------------------------------------------------------------------------------------------- microbe kit
/** Points spread evenly over a sphere (golden spiral). */
function fib(n: number, i: number, out = new THREE.Vector3()) {
  const y = 1 - (i + 0.5) / n * 2, r = Math.sqrt(1 - y * y), a = i * 2.39996;
  return out.set(Math.cos(a) * r, y, Math.sin(a) * r);
}

/** Virus capsid spikes: stalk + knob, radially out of a sphere at (cx, cy, cz). */
function spikes(n: number, R: number, len: number, knob: number, stalk: THREE.Color, knobC: THREE.Color, cx: number, cy: number, cz: number, tag = 4) {
  const out: THREE.BufferGeometry[] = [];
  const up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion();
  for (let i = 0; i < n; i++) {
    const d = fib(n, i);
    if (d.z > 0.55 && Math.abs(d.y - 0.1) < 0.5 && Math.abs(d.x) < 0.6) continue; // keep the face clear
    q.setFromUnitVectors(up, d);
    const st = new THREE.CylinderGeometry(len * 0.12, len * 0.2, len, 5);
    st.translate(0, R + len * 0.5, 0); st.applyQuaternion(q); st.translate(cx, cy, cz);
    const kb = sphere(knob, 8, 6); kb.translate(0, R + len + knob * 0.5, 0); kb.applyQuaternion(q); kb.translate(cx, cy, cz);
    out.push(part(st, { part: tag, color: stalk }), part(kb, { part: tag, color: knobC }));
  }
  return out;
}

/** Big cartoon angry eyes with slanted brows; `mood` −1 worried … +1 furious. */
function angryEyes(x: number, y: number, z: number, r: number, gap: number, mood = 1, iris = 0xffd040) {
  const P: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    const ex = x + s * gap;
    P.push(part(at(sc(sphere(r, 14, 10), 1, 1.1, 0.7), ex, y, z), { part: 3, color: C(0xfdf6ea) }));
    P.push(part(at(sc(sphere(r * 0.58, 12, 8), 1, 1, 0.5), ex - s * r * 0.08, y - r * 0.05, z + r * 0.45), { part: 3, color: C(iris) }));
    P.push(part(at(sc(sphere(r * 0.3, 10, 6), 1, 1, 0.5), ex - s * r * 0.08, y - r * 0.05, z + r * 0.62), { part: 3, color: C(0x080404) }));
    P.push(part(at(sphere(r * 0.12, 6, 4), ex + r * 0.2, y + r * 0.3, z + r * 0.68), { part: 3, color: C(0xffffff) }));
    const brow = new THREE.BoxGeometry(r * 1.5, r * 0.28, r * 0.3);
    brow.rotateZ(-s * 0.45 * mood);
    P.push(part(at(brow, ex, y + r * 1.0 - mood * r * 0.05, z + r * 0.3), { color: C(0x1a0a0a) }));
  }
  return P;
}

/** A dark mouth with a row of white fangs (top) — the snarl that sells "germ". */
function fangMouth(x: number, y: number, z: number, w: number, open: number, teeth = 5) {
  const P: THREE.BufferGeometry[] = [];
  P.push(part(at(sc(sphere(w * 0.5, 14, 8), 1, open, 0.35), x, y, z), { color: C(0x3a0408) }));
  P.push(part(at(sc(sphere(w * 0.32, 10, 6), 1, open * 0.6, 0.3), x, y - w * open * 0.25, z + w * 0.04), { color: C(0xd04a5a) })); // tongue
  for (let k = 0; k < teeth; k++) {
    const tx = x + (k / (teeth - 1) - 0.5) * w * 0.78;
    const t = new THREE.ConeGeometry(w * 0.07, w * 0.2, 4); t.rotateX(Math.PI);
    P.push(part(at(t, tx, y + w * open * 0.36, z + w * 0.14), { color: C(0xfff6ea) }));
    if (open > 0.5 && k % 2 === 0) { const b = new THREE.ConeGeometry(w * 0.06, w * 0.16, 4); P.push(part(at(b, tx + w * 0.05, y - w * open * 0.34, z + w * 0.13), { color: C(0xfff6ea) })); }
  }
  return P;
}

/** A whip-like flagellum trailing behind (−z), as a tube; tagged as tail so the shader sways it. */
function flagellum(x: number, y: number, z: number, len: number, amp: number, waves: number, thick: number, color: THREE.Color, side = 0) {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    pts.push(new THREE.Vector3(x + Math.sin(t * Math.PI * 2 * waves) * amp * t + side * t * 0.2, y + Math.cos(t * Math.PI * 2 * waves) * amp * 0.4 * t, z - t * len));
  }
  return part(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, thick, 5), { part: 4, color });
}

const gloss = (base: THREE.Color, k = 0.55) => (p: THREE.Vector3) => base.clone().multiplyScalar(0.62 + Math.max(-0.2, p.y - 0.3) * k);
const spots = (base: THREE.Color, spot: THREE.Color, f = 14) => (p: THREE.Vector3) =>
  (Math.sin(p.x * f + 1.3) * Math.sin(p.y * f * 0.8) * Math.sin(p.z * f + 0.7) > 0.45 ? spot.clone() : base.clone().multiplyScalar(0.62 + Math.max(-0.2, p.y - 0.3) * 0.55));

function build(shape: string, body: number, accent: number): THREE.BufferGeometry {
  const B = C(body), A = C(accent);
  const dark = B.clone().multiplyScalar(0.45), light = B.clone().lerp(C(0xffffff), 0.35);
  const P: THREE.BufferGeometry[] = [];
  switch (shape) {
    case 'mite': { // common virus: green spiky capsid, furious face
      const y = 0.55;
      P.push(part(at(fuzz(sphere(0.4, 18, 14), 0.06, 3), 0, y, 0), { color: spots(B, light, 16) }));
      P.push(...spikes(22, 0.38, 0.14, 0.055, dark, light, 0, y, 0));
      P.push(...angryEyes(0, y + 0.1, 0.3, 0.1, 0.13, 1, 0xffd040), ...fangMouth(0, y - 0.13, 0.36, 0.26, 0.7));
      break;
    }
    case 'skitter': { // bacillus with a flagellum: blue capsule, cheeky
      const cap = new THREE.CapsuleGeometry(0.2, 0.46, 6, 14); cap.rotateX(Math.PI / 2);
      P.push(part(at(cap, 0, 0.42, 0), { color: spots(B, light, 18) }));
      for (let k = 0; k < 10; k++) { const d = fib(10, k); if (d.z > 0.4) continue; const h = new THREE.CylinderGeometry(0.008, 0.008, 0.12, 3); h.rotateX(Math.PI / 2 * d.x); h.translate(d.x * 0.21, 0.42 + d.y * 0.21, d.z * 0.4); P.push(part(h, { part: 4, color: dark })); }
      P.push(flagellum(0, 0.42, -0.42, 0.9, 0.1, 2.2, 0.025, dark), flagellum(0.06, 0.46, -0.4, 0.7, 0.08, 1.6, 0.02, dark, 0.6));
      P.push(...angryEyes(0, 0.5, 0.36, 0.075, 0.09, 0.6, 0xc0ff6a), ...fangMouth(0, 0.35, 0.4, 0.15, 0.45, 4));
      break;
    }
    case 'bloat': { // budding yeast: big cream cell with buds
      P.push(part(at(sphere(0.55, 20, 16), 0, 0.62, 0), { color: spots(B, B.clone().multiplyScalar(0.8), 9) }));
      P.push(part(at(sphere(0.26, 14, 10), 0.5, 0.95, -0.2), { color: gloss(light) }), part(at(sphere(0.17, 12, 8), -0.44, 1.02, -0.32), { color: gloss(light) }));
      P.push(part(at(sphere(0.1, 8, 6), 0.68, 1.16, -0.26), { color: gloss(light) }));
      for (let k = 0; k < 6; k++) { const d = fib(6, k); P.push(part(at(sc(sphere(0.07, 8, 6), 1, 0.4, 1), d.x * 0.52, 0.62 + d.y * 0.52, d.z * 0.52 - 0.05), { color: dark })); } // bud scars
      P.push(...angryEyes(0, 0.75, 0.46, 0.11, 0.15, 0.3, 0xff9a3a), ...fangMouth(0, 0.48, 0.5, 0.3, 0.55, 6));
      break;
    }
    case 'ram': { // spirochete: an orange corkscrew that drills forward
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 60; i++) { const t = i / 60; pts.push(new THREE.Vector3(Math.cos(t * Math.PI * 9) * 0.16, 0.42 + Math.sin(t * Math.PI * 9) * 0.16, 0.45 - t * 1.35)); }
      P.push(part(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 140, 0.085, 8), { part: 4, color: (p) => B.clone().multiplyScalar(0.6 + (p.y - 0.26) * 1.2) }));
      P.push(part(at(sc(sphere(0.2, 14, 10), 1, 1, 1.1), 0, 0.42, 0.52), { color: gloss(B) }));
      P.push(...angryEyes(0, 0.5, 0.64, 0.07, 0.085, 1, 0xffe06a), ...fangMouth(0, 0.36, 0.68, 0.14, 0.6, 4));
      break;
    }
    case 'spitter': { // toxin-making bacterium: lime capsule, glowing toxin blisters, big open mouth
      const cap = new THREE.CapsuleGeometry(0.3, 0.3, 6, 14); cap.rotateX(Math.PI / 2 - 0.25);
      P.push(part(at(cap, 0, 0.5, -0.05), { color: gloss(B) }));
      for (let k = 0; k < 7; k++) { const d = fib(7, k); if (d.z > 0.3) continue; P.push(part(at(sphere(0.07 + (k % 3) * 0.02, 8, 6), d.x * 0.3, 0.5 + d.y * 0.32, d.z * 0.42 - 0.05), { part: 3, color: A })); }
      P.push(...angryEyes(0, 0.7, 0.33, 0.085, 0.11, 0.8, 0xff5a3a), ...fangMouth(0, 0.44, 0.42, 0.24, 1, 5));
      break;
    }
    case 'twin':
    case 'twinlet': { // diplococcus (two cocci mid-division) / a single coccus
      const small = shape === 'twinlet';
      const cs = small ? [0] : [-0.25, 0.25];
      for (const cx of cs) {
        P.push(part(at(fuzz(sphere(0.3, 16, 12), 0.04, 5 + cx * 10), cx, 0.45, 0), { color: spots(B, light, 20) }));
        P.push(...angryEyes(cx, 0.52, 0.24, 0.065, 0.075, cx < 0 ? 1 : 0.4, 0xffffff), ...fangMouth(cx, 0.36, 0.27, 0.13, 0.5, 4));
      }
      if (!small) P.push(part(at(sc(sphere(0.12, 10, 8), 1.2, 1.6, 1.4), 0, 0.45, 0), { color: B.clone().multiplyScalar(0.8) })); // the pinch
      break;
    }
    case 'shell': { // endospore: tough coat on the front, soft core behind
      P.push(part(at(sc(sphere(0.42, 16, 12), 1, 0.9, 1.15), 0, 0.48, -0.05), { color: gloss(B) }));
      for (let k = 0; k < 3; k++) {
        const plate = new THREE.SphereGeometry(0.56 - k * 0.05, 18, 8, -1.15, 2.3, 0.3 + k * 0.38, 0.5);
        P.push(part(at(plate, 0, 0.46, 0.0), { color: (p) => A.clone().multiplyScalar(0.5 + p.y * 0.35) }));
      }
      P.push(...angryEyes(0, 0.5, 0.5, 0.06, 0.1, 1, 0xff6a3a));
      break;
    }
    case 'popcap': { // a body cell taken over by a virus — swollen, sick, about to burst
      P.push(part(at(fuzz(sphere(0.44, 18, 14), 0.05, 2), 0, 0.5, 0), { color: (p) => B.clone().multiplyScalar(0.7 + p.y * 0.35) }));
      for (let k = 0; k < 9; k++) { // virions pushing through the membrane
        const d = fib(9, k); if (d.z > 0.5) continue;
        const cx = d.x * 0.42, cy = 0.5 + d.y * 0.42, cz = d.z * 0.42;
        P.push(part(at(sphere(0.085, 10, 8), cx, cy, cz), { part: 3, color: C(0x7ad84a) }), ...spikes(8, 0.08, 0.04, 0.018, C(0x3a7a20), C(0xb0ff7a), cx, cy, cz, 3));
      }
      // dizzy, sick face
      for (const s of [-1, 1]) for (const r of [0.07, 0.045]) P.push(part(at(new THREE.TorusGeometry(r, 0.012, 4, 14), s * 0.12, 0.58, 0.42), { part: 3, color: C(0x2a0a14) }));
      P.push(part(at(sc(sphere(0.07, 10, 6), 1.4, 0.7, 0.4), 0, 0.4, 0.43), { color: C(0x3a0a14) }));
      break;
    }
    case 'weaver': { // biofilm: a slimy green mat full of rod bacteria
      P.push(part(at(sc(fuzz(sphere(0.5, 16, 12), 0.22, 7), 1.3, 0.55, 1.3), 0, 0.3, 0), { color: (p) => B.clone().multiplyScalar(0.5 + p.y * 0.8) }));
      const rr = new Rng(4);
      for (let k = 0; k < 9; k++) {
        const c = new THREE.CapsuleGeometry(0.045, 0.14, 3, 6); c.rotateZ(rr.range(-1.5, 1.5)); c.rotateX(rr.range(-0.5, 0.5));
        P.push(part(at(c, rr.range(-0.45, 0.45), 0.42 + rr.range(0, 0.12), rr.range(-0.45, 0.35)), { part: 3, color: A }));
      }
      P.push(...angryEyes(0, 0.5, 0.42, 0.075, 0.1, 0.8, 0xe0ff6a), ...fangMouth(0, 0.33, 0.5, 0.2, 0.5, 5));
      break;
    }
    case 'moth': { // giardia: pear-shaped, two nuclei that look like eyes, flagella streaming back
      const body = sphere(0.36, 18, 12); body.scale(1, 0.5, 1.25);
      displace2(body, (p) => { p.x *= 1 - Math.max(0, -p.z) * 0.9; });
      P.push(part(at(body, 0, 0.8, 0), { color: gloss(B, 0.9) }));
      // ventral disc rims as "wings" so the flap animation reads as the disc pulsing
      for (const s of [-1, 1]) { const w = new THREE.CircleGeometry(0.2, 14); w.rotateX(-Math.PI / 2); w.translate(s * 0.28, 0.76, 0.08); P.push(part(w, { part: 2, side: s, color: light })); }
      P.push(...angryEyes(0, 0.92, 0.2, 0.085, 0.11, -0.4, 0x6a3aff));
      P.push(part(at(sc(new THREE.TorusGeometry(0.08, 0.018, 4, 12, Math.PI), 1, 0.7, 1), 0, 0.84, 0.36), { color: C(0x2a0a3a) })); // the famous "smile"
      for (const s of [-1, 1]) for (const k of [0, 1]) P.push(flagellum(s * (0.06 + k * 0.05), 0.8, -0.35, 0.55 + k * 0.15, 0.06, 1.5, 0.014, dark, s * 0.5));
      break;
    }
    case 'leech': { // hookworm: segmented pale worm, round hooked mouth
      for (let k = 0; k < 7; k++) {
        const r = 0.3 - Math.abs(k - 2) * 0.03;
        P.push(part(at(sphere(r, 12, 8), 0, 0.3 + Math.sin(k * 0.9) * 0.04, 0.55 - k * 0.26), { part: k > 2 ? 4 : 0, color: gloss(B.clone().lerp(C(0x8a3a3a), (k % 2) * 0.25)) }));
      }
      P.push(part(at(sc(sphere(0.22, 14, 8), 1, 1, 0.3), 0, 0.32, 0.84), { color: C(0x3a0508) }));
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        const t = new THREE.ConeGeometry(0.03, 0.1, 4); t.rotateX(Math.PI / 2);
        P.push(part(at(t, Math.cos(a) * 0.15, 0.32 + Math.sin(a) * 0.15, 0.9), { color: C(0xfff0e0) }));
      }
      P.push(...angryEyes(0, 0.62, 0.62, 0.06, 0.09, 1, 0xff4a4a));
      break;
    }
    case 'stalker': { // giant amoeba: lumpy blob with pseudopods and a visible nucleus
      P.push(part(at(sc(fuzz(sphere(0.62, 20, 16), 0.2, 11), 1.15, 0.85, 1.1), 0, 0.68, 0), { color: (p) => B.clone().multiplyScalar(0.55 + p.y * 0.4) }));
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2 + 0.3;
        const pod = new THREE.CapsuleGeometry(0.16, 0.45, 4, 8); pod.rotateZ(Math.PI / 2); pod.rotateY(-a);
        P.push(part(at(pod, Math.cos(a) * 0.62, 0.32, Math.sin(a) * 0.62), { part: 1, side: k % 2 ? 1 : -1, color: gloss(B) }));
      }
      P.push(part(at(sphere(0.24, 12, 8), -0.2, 1.05, -0.2), { color: C(0x3a2a6a) })); // nucleus bulge
      P.push(...angryEyes(0, 0.95, 0.55, 0.13, 0.17, 1, 0xff3a3a), ...fangMouth(0, 0.62, 0.66, 0.36, 0.8, 7));
      break;
    }
    default:
      P.push(part(sphere(0.5), { color: B }));
  }
  const g = mergeGeometries(P, false)!;
  g.computeBoundingSphere();
  return g;
}

function displace2(g: THREE.BufferGeometry, fn: (p: THREE.Vector3) => void) {
  const pos = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i); fn(v); pos.setXYZ(i, v.x, v.y, v.z); }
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
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.0 });
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = this.uniforms.uTime;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>
          attribute float aPart; attribute float aSide; attribute vec4 aFx; // flash, phase, moveSpeed, elite
          attribute vec3 aRim; // pathogen-class colour
          uniform float uTime;
          varying float vFlash; varying float vElite; varying float vPart; varying vec3 vRim;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vFlash = aFx.x; vElite = aFx.w; vPart = aPart; vRim = aRim;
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
        .replace('#include <common>', '#include <common>\nuniform float uTime; varying float vFlash; varying float vElite; varying float vPart; varying vec3 vRim;')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          totalEmissiveRadiance += vec3(1.0, 0.95, 0.9) * vFlash * 1.4;
          totalEmissiveRadiance += diffuseColor.rgb * step(2.5, vPart) * step(vPart, 3.5) * 0.35; // eyes catch light
          totalEmissiveRadiance += vec3(1.0, 0.15, 0.1) * vElite * (0.25 + 0.15 * sin(uTime * 6.0));
          // READABILITY: living things own an ink outline + a class-coloured rim glow (virus green, bacteria violet,
          // fungus yellow, parasite orange). The environment never gets either, so a microbe pops off any floor.
          {
            float ndv = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
            float notEye = 1.0 - step(2.5, vPart) * step(vPart, 3.5);
            float ink = (1.0 - smoothstep(0.1, 0.24, ndv)) * notEye;
            float band = smoothstep(0.1, 0.24, ndv) * (1.0 - smoothstep(0.24, 0.6, ndv)) * notEye;
            // gummy microbe skin: light scatters through the membrane
            totalEmissiveRadiance += diffuseColor.rgb * (0.14 + pow(1.0 - ndv, 2.0) * 0.35) * notEye;
            totalEmissiveRadiance += vRim * band * (0.55 + 0.15 * sin(uTime * 5.0 + vFlash));
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.02, 0.01, 0.03), ink * 0.92);
            totalEmissiveRadiance *= 1.0 - ink * 0.9;
          }`);
    };
    mat.customProgramCacheKey = () => 'creature';
    for (const def of ENEMIES) {
      const geo = build(def.shape, def.color, def.accent);
      const rim = new THREE.Color(KIND_COLOR[def.kind]);
      const nv = geo.attributes.position.count, ra = new Float32Array(nv * 3);
      for (let i = 0; i < nv; i++) { ra[i * 3] = rim.r; ra[i * 3 + 1] = rim.g; ra[i * 3 + 2] = rim.b; }
      geo.setAttribute('aRim', new THREE.BufferAttribute(ra, 3));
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

  /** Static line-up for the visual QA harness (no World needed). */
  lineup(items: { ty: number; x: number; z: number; yaw: number }[], time: number) {
    this.uniforms.uTime.value = time;
    for (const m of this.meshes) m.count = 0;
    let sc = 0;
    for (const it of items) {
      const m = this.meshes[it.ty], k = m.count++, def = ENEMIES[it.ty];
      const s = def.radius / 0.5;
      this.q.setFromAxisAngle(this.up, it.yaw);
      this.m4.compose(this.t.set(it.x, 0, it.z), this.q, this.s.set(s, s, s));
      m.setMatrixAt(k, this.m4);
      this.aFx[it.ty].setXYZW(k, 0, it.ty * 0.7, 0.6, 0);
      m.setColorAt(k, this.col.setRGB(1, 1, 1));
      this.m4.compose(this.t.set(it.x, 0.03, it.z), this.q.identity(), this.s.set(def.radius * 2.6, 1, def.radius * 2.2));
      this.shadows.setMatrixAt(sc++, this.m4);
    }
    this.shadows.count = sc; this.shadows.instanceMatrix.needsUpdate = true;
    for (let t = 0; t < this.meshes.length; t++) { this.meshes[t].instanceMatrix.needsUpdate = true; if (this.meshes[t].instanceColor) this.meshes[t].instanceColor!.needsUpdate = true; this.aFx[t].needsUpdate = true; }
  }

  /** Geometry for a given archetype (used for the bestiary/journal previews). */
  static geometryFor(shape: string, body: number, accent: number) { return build(shape, body, accent); }
}
