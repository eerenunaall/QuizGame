import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Rng } from '../core/rng.ts';
import { fbm } from '../core/math.ts';
import type { BiomeDef } from '../data/biomes.ts';

/**
 * Procedural prop generators. Each returns several geometric variants so instanced props never look cloned.
 * Every geometry carries: position, normal, color, aGlow (emissive weight), aSway (wind weight).
 */

type ColorFn = (p: THREE.Vector3, n: THREE.Vector3) => THREE.Color;

const tmpP = new THREE.Vector3();
const tmpN = new THREE.Vector3();

function paint(geo: THREE.BufferGeometry, color: ColorFn, glow: (p: THREE.Vector3, n: THREE.Vector3) => number = () => 0, sway: (p: THREE.Vector3) => number = () => 0): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (!g.attributes.normal) g.computeVertexNormals();
  const pos = g.attributes.position, nor = g.attributes.normal;
  const n = pos.count;
  const col = new Float32Array(n * 3), gl = new Float32Array(n), sw = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    tmpP.fromBufferAttribute(pos, i);
    tmpN.fromBufferAttribute(nor, i);
    const c = color(tmpP, tmpN);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    gl[i] = glow(tmpP, tmpN);
    sw[i] = sway(tmpP);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aGlow', new THREE.BufferAttribute(gl, 1));
  g.setAttribute('aSway', new THREE.BufferAttribute(sw, 1));
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color', 'aGlow', 'aSway'].includes(k)) g.deleteAttribute(k);
  return g;
}

function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const m = mergeGeometries(parts, false);
  if (!m) throw new Error('merge failed');
  m.computeBoundingSphere();
  return m;
}

function displace(geo: THREE.BufferGeometry, fn: (p: THREE.Vector3) => void): THREE.BufferGeometry {
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    tmpP.fromBufferAttribute(pos, i);
    fn(tmpP);
    pos.setXYZ(i, tmpP.x, tmpP.y, tmpP.z);
  }
  geo.computeVertexNormals();
  if (!geo.index) smoothNormals(geo);
  return geo;
}

/** Smooth normals for non-indexed geometry: average face normals of coincident vertices (organic, not chiselled). */
function smoothNormals(geo: THREE.BufferGeometry) {
  const pos = geo.attributes.position, nor = geo.attributes.normal;
  const acc = new Map<string, THREE.Vector3>();
  const key = (i: number) => `${pos.getX(i).toFixed(4)},${pos.getY(i).toFixed(4)},${pos.getZ(i).toFixed(4)}`;
  for (let i = 0; i < pos.count; i++) {
    const k = key(i);
    let a = acc.get(k); if (!a) { a = new THREE.Vector3(); acc.set(k, a); }
    a.x += nor.getX(i); a.y += nor.getY(i); a.z += nor.getZ(i);
  }
  for (const a of acc.values()) a.normalize();
  for (let i = 0; i < pos.count; i++) { const a = acc.get(key(i))!; nor.setXYZ(i, a.x, a.y, a.z); }
  nor.needsUpdate = true;
}

const C = (hex: number) => new THREE.Color(hex);
const mix = (a: THREE.Color, b: THREE.Color, t: number) => a.clone().lerp(b, Math.max(0, Math.min(1, t)));

export interface PropPalette { stoneA: THREE.Color; stoneB: THREE.Color; moss: THREE.Color; crack: THREE.Color; bone: THREE.Color; wood: THREE.Color; cap: THREE.Color; capGlow: THREE.Color; plaque?: boolean; organ?: string }

export function paletteFor(b: BiomeDef): PropPalette {
  return {
    stoneA: C(b.stoneA).multiplyScalar(1.5), stoneB: C(b.stoneB).multiplyScalar(1.3), moss: C(b.moss).multiplyScalar(1.3), crack: C(b.crack),
    bone: C(0xd8cbb0), wood: b.id === 'kidney' ? C(0xc8806a) : b.id === 'stomach' ? C(0x7a3a28) : b.cells ? C(0x5a0e18) : C(0x3a2a20), cap: b.id === 'caldera' ? C(0x8a2a1a) : b.id === 'glasshollow' ? C(0x4a3aa0) : C(0x9a3a50),
    capGlow: b.id === 'caldera' ? C(0xffa040) : b.id === 'glasshollow' ? C(0xc0a0ff) : C(0xffb0c0),
    // in a blood vessel the "rocks" are fatty plaques stuck to the wall (atherosclerosis)
    plaque: !!b.cells,
    organ: b.id,
  };
}

function stoneColor(pal: PropPalette, seed: number, mossUp = 0.55): ColorFn {
  return (p, n) => {
    const v = fbm(p.x * 2.2 + seed, p.z * 2.2 + p.y * 1.7, 3, seed | 0);
    let c = mix(pal.stoneB, pal.stoneA, v * 1.3);
    const mossT = (n.y - mossUp) * 3 + (fbm(p.x * 3, p.z * 3 + p.y, 2, 7) - 0.5) * 2;
    c = mix(c, pal.moss, mossT);
    // ambient occlusion toward the base
    c.multiplyScalar(0.55 + 0.45 * Math.min(1, Math.max(0, p.y + 0.15) * 1.4));
    return c;
  };
}

