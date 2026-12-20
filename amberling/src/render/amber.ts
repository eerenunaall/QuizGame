import * as THREE from 'three';
import type { SkinDef } from '../data/characters.ts';
import { ResinLimbs } from './limbs.ts';
import { HeroArms } from './arms.ts';
import { SdfHero, ANTIBODY_ICE, type HeroPalette } from './sdfhero.ts';

/**
 * THE AMBERLING — a living knot of tree resin that walks on six sticky tentacle legs (see limbs.ts).
 *
 * Body: refractive "liquid glass" (MeshPhysicalMaterial transmission) whose surface is deformed in the vertex shader
 * by a small set of spring-driven parameters (volume-preserving stretch, squash, lean, dents, swell, ripple).
 * Normals are re-derived from the deformed surface so highlights and refraction follow every wobble.
 * Anything opaque inside the body (glowing heart, bubbles, swallowed critters) is seen *through* the refraction,
 * which is what sells the amber-fossil look.
 */

const Z_AXIS = new THREE.Vector3(0, 0, 1);

// ---------- spring helpers (semi-implicit Euler, sub-stepped) ----------
class Spring {
  x: number; v = 0; target: number;
  k: number; c: number;
  constructor(x: number, k: number, c: number) { this.x = x; this.target = x; this.k = k; this.c = c; }
  step(dt: number) {
    const a = -this.k * (this.x - this.target) - this.c * this.v;
    this.v += a * dt;
    this.x += this.v * dt;
  }
  kick(v: number) { this.v += v; }
}

const DEFORM_GLSL = /* glsl */ `
  uniform float uTime;
  uniform vec3 uStretch;   // xy = local direction (x,z), z = amount (>-0.5)
  uniform float uSquash;   // vertical scale (1 = rest)
  uniform vec2 uLean;      // top shear in local xz
  uniform float uSwell;
  uniform float uRipple;
  uniform vec4 uDent[4];   // xyz = local direction, w = amount (signed: + dent, − bulge)
  uniform float uDanger;
  uniform float uDimple;   // 0 = plain cell, 1 = red-blood-cell dimple on the crown
  vec3 deform(vec3 p0) {
    vec3 p = p0;
    // resting shape: a plump resin bean carried on its legs — domed back, rounder belly, longer than wide,
    // the front (face) end a little fuller than the tail end
    p.y = p.y > 0.0 ? p.y * 0.98 : p.y * 0.84;
    p.xz *= 1.0 + 0.06 * (1.0 - p0.y * p0.y);
    p.z *= 1.06 + 0.04 * p0.z;
    // erythrocyte dimple: a soft crater on the crown with a raised lip (the donut of a red blood cell)
    {
      float rr = dot(p0.xz, p0.xz);
      float up = max(0.0, p0.y);
      p.y -= uDimple * 0.5 * exp(-rr / 0.085) * up;
      float lip = exp(-pow((sqrt(rr) - 0.42) / 0.16, 2.0)) * up;
      p += p0 * uDimple * 0.07 * lip;
    }
    // surface life: two layers of travelling ripples
    float r1 = sin(uTime * 3.1 + p0.x * 4.3 + p0.y * 2.7) * sin(uTime * 2.3 + p0.z * 3.9 - p0.y * 1.3);
    float r2 = sin(uTime * 7.0 + dot(p0, vec3(5.1, 3.7, -4.3)));
    p += p0 * (r1 * (0.018 + uRipple) + r2 * (0.006 + uRipple * 0.35 + uDanger * 0.012));
    // dents & bulges from impacts / gulps
    for (int i = 0; i < 4; i++) {
      float k = max(0.0, dot(normalize(p0), uDent[i].xyz));
      float f = pow(k, 5.0);
      p -= p0 * uDent[i].w * f;
      p += p0 * uDent[i].w * 0.25 * pow(1.0 - abs(k - 0.35) * 2.0, 3.0) * step(0.0, 1.0 - abs(k - 0.35) * 2.0);
    }
    // vertical squash (volume preserving)
    float sq = clamp(uSquash, 0.6, 1.5);
    p.y *= sq;
    p.xz *= inversesqrt(sq);
    // directional stretch (volume preserving): s along d, 1/sqrt(s) across
    float s = max(0.4, 1.0 + uStretch.z);
    vec2 d = uStretch.xy;
    float along = dot(p.xz, d);
    vec2 across = p.xz - d * along;
    p.xz = d * along * s + across * inversesqrt(s);
    p.y *= inversesqrt(s);
    // lean: the belly stays planted while the top follows inertia
    float h = clamp(p.y + 0.7, 0.0, 2.0);
    p.xz += uLean * h * h * 0.55;
    p *= 1.0 + uSwell;
    return p;
  }
`;

/** Y-shaped antibody marks at a few fixed spots on the unit sphere (local body space). Returns 0..1 coverage. */
const GLYPH_GLSL = /* glsl */ `
  float sdSeg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h); }
  float yGlyph(vec2 q) {
    float d = sdSeg(q, vec2(0.0, -0.55), vec2(0.0, 0.0));
    d = min(d, sdSeg(q, vec2(0.0, 0.0), vec2(-0.42, 0.5)));
    d = min(d, sdSeg(q, vec2(0.0, 0.0), vec2(0.42, 0.5)));
    // outline only (an engraved double line reads better than a filled stroke at this size)
    float w = abs(d - 0.07);
    return 1.0 - smoothstep(0.025, 0.06, w);
  }
  float antibodyGlyphs(vec3 n) {
    float g = 0.0;
    vec3 dirs[5];
    dirs[0] = normalize(vec3(-0.75, 0.55, 0.36)); dirs[1] = normalize(vec3(0.8, 0.45, 0.4));
    dirs[2] = normalize(vec3(0.0, 0.35, -0.95)); dirs[3] = normalize(vec3(-0.85, -0.1, -0.5)); dirs[4] = normalize(vec3(0.75, -0.05, -0.62));
    for (int i = 0; i < 5; i++) {
      vec3 d = dirs[i];
      float c = dot(n, d);
      if (c < 0.9) continue;
      vec3 t1 = normalize(cross(vec3(0.0, 1.0, 0.0), d));
      vec3 t2 = cross(d, t1);
      vec2 q = vec2(dot(n, t1), dot(n, t2)) / 0.2;
      g = max(g, yGlyph(q));
    }
    return g;
  }
`;

export interface AmberState {
  x: number; z: number; vx: number; vz: number;
  radius: number;
  speedNorm: number; // 0..1 of max speed
  dangerDir: THREE.Vector2 | null; // nearest threat (world xz), null if none
  dangerDist: number;
  hp01: number;
}

export type Emotion = 'idle' | 'happy' | 'fear' | 'angry' | 'surprise' | 'satisfied' | 'hurt' | 'dead' | 'hungry';

