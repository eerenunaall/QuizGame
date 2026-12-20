import * as THREE from 'three';
import type { BiomeDef } from '../data/biomes.ts';
import { CHUNK, type WorldLayout, type Prop } from '../sim/worldgen.ts';
import { buildVariants, paletteFor, puddleVariant, PROP_TYPES } from './props.ts';
import { makePropMaterial, propUniforms } from './propMaterial.ts';
import { makeGroundTextures, makeRadialTexture } from './textures.ts';

export interface EnvQuality { shadows: boolean; shadowSize: number; propRadius: number; motes: number; lanternLights: number; variants: number }

const SHADOW_CASTERS = new Set(['pillar', 'rock', 'ruinwall', 'arch', 'shrine', 'mushroom', 'crystal', 'lantern', 'root']);
/** diameter (before prop scale) of the contact-shadow pool under each prop type */
const AO_SIZE: Record<string, number> = { rock: 2.4, pillar: 2.6, ruinwall: 4.2, arch: 4.5, shrine: 4, mushroom: 1.9, crystal: 1.8, root: 2.6, lantern: 1.3, bones: 1.6 };
const MAX_PER_TYPE: Record<string, number> = { grass: 2200, mushroom: 700, rock: 500, pillar: 160, ruinwall: 120, arch: 40, crystal: 300, bones: 200, shrine: 30, root: 160, lantern: 80, puddle: 160 };