/** Fatty plaque on the vessel wall: a low cream-yellow mound made of bulging fat globules, its rim fused into
 * the pink wall tissue. */
function plaqueVariant(pal: PropPalette, seed: number): THREE.BufferGeometry {
  const r = new Rng(seed);
  const g = new THREE.IcosahedronGeometry(1, 4);
  const sx = r.range(0.7, 1.2), sz = r.range(0.6, 1.0), sy = r.range(0.25, 0.4);
  const glob = (x: number, y: number, z: number) => {
    // smooth globule bumps: product of sines at an irrational rotation (no grid look)
    const a = Math.sin(x * 7.1 + seed) * Math.sin(z * 6.3 - y * 3.1 + seed * 0.7) * Math.sin(y * 7.7 + x * 2.3);
    return Math.max(0, a) ** 0.6;
  };
  displace(g, (p) => {
    const n = fbm(p.x * 1.4 + seed, p.z * 1.4 + p.y, 3, seed);
    p.multiplyScalar(0.85 + n * 0.25 + glob(p.x, p.y, p.z) * 0.07);
    p.x *= sx; p.z *= sz; p.y *= sy;
    if (p.y < 0) p.y *= 0.1;
    p.y += 0.04;
  });
  const fat = C(0xe8d4a8), deep = C(0xb07848), wall = pal.stoneA.clone().multiplyScalar(1.2);
  return paint(g, (p) => {
    const v = glob(p.x / sx, p.y / sy, p.z / sz);
    let c = mix(deep, fat, 0.35 + v * 0.9);
    c = mix(wall, c, Math.min(1, Math.max(0, p.y * 6 - 0.1)));
    return c;
  }, () => 0);
}

export function rockVariant(pal: PropPalette, seed: number): THREE.BufferGeometry {
  if (pal.plaque) return plaqueVariant(pal, seed);
  const r = new Rng(seed);
  const g = new THREE.IcosahedronGeometry(1, 3);
  const sx = r.range(0.8, 1.4), sy = r.range(0.55, 1.0), sz = r.range(0.8, 1.3);
  displace(g, (p) => {
    const n = fbm(p.x * 1.6 + seed, p.y * 1.6 + p.z * 1.3, 4, seed);
    const k = 0.78 + n * 0.42; // soft, swollen tissue lumps (no chiselled planes)
    p.multiplyScalar(k);
    p.x *= sx; p.y *= sy; p.z *= sz;
    if (p.y < -0.05) p.y = -0.05 + (p.y + 0.05) * 0.15; // sink into ground
    p.y += 0.12;
  });
  return paint(g, stoneColor(pal, seed), (p) => (pal.crack.r + pal.crack.g > 1.4 ? 0 : 0) * p.y);
}

export function pillarVariant(pal: PropPalette, seed: number): THREE.BufferGeometry {
  const r = new Rng(seed);
  const h = r.range(2.6, 4.4);
  const broken = r.chance(0.7);
  const parts: THREE.BufferGeometry[] = [];
  const base = new THREE.CylinderGeometry(0.78, 0.86, 0.36, 10, 1);
  base.translate(0, 0.18, 0);
  parts.push(paint(base, stoneColor(pal, seed + 1, 0.3)));
  const shaft = new THREE.CylinderGeometry(0.52, 0.6, h, 16, 12, false);
  shaft.translate(0, h / 2 + 0.36, 0);
  const cut = broken ? r.range(0.25, 0.6) : 0;
  const tilt = r.range(-1, 1);
  displace(shaft, (p) => {
    const a = Math.atan2(p.z, p.x);
    const flute = 1 - 0.06 * Math.pow(Math.abs(Math.sin(a * 6)), 0.6);
    const chip = 1 - 0.18 * Math.max(0, fbm(p.x * 3 + seed, p.y * 2.2, 3, seed) - 0.55) * 3;
    p.x *= flute * chip; p.z *= flute * chip;
    const top = h + 0.36;
    if (broken && p.y > top - cut - 0.01) p.y = top - cut + (p.x * tilt * 0.35) + fbm(p.x * 5, p.z * 5, 2, seed) * 0.35 - 0.1;
  });
  parts.push(paint(shaft, stoneColor(pal, seed + 2, 0.4)));
  if (!broken) {
    const cap = new THREE.BoxGeometry(1.4, 0.32, 1.4, 2, 1, 2);
    cap.translate(0, h + 0.52, 0);
    parts.push(paint(cap, stoneColor(pal, seed + 3, 0.6)));
  } else if (r.chance(0.8)) {
    // fallen drum next to the pillar
    const drum = new THREE.CylinderGeometry(0.5, 0.5, 0.9, 12, 1);
    drum.rotateZ(Math.PI / 2);
    drum.rotateY(r.angle());
    drum.translate(r.range(0.9, 1.5) * r.sign(), 0.42, r.range(0.6, 1.3) * r.sign());
    parts.push(paint(drum, stoneColor(pal, seed + 4, 0.2)));
  }
  // glowing rune band
  if (r.chance(0.4)) {
    const band = new THREE.TorusGeometry(0.6, 0.035, 4, 24);
    band.rotateX(Math.PI / 2);
    band.translate(0, r.range(0.9, 1.6), 0);
    parts.push(paint(band, () => pal.crack.clone(), () => 1));
  }
  return merge(parts);
}

