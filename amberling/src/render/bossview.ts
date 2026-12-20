import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { World } from '../sim/world.ts';
import type { Boss } from '../sim/bosses.ts';
import { Amberling } from './amber.ts';
import type { SkinDef } from '../data/characters.ts';
import { Rng } from '../core/rng.ts';

/**
 * Boss presentation. Each boss reads its simulation bodies and adds procedural animation on top:
 *  - Hollow Gardener: a rotten tree-thing with a carved bone mask, lantern eyes and writhing root legs.
 *  - Glass Devourer: a worm of floating crystal shards with a split jaw; fractures into several worms.
 *  - The First Drop: an ancient, darkened amberling — the same deformable body as the player, scaled up and wrong.
 */

const FIRST_DROP_SKIN: SkinDef = {
  id: 'firstdrop', name: { en: 'First Drop', tr: 'İlk Damla' }, body: 0x2a0d04, core: 0xff4a0a, rim: 0xff8a3a,
  ior: 1.55, iridescence: 0.3, transmission: 0.9, roughness: 0.06, unlock: null, creepy: true,
};

function colorize(g: THREE.BufferGeometry, fn: (p: THREE.Vector3) => THREE.Color) {
  const ng = g.index ? g.toNonIndexed() : g;
  const n = ng.attributes.position.count, col = new Float32Array(n * 3), v = new THREE.Vector3();
  for (let i = 0; i < n; i++) { v.fromBufferAttribute(ng.attributes.position, i); const c = fn(v); col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
  ng.setAttribute('color', new THREE.BufferAttribute(col, 3));
  for (const k of Object.keys(ng.attributes)) if (!['position', 'normal', 'color'].includes(k)) ng.deleteAttribute(k);
  ng.computeVertexNormals();
  return ng;
}

function bark(seed: number) {
  const r = new Rng(seed);
  return (p: THREE.Vector3) => {
    const n = Math.sin(p.y * 9 + Math.sin(p.x * 5) * 2) * 0.5 + 0.5;
    return new THREE.Color(0.16 + n * 0.08 + r.next() * 0.02, 0.1 + n * 0.05, 0.06 + n * 0.03);
  };
}

class GardenerView {
  readonly root = new THREE.Group();
  private body: THREE.Group;
  private legs: THREE.Mesh[] = [];
  private arms: THREE.Group[] = [];
  private eyes: THREE.Mesh[] = [];
  private mat: THREE.MeshStandardMaterial;
  constructor() {
    this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, emissive: 0xffc890, emissiveIntensity: 0 });
    this.body = new THREE.Group();
    this.root.add(this.body);
    // trunk: lathe with a hunched silhouette
    const pts: THREE.Vector2[] = [];
    for (let i = 0; i <= 14; i++) { const t = i / 14; pts.push(new THREE.Vector2(0.9 * (1 - t * 0.55) + Math.sin(t * 9) * 0.06, t * 3.2)); }
    const trunk = new THREE.LatheGeometry(pts, 14);
    const tp = trunk.attributes.position;
    const rng = new Rng(3);
    for (let i = 0; i < tp.count; i++) { const k = 1 + (rng.next() - 0.5) * 0.12; tp.setXYZ(i, tp.getX(i) * k, tp.getY(i), tp.getZ(i) * k + Math.pow(tp.getY(i) / 3.2, 2) * 0.6); }
    const parts = [colorize(trunk, bark(1))];
    // bone mask
    const mask = new THREE.SphereGeometry(0.75, 18, 12, -1.3, 2.6, 0.4, 1.9); mask.scale(1, 1.25, 0.8); mask.translate(0, 2.6, 0.75);
    parts.push(colorize(mask, (p) => new THREE.Color(0.85, 0.8, 0.68).multiplyScalar(0.7 + 0.3 * Math.max(0, p.y - 2.2))));
    // crown of dead branches
    for (let k = 0; k < 7; k++) {
      const b = new THREE.ConeGeometry(0.08, 1.4 + rng.next(), 5);
      b.translate(0, 0.7, 0); b.rotateZ((rng.next() - 0.5) * 1.4); b.rotateX(-0.4 + rng.next() * 0.3); b.translate((rng.next() - 0.5) * 0.8, 3.1, (rng.next() - 0.5) * 0.6);
      parts.push(colorize(b, bark(k + 5)));
    }
    // moss clumps
    for (let k = 0; k < 8; k++) {
      const m = new THREE.IcosahedronGeometry(0.22 + rng.next() * 0.2, 1);
      const a = rng.next() * Math.PI * 2, y = 0.6 + rng.next() * 2;
      m.translate(Math.cos(a) * 0.75, y, Math.sin(a) * 0.75);
      parts.push(colorize(m, () => new THREE.Color(0.18, 0.32 + rng.next() * 0.1, 0.12)));
    }
    const trunkMesh = new THREE.Mesh(mergeGeometries(parts)!, this.mat);
    trunkMesh.castShadow = true;
    this.body.add(trunkMesh);
    // lantern eyes in the mask
    for (const s of [-1, 1]) {
      const e = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xb0ff6a).multiplyScalar(3) }));
      e.position.set(s * 0.28, 2.75, 1.32);
      this.body.add(e); this.eyes.push(e);
    }
    const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.06, 0.05), new THREE.MeshBasicMaterial({ color: 0x050302 }));
    mouth.position.set(0, 2.25, 1.38); this.body.add(mouth);
    // long arms with twig fingers
    for (const s of [-1, 1]) {
      const arm = new THREE.Group();
      const upper = new THREE.CylinderGeometry(0.12, 0.2, 2.2, 6); upper.translate(0, -1.1, 0);
      const fingers: THREE.BufferGeometry[] = [colorize(upper, bark(9))];
      for (let f = 0; f < 4; f++) { const fg = new THREE.ConeGeometry(0.05, 0.8, 4); fg.translate(0, -0.4, 0); fg.rotateZ((f - 1.5) * 0.3); fg.translate(0, -2.2, 0); fingers.push(colorize(fg, bark(f))); }
      const m = new THREE.Mesh(mergeGeometries(fingers)!, this.mat);
      m.castShadow = true;
      arm.add(m);
      arm.position.set(s * 0.8, 2.3, 0.2);
      arm.rotation.z = s * 0.5;
      this.body.add(arm); this.arms.push(arm);
    }
    // root legs (tapered, animated)
    for (let k = 0; k < 6; k++) {
      const g = new THREE.CylinderGeometry(0.05, 0.22, 2.2, 6, 6); g.translate(0, -1.1, 0); g.rotateX(Math.PI / 2 - 0.25);
      const leg = new THREE.Mesh(colorize(g, bark(k + 20)), this.mat);
      const a = (k / 6) * Math.PI * 2;
      leg.position.set(Math.cos(a) * 0.6, 0.35, Math.sin(a) * 0.6);
      leg.rotation.y = -a + Math.PI / 2;
      leg.castShadow = true;
      this.root.add(leg); this.legs.push(leg);
    }
  }
  update(b: Boss, x: number, z: number, heading: number, time: number, scale: number) {
    const intro = Math.max(0, b.introT / 2.2);
    const dying = b.dying > 0 ? 1 - b.dying / 1.6 : 0;
    this.root.position.set(x, -intro * 3.5 - dying * 2.5 + (dying > 0 ? Math.sin(time * 60) * 0.05 : 0), z);
    this.root.scale.setScalar(scale);
    this.root.rotation.y = heading;
    this.body.rotation.z = Math.sin(time * 1.3) * 0.05;
    this.body.rotation.x = Math.sin(time * 0.9) * 0.04 + (b.phase === 2 ? 0.1 : 0);
    this.body.position.y = Math.abs(Math.sin(time * 2.2)) * 0.12;
    this.arms.forEach((a, i) => { a.rotation.x = Math.sin(time * 1.7 + i * 2) * 0.4 - 0.2; });
    this.legs.forEach((l, i) => { l.rotation.x = Math.sin(time * 4 + i * 1.3) * 0.25; });
    this.mat.emissiveIntensity = b.flash * 0.3;
    const glow = 2 + Math.sin(time * 5) + (b.phase === 2 ? 2 : 0);
    for (const e of this.eyes) (e.material as THREE.MeshBasicMaterial).color.setRGB(0.7 * glow, 1 * glow, 0.4 * glow);
  }
}