/** Ground, props, atmosphere and the light rig for one biome. */
export class Environment {
  readonly group = new THREE.Group();
  readonly biome: BiomeDef;
  readonly layout: WorldLayout;
  readonly moon: THREE.DirectionalLight;
  readonly hemi: THREE.HemisphereLight;
  readonly envMap: THREE.Texture;
  private ground: THREE.Mesh;
  private groundUniforms = { uGlowPulse: { value: 1 }, uTime: { value: 0 }, uPuddles: { value: 0.3 } };
  private meshes = new Map<string, THREE.InstancedMesh[]>();
  private lastChunkKey = '';
  private lanternLights: THREE.PointLight[] = [];
  private lightSources: Prop[] = [];
  private motes!: THREE.Points;
  private moteVel!: Float32Array;
  private q: EnvQuality;
  private m4ao = new THREE.Matrix4();
  private lightTimer = 0;
  private ao!: THREE.InstancedMesh;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, biome: BiomeDef, layout: WorldLayout, q: EnvQuality) {
    this.biome = biome;
    this.layout = layout;
    this.q = q;
    scene.add(this.group);
    scene.background = new THREE.Color(biome.sky);
    scene.fog = new THREE.FogExp2(biome.fog, biome.fogDensity * 0.7);

    // --- image-based lighting from a procedural night sky ---
    this.envMap = buildEnvMap(renderer, biome);
    scene.environment = this.envMap;
    scene.environmentIntensity = 0.55;

    // --- light rig ---
    this.hemi = new THREE.HemisphereLight(biome.ambient, biome.hemiGround, 1.35);
    this.group.add(this.hemi);
    this.moon = new THREE.DirectionalLight(biome.moon, biome.moonIntensity * 1.6);
    this.moon.position.set(-9, 18, -6);
    this.moon.castShadow = q.shadows;
    this.moon.shadow.mapSize.set(q.shadowSize, q.shadowSize);
    const sc = this.moon.shadow.camera as THREE.OrthographicCamera;
    sc.left = -20; sc.right = 20; sc.top = 20; sc.bottom = -20; sc.near = 1; sc.far = 60;
    this.moon.shadow.bias = -0.0006;
    this.moon.shadow.normalBias = 0.03;
    this.moon.shadow.radius = 3;
    this.group.add(this.moon, this.moon.target);
    const rim = new THREE.DirectionalLight(biome.accentLight, 0.55);
    rim.position.set(8, 6, 10);
    this.group.add(rim);

    for (let i = 0; i < q.lanternLights; i++) {
      const l = new THREE.PointLight(0xffb060, 0, 7, 1.6);
      l.castShadow = false;
      this.lanternLights.push(l);
      this.group.add(l);
    }

    // --- ground ---
    const pal = paletteFor(biome);
    const tex = makeGroundTextures(512, 1337 + biome.id.length, new THREE.Color(biome.stoneA), new THREE.Color(biome.stoneB));
    const gm = new THREE.MeshStandardMaterial({
      map: tex.albedo, normalMap: tex.normal, roughnessMap: tex.rough, emissiveMap: tex.glow,
      emissive: new THREE.Color(biome.crack).multiplyScalar(biome.crackGlow), roughness: 1, metalness: 0,
      normalScale: new THREE.Vector2(1.1, 1.1),
    });
    const mossCol = new THREE.Color(biome.moss);
    const crackCol = new THREE.Color(biome.crack);
    this.groundUniforms.uPuddles.value = biome.puddles;
    gm.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.groundUniforms, { uMoss: { value: mossCol }, uCrack: { value: crackCol } });
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vGW;')
        .replace('#include <uv_vertex>', `#include <uv_vertex>
          vec2 wuv = (modelMatrix * vec4(position, 1.0)).xz * 0.13;
          vMapUv = wuv; vNormalMapUv = wuv; vRoughnessMapUv = wuv; vEmissiveMapUv = wuv;`)
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvGW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec3 vGW;
          uniform vec3 uMoss; uniform vec3 uCrack; uniform float uTime; uniform float uGlowPulse; uniform float uPuddles;
          float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
            return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
          float fb(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 4; i++){ s += a * vn(p); p *= 2.03; a *= .5; } return s; }
          float gPuddle; float gMoss;`)
        .replace('#include <map_fragment>', `#include <map_fragment>
          float macro = fb(vGW.xz * 0.06);
          gMoss = smoothstep(0.48, 0.72, fb(vGW.xz * 0.11 + 7.3) + macro * 0.2);
          vec3 mossC = uMoss * (0.55 + 0.9 * vn(vGW.xz * 3.1));
          diffuseColor.rgb = mix(diffuseColor.rgb, mossC, gMoss * 0.85);
          diffuseColor.rgb *= 0.7 + macro * 0.6;
          // missing flagstones: patches of dark soil, pebbles and roots break the tiling
          float soil = smoothstep(0.52, 0.6, fb(vGW.xz * 0.09 + 3.7) * 0.8 + fb(vGW.xz * 0.5) * 0.25);
          vec3 soilC = vec3(0.045, 0.035, 0.03) * (0.6 + 0.8 * vn(vGW.xz * 6.0)) + uMoss * 0.08 * vn(vGW.xz * 1.7);
          float pebble = step(0.82, vn(vGW.xz * 9.0)) * soil;
          soilC = mix(soilC, vec3(0.16, 0.15, 0.14), pebble);
          diffuseColor.rgb = mix(diffuseColor.rgb, soilC, soil);
          gMoss *= 1.0 - soil * 0.6;
          gPuddle = smoothstep(0.66 - uPuddles * 0.12, 0.70 - uPuddles * 0.12, fb(vGW.xz * 0.045 + 31.0)) * step(0.01, uPuddles);
          // dappled canopy light: moonlight falling through leaves that sway — two drifting layers, sharpened
          vec2 cw = vGW.xz * 0.21 + vec2(sin(uTime * 0.31) * 0.35, cos(uTime * 0.23) * 0.3);
          float leaf = fb(cw) * 0.65 + fb(cw * 2.3 + vec2(uTime * 0.05, 0.0)) * 0.35;
          float dapple = smoothstep(0.46, 0.6, leaf);
          diffuseColor.rgb *= mix(0.62, 1.22, dapple);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.25, gPuddle);`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          roughnessFactor = mix(roughnessFactor, roughnessFactor * 0.75 + 0.2, gMoss);
          roughnessFactor = mix(roughnessFactor, 0.04, gPuddle);`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          normal = normalize(mix(normal, nonPerturbedNormal, gPuddle * 0.9 + gMoss * 0.3));`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          float glowZone = smoothstep(0.55, 0.75, fb(vGW.xz * 0.08 + 91.0));
          float breathe = 0.6 + 0.4 * sin(uTime * 0.9 + vGW.x * 0.2 - vGW.z * 0.15);
          totalEmissiveRadiance *= glowZone * breathe * uGlowPulse * (1.0 - gMoss * 0.8);`);
    };
    gm.customProgramCacheKey = () => 'ground-' + biome.id;
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(170, 170, 1, 1), gm);
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.receiveShadow = true;
    this.group.add(this.ground);

    // --- props ---
    const glowTint = new THREE.Color(1, 1, 1);
    const mat = makePropMaterial({ glow: glowTint });
    const crystalMat = makePropMaterial({ roughness: 0.15, metalness: 0.1, glow: glowTint });
    let seedBase = 1000;
    for (const type of PROP_TYPES) {
      const variants = buildVariants(type, pal, type === 'shrine' || type === 'arch' ? 2 : q.variants, seedBase += 7919);
      const list: THREE.InstancedMesh[] = [];
      const cap = Math.ceil((MAX_PER_TYPE[type] ?? 200) / variants.length) + 8;
      for (const g of variants) {
        const im = new THREE.InstancedMesh(g, type === 'crystal' ? crystalMat : mat, cap);
        im.count = 0;
        im.castShadow = q.shadows && SHADOW_CASTERS.has(type);
        im.receiveShadow = q.shadows && type !== 'grass';
        im.frustumCulled = false;
        im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3);
        this.group.add(im);
        list.push(im);
      }
      this.meshes.set(type, list);
    }
    // puddles get a proper mirror-ish material
    const puddleMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(biome.fog).lerp(new THREE.Color(biome.moss), 0.3).multiplyScalar(1.5), roughness: 0.03, metalness: 0.1, envMapIntensity: 3, transparent: true, opacity: 0.5, depthWrite: false });
    const pList: THREE.InstancedMesh[] = [];
    for (let i = 0; i < 3; i++) {
      const im = new THREE.InstancedMesh(puddleVariant(77 + i * 13), puddleMat, 60);
      im.count = 0; im.receiveShadow = true; im.frustumCulled = false; im.renderOrder = -1;
      this.group.add(im); pList.push(im);
    }
    this.meshes.set('puddle', pList);

    // --- contact ambient occlusion: soft dark pools under every solid prop so nothing floats ---
    this.ao = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: makeRadialTexture(64, 1.4), color: 0x000000, transparent: true, opacity: 0.6, depthWrite: false }), 2400);
    this.ao.count = 0; this.ao.frustumCulled = false; this.ao.renderOrder = -2;
    this.group.add(this.ao);

    // --- ambient motes (spores / embers / fireflies) ---
    this.buildMotes(biome, q.motes);
  }

  private buildMotes(biome: BiomeDef, n: number) {
    const pos = new Float32Array(n * 3);
    this.moteVel = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 50; pos[i * 3 + 1] = Math.random() * 5 + 0.2; pos[i * 3 + 2] = (Math.random() - 0.5) * 50;
      this.moteVel[i * 3] = (Math.random() - 0.5) * 0.3; this.moteVel[i * 3 + 1] = Math.random() * 0.2 + 0.05; this.moteVel[i * 3 + 2] = (Math.random() - 0.5) * 0.3;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const m = new THREE.PointsMaterial({ color: new THREE.Color(biome.particles).multiplyScalar(1.3), size: 0.08, map: makeRadialTexture(32, 2), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true });
    this.motes = new THREE.Points(g, m);
    this.motes.frustumCulled = false;
    this.group.add(this.motes);
  }

  update(dt: number, time: number, focus: THREE.Vector3) {
    propUniforms.uTime.value = time;
    this.groundUniforms.uTime.value = time;
    // ground follows the camera focus in whole texture tiles so it never swims
    this.ground.position.set(Math.round(focus.x / 8) * 8, 0, Math.round(focus.z / 8) * 8);
    // moon + shadow frustum follows the action
    this.moon.position.set(focus.x - 9, 18, focus.z - 6);
    this.moon.target.position.set(focus.x, 0, focus.z);
    const sc = this.moon.shadow.camera;
    sc.updateProjectionMatrix();

    const cx = Math.floor(focus.x / CHUNK), cy = Math.floor(focus.z / CHUNK);
    const key = cx + ',' + cy;
    if (key !== this.lastChunkKey) { this.lastChunkKey = key; this.rebuild(cx, cy); }

    this.lightTimer -= dt;
    if (this.lightTimer <= 0) {
      this.lightTimer = 0.4;
      this.lightSources.sort((a, b) => Math.hypot(a.x - focus.x, a.y - focus.z) - Math.hypot(b.x - focus.x, b.y - focus.z));
      for (let i = 0; i < this.lanternLights.length; i++) {
        const l = this.lanternLights[i];
        const s = this.lightSources[i];
        if (s && Math.hypot(s.x - focus.x, s.y - focus.z) < 22) {
          const isCrystal = s.type === 'crystal';
          const isShrine = s.type === 'shrine';
          l.position.set(s.x + (s.type === 'lantern' ? 0.36 * s.scale : 0), isShrine ? 2.3 : isCrystal ? 1 : 1.5 * s.scale, s.y);
          l.color.set(s.type === 'lantern' ? 0xffb060 : this.biome.crack);
          l.userData.base = isShrine ? 9 : isCrystal ? 5 : 7;
        } else l.userData.base = 0;
      }
    }
    for (const l of this.lanternLights) {
      const target = (l.userData.base ?? 0) * (0.85 + 0.15 * Math.sin(time * 7 + l.position.x));
      l.intensity += (target - l.intensity) * Math.min(1, dt * 4);
    }

    // motes drift around the focus, wrapping in a box
    const p = this.motes.geometry.attributes.position as THREE.BufferAttribute;
    const a = p.array as Float32Array;
    for (let i = 0; i < p.count; i++) {
      let x = a[i * 3] + this.moteVel[i * 3] * dt + Math.sin(time * 0.7 + i) * 0.004;
      let y = a[i * 3 + 1] + this.moteVel[i * 3 + 1] * dt;
      let z = a[i * 3 + 2] + this.moteVel[i * 3 + 2] * dt;
      if (x - focus.x > 25) x -= 50; else if (x - focus.x < -25) x += 50;
      if (z - focus.z > 25) z -= 50; else if (z - focus.z < -25) z += 50;
      if (y > 6) y = 0.2;
      a[i * 3] = x; a[i * 3 + 1] = y; a[i * 3 + 2] = z;
    }
    p.needsUpdate = true;
  }

  dispose() {
    this.group.parent?.remove(this.group);
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose()); else mat?.dispose();
    });
    this.envMap.dispose();
  }

  setGlowPulse(v: number) { this.groundUniforms.uGlowPulse.value = v; propUniforms.uGlowPulse.value = v; }

  private rebuild(cx: number, cy: number) {
    const R = this.q.propRadius;
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), t = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    const col = new THREE.Color();
    for (const list of this.meshes.values()) for (const im of list) im.count = 0;
    this.ao.count = 0;
    this.lightSources.length = 0;
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const ch = this.layout.chunk(cx + dx, cy + dy);
      for (const p of ch.props) {
        const list = this.meshes.get(p.type);
        if (!list) continue;
        const im = list[Math.min(list.length - 1, Math.floor(p.variant * list.length))];
        if (im.count >= (im.instanceMatrix.count)) continue;
        q.setFromAxisAngle(up, p.rot);
        s.setScalar(p.scale);
        t.set(p.x, 0, p.y);
        m4.compose(t, q, s);
        im.setMatrixAt(im.count, m4);
        const v = 1 + p.tint * 0.12;
        col.setRGB(v, v * (1 + p.tint * 0.03), v * (1 - p.tint * 0.03));
        im.setColorAt(im.count, col);
        im.count++;
        const aoR = AO_SIZE[p.type];
        if (aoR && this.ao.count < 2400) {
          this.m4ao.compose(t.set(p.x, 0.012, p.y), q, s.set(aoR * p.scale, 1, aoR * p.scale));
          this.ao.setMatrixAt(this.ao.count++, this.m4ao);
        }
        if (p.type === 'lantern' || p.type === 'shrine' || (p.type === 'crystal' && p.scale > 1)) this.lightSources.push(p);
      }
    }
    this.ao.instanceMatrix.needsUpdate = true;
    for (const list of this.meshes.values()) for (const im of list) {
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
    }
    this.lightTimer = 0;
  }
}