export function ruinWallVariant(pal: PropPalette, seed: number): THREE.BufferGeometry {
  const r = new Rng(seed);
  const parts: THREE.BufferGeometry[] = [];
  const cols = r.int(4, 7);
  for (let c = 0; c < cols; c++) {
    const rows = Math.max(1, Math.round(r.range(1, 4) * (1 - Math.abs(c - cols / 2) / cols)));
    for (let row = 0; row < rows; row++) {
      if (row > 0 && r.chance(0.12)) continue;
      const bw = r.range(0.75, 0.95), bh = r.range(0.42, 0.52);
      const b = new THREE.BoxGeometry(bw, bh, 0.6, 1, 1, 1);
      b.rotateY(r.range(-0.06, 0.06));
      b.rotateZ(r.range(-0.04, 0.04));
      b.translate((c - cols / 2) * 0.86 + (row % 2) * 0.43, row * 0.5 + 0.25, r.range(-0.05, 0.05));
      parts.push(paint(b, stoneColor(pal, seed + c * 7 + row, 0.5)));
    }
  }
  if (r.chance(0.6)) {
    const rubble = new THREE.DodecahedronGeometry(0.35, 0);
    rubble.translate(r.range(-1.5, 1.5), 0.2, 0.7);
    parts.push(paint(rubble, stoneColor(pal, seed + 99)));
  }
  return merge(parts);
}

export function archVariant(pal: PropPalette, seed: number): THREE.BufferGeometry {
  const r = new Rng(seed);
  const parts: THREE.BufferGeometry[] = [];
  const span = r.range(3.2, 4), h = r.range(2.2, 2.8);
  for (const s of [-1, 1]) {
    const leg = new THREE.BoxGeometry(0.7, h, 0.7, 1, 6, 1);
    leg.translate((s * span) / 2, h / 2, 0);
    parts.push(paint(displace(leg, (p) => { p.x += (fbm(p.y * 2, seed, 2, seed) - 0.5) * 0.12; }), stoneColor(pal, seed + s, 0.5)));
  }
  const top = new THREE.TorusGeometry(span / 2, 0.36, 6, 18, Math.PI);
  top.translate(0, h, 0);
  parts.push(paint(top, stoneColor(pal, seed + 5, 0.3), (p) => (Math.abs(p.x) < 0.25 && p.y > h + span / 2 - 0.5 ? 1 : 0)));
  return merge(parts);
}

/**
 * Body fungi (replaces forest mushrooms). Two real microscopic forms, stylised:
 *  - Aspergillus conidiophore: a stalk ending in a round vesicle that radiates chains of bead-like spores
 *    (conidia) — the "dandelion" you see under the microscope; lives in lungs (aspergillosis).
 *  - Candida pseudohyphae: chains of oval yeast cells budding off one another, branching at the joints.
 * Set dressing stays pale and desaturated (pearl / ivory / grey-teal) so it never competes with the
 * colour-coded enemy fungi.
 */
export function mushroomVariant(pal: PropPalette, seed: number): THREE.BufferGeometry {
  void pal;
  const r = new Rng(seed);
  const g = seed % 2 === 0 ? aspergillus(r, seed) : candidaHyphae(r, seed);
  return g.scale(1.7, 1.7, 1.7);
}

function aspergillus(r: Rng, seed: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const h = r.range(0.7, 1.5), bend = r.range(-0.22, 0.22), ves = r.range(0.17, 0.27);
  const stemPts: THREE.Vector2[] = [];
  for (let i = 0; i <= 10; i++) { const t = i / 10; stemPts.push(new THREE.Vector2(0.055 + 0.03 * (1 - t) ** 2 + 0.012 * Math.sin(t * 11 + seed), t * h)); }
  const stem = new THREE.LatheGeometry(stemPts, 8);
  displace(stem, (p) => { p.x += bend * (p.y / h) ** 2; });
  const ivory = C(0xe6dccb), ivoryDeep = C(0x8a7e70), spore = C(0xb8c4c2), sporeTip = C(0xdfe8e6);
  parts.push(paint(stem, (p) => mix(ivoryDeep, ivory, Math.min(1, p.y / h * 1.3)), () => 0, (p) => Math.min(1, p.y / h) * 0.3));
  const top = new THREE.Vector3(bend, h + ves * 0.6, 0);
  const vesicle = new THREE.IcosahedronGeometry(ves, 2);
  vesicle.translate(top.x, top.y, top.z);
  parts.push(paint(vesicle, () => ivory.clone(), () => 0.05, () => 0.35));
  // spore chains radiate from the upper ~2/3 of the vesicle, drooping a little under their own weight
  const chains = r.int(16, 24);
  const dir = new THREE.Vector3();
  for (let c = 0; c < chains; c++) {
    const u = r.range(0, 1), phi = r.angle();
    const theta = Math.acos(1 - u * 1.35); // biased to the top
    dir.set(Math.sin(theta) * Math.cos(phi), Math.cos(theta), Math.sin(theta) * Math.sin(phi));
    const beads = r.int(3, 7), br = r.range(0.032, 0.045);
    for (let b = 0; b < beads; b++) {
      const d = ves + br * (1.2 + b * 1.85);
      const bead = new THREE.IcosahedronGeometry(br * (1 - b * 0.06), 1);
      const droop = (d - ves) * (d - ves) * 0.9;
      bead.translate(top.x + dir.x * d, top.y + dir.y * d - droop, top.z + dir.z * d);
      parts.push(paint(bead, () => mix(spore, sporeTip, b / beads), () => (b === beads - 1 ? 0.12 : 0.03), () => 0.45));
    }
  }
  return merge(parts);
}

