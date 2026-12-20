import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { World } from '../sim/world.ts';
import { PK, PU, ZK } from '../sim/stores.ts';
import { ABILITIES } from '../data/abilities.ts';

/**
 * Instanced renderers for every pooled simulation entity: projectiles (friendly + hostile), pickups, zones,
 * fragments (mini amberlings), orbiting seeds, buds, beams, lashes and chain lightning. Positions are interpolated
 * between the previous and current simulation tick with `alpha`.
 */

const GLOB_VS = /* glsl */ `
  varying vec3 vN; varying vec3 vV; varying vec3 vC; varying vec3 vL;
  void main(){
    mat4 im = mat4(1.0);
    #ifdef USE_INSTANCING
      im = instanceMatrix;
    #endif
    vec4 wp = modelMatrix * im * vec4(position, 1.0);
    vN = normalize(mat3(modelMatrix * im) * normal);
    vV = normalize(cameraPosition - wp.xyz);
    vL = position;
    vC = vec3(1.0);
    #ifdef USE_INSTANCING_COLOR
      vC = instanceColor;
    #endif
    gl_Position = projectionMatrix * viewMatrix * wp;
  }`;

/** Glossy, self-lit glob: bright rim + core and a sharp specular — reads as liquid even at 10px. */
const GLOB_FS = /* glsl */ `
  uniform float uGlow; uniform float uDanger; uniform float uTime;
  varying vec3 vN; varying vec3 vV; varying vec3 vC; varying vec3 vL;
  void main(){
    vec3 n = normalize(vN);
    float ndv = clamp(dot(n, vV), 0.0, 1.0);
    float fres = pow(1.0 - ndv, 2.0);
    vec3 h = normalize(vV + normalize(vec3(-0.4, 1.0, 0.3)));
    float spec = pow(clamp(dot(n, h), 0.0, 1.0), 60.0);
    vec3 col;
    if (uDanger > 0.5) {
      // hostile: dark sickly core, hot pulsing rim — unmistakable at a glance
      float pulse = 0.7 + 0.3 * sin(uTime * 14.0);
      col = vC * 0.25 + vec3(1.0, 0.25, 0.3) * fres * 2.6 * pulse + spec * 1.5;
    } else {
      col = vC * (0.55 + 0.9 * ndv) * uGlow + vC * fres * 1.4 + spec * 2.0;
    }
    gl_FragColor = vec4(col, 1.0);
  }`;

function globMaterial(glow = 1.6, danger = false, time?: { value: number }) {
  return new THREE.ShaderMaterial({
    uniforms: { uGlow: { value: glow }, uDanger: { value: danger ? 1 : 0 }, uTime: time ?? { value: 0 } },
    vertexShader: GLOB_VS, fragmentShader: GLOB_FS,
  });
}

const ZONE_VS = /* glsl */ `
  attribute vec4 aZ; // kind, life01, flags, seed
  varying vec2 vUv; varying vec4 vZ; varying vec3 vC; varying vec2 vScale;
  void main(){
    vUv = uv; vZ = aZ;
    vC = vec3(1.0);
    #ifdef USE_INSTANCING_COLOR
      vC = instanceColor;
    #endif
    vScale = vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[2].xyz));
    gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0);
  }`;