function buildEnvMap(renderer: THREE.WebGLRenderer, biome: BiomeDef): THREE.Texture {
  const pm = new THREE.PMREMGenerator(renderer);
  const s = new THREE.Scene();
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: { top: { value: new THREE.Color(biome.ambient).multiplyScalar(0.5) }, mid: { value: new THREE.Color(biome.fog).multiplyScalar(1.6) }, bot: { value: new THREE.Color(biome.ground) }, accent: { value: new THREE.Color(biome.accentLight) } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: `uniform vec3 top, mid, bot, accent; varying vec3 vP;
      void main(){ float y = vP.y; vec3 c = y > 0. ? mix(mid, top, pow(y, .6)) : mix(mid, bot, pow(-y, .4));
        c += accent * 0.35 * pow(max(0., 1. - abs(y - 0.08) * 6.), 2.) * (0.5 + 0.5 * sin(atan(vP.z, vP.x) * 3.));
        gl_FragColor = vec4(c, 1.); }`,
  });
  s.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), skyMat));
  const moon = new THREE.Mesh(new THREE.SphereGeometry(4, 16, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(biome.moon).multiplyScalar(6) }));
  moon.position.set(-25, 35, -18);
  s.add(moon);
  const warm = new THREE.Mesh(new THREE.SphereGeometry(6, 16, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffa040).multiplyScalar(1.5) }));
  warm.position.set(30, 5, 25);
  s.add(warm);
  const rt = pm.fromScene(s, 0.02);
  pm.dispose();
  return rt.texture;
}