class DevourerView {
  readonly root = new THREE.Group();
  private seg: THREE.InstancedMesh;
  private heads: THREE.Group[] = [];
  private headMat: THREE.MeshStandardMaterial;
  private m4 = new THREE.Matrix4(); private q = new THREE.Quaternion(); private v = new THREE.Vector3(); private s = new THREE.Vector3(); private e = new THREE.Euler();
  constructor() {
    // smoky black glass with light trapped along every facet edge: it should look like it ate the moon
    const mat = new THREE.MeshPhysicalMaterial({ color: 0x1c2c3a, emissive: 0x0a4a6a, emissiveIntensity: 0.35, roughness: 0.1, metalness: 0.35, transmission: 0, clearcoat: 1, clearcoatRoughness: 0.03, iridescence: 0.55, flatShading: true });
    mat.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        {
          float ndv = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
          totalEmissiveRadiance += vec3(0.3, 0.85, 1.0) * pow(1.0 - ndv, 2.5) * 1.1;
        }`);
    };
    mat.customProgramCacheKey = () => 'devourer-glass';
    const shard = mergeGeometries([
      new THREE.OctahedronGeometry(0.9, 0).scale(0.8, 1.3, 0.8),
      new THREE.OctahedronGeometry(0.5, 0).scale(0.6, 1.4, 0.6).translate(0.45, 0.4, -0.1).rotateZ(-0.5),
      new THREE.OctahedronGeometry(0.45, 0).scale(0.6, 1.3, 0.6).translate(-0.4, 0.3, 0.1).rotateZ(0.6),
    ].map((g) => g.toNonIndexed()))!;
    shard.computeVertexNormals();
    this.seg = new THREE.InstancedMesh(shard, mat, 64);
    this.seg.castShadow = true; this.seg.frustumCulled = false; this.seg.count = 0;
    this.root.add(this.seg);
    this.headMat = mat.clone();
    this.headMat.onBeforeCompile = mat.onBeforeCompile;
    this.headMat.customProgramCacheKey = mat.customProgramCacheKey;
    for (let k = 0; k < 4; k++) {
      const h = new THREE.Group();
      const skull = new THREE.Mesh(new THREE.DodecahedronGeometry(1.05, 0).scale(1, 0.85, 1.3), this.headMat);
      skull.castShadow = true; h.add(skull);
      for (const s of [-1, 1]) {
        const jaw = new THREE.Mesh(new THREE.ConeGeometry(0.35, 1.6, 4).rotateX(Math.PI / 2).translate(0, 0, 0.8), this.headMat);
        jaw.position.set(s * 0.55, -0.2, 0.8); jaw.userData.side = s; jaw.name = 'jaw'; h.add(jaw);
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 0.9, 0.25) }));
        eye.position.set(s * 0.45, 0.35, 1.05); h.add(eye);
      }
      h.visible = false;
      this.root.add(h); this.heads.push(h);
    }
  }
  update(b: Boss, alpha: number, time: number) {
    let n = 0;
    const intro = Math.max(0, b.introT / 2.2);
    const dying = b.dying > 0 ? 1 - b.dying / 1.6 : 0;
    const sink = -intro * 3 - dying * 2;
    this.headMat.emissiveIntensity = 0.35 + b.flash * 0.9;
    (this.seg.material as THREE.MeshPhysicalMaterial).emissiveIntensity = 0.35 + b.flash * 0.9;
    b.bodies.forEach((body, bi) => {
      const h = this.heads[bi];
      if (!h) return;
      const x = body.px + (body.x - body.px) * alpha, z = body.py + (body.y - body.py) * alpha;
      const sc = body.r / 0.95;
      h.visible = true;
      h.position.set(x, 1 + sink + Math.sin(time * 3 + bi) * 0.15, z);
      h.scale.setScalar(sc);
      h.rotation.y = Math.PI / 2 - body.heading; // local +z → sim heading
      const open = body.state === 1 ? 0.5 : 0.15 + Math.sin(time * 4) * 0.08;
      h.children.forEach((c) => { if (c.name === 'jaw') c.rotation.y = c.userData.side * open; });
      const segs = body.segs;
      for (let k = 0; k + 1 < segs.length && n < 64; k += 2) {
        const i = k / 2;
        const sx = segs[k], sz = segs[k + 1];
        const nx = k + 3 < segs.length ? segs[k + 2] : sx, nz = k + 3 < segs.length ? segs[k + 3] : sz;
        const t = 1 - i / (segs.length / 2);
        const s = (body.segR / 0.95) * (0.55 + 0.45 * t);
        this.e.set(Math.sin(time * 2 + i) * 0.3, Math.atan2(sx - nx, sz - nz) + time * 0.3 * (i % 2 ? 1 : -1), Math.sin(time * 1.5 + i * 0.7) * 0.4);
        this.q.setFromEuler(this.e);
        this.m4.compose(this.v.set(sx, 0.9 + sink + Math.sin(time * 4 - i * 0.6) * 0.25, sz), this.q, this.s.set(s, s, s));
        this.seg.setMatrixAt(n++, this.m4);
      }
    });
    for (let k = b.bodies.length; k < this.heads.length; k++) this.heads[k].visible = false;
    this.seg.count = n;
    this.seg.instanceMatrix.needsUpdate = true;
  }
}

export class BossRenderer {
  readonly group = new THREE.Group();
  private gardener: GardenerView | null = null;
  private devourer: DevourerView | null = null;
  private drops: Amberling[] = [];
  private known = new Set<Boss>();
  private v2 = new THREE.Vector2();

  update(w: World, alpha: number, dt: number, time: number) {
    let gardenerSeen = false, devourerSeen = false, dropsUsed = 0;
    for (const b of w.bosses) {
      if (!b.alive) continue;
      if (!this.known.has(b)) this.known.add(b);
      const b0 = b.bodies[0];
      if (!b0) continue;
      const x = b0.px + (b0.x - b0.px) * alpha, z = b0.py + (b0.y - b0.py) * alpha;
      if (b.def.id === 'gardener') {
        if (!this.gardener) { this.gardener = new GardenerView(); this.group.add(this.gardener.root); }
        const dx = w.player.x - x, dz = w.player.y - z;
        this.gardener.root.visible = true;
        this.gardener.update(b, x, z, Math.atan2(dx, dz), time, b0.r / 2.2);
        gardenerSeen = true;
      } else if (b.def.id === 'devourer') {
        if (!this.devourer) { this.devourer = new DevourerView(); this.group.add(this.devourer.root); }
        this.devourer.root.visible = true;
        this.devourer.update(b, alpha, time);
        devourerSeen = true;
      } else if (b.def.id === 'firstdrop') {
        for (const body of b.bodies) {
          let a = this.drops[dropsUsed];
          if (!a) {
            a = new Amberling();
            a.setSkin(FIRST_DROP_SKIN, 'bonecrown');
            this.drops.push(a); this.group.add(a.root);
          }
          dropsUsed++;
          a.root.visible = true;
          const bx = body.px + (body.x - body.px) * alpha, bz = body.py + (body.y - body.py) * alpha;
          const vx = (body.x - body.px) * 60, vz = (body.y - body.py) * 60;
          const intro = Math.max(0, b.introT / 2.2);
          this.v2.set(w.player.x - bx, w.player.y - bz);
          if (b.flash > 0.8) a.hit(w.player.x, w.player.y, 0.4);
          a.setEmotion(b.phase === 2 ? 'angry' : 'hungry', 0.2);
          a.update(dt, { x: bx, z: bz, vx, vz, radius: body.r * (1 - intro * 0.8) * (b.dying > 0 ? b.dying / 1.6 : 1), speedNorm: Math.min(1, Math.hypot(vx, vz) / 6), dangerDir: this.v2, dangerDist: 3, hp01: b.hp / b.maxHp });
        }
      }
    }
    if (!gardenerSeen && this.gardener) this.gardener.root.visible = false;
    if (!devourerSeen && this.devourer) this.devourer.root.visible = false;
    for (let k = dropsUsed; k < this.drops.length; k++) this.drops[k].root.visible = false;
  }
}