function candidaHyphae(r: Rng, seed: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const cream = C(0xeee4d2), deep = C(0x9a8a74);
  // grow a few branching chains of oval cells from the base
  const grow = (x: number, y: number, z: number, ax: number, ay: number, az: number, depth: number, n: number) => {
    for (let i = 0; i < n; i++) {
      const len = r.range(0.16, 0.24) * (1 - depth * 0.15), rad = len * 0.38;
      const cell = new THREE.SphereGeometry(1, 10, 7);
      cell.scale(rad, len * 0.55, rad);
      // orient along the growth axis
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(ax, ay, az).normalize());
      cell.applyQuaternion(q);
      const cx = x + ax * len * 0.5, cy = y + ay * len * 0.5, cz = z + az * len * 0.5;
      cell.translate(cx, cy, cz);
      const hgt = cy;
      parts.push(paint(cell, () => mix(deep, cream, Math.min(1, 0.35 + hgt * 0.9)), () => 0.03, () => Math.min(1, hgt) * 0.4));
      x += ax * len * 0.92; y += ay * len * 0.92; z += az * len * 0.92;
      // a round bud (blastoconidium) at some joints
      if (r.chance(0.35)) {
        const bud = new THREE.IcosahedronGeometry(rad * 0.75, 1);
        const s = r.chance(0.5) ? 1 : -1;
        bud.translate(x + az * rad * 1.3 * s, y + rad * 0.3, z - ax * rad * 1.3 * s);
        parts.push(paint(bud, () => cream.clone(), () => 0.06, () => 0.4));
      }
      // wander + gravity, branch now and then
      ax += r.range(-0.35, 0.35); az += r.range(-0.35, 0.35); ay += r.range(-0.25, 0.1) - depth * 0.08;
      const l = Math.hypot(ax, ay, az); ax /= l; ay /= l; az /= l;
      if (depth < 2 && r.chance(0.3)) grow(x, y, z, ax + r.range(-0.8, 0.8), ay * 0.8, az + r.range(-0.8, 0.8), depth + 1, r.int(2, 4));
    }
  };
  const stems = r.int(2, 4);
  for (let k = 0; k < stems; k++) {
    const a = r.angle();
    grow(Math.cos(a) * 0.12, 0, Math.sin(a) * 0.12, Math.cos(a) * 0.45, 1, Math.sin(a) * 0.45, 0, r.int(4, 7));
  }
  void seed;
  return merge(parts);
}

export function grassVariant(pal: PropPalette, seed: number): THREE.BufferGeometry {
  // villi / cilia: soft, glossy finger-like projections with rounded tips that sway in the flow
  const r = new Rng(seed);
  const parts: THREE.BufferGeometry[] = [];
  const n = r.int(7, 13);
  const tip = mix(pal.moss, C(0xffd0c8), 0.45);
  for (let i = 0; i < n; i++) {
    const h = r.range(0.3, 0.8), rad = r.range(0.035, 0.065);
    const bx = r.range(-0.5, 0.5), bz = r.range(-0.5, 0.5), a = r.angle(), lean = r.range(0.05, 0.25);
    const g = new THREE.CylinderGeometry(rad * 0.85, rad * 1.15, h, 6, 4, true);
    g.translate(0, h / 2, 0);
    const cap = new THREE.SphereGeometry(rad * 1.05, 6, 4);
    cap.translate(0, h, 0);
    const bend = (geo: THREE.BufferGeometry) => displace(geo, (p) => { const t = p.y / h; p.x += Math.cos(a) * lean * t * t; p.z += Math.sin(a) * lean * t * t; p.x += bx; p.z += bz; });
    parts.push(paint(bend(g), (p) => mix(pal.moss.clone().multiplyScalar(0.45), tip, p.y / h), () => 0, (p) => p.y / 0.75));
    parts.push(paint(bend(cap), () => tip.clone(), () => (seed % 3 === 0 ? 0.2 : 0.05), () => h / 0.75));
  }
  return merge(parts);
}