const ZONE_FS = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv; varying vec4 vZ; varying vec3 vC; varying vec2 vScale;
  float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
    return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
  float fbm(vec2 p){ return vn(p) * 0.55 + vn(p * 2.1) * 0.3 + vn(p * 4.3) * 0.15; }
  void main(){
    int kind = int(vZ.x + 0.5);
    float life = vZ.y; float seed = vZ.w;
    vec2 c = vUv - 0.5; float d = length(c) * 2.0; float ang = atan(c.y, c.x);
    vec3 col = vec3(0.0); float a = 0.0;
    float fadeIn = smoothstep(1.0, 0.92, life);
    float fadeOut = smoothstep(0.0, 0.15, life);
    if (kind == 0) { // tar trail puddle (napalm = flag 4)
      float edge = 0.75 + 0.2 * fbm(c * 4.0 + seed);
      float m = smoothstep(edge, edge - 0.15, d);
      bool fire = mod(floor(vZ.z / 4.0), 2.0) > 0.5;
      float gloss = pow(clamp(1.0 - length(c - vec2(-0.12, 0.12)) * 3.0, 0.0, 1.0), 3.0);
      // a NET (neutrophil extracellular trap): a sticky web of DNA fibres, so it reads as a net, not a puddle
      vec2 wq = c * 9.0 + seed * 3.0;
      vec2 wr = mat2(0.8, -0.6, 0.6, 0.8) * wq;
      float f1 = 1.0 - smoothstep(0.0, 0.12, abs(sin(wq.x + 0.6 * sin(wq.y * 0.7))) );
      float f2 = 1.0 - smoothstep(0.0, 0.12, abs(sin(wr.y + 0.6 * sin(wr.x * 0.8))) );
      float fib = max(f1, f2) * (0.6 + 0.4 * fbm(c * 6.0 + seed));
      float rim = smoothstep(edge - 0.12, edge - 0.03, d) * m;
      col = vC * (0.18 + fib * 1.1 + rim * 0.9) + gloss * 0.2;
      if (fire) { float fl = fbm(c * 6.0 + vec2(0.0, -uTime * 2.0)); col = mix(col, vec3(1.6, 0.55, 0.12) * (0.6 + fl), smoothstep(0.35, 0.8, fl) * m); }
      a = m * (0.14 + fib * 0.55 + rim * 0.4) * fadeOut;
    } else if (kind == 1) { // gravity well: spiral arms
      float sw = sin(ang * 3.0 + d * 12.0 - uTime * 6.0);
      float m = smoothstep(1.0, 0.7, d);
      col = vC * (0.4 + 0.8 * smoothstep(0.2, 1.0, sw)) + vec3(0.9, 0.8, 1.0) * smoothstep(0.25, 0.0, d);
      a = m * (0.35 + 0.35 * sw) * fadeOut * fadeIn;
    } else if (kind == 2) { // hostile mold: fuzzy spores
      float n = fbm(c * 7.0 + seed + uTime * 0.2);
      float m = smoothstep(0.95, 0.6, d + n * 0.25);
      col = vC * (0.4 + n) + vec3(0.3, 1.0, 0.2) * smoothstep(0.7, 0.9, n) * (0.6 + 0.4 * sin(uTime * 3.0 + seed));
      a = m * 0.7 * fadeOut;
    } else if (kind == 3) { // bramble: thorny ring
      float thorns = step(0.5, fract(ang * 1.9 + seed));
      float m = smoothstep(1.0, 0.85, d) * smoothstep(0.3, 0.5, d + thorns * 0.2);
      col = vec3(0.35, 0.18, 0.12) + vec3(0.9, 0.2, 0.15) * thorns * 0.5;
      a = m * 0.9 * fadeOut;
    } else if (kind == 4) { // telegraph: hot edge + fill that grows to the edge as time runs out
      float fill = 1.0 - life;
      float edge = smoothstep(0.92, 0.97, d) * (1.0 - smoothstep(0.99, 1.0, d));
      float inner = step(d, fill) * 0.4;
      float stripes = 0.5 + 0.5 * sin((c.x + c.y) * 40.0 - uTime * 8.0);
      col = vec3(1.4, 0.18, 0.1) * (edge * 2.0 + inner + 0.12 * stripes * step(d, 1.0));
      a = clamp(edge * 1.2 + inner + 0.1 * stripes * step(d, 1.0), 0.0, 1.0) * fadeIn;
    } else if (kind == 5) { // bomb: pulsing orange ring
      float p = 0.5 + 0.5 * sin(uTime * (10.0 + (1.0 - life) * 30.0));
      float edge = smoothstep(0.85, 0.95, d) * (1.0 - smoothstep(0.97, 1.0, d));
      col = vC * (edge * 2.0 + 0.2 * p) ;
      a = (edge + 0.2 * p * step(d, 1.0)) * fadeIn;
    } else if (kind == 6) { // roots: cracks
      float n = fbm(c * 9.0 + seed);
      float crack = smoothstep(0.06, 0.0, abs(n - 0.5)) * smoothstep(1.0, 0.6, d);
      col = vec3(0.4, 0.22, 0.1) + vec3(0.8, 0.9, 0.3) * crack;
      a = (crack + smoothstep(1.0, 0.5, d) * 0.4) * fadeOut;
    } else { // 7 shockline (uv.x along the line)
      float across = abs(vUv.y - 0.5) * 2.0;
      float fill = 1.0 - life;
      float along = vUv.x;
      float chev = step(0.5, fract(along * vScale.x * 0.8 - uTime * 3.0));
      float m = smoothstep(1.0, 0.8, across);
      float edgeL = smoothstep(0.7, 0.95, across);
      col = vec3(1.2, 0.15, 0.08) * (0.25 + chev * 0.35 + step(along, fill) * 0.6 + edgeL);
      a = m * (0.18 + 0.22 * chev + 0.25 * step(along, fill) + edgeL * 0.5) * fadeIn;
    }
    if (a < 0.01) discard;
    gl_FragColor = vec4(col, a);
  }`;

const BEAM_FS = /* glsl */ `
  uniform float uTime; uniform vec3 uColor; uniform float uAlpha;
  varying vec2 vUv;
  float h(float x){ return fract(sin(x * 91.7) * 4375.5); }
  void main(){
    float across = abs(vUv.y - 0.5) * 2.0;
    float flow = sin(vUv.x * 30.0 - uTime * 40.0) * 0.5 + 0.5;
    // toon beam: a crisp hot core with a hard edge, a thin coloured sheath and a soft, quiet halo
    float core = 1.0 - smoothstep(0.16, 0.24, across);
    float sheath = (1.0 - smoothstep(0.42, 0.5, across)) * (0.6 + 0.4 * flow);
    float glow = exp(-across * 4.0) * 0.25;
    float tip = smoothstep(1.0, 0.85, vUv.x) * smoothstep(0.0, 0.04, vUv.x);
    vec3 col = (uColor * (sheath * 0.45 + glow) + mix(uColor, vec3(1.0, 0.97, 0.9), 0.5) * core * 0.75) * tip;
    float a = clamp(glow + sheath * 0.6 + core, 0.0, 1.0) * tip * uAlpha;
    gl_FragColor = vec4(col * uAlpha, a);
  }`;

const LASH_FS = /* glsl */ `
  uniform float uT; uniform vec3 uColor;
  varying vec2 vUv;
  void main(){
    // vUv.x = angle along the arc (0..1), vUv.y = radius 0..1 (ring geometry uv remapped in vertex)
    float sweep = uT * 1.4;
    float head = smoothstep(sweep - 0.5, sweep, vUv.x) * (1.0 - smoothstep(sweep, sweep + 0.02, vUv.x));
    float band = smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.7, vUv.y);
    float a = head * band * (1.0 - uT * 0.6);
    if (a < 0.01) discard;
    gl_FragColor = vec4((uColor * 1.6 + vec3(0.6) * head) * a, a);
  }`;

const UNLIT_VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }';

interface Lash { mesh: THREE.Mesh; t: number; u: { uT: { value: number }; uColor: { value: THREE.Color } } }
interface Bolt { mesh: THREE.Mesh; t: number; ax: number; az: number; bx: number; bz: number; jag: number; color: THREE.Color }
interface Tele { x: number; z: number; r: number; life: number; max: number; kind: number; ang: number; len: number }

// XP reads as cool sap-crystals so it never competes with the warm amber hero or hostile reds
// rewards own the hero's family (cyan → white → gold): never the pathogen colours (green/violet/yellow/orange)
const XP_COLORS = [new THREE.Color(0.3, 0.8, 1.0), new THREE.Color(0.75, 0.95, 1.0), new THREE.Color(1.0, 0.84, 0.42), new THREE.Color(1.2, 1.15, 1.05)];
const ZONE_COLORS: Record<number, THREE.Color> = {
  [ZK.Trail]: new THREE.Color(0x2a9ad8), [ZK.Well]: new THREE.Color(0xe0a830), [ZK.Mold]: new THREE.Color(0x6a3aa0),
  [ZK.Bramble]: new THREE.Color(0x6a3a20), [ZK.Telegraph]: new THREE.Color(0xff3020), [ZK.Bomb]: new THREE.Color(0xff8a2a),
  [ZK.Root]: new THREE.Color(0x6a4a20), [ZK.Shockline]: new THREE.Color(0xff3020),
};

export class EntityRenderer {
  readonly group = new THREE.Group();
  readonly time = { value: 0 };
  private proj: THREE.InstancedMesh;
  private projSpine: THREE.InstancedMesh;
  private hostile: THREE.InstancedMesh;
  private xp: THREE.InstancedMesh;
  private pick: Record<number, THREE.InstancedMesh> = {};
  private zones: THREE.InstancedMesh;
  private zAttr: THREE.InstancedBufferAttribute;
  private frag: THREE.InstancedMesh;
  private fragMat!: THREE.MeshPhysicalMaterial;
  /** tint the split fragments with the hero's skin */
  setFragSkin(body: THREE.Color) {
    this.fragMat.attenuationColor.copy(body);
    this.fragMat.color.setRGB(1, 1, 1).lerp(body, 0.3);
    this.fragMat.emissive.copy(body);
  }
  private fragEyes: THREE.InstancedMesh;
  private orbs: THREE.InstancedMesh;
  private buds: THREE.InstancedMesh;
  private beams: { mesh: THREE.Mesh; u: { uTime: { value: number }; uColor: { value: THREE.Color }; uAlpha: { value: number } } }[] = [];
  private lashes: Lash[] = [];
  private bolts: Bolt[] = [];
  private teles: Tele[] = [];
  private m4 = new THREE.Matrix4(); private q = new THREE.Quaternion(); private v = new THREE.Vector3(); private s = new THREE.Vector3();
  private up = new THREE.Vector3(0, 1, 0);
  private c = new THREE.Color();
  private abilColors = ABILITIES.map((a) => new THREE.Color(a.color));
  /** projectile trail callback (x, z, color) — wired to the particle system by the game */
  trail: ((x: number, y: number, z: number, c: THREE.Color, size: number) => void) | null = null;
  private trailTick = 0;

  constructor(caps: { proj: number; hostile: number; pickups: number; zones: number; frags: number }) {
    const inst = (g: THREE.BufferGeometry, m: THREE.Material, n: number, color = true) => {
      const im = new THREE.InstancedMesh(g, m, n);
      im.count = 0; im.frustumCulled = false;
      if (color) im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3);
      this.group.add(im);
      return im;
    };
    const t = this.time;
    this.proj = inst(new THREE.SphereGeometry(1, 12, 8), globMaterial(1.7, false, t), caps.proj);
    const spine = new THREE.ConeGeometry(0.6, 2.6, 6); spine.rotateX(Math.PI / 2);
    this.projSpine = inst(spine, globMaterial(1.5, false, t), caps.proj);
    this.hostile = inst(new THREE.IcosahedronGeometry(1, 2), globMaterial(1, true, t), caps.hostile);
    this.hostile.renderOrder = 4;
    const gem = new THREE.OctahedronGeometry(1, 0); gem.scale(0.7, 1.15, 0.7);
    this.xp = inst(gem, globMaterial(0.75, false, t), caps.pickups);
    const std = (color: number, emissive: number, ei = 0.6) => new THREE.MeshStandardMaterial({ color, emissive, emissiveIntensity: ei, roughness: 0.25, metalness: 0.05 });
    // biomass: fleshy morsel
    this.pick[PU.Biomass] = inst(new THREE.IcosahedronGeometry(0.13, 1), std(0xc84a2a, 0x7a2008, 0.6), 256, false);
    // heal: dew-berry with a leaf
    const berry = new THREE.SphereGeometry(0.3, 14, 10);
    this.pick[PU.Heal] = inst(berry, std(0xff2a3a, 0xff2030, 0.9), 64, false);
    this.pick[PU.Vacuum] = inst(new THREE.TorusKnotGeometry(0.22, 0.07, 48, 8, 2, 3), std(0x7ad8ff, 0x3aa8ff, 1.6), 16, false);
    // chest: amber cocoon with glowing seams
    const coc = new THREE.SphereGeometry(0.55, 16, 12); coc.scale(0.85, 1.25, 0.85);
    this.pick[PU.Chest] = inst(coc, std(0xffb84a, 0xff8a1a, 1.4), 16, false);
    this.pick[PU.Fossil] = inst(new THREE.TorusGeometry(0.2, 0.09, 8, 16, Math.PI * 1.7), std(0xf0e6d0, 0x806a40, 0.4), 64, false);
    // pod: a cluster of translucent egg sacs
    const sacs = [new THREE.SphereGeometry(0.34, 12, 8).translate(0, 0.05, 0)];
    for (let k = 0; k < 5; k++) { const a = k * 1.256; sacs.push(new THREE.SphereGeometry(0.2, 10, 8).translate(Math.cos(a) * 0.3, -0.05 + (k % 2) * 0.12, Math.sin(a) * 0.3)); }
    this.pick[PU.Pod] = inst(mergeGeometries(sacs.map((g) => g.toNonIndexed()))!, std(0xd8b890, 0x8a5a2a, 0.45), 32, false);

    // zones
    const zg = new THREE.PlaneGeometry(1, 1); zg.rotateX(-Math.PI / 2);
    this.zAttr = new THREE.InstancedBufferAttribute(new Float32Array((caps.zones + 32) * 4), 4);
    zg.setAttribute('aZ', this.zAttr);
    const zm = new THREE.ShaderMaterial({ uniforms: { uTime: t }, vertexShader: ZONE_VS, fragmentShader: ZONE_FS, transparent: true, depthWrite: false });
    this.zones = inst(zg, zm, caps.zones + 32);
    this.zones.renderOrder = 0;

    // fragments: mini amber drops with beady eyes
    // liquid glass: refracts the floor and the gel behind it, tinted by depth (Beer–Lambert via attenuation)
    const fm = new THREE.MeshPhysicalMaterial({
      color: 0xffd0cc, emissive: 0xff3a2a, emissiveIntensity: 0.12, roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0.03,
      transmission: 1, thickness: 0.9, ior: 1.42, attenuationColor: new THREE.Color(0xe0202a), attenuationDistance: 0.45,
      iridescence: 0.25, iridescenceIOR: 1.3, specularIntensity: 1, envMapIntensity: 1.6, dispersion: 0.2,
    });
    this.fragMat = fm;
    const fg = new THREE.SphereGeometry(1, 16, 12); fg.scale(1, 0.85, 1); fg.translate(0, 0.85, 0);
    this.frag = inst(fg, fm, caps.frags, false);
    this.fragEyes = inst(new THREE.SphereGeometry(0.16, 8, 6), new THREE.MeshBasicMaterial({ color: 0x0a0503 }), caps.frags * 2, false);
    this.orbs = inst(new THREE.IcosahedronGeometry(1, 2), globMaterial(1.8, false, t), 128);
    const bud = new THREE.ConeGeometry(0.18, 0.5, 6); bud.translate(0, 0.25, 0);
    this.buds = inst(bud, new THREE.MeshStandardMaterial({ color: 0x9af0ff, emissive: 0x2a8ab0, emissiveIntensity: 1 }), 32, false);

    // beams / lashes / bolts pools
    const bg = new THREE.PlaneGeometry(1, 1); bg.rotateX(-Math.PI / 2); bg.translate(0.5, 0, 0);
    for (let i = 0; i < 12; i++) {
      const u = { uTime: t, uColor: { value: new THREE.Color() }, uAlpha: { value: 0 } };
      const mesh = new THREE.Mesh(bg, new THREE.ShaderMaterial({ uniforms: u, vertexShader: UNLIT_VS, fragmentShader: BEAM_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      mesh.visible = false; mesh.frustumCulled = false; mesh.renderOrder = 5;
      this.group.add(mesh); this.beams.push({ mesh, u });
    }
    for (let i = 0; i < 8; i++) {
      const g = arcGeometry(0.35, 1, -0.95, 1.9, 24);
      const u = { uT: { value: 1 }, uColor: { value: new THREE.Color() } };
      const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: u, vertexShader: UNLIT_VS, fragmentShader: LASH_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
      mesh.visible = false; mesh.frustumCulled = false; mesh.renderOrder = 5;
      this.group.add(mesh); this.lashes.push({ mesh, t: 1, u });
    }
    for (let i = 0; i < 24; i++) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(10 * 2 * 3), 3));
      const idx: number[] = [];
      for (let k = 0; k < 9; k++) { const a = k * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      g.setIndex(idx);
      const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xbfe8ff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      mesh.visible = false; mesh.frustumCulled = false; mesh.renderOrder = 6;
      this.group.add(mesh); this.bolts.push({ mesh, t: 1, ax: 0, az: 0, bx: 0, bz: 0, jag: 0, color: new THREE.Color() });
    }
  }

  // --------------------------------------------------------------------------------------------- events
  lash(x: number, z: number, reach: number, ang: number, both: boolean, color: number) {
    for (let side = 0; side < (both ? 2 : 1); side++) {
      const l = this.lashes.find((o) => !o.mesh.visible) ?? this.lashes[0];
      l.t = 0; l.mesh.visible = true;
      l.mesh.position.set(x, 0.45, z);
      l.mesh.scale.setScalar(reach);
      l.mesh.rotation.set(0, -(ang + side * Math.PI), 0);
      l.u.uColor.value.set(color);
    }
  }

  bolt(ax: number, az: number, bx: number, bz: number, color: number) {
    const b = this.bolts.find((o) => !o.mesh.visible) ?? this.bolts[0];
    b.t = 0; b.ax = ax; b.az = az; b.bx = bx; b.bz = bz; b.jag = 0; b.mesh.visible = true;
    (b.mesh.material as THREE.MeshBasicMaterial).color.set(color).multiplyScalar(1.8);
    this.jag(b);
  }

  telegraph(kind: number, x: number, z: number, ang: number, len: number) {
    if (this.teles.length > 24) this.teles.shift();
    const dur = kind === 1 ? 0.7 : 0.6;
    this.teles.push({ x, z, r: kind === 1 ? 0.6 : len, life: dur, max: dur, kind, ang, len });
  }

  private jag(b: Bolt) {
    const P = b.mesh.geometry.attributes.position as THREE.BufferAttribute;
    const dx = b.bx - b.ax, dz = b.bz - b.az, L = Math.hypot(dx, dz) || 1;
    const nx = -dz / L, nz = dx / L;
    for (let k = 0; k < 10; k++) {
      const t = k / 9;
      const off = k === 0 || k === 9 ? 0 : (Math.random() - 0.5) * Math.min(1.2, L * 0.25);
      const x = b.ax + dx * t + nx * off, z = b.az + dz * t + nz * off;
      const w = 0.07 * (1 - Math.abs(t - 0.5));
      P.setXYZ(k * 2, x + nx * w, 0.7, z + nz * w);
      P.setXYZ(k * 2 + 1, x - nx * w, 0.7, z - nz * w);
    }
    P.needsUpdate = true;
  }

  // --------------------------------------------------------------------------------------------- per frame
  update(w: World, alpha: number, dt: number, time: number, cullX: number, cullZ: number, cullR: number) {
    this.time.value = time;
    const lerp = (a: number, b: number) => a + (b - a) * alpha;
    const inView = (x: number, z: number) => Math.abs(x - cullX) < cullR && Math.abs(z - cullZ) < cullR;
    this.trailTick++;
    const P = w.proj;
    // ---------- friendly projectiles
    let n = 0, ns = 0;
    const doTrail = this.trail && P.count < 220;
    for (let i = 0; i < P.count; i++) {
      const x = lerp(P.px[i], P.x[i]), z = lerp(P.py[i], P.y[i]);
      if (!inView(x, z)) continue;
      const kind = P.kind[i];
      const r = P.radius[i];
      const ab = P.abil[i];
      const col = ab < this.abilColors.length ? this.abilColors[ab] : kind === PK.Bud ? this.c.setRGB(0.45, 0.95, 1.1) : this.c.setRGB(1, 0.8, 0.35);
      const ang = Math.atan2(P.vx[i], P.vy[i]);
      this.q.setFromAxisAngle(this.up, ang);
      const sp = Math.hypot(P.vx[i], P.vy[i]);
      if (kind === PK.Spine || kind === PK.Shard) {
        this.m4.compose(this.v.set(x, 0.55, z), this.q, this.s.set(r, r, r));
        this.projSpine.setMatrixAt(ns, this.m4); this.projSpine.setColorAt(ns++, col);
      } else {
        const st = 1 + Math.min(1.2, sp * 0.035);
        const wob = 1 + Math.sin(time * 30 + i) * 0.08;
        this.m4.compose(this.v.set(x, 0.55 + Math.sin(time * 9 + i) * 0.04, z), this.q, this.s.set(r * 1.1 * wob / Math.sqrt(st), r * 1.1 / wob, r * 1.1 * st));
        this.proj.setMatrixAt(n, this.m4); this.proj.setColorAt(n++, col);
      }
      if (doTrail && ((i + this.trailTick) & 1) === 0) this.trail!(x, 0.55, z, col, r * 1.6);
    }
    this.finish(this.proj, n); this.finish(this.projSpine, ns);

    // ---------- hostile
    const H = w.hostile;
    n = 0;
    for (let i = 0; i < H.count; i++) {
      const x = lerp(H.px[i], H.x[i]), z = lerp(H.py[i], H.y[i]);
      if (!inView(x, z)) continue;
      const r = H.radius[i] * (1 + Math.sin(time * 20 + i) * 0.1);
      const kind = H.kind[i];
      // enemy bullets own hot magenta: no pathogen class, no friendly effect and no tissue uses it
      if (kind === PK.Crystal) this.c.setRGB(1.2, 0.5, 1.1); else if (kind === PK.Seed) this.c.setRGB(1.25, 0.3, 0.75); else this.c.setRGB(1.3, 0.22, 0.85);
      this.m4.compose(this.v.set(x, 0.5, z), this.q.identity(), this.s.set(r * 1.25, r * 1.25, r * 1.25));
      this.hostile.setMatrixAt(n, this.m4); this.hostile.setColorAt(n++, this.c);
    }
    this.finish(this.hostile, n);

    // ---------- pickups
    const U = w.pickups;
    n = 0;
    const counts: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 };
    for (let i = 0; i < U.count; i++) {
      const x = lerp(U.px[i], U.x[i]), z = lerp(U.py[i], U.y[i]);
      if (!inView(x, z)) continue;
      const kind = U.kind[i];
      const age = U.age[i];
      const pop = Math.min(1, age * 6);
      const bob = Math.sin(time * 3 + i * 1.7) * 0.08;
      if (kind === PU.Xp) {
        const v = U.value[i];
        const tier = v >= 25 ? 3 : v >= 8 ? 2 : v >= 3 ? 1 : 0;
        const s = (0.13 + tier * 0.045) * pop;
        this.q.setFromAxisAngle(this.up, time * 2.5 + i);
        this.m4.compose(this.v.set(x, 0.35 + bob, z), this.q, this.s.set(s, s, s));
        this.xp.setMatrixAt(n, this.m4); this.xp.setColorAt(n++, XP_COLORS[tier]);
      } else {
        const im = this.pick[kind];
        if (!im) continue;
        const k = counts[kind]++;
        if (k >= im.instanceMatrix.count) continue;
        const sc = pop * (kind === PU.Chest ? 1 + Math.sin(time * 4) * 0.06 : kind === PU.Heal ? 1 + Math.sin(time * 6) * 0.08 : 1);
        this.q.setFromAxisAngle(this.up, kind === PU.Chest ? Math.sin(time) * 0.3 : time * 1.5 + i);
        this.m4.compose(this.v.set(x, (kind === PU.Chest ? 0.7 : 0.4) + bob, z), this.q, this.s.set(sc, sc, sc));
        im.setMatrixAt(k, this.m4);
      }
    }
    this.finish(this.xp, n);
    for (const k of Object.keys(this.pick)) this.finish(this.pick[+k], counts[+k] ?? 0);

    // ---------- zones (+ fx telegraphs)
    const Z = w.zones;
    const ZA = this.zAttr.array as Float32Array;
    n = 0;
    for (let i = 0; i < Z.count; i++) {
      if (Z.life[i] <= 0) continue;
      const kind = Z.kind[i];
      const life01 = Z.maxLife[i] > 0 ? Z.life[i] / Z.maxLife[i] : 0;
      if (kind === ZK.Shockline) {
        const dx = Z.ax[i] - Z.x[i], dz = Z.ay[i] - Z.y[i];
        const L = Math.max(0.5, Math.hypot(dx, dz));
        this.q.setFromAxisAngle(this.up, -Math.atan2(dz, dx));
        this.m4.compose(this.v.set(Z.x[i] + dx / 2, 0.06, Z.y[i] + dz / 2), this.q, this.s.set(L, 1, Z.r[i] * 2));
      } else {
        if (!inView(Z.x[i], Z.y[i])) continue;
        const grow = kind === ZK.Trail ? Math.min(1, (1 - life01) * 8 + 0.3) : 1;
        this.m4.compose(this.v.set(Z.x[i], 0.04 + kind * 0.002, Z.y[i]), this.q.identity(), this.s.set(Z.r[i] * 2 * grow, 1, Z.r[i] * 2 * grow));
      }
      this.zones.setMatrixAt(n, this.m4);
      this.zones.setColorAt(n, ZONE_COLORS[kind] ?? this.c.setRGB(1, 1, 1));
      ZA[n * 4] = kind; ZA[n * 4 + 1] = life01; ZA[n * 4 + 2] = Z.flags[i]; ZA[n * 4 + 3] = (i * 0.618) % 1 * 10;
      n++;
      if (n >= this.zones.instanceMatrix.count - 24) break;
    }
    for (let i = this.teles.length - 1; i >= 0; i--) {
      const t = this.teles[i];
      t.life -= dt;
      if (t.life <= 0) { this.teles.splice(i, 1); continue; }
      const life01 = t.life / t.max;
      if (t.kind === 1) {
        this.q.setFromAxisAngle(this.up, -t.ang);
        this.m4.compose(this.v.set(t.x + Math.cos(t.ang) * t.len / 2, 0.07, t.z + Math.sin(t.ang) * t.len / 2), this.q, this.s.set(t.len, 1, 0.75));
        ZA[n * 4] = ZK.Shockline;
      } else {
        this.m4.compose(this.v.set(t.x, 0.07, t.z), this.q.identity(), this.s.set(t.r * 2, 1, t.r * 2));
        ZA[n * 4] = ZK.Telegraph;
      }
      ZA[n * 4 + 1] = life01; ZA[n * 4 + 2] = 0; ZA[n * 4 + 3] = 0;
      this.zones.setMatrixAt(n, this.m4); this.zones.setColorAt(n, ZONE_COLORS[ZK.Telegraph]);
      n++;
      if (n >= this.zones.instanceMatrix.count) break;
    }
    this.zAttr.needsUpdate = true;
    this.finish(this.zones, n);

    // ---------- fragments: little amber drops that hop and look where they go
    const F = w.frags;
    n = 0;
    for (let i = 0; i < F.count; i++) {
      const x = lerp(F.px[i], F.x[i]), z = lerp(F.py[i], F.y[i]);
      const r = 0.2 + Math.sqrt(F.mass[i]) * 0.09;
      const hop = Math.abs(Math.sin(time * 9 + F.id[i])) * 0.25 * r;
      const sq = 1 + Math.sin(time * 18 + F.id[i]) * 0.1;
      const yaw = Math.atan2(F.vx[i], F.vy[i]);
      this.q.setFromAxisAngle(this.up, yaw);
      this.m4.compose(this.v.set(x, hop, z), this.q, this.s.set(r * sq, r / sq, r * sq));
      this.frag.setMatrixAt(n, this.m4);
      for (let e = 0; e < 2; e++) {
        const side = e ? 1 : -1;
        const ex = x + Math.sin(yaw) * r * 0.78 + Math.cos(yaw) * side * r * 0.32;
        const ez = z + Math.cos(yaw) * r * 0.78 - Math.sin(yaw) * side * r * 0.32;
        this.m4.compose(this.v.set(ex, hop + r * 1.05, ez), this.q, this.s.set(r, r * (Math.sin(time * 3 + i) > 0.97 ? 0.1 : 1), r));
        this.fragEyes.setMatrixAt(n * 2 + e, this.m4);
      }
      n++;
    }
    this.finish(this.frag, n); this.finish(this.fragEyes, n * 2);

    // ---------- orbiting seeds (positions are this tick's — no interpolation needed at 60Hz)
    n = 0;
    const O = w.orbs;
    for (let k = 0; k + 3 < O.length + 1 && k < O.length; k += 4) {
      const r = O[k + 2];
      this.q.setFromAxisAngle(this.up, time * 6 + k);
      this.m4.compose(this.v.set(O[k], 0.6, O[k + 1]), this.q, this.s.set(r * 0.8, r * 0.8, r * 0.8));
      const col = this.abilColors[O[k + 3]] ?? this.c.setRGB(1, 0.6, 0.2);
      this.orbs.setMatrixAt(n, this.m4); this.orbs.setColorAt(n++, col);
      if (this.trail && (this.trailTick & 1)) this.trail(O[k], 0.6, O[k + 1], col, r * 1.2);
    }
    this.finish(this.orbs, n);

    n = 0;
    for (const b of w.buds) {
      const x = lerp(b.px, b.x), z = lerp(b.py, b.y);
      this.q.setFromAxisAngle(this.up, time * 2 + b.ang);
      const s = 1 + Math.sin(time * 8 + b.ang * 3) * 0.15;
      this.m4.compose(this.v.set(x, 0.8 + Math.sin(time * 4 + b.ang) * 0.15, z), this.q, this.s.set(s, s, s));
      this.buds.setMatrixAt(n++, this.m4);
      if (n >= 32) break;
    }
    this.finish(this.buds, n);

    // ---------- beams
    for (let k = 0; k < this.beams.length; k++) {
      const vis = this.beams[k];
      const b = w.beams[k];
      if (!b) { vis.mesh.visible = false; continue; }
      vis.mesh.visible = true;
      vis.mesh.position.set(b.x, 0.7, b.y);
      vis.mesh.rotation.set(0, -b.ang, 0);
      vis.mesh.scale.set(b.len, 1, b.width * 3.2);
      vis.u.uColor.value.set(b.color);
      vis.u.uAlpha.value = Math.min(1, b.life / 0.08);
    }

    for (const l of this.lashes) {
      if (!l.mesh.visible) continue;
      l.t += dt / 0.22;
      if (l.t >= 1) { l.mesh.visible = false; continue; }
      l.u.uT.value = l.t;
    }
    for (const b of this.bolts) {
      if (!b.mesh.visible) continue;
      b.t += dt / 0.18;
      b.jag += dt;
      if (b.jag > 0.045) { b.jag = 0; this.jag(b); }
      (b.mesh.material as THREE.MeshBasicMaterial).opacity = 1 - b.t;
      if (b.t >= 1) b.mesh.visible = false;
    }
  }

  private finish(im: THREE.InstancedMesh, n: number) {
    im.count = n;
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
  }
}

/** Flat arc ribbon on the ground; uv.x runs along the arc, uv.y across. */
function arcGeometry(r0: number, r1: number, start: number, len: number, seg: number) {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let i = 0; i <= seg; i++) {
    const t = i / seg, a = start + len * t;
    pos.push(Math.cos(a) * r0, 0, Math.sin(a) * r0, Math.cos(a) * r1, 0, Math.sin(a) * r1);
    uv.push(t, 0, t, 1);
    if (i < seg) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}