interface Droplet { mesh: THREE.Mesh; p: THREE.Vector3; v: THREE.Vector3; t: number; phase: number }
interface Trapped { mesh: THREE.Object3D; t: number; life: number; spin: THREE.Vector3; home: THREE.Vector3 }

export class Amberling {
  /** visual body radius relative to the collision radius (the legs fill out the rest of the footprint) */
  static readonly BODY = 0.8;
  readonly root = new THREE.Group();      // world position
  readonly yawGroup = new THREE.Group();  // body yaw toward motion
  readonly body: THREE.Mesh;
  readonly light: THREE.PointLight;
  private mat: THREE.MeshPhysicalMaterial;
  private uniforms = {
    uTime: { value: 0 },
    uStretch: { value: new THREE.Vector3(0, 1, 0) },
    uSquash: { value: 1 },
    uLean: { value: new THREE.Vector2() },
    uSwell: { value: 0 },
    uRipple: { value: 0 },
    uDent: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] },
    uDanger: { value: 0 },
    uRim: { value: new THREE.Color() },
    uCore: { value: new THREE.Color() },
    uFlash: { value: 0 },
    uDimple: { value: 0 },
    uGlyph: { value: 0 },
  };
  // springs
  private sx = new Spring(0, 140, 9);
  private sz = new Spring(0, 140, 9);
  private squash = new Spring(1, 230, 10);
  private leanX = new Spring(0, 95, 8);
  private leanZ = new Spring(0, 95, 8);
  private swell = new Spring(0, 170, 7);
  private ripple = new Spring(0, 60, 6);
  private dents: { dir: THREE.Vector3; amt: Spring }[] = [];
  private dentIdx = 0;
  // motion memory
  private lastV = new THREE.Vector2();
  private yaw = 0;
  private hopPhase = 0;
  private hopY = 0;
  private time = 0;
  // face
  private face = new THREE.Group();
  private irisMat = new THREE.MeshStandardMaterial({ color: 0x8a1a10, roughness: 0.25, emissive: 0x200402 });
  private eyes: { root: THREE.Group; white: THREE.Mesh; pupil: THREE.Mesh; shine: THREE.Mesh; brow: THREE.Mesh; side: number }[] = [];
  private third: THREE.Group | null = null;
  private mouth: THREE.Mesh;
  private mouthU = { uOpen: { value: 0.1 }, uSmile: { value: 0.5 }, uWidth: { value: 1 }, uTeeth: { value: 0 }, uTongue: { value: 0.0 } };
  private faceYaw = 0;
  private blinkT = 2;
  private blink = 0;
  private look = new THREE.Vector2();
  private lookTarget = new THREE.Vector2();
  private lookTimer = 0;
  emotion: Emotion = 'idle';
  private emotionT = 0;
  private expr = { open: 1, pupil: 1, brow: 0, browY: 0, mouthOpen: 0.1, smile: 0.5, width: 1, teeth: 0 };
  // innards
  private heart: THREE.Mesh;
  private bubbles: THREE.Mesh[] = [];
  private trapped: Trapped[] = [];
  private trappedPool: THREE.Object3D[] = [];
  private droplets: Droplet[] = [];
  private accessory = new THREE.Group();
  private stitches = new THREE.Group();
  private skin!: SkinDef;
  private deadT = -1;
  private shoulderDir = new THREE.Vector3();
  // legs
  readonly limbs: ResinLimbs;
  private legMat: THREE.MeshPhysicalMaterial;
  private bodyY = new Spring(0.8, 120, 14);
  private plantKick = 0;
  readonly arms: HeroArms;
  /** hovering variant: no legs, no arm tubes — the shield and sword float beside the body */
  private legless = false;
  /** the SDF-raymarched antibody hero (replaces every mesh part of the body when on) */
  sdf: SdfHero | null = null;
  private skinPal: HeroPalette = ANTIBODY_ICE;
  private buildTint = new THREE.Color(); private buildAmt = 0; private buildScale = 1;

  /**
   * The run's build shows on the body: medicines and nutrients taken so far tint the jelly toward their colours,
   * damage items pump the arms, health items make it bigger.
   */
  setBuild(muscle: number, tint: THREE.Color | null, amount: number, size: number) {
    if (tint) this.buildTint.copy(tint);
    this.buildAmt = tint ? amount : 0;
    this.buildScale = size;
    if (this.sdf) { this.sdf.muscleTarget = muscle; this.applyBuild(); }
  }

  private applyBuild() {
    if (!this.sdf) return;
    const p = this.skinPal, k = this.buildAmt, c = new THREE.Color();
    const mixHex = (h: number, w: number) => c.set(h).lerp(this.buildTint, w).getHex();
    this.sdf.setPalette({ ...p, base: mixHex(p.base, k), base2: mixHex(p.base2, k * 0.8), rim: mixHex(p.rim, k * 0.5) });
  }
  /** colour of the gel this skin leaves on the floor */
  readonly gelColor = new THREE.Color(0xd0141e);
  /** forwarded from the legs: footprints / drips for the game's decal + particle systems */
  onFootPlant: ((x: number, z: number, size: number, impact: number) => void) | null = null;
  onDrip: ((x: number, y: number, z: number, size: number) => void) | null = null;

  constructor() {
    this.root.add(this.yawGroup);
    const geo = new THREE.IcosahedronGeometry(1, 22);
    this.mat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff, transmission: 1, thickness: 1.4, roughness: 0.07, ior: 1.45, metalness: 0,
      clearcoat: 1, clearcoatRoughness: 0.04, iridescence: 0.2, iridescenceIOR: 1.3, specularIntensity: 1,
      attenuationDistance: 1.5, attenuationColor: new THREE.Color(0xff8a10), envMapIntensity: 1.4,
      dispersion: 0.25,
    });
    this.mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.uniforms);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\n' + DEFORM_GLSL + '\nvarying vec3 vLocal;')
        .replace('#include <beginnormal_vertex>', `
          vec3 dP = deform(position);
          vec3 nn = normalize(normal);
          vec3 t1 = normalize(cross(nn, abs(nn.y) < 0.99 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
          vec3 t2 = cross(nn, t1);
          vec3 dA = deform(position + t1 * 0.02);
          vec3 dB = deform(position + t2 * 0.02);
          vec3 objectNormal = normalize(cross(dA - dP, dB - dP));
          if (dot(objectNormal, dP) < 0.0) objectNormal = -objectNormal;
          vLocal = position;`)
        .replace('#include <begin_vertex>', 'vec3 transformed = dP;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec3 uRim; uniform vec3 uCore; uniform float uFlash; uniform float uTime; uniform float uGlyph; varying vec3 vLocal;\n' + GLYPH_GLSL)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          {
            float ndv = clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0);
            float rim = pow(1.0 - ndv, 3.0);
            float core = pow(ndv, 3.0);
            // fake subsurface: warm light pooling in the thick middle, cool rim catching the sky
            totalEmissiveRadiance += uRim * rim * 0.55 + uCore * core * 0.22;
            // slow internal caustic bands
            float band = sin(vLocal.y * 9.0 + uTime * 1.6 + sin(vLocal.x * 6.0 + uTime) * 1.5);
            totalEmissiveRadiance += uCore * smoothstep(0.85, 1.0, band) * 0.08 * core;
            totalEmissiveRadiance += vec3(1.0, 0.9, 0.85) * uFlash;
            // engraved antibody (Y) marks: lighter skin with a soft glow, slowly pulsing
            float g = antibodyGlyphs(normalize(vLocal)) * uGlyph;
            diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.6 + 0.1, g * 0.6);
            totalEmissiveRadiance += (uRim * 0.8 + uCore * 0.5) * g * (0.8 + 0.25 * sin(uTime * 2.4));
          }`);
    };
    this.mat.customProgramCacheKey = () => 'amberling-body';
    this.body = new THREE.Mesh(geo, this.mat);
    this.body.castShadow = true;
    const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    depth.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.uniforms);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\n' + DEFORM_GLSL)
        .replace('#include <begin_vertex>', 'vec3 transformed = deform(position);');
    };
    this.body.customDepthMaterial = depth;
    this.yawGroup.add(this.body);

    // ---- innards (opaque → visible through refraction) ----
    this.heart = new THREE.Mesh(new THREE.IcosahedronGeometry(0.3, 3), new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffc060, emissiveIntensity: 1.5, roughness: 0.4 }));
    this.heart.position.set(0, -0.05, -0.05);
    this.yawGroup.add(this.heart);
    const bubbleMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff0c0, emissiveIntensity: 0.9, roughness: 0.1 });
    for (let i = 0; i < 9; i++) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.035 + (i % 3) * 0.02, 8, 6), bubbleMat);
      b.userData = { a: (i / 9) * Math.PI * 2, r: 0.2 + (i % 4) * 0.1, s: 0.25 + (i % 5) * 0.08, ph: i * 0.37 };
      this.bubbles.push(b);
      this.yawGroup.add(b);
    }
    // swallowed critters — dark silhouettes slowly dissolving
    const critterMat = new THREE.MeshStandardMaterial({ color: 0x1a1008, roughness: 0.6 });
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x402010, roughness: 0.3 });
    for (let i = 0; i < 8; i++) {
      const g = new THREE.Group();
      const torso = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), critterMat);
      torso.scale.set(1, 0.8, 1.2);
      g.add(torso);
      for (let l = 0; l < 6; l++) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.008, 0.16, 4), critterMat);
        const side = l < 3 ? 1 : -1;
        leg.position.set(side * 0.12, -0.02, ((l % 3) - 1) * 0.08);
        leg.rotation.z = side * 1.1;
        g.add(leg);
      }
      const e = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 5), eyeMat);
      e.position.set(0.04, 0.05, 0.13);
      const e2 = e.clone(); e2.position.x = -0.05; e2.scale.setScalar(0.7);
      g.add(e, e2);
      g.visible = false;
      this.trappedPool.push(g);
      this.yawGroup.add(g);
    }

    // ---- face ----
    const white = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.15, emissive: 0x2a2a2a });
    const black = new THREE.MeshStandardMaterial({ color: 0x050302, roughness: 0.2 });
    const shineM = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const browM = new THREE.MeshStandardMaterial({ color: 0x2a1406, roughness: 0.6 });
    for (const side of [-1, 1]) {
      const root = new THREE.Group();
      const w = new THREE.Mesh(new THREE.SphereGeometry(0.25, 20, 14), white);
      w.scale.set(1, 1.12, 0.55);
      // iris (skin-tinted) with a black pupil inside it
      const p = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 12), this.irisMat);
      p.scale.set(1, 1.1, 0.45);
      const pin = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 10), black);
      pin.position.z = 0.07;
      p.add(pin);
      const s = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), shineM);
      const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.03, 0.16, 4, 8), browM);
      brow.rotation.z = Math.PI / 2;
      root.add(w, p, s, brow);
      this.face.add(root);
      this.eyes.push({ root, white: w, pupil: p, shine: s, brow, side });
    }
    const mouthMat = new THREE.ShaderMaterial({
      uniforms: this.mouthU, transparent: true, depthWrite: true,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: /* glsl */ `
        uniform float uOpen, uSmile, uWidth, uTeeth, uTongue; varying vec2 vUv;
        void main(){
          vec2 p = (vUv - 0.5) * vec2(2.0, 2.0);
          p.x /= max(0.2, uWidth);
          // smile curves the mouth: centre line follows a parabola
          float curve = (p.x * p.x) * uSmile * 0.55;
          float yc = p.y - curve + uSmile * 0.15;
          float halfH = mix(0.05, 0.55, uOpen) * (1.0 - p.x * p.x);
          float d = abs(yc) - halfH;
          float edge = max(abs(p.x) - 0.95, d);
          if (edge > 0.02) discard;
          vec3 c = vec3(0.12, 0.015, 0.02);
          // tongue
          float tg = length((vec2(p.x * 0.8, yc + halfH * 0.7)) / vec2(0.5, max(0.05, halfH * 0.55)));
          c = mix(c, vec3(0.85, 0.25, 0.3), step(tg, 1.0) * uTongue * step(0.12, halfH));
          // jagged little teeth along the top lip (cute… until it opens wide)
          float tooth = step(abs(fract(p.x * 4.0) - 0.5) * 2.0, 1.0 - (yc - (halfH - 0.14)) / 0.14);
          c = mix(c, vec3(1.0, 0.97, 0.9), uTeeth * tooth * step(halfH - 0.16, yc) * step(0.1, halfH));
          float lip = smoothstep(-0.03, 0.0, edge);
          c = mix(c, vec3(0.35, 0.12, 0.05), lip);
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    this.mouth = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.36), mouthMat);
    this.face.add(this.mouth);
    this.yawGroup.add(this.face);
    this.yawGroup.add(this.accessory);
    this.yawGroup.add(this.stitches);

    // ---- droplets for impacts ----
    const dropMat = new THREE.MeshPhysicalMaterial({ color: 0xffd0c8, roughness: 0.03, clearcoat: 1, emissive: 0x401010, transmission: 1, thickness: 0.35, ior: 1.4, attenuationColor: new THREE.Color(0xe0202a), attenuationDistance: 0.25 });
    for (let i = 0; i < 14; i++) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), dropMat);
      m.visible = false;
      m.castShadow = true;
      this.root.add(m);
      this.droplets.push({ mesh: m, p: new THREE.Vector3(), v: new THREE.Vector3(), t: 0, phase: -1 });
    }

    for (let i = 0; i < 4; i++) this.dents.push({ dir: new THREE.Vector3(0, 1, 0), amt: new Spring(0, 120, 5) });

    // ---- legs + tail: liquid resin, same family as the body but without full refraction (thin + cheap)
    this.legMat = new THREE.MeshPhysicalMaterial({
      color: 0xffa030, roughness: 0.14, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.04, transmission: 0,
      emissive: 0x3a1400, envMapIntensity: 1.5, sheen: 0.4, sheenColor: new THREE.Color(0xffd8a0), sheenRoughness: 0.4,
    });
    this.legMat.onBeforeCompile = (sh) => {
      sh.uniforms.uRim = this.uniforms.uRim; sh.uniforms.uCore = this.uniforms.uCore;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aU; varying float vU;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvU = aU;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec3 uRim; uniform vec3 uCore; varying float vU;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          // resin pools darker and richer toward the feet (thicker, older, dirtier), bright honey near the body
          diffuseColor.rgb *= mix(1.05, 0.42, smoothstep(0.25, 1.0, vU));
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.9, 0.72, 0.72), smoothstep(0.5, 1.0, vU));`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          {
            float ndv = clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0);
            // thin resin lets light through its core: bright, warm centre line, deeper saturated edges, cool sky rim
            diffuseColor.rgb *= 0.55 + 0.45 * ndv;
            totalEmissiveRadiance += uCore * pow(ndv, 2.5) * 0.42 * (1.0 - 0.75 * vU) + uRim * pow(1.0 - ndv, 4.0) * 0.35;
          }`);
    };
    this.legMat.customProgramCacheKey = () => 'amberling-legs';
    this.limbs = new ResinLimbs(this.legMat);
    this.limbs.onPlant = (x, z, size, impact) => { this.plantKick += impact; this.onFootPlant?.(x, z, size, impact); };
    this.limbs.onDrip = (x, y, z, size) => this.onDrip?.(x, y, z, size);
    this.root.add(this.limbs.mesh);
    this.limbs.mesh.position.set(0, 0, 0);
    this.arms = new HeroArms(this.legMat);
    this.arms.shoulder = (side, out) => out.copy(this.deformCPU(this.shoulderDir.set(side * 0.93, 0.08, 0.36).normalize())).multiplyScalar(0.9);
    this.yawGroup.add(this.arms.group);
    this.root.add(this.arms.trail);

    this.light = new THREE.PointLight(0xffa040, 7, 9, 1.4);
    this.light.position.set(0, 0.6, 0);
    this.root.add(this.light);
  }

  setSdf(on: boolean) {
    if (on && !this.sdf) { this.sdf = new SdfHero(ANTIBODY_ICE); this.sdf.external = true; this.sdf.pitch = 0.55; this.root.add(this.sdf.root); }
    if (this.sdf) this.sdf.root.visible = on;
    const legacy = !on;
    this.body.visible = legacy; this.face.visible = legacy; this.heart.visible = legacy && !this.skin?.dimple;
    for (const b of this.bubbles) b.visible = legacy;
    this.limbs.mesh.visible = legacy && !this.legless;
    this.arms.group.visible = legacy; this.arms.trail.visible = legacy;
    this.accessory.visible = legacy; this.stitches.visible = legacy;
    if (on) this.legless = true;
    if (on && this.skin) this.sdf!.setPalette(heroPalette(this.skin));
  }

  setLegless(on: boolean) {
    this.legless = on;
    this.limbs.mesh.visible = !on;
    this.arms.setFloating(on);
  }

  setSkin(skin: SkinDef, accessory: string) {
    this.skin = skin;
    const body = new THREE.Color(skin.body);
    this.mat.attenuationColor.copy(body);
    // less transmissive skins read as glossy jelly: more of the body colour sits on the surface
    this.mat.color.copy(new THREE.Color(1, 1, 1).lerp(body, Math.min(1, 0.35 + (1 - skin.transmission) * 1.3)));
    this.uniforms.uDimple.value = skin.dimple ?? 0;
    this.gelColor.copy(body).lerp(new THREE.Color(skin.core), 0.25).lerp(new THREE.Color(1, 1, 1), 0.12);
    this.uniforms.uGlyph.value = skin.glyphs ?? 1;
    this.heart.visible = !skin.dimple; // mature red blood cells have no nucleus
    this.arms.setTint(body);
    this.mat.ior = skin.ior;
    this.mat.iridescence = skin.iridescence;
    this.mat.transmission = skin.transmission;
    this.mat.roughness = skin.roughness;
    this.uniforms.uRim.value.set(skin.rim).multiplyScalar(0.8);
    this.uniforms.uCore.value.set(skin.core);
    (this.heart.material as THREE.MeshStandardMaterial).emissive.set(skin.core);
    this.light.color.set(skin.body).lerp(new THREE.Color(skin.core), 0.5);
    // legs carry the skin's own resin: deeper than the body (less light passes through), core-tinted glow
    this.legMat.color.set(skin.body).multiplyScalar(0.85);
    this.legMat.emissive.set(skin.body).lerp(new THREE.Color(skin.core), 0.3).multiplyScalar(0.22);
    this.legMat.roughness = Math.max(0.06, skin.roughness);
    for (const d of this.droplets) {
      const m = d.mesh.material as THREE.MeshPhysicalMaterial;
      m.color.set(0xffffff).lerp(body, 0.3); m.attenuationColor.copy(body); m.emissive.set(skin.body).multiplyScalar(0.12);
    }
    this.irisMat.color.set(skin.dimple ? 0xa82010 : 0x3a2a60);
    this.buildAccessory(accessory);
    this.buildCreepy(!!skin.creepy);
    this.skinPal = heroPalette(skin);
    if (this.sdf) { this.applyBuild(); this.heart.visible = false; this.accessory.visible = false; this.stitches.visible = false; }
  }

  private buildCreepy(on: boolean) {
    this.stitches.clear();
    if (this.third) { this.face.remove(this.third); this.third = null; }
    if (!on) return;
    const m = new THREE.MeshStandardMaterial({ color: 0x1a0805, roughness: 0.7 });
    // a stitched scar across the crown
    for (let i = 0; i < 7; i++) {
      const a = -0.7 + i * 0.23;
      const st = new THREE.Mesh(new THREE.CapsuleGeometry(0.012, 0.12, 3, 4), m);
      st.position.set(Math.sin(a) * 0.55, 0.78, Math.cos(a) * 0.1 - 0.2);
      st.rotation.set(0.3, a, 0.9);
      this.stitches.add(st);
    }
    // the third eye
    const g = new THREE.Group();
    const w = new THREE.Mesh(new THREE.SphereGeometry(0.1, 14, 10), new THREE.MeshStandardMaterial({ color: 0xffe8e0, roughness: 0.2, emissive: 0x200000 }));
    w.scale.set(1, 1, 0.5);
    const p = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), new THREE.MeshStandardMaterial({ color: 0x400000, emissive: 0x600000 }));
    p.scale.set(0.5, 1.2, 0.4);
    p.position.z = 0.04;
    g.add(w, p);
    this.third = g;
    this.face.add(g);
  }

  private buildAccessory(id: string) {
    this.accessory.clear();
    const add = (m: THREE.Object3D) => this.accessory.add(m);
    if (id === 'sprout') {
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.03, 0.3, 5), new THREE.MeshStandardMaterial({ color: 0x3a8a2a }));
      stem.position.y = 0.15;
      add(stem);
      for (const s of [-1, 1]) {
        const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 6), new THREE.MeshStandardMaterial({ color: 0x6ad84a, roughness: 0.5, emissive: 0x0a2a05 }));
        leaf.scale.set(1, 0.22, 0.55);
        leaf.position.set(s * 0.12, 0.3, 0);
        leaf.rotation.z = s * 0.5;
        add(leaf);
      }
    } else if (id === 'acorn') {
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.32, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x6a4a2a, roughness: 0.9 }));
      cap.scale.y = 0.6;
      const nub = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.12, 5), cap.material);
      nub.position.y = 0.22;
      add(cap); add(nub);
    } else if (id === 'antennae') {
      for (const s of [-1, 1]) {
        const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(s * 0.1, 0, 0), new THREE.Vector3(s * 0.25, 0.4, 0.1), new THREE.Vector3(s * 0.45, 0.45, 0.25));
        const a = new THREE.Mesh(new THREE.TubeGeometry(curve, 10, 0.015, 4), new THREE.MeshStandardMaterial({ color: 0x2a1a10 }));
        const tip = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), new THREE.MeshStandardMaterial({ color: 0xfff0a0, emissive: 0xffd040, emissiveIntensity: 2 }));
        tip.position.set(s * 0.45, 0.45, 0.25);
        add(a); add(tip);
      }
    } else if (id === 'mushroom') {
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.4, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xc02a2a, roughness: 0.6 }));
      cap.scale.y = 0.5;
      add(cap);
      for (let i = 0; i < 6; i++) {
        const sp = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 4), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x404040 }));
        const a = i * 1.1, r = 0.22 + (i % 2) * 0.08;
        sp.position.set(Math.cos(a) * r, 0.17 - r * 0.25, Math.sin(a) * r);
        sp.scale.y = 0.4;
        add(sp);
      }
    } else if (id === 'bonecrown') {
      const m = new THREE.MeshStandardMaterial({ color: 0xe8dcc0, roughness: 0.7 });
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.22 + (i % 2) * 0.1, 5), m);
        spike.position.set(Math.cos(a) * 0.3, 0.08, Math.sin(a) * 0.3);
        spike.rotation.set(Math.sin(a) * 0.3, 0, -Math.cos(a) * 0.3);
        add(spike);
      }
    } else if (id === 'halo') {
      const h = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.03, 6, 32), new THREE.MeshStandardMaterial({ color: 0xfff0b0, emissive: 0xffe080, emissiveIntensity: 2.5 }));
      h.rotation.x = Math.PI / 2;
      h.position.y = 0.38;
      add(h);
    }
  }

  // ---------- events ----------
  /** Directional impact (world xz direction the hit came FROM). */
  hit(fromX: number, fromZ: number, strength: number) {
    const local = this.toLocal(fromX, fromZ);
    this.arms.brace();
    this.sdf?.hit();
    const d = this.dents[this.dentIdx++ % 4];
    d.dir.set(local.x, 0.15, local.y).normalize();
    d.amt.x = 0; d.amt.v = 0; d.amt.kick(4.5 * strength);
    this.squash.kick(-1.1 * strength);
    this.ripple.kick(0.9 * strength);
    this.uniforms.uFlash.value = 0.25 * Math.min(1, strength);
    this.setEmotion('hurt', 0.5);
    if (strength > 0.5) this.splash(Math.round(2 + strength * 4), fromX, fromZ);
  }

  gulp(fromX: number, fromZ: number, big = false) {
    const local = this.toLocal(fromX, fromZ);
    const d = this.dents[this.dentIdx++ % 4];
    d.dir.set(local.x, 0.3, local.y).normalize();
    d.amt.x = 0; d.amt.v = 0; d.amt.kick(big ? -5 : -2.5); // bulge outward where it swallowed
    this.swell.kick(big ? 1.4 : 0.45);
    this.ripple.kick(0.35);
    if (!this.sdf && (big || Math.random() < 0.4)) this.trap();
    this.setEmotion(big ? 'satisfied' : 'hungry', big ? 0.9 : 0.35);
  }

  /** Sword strike toward a world-space angle (sim convention: x = cos, z = sin). amp < 1 = a quick flick. */
  attack(angle: number, amp = 1) {
    const l = this.toLocal(this.root.position.x + Math.cos(angle), this.root.position.z + Math.sin(angle));
    this.arms.attack(l.x, l.y, amp);
    if (this.sdf) { this.sdf.aim(l.x, l.y); this.sdf.attack(amp < 1 ? (this.sdfSide = -this.sdfSide) : (l.x >= 0 ? 1 : -1)); }
  }
  private sdfSide = 1;

  levelUp() { this.swell.kick(2.2); this.squash.kick(4); this.ripple.kick(1.2); this.setEmotion('happy', 1.4); this.uniforms.uFlash.value = 0.4; }
  split() { this.squash.kick(-5); this.ripple.kick(1.5); this.splash(6, this.root.position.x + 1, this.root.position.z); this.setEmotion('surprise', 0.6); }
  recombine(power: number) { this.swell.kick(1.5 + power); this.squash.kick(-4 - power * 2); this.ripple.kick(1.4); this.setEmotion('angry', 0.8); }
  die() { this.deadT = 0; this.setEmotion('dead', 99); this.splash(14, this.root.position.x, this.root.position.z + 1); }
  revive() { this.deadT = -1; this.setEmotion('surprise', 1); this.swell.kick(3); }

  setEmotion(e: Emotion, dur: number) {
    if (this.emotion === 'dead' && e !== 'surprise') return;
    this.emotion = e; this.emotionT = dur;
  }

  private trap() {
    const free = this.trappedPool.find((o) => !o.visible);
    if (!free) return;
    free.visible = true;
    const a = Math.random() * Math.PI * 2;
    const home = new THREE.Vector3(Math.cos(a) * 0.32, -0.1 + Math.random() * 0.25, Math.sin(a) * 0.32 - 0.05);
    free.position.copy(home).multiplyScalar(1.6);
    free.scale.setScalar(1);
    this.trapped.push({ mesh: free, t: 0, life: 5 + Math.random() * 3, spin: new THREE.Vector3(Math.random(), Math.random(), Math.random()).multiplyScalar(0.8), home });
  }

  private splash(n: number, fromX: number, fromZ: number) {
    const away = new THREE.Vector2(this.root.position.x - fromX, this.root.position.z - fromZ).normalize();
    for (const d of this.droplets) {
      if (n <= 0) break;
      if (d.phase >= 0) continue;
      n--;
      d.phase = 0; d.t = 0;
      d.p.set(0, this.yawGroup.position.y, 0);
      const a = Math.atan2(away.y, away.x) + (Math.random() - 0.5) * 2.2;
      const sp = 2.5 + Math.random() * 3;
      d.v.set(Math.cos(a) * sp, 3 + Math.random() * 3, Math.sin(a) * sp);
      d.mesh.visible = true;
      d.mesh.scale.setScalar(0.6 + Math.random() * 0.8);
    }
  }

  private toLocal(wx: number, wz: number): THREE.Vector2 {
    const dx = wx - this.root.position.x, dz = wz - this.root.position.z;
    const c = Math.cos(-this.yaw), s = Math.sin(-this.yaw);
    return new THREE.Vector2(dx * c + dz * s, -dx * s + dz * c).normalize();
  }

  // ---------- per-frame ----------
  update(dt: number, st: AmberState) {
    dt = Math.min(dt, 1 / 20);
    this.time += dt;
    const r = st.radius;
    this.root.position.set(st.x, 0, st.z);
    const speed = Math.hypot(st.vx, st.vz);
    const ax = (st.vx - this.lastV.x) / dt, az = (st.vz - this.lastV.y) / dt;
    this.lastV.set(st.vx, st.vz);

    // body yaw follows motion (smoothed); deformation is computed in the yawed frame
    if (speed > 0.4) {
      const target = Math.atan2(st.vx, st.vz);
      let d = target - this.yaw;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      this.yaw += d * Math.min(1, dt * 10);
    }
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw);
    // world → local (local +z = forward)
    const lvx = st.vx * c - st.vz * s, lvz = st.vx * s + st.vz * c;
    const lax = ax * c - az * s, laz = ax * s + az * c;
    void lvx;

    // stretch: forward with speed, extra with acceleration; sideways overshoot on turns
    const accelK = 0.012;
    this.sx.target = Math.max(-0.4, Math.min(0.4, lax * accelK * 0.8));
    this.sz.target = Math.max(-0.3, Math.min(0.38, lvz * 0.03 * (this.deadT >= 0 ? 0 : 1) + laz * accelK));
    this.leanX.target = Math.max(-0.35, Math.min(0.35, -lax * 0.006));
    this.leanZ.target = Math.max(-0.3, Math.min(0.45, lvz * 0.03 - laz * 0.004));

    // carried on legs: the body rides the gait (rises while feet swing, settles into each plant), breathes when
    // still, crouches when scared and sags to the ground when dead
    const moving = st.speedNorm > 0.15 && this.deadT < 0;
    this.squash.target = 1 + Math.sin(this.time * 2.1) * 0.025 - (moving ? 0.03 : 0);
    if (this.plantKick > 0) { this.squash.kick(-0.9 * Math.min(1.5, this.plantKick)); this.bodyY.kick(-0.5 * Math.min(1.5, this.plantKick)); this.plantKick = 0; }
    const crouch = st.dangerDir && st.dangerDist < 2.5 ? 0.1 : 0;
    this.bodyY.target = (1.0 - crouch + this.limbs.bob * 0.09 + Math.sin(this.time * 2.1 + 1) * 0.015) * (moving ? 0.97 : 1);
    if (this.legless) {
      // hovering: slow buoyant bob, sinks a little when braking, rises when it speeds up
      this.bodyY.target = 1.35 - crouch + Math.sin(this.time * 2.0) * 0.07 + (moving ? 0.05 : 0);
    }
    if (this.deadT >= 0) {
      this.deadT += dt;
      this.squash.target = Math.max(0.45, 1 - this.deadT * 1.0);
      this.bodyY.target = 0.42;
    }
    this.hopY = 0; void this.hopPhase;

    // sub-stepped springs
    const sub = 3, h = dt / sub;
    for (let i = 0; i < sub; i++) {
      this.sx.step(h); this.sz.step(h); this.squash.step(h); this.leanX.step(h); this.leanZ.step(h); this.bodyY.step(h);
      this.swell.step(h); this.ripple.step(h);
      for (const d of this.dents) d.amt.step(h);
    }

    const sxv = this.sx.x, szv = this.sz.x;
    const mag = Math.hypot(sxv, szv);
    const u = this.uniforms;
    if (mag > 1e-4) u.uStretch.value.set(sxv / mag, szv / mag, szv >= 0 ? mag : -Math.min(0.4, mag));
    else u.uStretch.value.set(0, 1, 0);
    u.uSquash.value = this.squash.x;
    u.uLean.value.set(this.leanX.x, this.leanZ.x);
    u.uSwell.value = Math.max(-0.3, this.swell.x * 0.12);
    u.uRipple.value = Math.max(0, this.ripple.x * 0.05);
    u.uTime.value = this.time;
    u.uFlash.value *= Math.exp(-dt * 9);
    const danger = st.dangerDir && st.dangerDist < 3.5 ? 1 - st.dangerDist / 3.5 : 0;
    u.uDanger.value += (danger - u.uDanger.value) * Math.min(1, dt * 5);
    for (let i = 0; i < 4; i++) { const d = this.dents[i]; u.uDent.value[i].set(d.dir.x, d.dir.y, d.dir.z, d.amt.x * 0.06); }

    this.yawGroup.rotation.y = this.yaw;
    const bodyR = r * Amberling.BODY;
    this.yawGroup.position.y = this.bodyY.x * r * (0.55 + 0.45 * this.squash.x);
    this.yawGroup.scale.setScalar(bodyR);
    if (!this.legless) this.limbs.update(dt, { x: st.x, z: st.z, yaw: this.yaw, vx: st.vx, vz: st.vz, r, bodyY: this.yawGroup.position.y, bodyScale: bodyR, dead: this.deadT >= 0 });
    this.light.intensity = 5 + r * 3 + this.swell.x * 4;
    this.light.distance = 6 + r * 4;
    this.light.position.y = this.yawGroup.position.y + 0.2;

    if (this.sdf) {
      this.sdf.update(dt, 0, 0, this.faceYaw, st.vx, st.vz, bodyR / 0.5 * 0.72 * this.buildScale);
      this.sdf.mesh.position.y += (this.bodyY.x - 1.35) * 0.6; // crouch / death sag
      this.light.position.y = 1.2 * bodyR / 0.5;
    } else this.arms.update(dt, Math.min(1, speed / 6), this.limbs.bob, this.deadT >= 0, this.root);
    this.updateInnards(dt);
    this.updateFace(dt, st, danger);
    this.updateDroplets(dt, r);
    this.updateAccessory();
  }

  /** CPU mirror of the shader deformation (main terms), used to glue the face to the surface. */
  private deformCPU(p: THREE.Vector3): THREE.Vector3 {
    const u = this.uniforms;
    const out = p.clone();
    out.y = out.y > 0 ? out.y * 0.98 : out.y * 0.84;
    const q = 1 + 0.06 * (1 - p.y * p.y);
    out.x *= q; out.z *= q;
    out.z *= 1.06 + 0.04 * p.z;
    const dim = u.uDimple.value;
    if (dim > 0 && p.y > 0) {
      const rr = p.x * p.x + p.z * p.z;
      out.y -= dim * 0.5 * Math.exp(-rr / 0.085) * p.y;
      const lip = Math.exp(-Math.pow((Math.sqrt(rr) - 0.42) / 0.16, 2)) * p.y;
      out.x += p.x * dim * 0.07 * lip; out.y += p.y * dim * 0.07 * lip; out.z += p.z * dim * 0.07 * lip;
    }
    const sq = Math.min(1.5, Math.max(0.6, u.uSquash.value));
    out.y *= sq; out.x /= Math.sqrt(sq); out.z /= Math.sqrt(sq);
    const sv = u.uStretch.value;
    const sS = Math.max(0.4, 1 + sv.z);
    const along = out.x * sv.x + out.z * sv.y;
    const axx = out.x - sv.x * along, azz = out.z - sv.y * along;
    out.x = sv.x * along * sS + axx / Math.sqrt(sS);
    out.z = sv.y * along * sS + azz / Math.sqrt(sS);
    out.y /= Math.sqrt(sS);
    const hh = Math.min(2, Math.max(0, out.y + 0.7));
    out.x += u.uLean.value.x * hh * hh * 0.55;
    out.z += u.uLean.value.y * hh * hh * 0.55;
    out.multiplyScalar(1 + u.uSwell.value);
    return out;
  }

  private updateFace(dt: number, st: AmberState, danger: number) {
    // the face lives on the camera-facing side, sliding toward the motion direction
    const speed = Math.hypot(st.vx, st.vz);
    const worldFace = speed > 0.5 ? Math.max(-0.6, Math.min(0.6, Math.atan2(st.vx, Math.max(0.2, st.vz + 2)))) : this.faceYaw * 0.96;
    this.faceYaw += (worldFace - this.faceYaw) * Math.min(1, dt * 6);
    const localAz = this.faceYaw - this.yaw;

    // emotion
    this.emotionT -= dt;
    let e: Emotion = this.emotion;
    if (this.emotionT <= 0 && e !== 'dead') {
      e = danger > 0.55 ? 'fear' : st.hp01 < 0.3 ? 'fear' : st.speedNorm > 0.7 ? 'happy' : 'idle';
      this.emotion = e;
    }
    const T = { open: 1, pupil: 1, brow: 0, browY: 0, mouthOpen: 0.12, smile: 0.5, width: 0.9, teeth: 0 };
    switch (e) {
      case 'happy': Object.assign(T, { open: 0.55, pupil: 1.1, brow: 0.15, browY: 0.04, mouthOpen: 0.5, smile: 1, width: 1.1 }); break;
      case 'satisfied': Object.assign(T, { open: 0.12, pupil: 1, brow: 0.2, mouthOpen: 0.15, smile: 1.1, width: 1.2 }); break;
      case 'fear': Object.assign(T, { open: 1.2, pupil: 0.55, brow: -0.45, browY: 0.08, mouthOpen: 0.35, smile: -0.6, width: 0.6 }); break;
      case 'angry': Object.assign(T, { open: 0.7, pupil: 0.8, brow: 0.6, browY: -0.04, mouthOpen: 0.6, smile: -0.2, width: 1.2, teeth: 1 }); break;
      case 'surprise': Object.assign(T, { open: 1.3, pupil: 0.7, brow: -0.2, browY: 0.1, mouthOpen: 0.75, smile: 0, width: 0.55 }); break;
      case 'hurt': Object.assign(T, { open: 0.25, pupil: 0.9, brow: -0.5, browY: -0.02, mouthOpen: 0.45, smile: -0.8, width: 1, teeth: 0.6 }); break;
      case 'hungry': Object.assign(T, { open: 0.9, pupil: 1.25, brow: 0.3, mouthOpen: 0.85, smile: 0.4, width: 1.15, teeth: 1 }); break;
      case 'dead': Object.assign(T, { open: 0.05, pupil: 0.3, brow: -0.3, mouthOpen: 0.3, smile: -0.5, width: 0.8 }); break;
    }
    const k = Math.min(1, dt * 14);
    const x = this.expr;
    for (const key of Object.keys(T) as (keyof typeof T)[]) x[key] += (T[key] - x[key]) * k;

    // blinking
    this.blinkT -= dt;
    if (this.blinkT <= 0) { this.blink = 1; this.blinkT = 1.6 + Math.random() * 3.4; }
    this.blink = Math.max(0, this.blink - dt * 9);
    const blinkMul = 1 - Math.sin(Math.min(1, this.blink) * Math.PI) * 0.95;

    // gaze: danger > movement > idle wandering
    this.lookTimer -= dt;
    if (st.dangerDir && danger > 0.1) this.lookTarget.copy(this.toLocal(st.x + st.dangerDir.x, st.z + st.dangerDir.y));
    else if (speed > 0.5) this.lookTarget.set(Math.sin(Math.atan2(st.vx, st.vz) - this.faceYaw) * 0.8, 0.2);
    else if (this.lookTimer <= 0) { this.lookTimer = 0.8 + Math.random() * 2; this.lookTarget.set((Math.random() - 0.5) * 1.4, (Math.random() - 0.3) * 0.8); }
    this.look.lerp(this.lookTarget, Math.min(1, dt * 10));
    const jitter = danger > 0.5 ? (Math.random() - 0.5) * 0.08 : 0;
    if (this.sdf) {
      const f = this.sdf;
      f.open = Math.min(1, x.open) * blinkMul;
      f.look.set(THREE.MathUtils.clamp(this.look.x + jitter, -1, 1), THREE.MathUtils.clamp(this.look.y * 0.6 + jitter, -0.6, 0.6));
      f.smile = x.smile * 0.8; f.mouth = x.mouthOpen; f.angry = THREE.MathUtils.clamp(x.brow, -0.6, 1); f.brow = x.browY * 12; f.teeth = x.teeth;
      return;
    }

    for (const eye of this.eyes) {
      const az = localAz + eye.side * 0.36;
      const el = 0.5;
      const base = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
      const surf = this.deformCPU(base);
      const n = surf.clone().normalize();
      eye.root.position.copy(surf).addScaledVector(n, 0.03);
      eye.root.quaternion.setFromUnitVectors(Z_AXIS, n);
      const open = Math.max(0.05, x.open * blinkMul);
      eye.white.scale.set(1 * (1 + (x.open - 1) * 0.25), 1.12 * open, 0.55);
      const pl = new THREE.Vector2(this.look.x + jitter, this.look.y + jitter).clampLength(0, 1);
      eye.pupil.position.set(pl.x * 0.09, pl.y * 0.07 * open, 0.105);
      eye.pupil.scale.set(x.pupil, 1.1 * x.pupil * Math.min(1, open * 1.4), 0.45);
      eye.pupil.visible = open > 0.15;
      eye.shine.position.set(pl.x * 0.09 + 0.05, pl.y * 0.07 + 0.065, 0.145);
      eye.shine.visible = open > 0.25;
      eye.brow.position.set(0, 0.31 + x.browY, 0.07);
      eye.brow.rotation.z = Math.PI / 2 + x.brow * eye.side;
    }
    if (this.third) {
      const base = new THREE.Vector3(Math.sin(localAz) * Math.cos(0.92), Math.sin(0.92), Math.cos(localAz) * Math.cos(0.92));
      const surf = this.deformCPU(base);
      this.third.position.copy(surf);
      this.third.quaternion.setFromUnitVectors(Z_AXIS, surf.clone().normalize());
      this.third.scale.set(1, Math.max(0.1, 1 - Math.sin(Math.min(1, ((this.time * 0.37) % 1) * 3) * Math.PI) * 0.9), 1);
    }
    // mouth
    const mBase = new THREE.Vector3(Math.sin(localAz) * Math.cos(0.17), Math.sin(0.17), Math.cos(localAz) * Math.cos(0.17));
    const mSurf = this.deformCPU(mBase);
    const mn = mSurf.clone().normalize();
    this.mouth.position.copy(mSurf).addScaledVector(mn, 0.012);
    this.mouth.quaternion.setFromUnitVectors(Z_AXIS, mn);
    this.mouthU.uOpen.value = x.mouthOpen;
    this.mouthU.uSmile.value = x.smile;
    this.mouthU.uWidth.value = x.width;
    this.mouthU.uTeeth.value = x.teeth;
    this.mouthU.uTongue.value = x.mouthOpen > 0.4 ? 1 : 0;
  }

  private updateInnards(dt: number) {
    const t = this.time;
    this.heart.scale.setScalar(1 + Math.sin(t * 5.2) * 0.06 + Math.max(0, this.swell.x) * 0.15);
    (this.heart.material as THREE.MeshStandardMaterial).emissiveIntensity = 1.2 + Math.sin(t * 5.2) * 0.35 + this.swell.x * 0.6;
    for (const b of this.bubbles) {
      const d = b.userData as { a: number; r: number; s: number; ph: number };
      const y = ((t * d.s + d.ph) % 1.2) - 0.55;
      const a = d.a + t * 0.4;
      b.position.set(Math.cos(a) * d.r * (1 - Math.abs(y) * 0.5), y, Math.sin(a) * d.r * 0.8);
    }
    for (let i = this.trapped.length - 1; i >= 0; i--) {
      const tr = this.trapped[i];
      tr.t += dt;
      tr.mesh.position.lerp(tr.home, Math.min(1, dt * 3));
      tr.mesh.rotation.x += tr.spin.x * dt; tr.mesh.rotation.y += tr.spin.y * dt; tr.mesh.rotation.z += tr.spin.z * dt;
      // legs twitch at first, then the critter fossilises and dissolves
      const k = tr.t / tr.life;
      tr.mesh.scale.setScalar(Math.max(0.001, 1 - k * k));
      tr.home.y += dt * 0.02;
      if (k >= 1) { tr.mesh.visible = false; this.trapped.splice(i, 1); }
    }
  }

  private updateDroplets(dt: number, r: number) {
    for (const d of this.droplets) {
      if (d.phase < 0) continue;
      d.t += dt;
      if (d.phase === 0) {
        d.v.y -= 22 * dt;
        d.p.addScaledVector(d.v, dt);
        if (d.p.y <= 0.06) { d.p.y = 0.06; d.v.set(0, 0, 0); d.phase = 1; d.t = 0; this.squash.kick(0.3); }
        d.mesh.scale.y = Math.max(0.5, Math.min(1.6, 1 + Math.abs(d.v.y) * 0.05));
      } else if (d.phase === 1) {
        // wobble on the ground for a moment, then slither home
        d.mesh.scale.y = 0.45 + Math.sin(d.t * 20) * 0.08 * Math.exp(-d.t * 4);
        if (d.t > 0.5) { d.phase = 2; d.t = 0; }
      } else {
        const toward = new THREE.Vector3(-d.p.x, 0, -d.p.z);
        const dist = toward.length();
        toward.normalize();
        d.p.addScaledVector(toward, dt * (3 + d.t * 14));
        d.mesh.scale.y = 0.5;
        if (dist < r * 0.8) { d.phase = -1; d.mesh.visible = false; this.swell.kick(0.15); }
      }
      d.mesh.position.copy(d.p);
    }
  }

  private updateAccessory() {
    const top = this.deformCPU(new THREE.Vector3(0, 1, 0));
    this.accessory.position.copy(top);
    this.accessory.rotation.set(this.uniforms.uLean.value.y * 0.8, 0, -this.uniforms.uLean.value.x * 0.8);
  }
}

/** SDF hero palette from a skin: the skin's body is the deep (shadow) tone, its rim/core the lit tone and glow. */
export function heroPalette(skin: SkinDef): HeroPalette {
  if (skin.id === 'amber') return ANTIBODY_ICE;
  const body = new THREE.Color(skin.body), core = new THREE.Color(skin.core);
  const base = body.clone().lerp(new THREE.Color(1, 1, 1), 0.42);
  const base2 = body.clone().multiplyScalar(0.55).lerp(new THREE.Color(0x2a1060), 0.25);
  const hsl = { h: 0, s: 0, l: 0 }; body.getHSL(hsl);
  const iris = new THREE.Color().setHSL((hsl.h + 0.6) % 1, 0.6, 0.16); // deep, near-navy: big toon eyes read best dark
  return { base: base.getHex(), base2: base2.getHex(), rim: new THREE.Color(skin.rim).getHex(), tip: core.getHex(), iris: iris.getHex(), ink: base2.clone().multiplyScalar(0.25).getHex() };
}