export function crystalVariant(pal: PropPalette, seed: number): THREE.BufferGeometry {
  const r = new Rng(seed);
  const parts: THREE.BufferGeometry[] = [];
  const n = r.int(3, 7);
  for (let i = 0; i < n; i++) {
    const h = r.range(0.6, 2.2) * (i === 0 ? 1.3 : 1), rad = r.range(0.12, 0.28);
    const g = new THREE.CylinderGeometry(0, rad, h * 0.3, 6, 1);
    g.translate(0, h * 0.85, 0);
    const body = new THREE.CylinderGeometry(rad, rad * 0.8, h * 0.7, 6, 1);
    body.translate(0, h * 0.35, 0);
    const c = merge([paint(g, () => C(0)), paint(body, () => C(0))]);
    c.rotateZ(r.range(-0.6, 0.6));
    c.rotateX(r.range(-0.5, 0.5));
    c.translate(r.range(-0.4, 0.4), 0, r.range(-0.4, 0.4));
    parts.push(c);
  }
  const m = merge(parts);
  return paint(m, (p) => mix(pal.crack.clone().multiplyScalar(0.25), pal.crack.clone().lerp(C(0xffffff), 0.4), p.y / 2), (p) => 0.25 + Math.min(1, p.y / 2) * 0.75);
}

export function bonesVariant(pal: PropPalette, seed: number): THREE.BufferGeometry {
  const r = new Rng(seed);
  const parts: THREE.BufferGeometry[] = [];
  const kind = r.int(0, 2);
  const boneCol: ColorFn = (p) => mix(pal.bone.clone().multiplyScalar(0.5), pal.bone, p.y * 2 + 0.4);
  if (kind === 0) {
    // ribcage of something big
    const ribs = r.int(4, 6);
    for (let i = 0; i < ribs; i++) {
      const rib = new THREE.TorusGeometry(0.6 - i * 0.05, 0.04, 4, 10, Math.PI * 0.9);
      rib.rotateY(Math.PI / 2);
      rib.translate(i * 0.24 - ribs * 0.12, 0, 0);
      parts.push(paint(rib, boneCol));
    }
    const spine = new THREE.CylinderGeometry(0.05, 0.05, ribs * 0.26, 5);
    spine.rotateZ(Math.PI / 2);
    spine.translate(0, 0.02, 0);
    parts.push(paint(spine, boneCol));
  } else {
    // skull with dark sockets (and occasionally a little glowing thing living inside)
    const skull = new THREE.SphereGeometry(0.32, 10, 8);
    displace(skull, (p) => { p.z *= 1.25; if (p.y < 0) p.y *= 0.6; p.y += 0.2; });
    parts.push(paint(skull, (p, n) => {
      const eye = (Math.abs(Math.abs(p.x) - 0.12) < 0.08 && Math.abs(p.y - 0.25) < 0.07 && n.z > 0.4);
      return eye ? C(0x050505) : boneCol(p, n);
    }, (p, n) => (seed % 4 === 0 && Math.abs(Math.abs(p.x) - 0.12) < 0.06 && Math.abs(p.y - 0.25) < 0.05 && n.z > 0.4 ? 1 : 0)));
    for (let i = 0; i < 3; i++) {
      const b = new THREE.CylinderGeometry(0.035, 0.035, r.range(0.5, 0.9), 5);
      b.rotateZ(Math.PI / 2); b.rotateY(r.angle());
      b.translate(r.range(-0.6, 0.6), 0.04, r.range(-0.6, 0.6));
      parts.push(paint(b, boneCol));
    }
  }
  return merge(parts);
}

export function shrineVariant(pal: PropPalette, seed: number): THREE.BufferGeometry {
  const r = new Rng(seed);
  const parts: THREE.BufferGeometry[] = [];
  for (let s = 0; s < 3; s++) {
    const step = new THREE.CylinderGeometry(1.5 - s * 0.38, 1.6 - s * 0.38, 0.25, 8);
    step.translate(0, 0.125 + s * 0.25, 0);
    parts.push(paint(step, stoneColor(pal, seed + s, 0.6)));
  }
  const ob = new THREE.CylinderGeometry(0.12, 0.38, 2.6, 4);
  ob.rotateY(Math.PI / 4);
  ob.translate(0, 0.75 + 1.3, 0);
  parts.push(paint(ob, stoneColor(pal, seed + 9, 0.8), (p, n) => (Math.abs(Math.sin(p.y * 9)) > 0.93 && Math.abs(n.y) < 0.5 ? 1 : 0)));
  const ring = new THREE.TorusGeometry(0.75, 0.05, 4, 32);
  ring.rotateX(Math.PI / 2 + r.range(-0.2, 0.2));
  ring.translate(0, 2.3, 0);
  parts.push(paint(ring, () => pal.crack.clone(), () => 1.2));
  // amber offering — a fossilised drop
  const drop = new THREE.SphereGeometry(0.22, 10, 8);
  drop.translate(0, 0.98, 0.9);
  parts.push(paint(drop, () => C(0xffa020), () => 0.9));
  return merge(parts);
}

export function rootVariant(pal: PropPalette, seed: number): THREE.BufferGeometry {
  const r = new Rng(seed);
  const pts: THREE.Vector3[] = [];
  const len = r.range(2.5, 5);
  let a = r.angle();
  for (let i = 0; i <= 6; i++) {
    const t = i / 6;
    a += r.range(-0.5, 0.5);
    pts.push(new THREE.Vector3(Math.cos(a) * t * len * 0.5 + t * len * 0.5 - len / 2, Math.sin(t * Math.PI) * r.range(0.2, 0.6) - 0.1, Math.sin(a) * t * len * 0.4));
  }
  const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.16, 6, false);
  displace(tube, (p) => { p.y = Math.max(p.y, -0.15); });
  return paint(tube, (p) => mix(pal.wood.clone().multiplyScalar(0.6), mix(pal.wood, pal.moss, 0.4), p.y * 2 + 0.3), (p) => (fbm(p.x * 4, p.z * 4, 2, seed) > 0.68 ? 0.7 : 0));
}

export function lanternVariant(pal: PropPalette, seed: number): THREE.BufferGeometry {
  const r = new Rng(seed);
  const h = r.range(1.4, 2);
  const post = new THREE.CylinderGeometry(0.06, 0.09, h, 5);
  post.translate(0, h / 2, 0);
  displace(post, (p) => { p.x += Math.sin(p.y * 2 + seed) * 0.08; });
  const hook = new THREE.TorusGeometry(0.18, 0.025, 4, 8, Math.PI);
  hook.translate(0.18, h, 0);
  const bulb = new THREE.SphereGeometry(0.16, 8, 6);
  displace(bulb, (p) => { p.y *= 1.3; });
  bulb.translate(0.36, h - 0.25, 0);
  return merge([
    paint(post, () => pal.wood.clone().multiplyScalar(0.8)),
    paint(hook, () => pal.wood.clone()),
    paint(bulb, () => C(0xffc060), () => 2.2),
  ]);
}


// ---------------------------------------------------------------------------------------------- organ anatomy
/** Stomach rugae: a long, soft mucosal fold (≈4 m), wavy along its length, glistening with mucus on top. */
export function foldVariant(pal: PropPalette, seed: number): THREE.BufferGeometry {
  const r = new Rng(seed);
  const g = new THREE.CapsuleGeometry(0.42, 3.6, 8, 14);
  g.rotateZ(Math.PI / 2);
  const ph = r.range(0, 6), amp = r.range(0.15, 0.3);
  displace(g, (p) => {
    p.z += Math.sin(p.x * 1.3 + ph) * amp;
    p.y = p.y * 0.62 * (0.85 + 0.15 * Math.sin(p.x * 2.1 + ph)) + 0.1;
    if (p.y < 0) p.y *= 0.2;
    const n = fbm(p.x * 2.5 + seed, p.z * 2.5, 2, seed);
    p.y += (n - 0.5) * 0.06;
  });
  return paint(g, (p) => mix(pal.stoneB, mix(pal.moss, C(0xffc8b0), 0.25), p.y * 2.2 + 0.1).multiplyScalar(0.9 + fbm(p.x * 4, p.z * 4, 2, seed) * 0.4),
    (p) => (p.y > 0.32 ? 0.08 : 0));
}

/** A gastric pit: a crater in the mucosa with acid glowing at the bottom. */
export function pitVariant(pal: PropPalette, seed: number): THREE.BufferGeometry {
  const r = new Rng(seed);
  const rim = new THREE.TorusGeometry(0.32, 0.12, 8, 18);
  rim.rotateX(Math.PI / 2); rim.scale(1, 0.55, 1); rim.translate(0, 0.04, 0);
  displace(rim, (p) => { p.y += (fbm(p.x * 5 + seed, p.z * 5, 2, seed) - 0.5) * 0.05; });
  const pool = new THREE.CircleGeometry(0.26, 16); pool.rotateX(-Math.PI / 2); pool.translate(0, 0.03, 0);
  const bub: THREE.BufferGeometry[] = [];
  for (let k = 0; k < r.int(1, 3); k++) { const b = new THREE.SphereGeometry(r.range(0.03, 0.06), 6, 4); b.translate(r.range(-0.12, 0.12), 0.06, r.range(-0.12, 0.12)); bub.push(paint(b, () => C(0xf0ffb0), () => 1.2)); }
  return merge([
    paint(rim, (p) => mix(pal.stoneB, pal.moss, p.y * 6 + 0.3)),
    paint(pool, () => pal.crack.clone().multiplyScalar(0.6), () => 1.4),
    ...bub,
  ]);
}

/** Spleen white-pulp follicle: a pale, lumpy ball of lymphocytes wrapped around a central arteriole. */
export function follicleVariant(pal: PropPalette, seed: number): THREE.BufferGeometry {
  if (pal.organ === 'glasshollow') return alveolarSac(seed);
  if (pal.organ === 'caldera') return pustule(seed);
  const r = new Rng(seed);
  const parts: THREE.BufferGeometry[] = [];
  const core = new THREE.IcosahedronGeometry(0.75, 3);
  displace(core, (p) => {
    const n = fbm(p.x * 3 + seed, p.y * 3 + p.z * 2, 3, seed);
    p.multiplyScalar(0.85 + n * 0.35);
    p.y = p.y * 0.8 + 0.5;
  });
  parts.push(paint(core, (p, n) => mix(C(0x8a5a8a), C(0xf2e4f4), 0.55 + n.y * 0.35 + (fbm(p.x * 9, p.z * 9, 2, seed) - 0.5) * 0.5),
    (p) => (fbm(p.x * 11 + 3, p.z * 11 + p.y * 7, 2, seed) > 0.68 ? 0.5 : 0.04)));
  // lymphocytes budding on the surface
  for (let k = 0; k < 9; k++) {
    const a = r.angle(), e = r.range(0.1, 1.1);
    const b = new THREE.SphereGeometry(r.range(0.07, 0.13), 8, 6);
    b.translate(Math.cos(a) * Math.cos(e) * 0.72, 0.5 + Math.sin(e) * 0.58, Math.sin(a) * Math.cos(e) * 0.72);
    parts.push(paint(b, () => C(0xe8e0ff), () => 0.25));
  }
  // the central arteriole entering from the floor
  const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(1.4, 0.02, 0.3), new THREE.Vector3(0.9, 0.12, 0.15), new THREE.Vector3(0.45, 0.35, 0)]);
  parts.push(paint(new THREE.TubeGeometry(curve, 12, 0.07, 6), () => C(0xb0182a), () => 0.15));
  return merge(parts);
}

/** Lung alveolar sac: a bunch of thin-walled air sacs (like grapes) at the end of a bronchiole, wrapped in a
 *  red capillary net — this is where oxygen crosses into the blood. */
function alveolarSac(seed: number): THREE.BufferGeometry {
  const r = new Rng(seed);
  const parts: THREE.BufferGeometry[] = [];
  const centres: THREE.Vector3[] = [];
  const n = r.int(6, 9);
  for (let k = 0; k < n; k++) {
    const a = k * 2.39996 + r.range(-0.3, 0.3), e = r.range(0.15, 1.0);
    const d = k === 0 ? 0 : r.range(0.45, 0.7);
    centres.push(new THREE.Vector3(Math.cos(a) * d * Math.cos(e), 0.55 + Math.sin(e) * d * 0.8, Math.sin(a) * d * Math.cos(e)));
  }
  for (const c of centres) {
    const rad = r.range(0.34, 0.46);
    const s = new THREE.IcosahedronGeometry(rad, 3);
    displace(s, (p) => { const l = p.length(); p.multiplyScalar(1 + (fbm(p.x * 5 + c.x, p.y * 5 + c.z, 2, seed) - 0.5) * 0.12 / Math.max(0.2, l)); });
    s.translate(c.x, c.y, c.z);
    // thin pink wall, darker in the creases where sacs meet; the faint glow is light passing through the thin wall
    parts.push(paint(s, (p, nn) => mix(C(0x9a4a5a), C(0xf0b4bc), 0.5 + nn.y * 0.35 + (fbm(p.x * 7, p.z * 7 + p.y * 5, 2, seed) - 0.5) * 0.4),
      () => 0.06));
  }
  // capillary net hugging the sacs
  for (let k = 0; k < 7; k++) {
    const c = centres[r.int(0, centres.length - 1)], a0 = r.angle();
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i < 6; i++) {
      const a = a0 + i * 0.5, e = -0.2 + i * 0.25;
      pts.push(new THREE.Vector3(c.x + Math.cos(a) * Math.cos(e) * 0.45, c.y + Math.sin(e) * 0.45, c.z + Math.sin(a) * Math.cos(e) * 0.45));
    }
    parts.push(paint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 14, 0.028, 5), () => C(0xb01628), () => 0.12));
  }
  // the bronchiole feeding the sac, entering from the floor
  const b = new THREE.CatmullRomCurve3([new THREE.Vector3(1.6, 0.03, -0.4), new THREE.Vector3(1.0, 0.16, -0.2), new THREE.Vector3(0.35, 0.4, 0)]);
  parts.push(paint(new THREE.TubeGeometry(b, 12, 0.13, 8), (p) => mix(C(0x8a3a48), C(0xd88a98), p.y * 2)));
  return merge(parts);
}

/** Inflamed tissue: a swollen red mound with a creamy pus head — white cells that died fighting the infection. */
function pustule(seed: number): THREE.BufferGeometry {
  const r = new Rng(seed);
  const parts: THREE.BufferGeometry[] = [];
  const base = new THREE.SphereGeometry(1, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.55);
  displace(base, (p) => {
    const n = fbm(p.x * 2.5 + seed, p.z * 2.5, 3, seed);
    p.x *= 1.05 + n * 0.25; p.z *= 1.05 + n * 0.25; p.y = p.y * 0.62 + 0.02;
  });
  parts.push(paint(base, (p, nn) => mix(C(0x5a0e0a), C(0xc8402a), p.y * 1.6 + (1 - nn.y) * 0.2 + (fbm(p.x * 6, p.z * 6, 2, seed) - 0.5) * 0.4),
    (p) => (p.y > 0.42 ? 0.18 : 0.03)));
  const head = new THREE.IcosahedronGeometry(0.38, 3);
  displace(head, (p) => { p.y *= 0.8; });
  head.translate(r.range(-0.1, 0.1), 0.6, r.range(-0.1, 0.1));
  parts.push(paint(head, (p, nn) => mix(C(0xa88a3a), C(0xe8d498), 0.5 + nn.y * 0.4), () => 0.08));
  // dilated capillaries around the swelling (why inflamed skin turns red and warm)
  for (let k = 0; k < 5; k++) {
    const a = r.angle(), pts: THREE.Vector3[] = [];
    for (let i = 0; i < 5; i++) { const d = 0.35 + i * 0.32; pts.push(new THREE.Vector3(Math.cos(a + i * 0.25) * d, Math.max(0.02, 0.62 * Math.cos(Math.min(1.5, d * 1.1)) * (1 - d * 0.35)) + 0.02, Math.sin(a + i * 0.25) * d)); }
    parts.push(paint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 12, 0.035, 5), () => C(0xd01a22), () => 0.3));
  }
  return merge(parts);
}

/** Kidney glomerulus: a knot of capillary loops sitting in the cup of Bowman's capsule, with its two arterioles. */
export function glomerulusVariant(_pal: PropPalette, seed: number): THREE.BufferGeometry {
  const r = new Rng(seed);
  const parts: THREE.BufferGeometry[] = [];
  const cup = new THREE.SphereGeometry(0.95, 22, 12, 0, Math.PI * 2, Math.PI * 0.42, Math.PI * 0.58);
  cup.translate(0, 0.62, 0);
  displace(cup, (p) => { p.y = Math.max(0.02, p.y); });
  parts.push(paint(cup, (p) => mix(C(0x6a2a24), C(0xe8c0b0), (p.y - 0.02) * 1.6)));
  // the tuft: a single long capillary looping back on itself
  const pts: THREE.Vector3[] = [];
  for (let k = 0; k < 26; k++) {
    const a = k * 2.39996, y = 0.25 + r.range(0, 0.6);
    const rr = 0.25 + r.range(0, 0.35) * Math.sin((y - 0.2) * 3);
    pts.push(new THREE.Vector3(Math.cos(a) * rr, y + 0.2, Math.sin(a) * rr));
  }
  parts.push(paint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true, 'centripetal'), 220, 0.075, 6, true),
    (p) => mix(C(0x8a0a1a), C(0xff4a5a), p.y - 0.3), () => 0.22));
  for (const s of [-1, 1]) { // afferent / efferent arterioles
    const c = new THREE.CatmullRomCurve3([new THREE.Vector3(s * 0.2, 0.45, 0.1), new THREE.Vector3(s * 0.55, 0.3, 0.75), new THREE.Vector3(s * 0.8, 0.04, 1.6)]);
    parts.push(paint(new THREE.TubeGeometry(c, 10, s < 0 ? 0.1 : 0.075, 6), () => C(s < 0 ? 0xc01a2a : 0x8a1030), () => 0.1));
  }
  // the proximal tubule leaving the capsule
  const t = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0.15, -0.85), new THREE.Vector3(0.4, 0.12, -1.5), new THREE.Vector3(-0.2, 0.1, -2.1), new THREE.Vector3(0.3, 0.08, -2.7)]);
  parts.push(paint(new THREE.TubeGeometry(t, 20, 0.14, 8), () => C(0xd89a80)));
  return merge(parts);
}

/** Puddles are flat discs rendered with a mirror-like material. */
export function puddleVariant(seed: number): THREE.BufferGeometry {
  const r = new Rng(seed);
  const shape = new THREE.Shape();
  const n = 20;
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    const rr = 1 + (fbm(Math.cos(a) * 1.3 + seed, Math.sin(a) * 1.3, 3, seed) - 0.5) * 0.7 + r.range(-0.05, 0.05);
    const x = Math.cos(a) * rr * 1.2, y = Math.sin(a) * rr * 0.85;
    if (i === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
  }
  const g = new THREE.ShapeGeometry(shape, 4);
  g.rotateX(-Math.PI / 2);
  g.translate(0, 0.025, 0);
  return g;
}

export const PROP_TYPES = ['rock', 'pillar', 'ruinwall', 'arch', 'mushroom', 'grass', 'crystal', 'bones', 'shrine', 'root', 'lantern', 'fold', 'pit', 'follicle', 'glomerulus'] as const;

export function buildVariants(type: string, pal: PropPalette, count: number, seedBase: number): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  for (let i = 0; i < count; i++) {
    const s = seedBase + i * 101;
    switch (type) {
      case 'rock': out.push(rockVariant(pal, s)); break;
      case 'pillar': out.push(pillarVariant(pal, s)); break;
      case 'ruinwall': out.push(ruinWallVariant(pal, s)); break;
      case 'arch': out.push(archVariant(pal, s)); break;
      case 'mushroom': out.push(mushroomVariant(pal, s)); break;
      case 'grass': out.push(grassVariant(pal, s)); break;
      case 'crystal': out.push(crystalVariant(pal, s)); break;
      case 'bones': out.push(bonesVariant(pal, s)); break;
      case 'shrine': out.push(shrineVariant(pal, s)); break;
      case 'root': out.push(rootVariant(pal, s)); break;
      case 'lantern': out.push(lanternVariant(pal, s)); break;
      case 'fold': out.push(foldVariant(pal, s)); break;
      case 'pit': out.push(pitVariant(pal, s)); break;
      case 'follicle': out.push(follicleVariant(pal, s)); break;
      case 'glomerulus': out.push(glomerulusVariant(pal, s)); break;
    }
  }
  return out;
}
