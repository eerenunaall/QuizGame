import * as THREE from 'three';
import type { BiomeDef } from '../data/biomes.ts';
import { CHUNK, type WorldLayout, type Prop } from '../sim/worldgen.ts';
import { GEL_DECL, makeGelUniforms } from './gelfield.ts';
import { buildVariants, paletteFor, puddleVariant, PROP_TYPES } from './props.ts';
import { makePropMaterial, propUniforms } from './propMaterial.ts';
import { makeTissueTextures, makeRadialTexture } from './textures.ts';

export interface EnvQuality { shadows: boolean; shadowSize: number; propRadius: number; motes: number; lanternLights: number; variants: number }

const SHADOW_CASTERS = new Set(['pillar', 'rock', 'ruinwall', 'arch', 'shrine', 'mushroom', 'crystal', 'lantern', 'root']);
/** diameter (before prop scale) of the contact-shadow pool under each prop type */
const AO_SIZE: Record<string, number> = { fold: 3.2, follicle: 2.8, glomerulus: 3.0, rock: 2.4, pillar: 2.6, ruinwall: 4.2, arch: 4.5, shrine: 4, mushroom: 1.9, crystal: 1.8, root: 2.6, lantern: 1.3, bones: 1.6 };
const MAX_PER_TYPE: Record<string, number> = { grass: 2200, mushroom: 700, rock: 500, pillar: 160, ruinwall: 120, arch: 40, crystal: 300, bones: 200, shrine: 30, root: 160, lantern: 80, puddle: 160, fold: 260, pit: 400, follicle: 160, glomerulus: 120 };

/** Ground, props, atmosphere and the light rig for one biome. */
export class Environment {
  readonly group = new THREE.Group();
  readonly biome: BiomeDef;
  readonly layout: WorldLayout;
  readonly moon: THREE.DirectionalLight;
  readonly hemi: THREE.HemisphereLight;
  readonly envMap: THREE.Texture;
  private ground: THREE.Mesh;
  private groundUniforms = { uGlowPulse: { value: 1 }, uTime: { value: 0 }, uPuddles: { value: 0.3 }, uBeat: { value: 0 }, uCaustic: { value: 0.6 } };
  /** heartbeat envelope (lub-dub, ~72 bpm): 0 at rest, ~1 on each beat */
  beat = 0;
  /** shared with GelField: the living gel layer on the floor */
  readonly gel = makeGelUniforms();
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
  /** the old background red cells; the blood-flow system may hide them */
  cells: THREE.InstancedMesh | null = null;
  private cellData: Float32Array | null = null; // x, y, z, spinX, spinZ, phase, speed, size
  private cellM4 = new THREE.Matrix4(); private cellQ = new THREE.Quaternion(); private cellE = new THREE.Euler();
  private cellS = new THREE.Vector3(); private cellT = new THREE.Vector3();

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
    scene.environmentIntensity = 0.32;

    // --- light rig ---
    this.hemi = new THREE.HemisphereLight(biome.ambient, biome.hemiGround, 0.7);
    this.group.add(this.hemi);
    this.moon = new THREE.DirectionalLight(biome.moon, biome.moonIntensity * 1.45);
    this.moon.position.set(-10, 16, 5);
    this.moon.castShadow = q.shadows;
    this.moon.shadow.mapSize.set(q.shadowSize, q.shadowSize);
    const sc = this.moon.shadow.camera as THREE.OrthographicCamera;
    sc.left = -20; sc.right = 20; sc.top = 20; sc.bottom = -20; sc.near = 1; sc.far = 60;
    this.moon.shadow.bias = -0.0006;
    this.moon.shadow.normalBias = 0.03;
    this.moon.shadow.radius = 3;
    this.group.add(this.moon, this.moon.target);
    // back rim: silhouettes every prop and critter against the floor from the high game camera
    const rim = new THREE.DirectionalLight(biome.accentLight, 0.75);
    rim.position.set(7, 6, -12);
    this.group.add(rim);

    for (let i = 0; i < q.lanternLights; i++) {
      const l = new THREE.PointLight(0xffb060, 0, 7, 1.6);
      l.castShadow = false;
      this.lanternLights.push(l);
      this.group.add(l);
    }

    // --- ground ---
    const pal = paletteFor(biome);
    const tex = makeTissueTextures(512, 1337 + biome.id.length, new THREE.Color(biome.stoneA), new THREE.Color(biome.stoneB), new THREE.Color(biome.crack));
    const gm = new THREE.MeshStandardMaterial({
      map: tex.albedo, normalMap: tex.normal, roughnessMap: tex.rough, emissiveMap: tex.glow,
      emissive: new THREE.Color(biome.crack).multiplyScalar(biome.crackGlow), roughness: 1, metalness: 0,
      normalScale: new THREE.Vector2(1.1, 1.1),
      envMapIntensity: 0.35,
    });
    const mossCol = new THREE.Color(biome.moss);
    const crackCol = new THREE.Color(biome.crack);
    this.groundUniforms.uPuddles.value = biome.puddles;
    this.groundUniforms.uCaustic.value = biome.cells ? 1.0 : 0.6;
    gm.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.groundUniforms, this.gel, { uMoss: { value: mossCol }, uCrack: { value: crackCol } });
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vGW;')
        .replace('#include <uv_vertex>', `#include <uv_vertex>
          vec2 wuv = (modelMatrix * vec4(position, 1.0)).xz * 0.075;
          vMapUv = wuv; vNormalMapUv = wuv; vRoughnessMapUv = wuv; vEmissiveMapUv = wuv;`)
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvGW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec3 vGW;
          uniform vec3 uMoss; uniform vec3 uCrack; uniform float uTime; uniform float uGlowPulse; uniform float uPuddles; uniform float uBeat; uniform float uCaustic;
          // light refracted by the moving plasma above: classic iterated-wave caustic network (tileable, 4 taps)
          float causticN(vec2 uv, float t) {
            vec2 p = mod(uv * 6.28318, 6.28318) - 250.0;
            vec2 i = p; float c = 1.0; const float inten = 0.005;
            for (int n = 0; n < 4; n++) {
              float tt = t * (1.0 - (3.5 / float(n + 1)));
              i = p + vec2(cos(tt - i.x) + sin(tt + i.y), sin(tt - i.y) + cos(tt + i.x));
              c += 1.0 / length(vec2(p.x / (sin(i.x + tt) / inten), p.y / (cos(i.y + tt) / inten)));
            }
            c /= 4.0; c = 1.17 - pow(c, 1.4);
            return clamp(pow(abs(c), 8.0), 0.0, 2.0);
          }
          float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
            return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
          float fb(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 4; i++){ s += a * vn(p); p *= 2.03; a *= .5; } return s; }
          float gPuddle; float gMoss;
          ` + GEL_DECL)
        .replace('#include <map_fragment>', `#include <map_fragment>
          float macro = fb(vGW.xz * 0.06);
          gMoss = smoothstep(0.48, 0.72, fb(vGW.xz * 0.11 + 7.3) + macro * 0.2);
          vec3 mossC = uMoss * (0.55 + 0.9 * vn(vGW.xz * 3.1));
          diffuseColor.rgb = mix(diffuseColor.rgb, mossC, gMoss * 0.85);
          diffuseColor.rgb *= 0.7 + macro * 0.6;
          // missing flagstones: patches of dark soil, pebbles and roots break the tiling
          float soil = 0.0; // organic floors have no bare soil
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
          diffuseColor.rgb *= mix(0.78, 1.14, dapple);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.6, gPuddle);
          // ---- living gel: refraction of the floor through it, thickness-tinted (Beer–Lambert), slow internal swirl
          gelSample(vGW.xz);
          if (gGel > 0.0) {
            vec2 wob = vec2(sin(uGelTime * 1.3 + vGW.z * 2.1), cos(uGelTime * 1.1 + vGW.x * 1.9)) * 0.004;
            vec3 under = texture2D(map, vMapUv - clamp(gGelGrad * 0.03, vec2(-0.015), vec2(0.015)) + wob).rgb * (0.7 + macro * 0.6);
            under = mix(under, diffuseColor.rgb, 0.35);
            vec3 absorb = pow(max(gGelCol, vec3(0.02)), vec3(0.3 + gGelThick * 0.9));
            // thin rims stay clear (you see the floor), thick middles saturate — real liquid depth
            float body = gGel * (0.45 + 0.55 * gGelThick);
            diffuseColor.rgb = mix(diffuseColor.rgb, mix(under, vec3(dot(under, vec3(0.33))), 0.4) * absorb * 1.5 + gGelCol * 0.05, body);
            gPuddle *= 1.0 - gGel;
          }`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          roughnessFactor = mix(roughnessFactor, roughnessFactor * 0.75, gMoss); // mucus film: glossier
          roughnessFactor = mix(roughnessFactor, 0.04, gPuddle);
          roughnessFactor = mix(roughnessFactor, 0.03, gGel);`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          normal = normalize(mix(normal, nonPerturbedNormal, gPuddle * 0.9 + gMoss * 0.3));
          if (gGel > 0.0) {
            // the gel's own surface: a height field ~12 cm tall at its thickest, plus a fine ripple
            vec2 rip = vec2(sin(vGW.x * 11.0 + uGelTime * 2.2), cos(vGW.z * 10.0 - uGelTime * 1.8)) * 0.04 * gGel;
            vec3 gN = normalize(vec3(-(gGelGrad.x * 0.07 + rip.x), 1.0, -(gGelGrad.y * 0.07 + rip.y)));
            normal = normalize(mix(normal, normalize((viewMatrix * vec4(gN, 0.0)).xyz), gGel));
          }`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          float glowZone = smoothstep(0.55, 0.75, fb(vGW.xz * 0.08 + 91.0));
          float breathe = 0.6 + 0.4 * sin(uTime * 0.9 + vGW.x * 0.2 - vGW.z * 0.15);
          totalEmissiveRadiance *= glowZone * breathe * uGlowPulse * (1.0 - gMoss * 0.8);
          // capillaries swell with every heartbeat
          totalEmissiveRadiance *= 0.55 + uBeat * 0.9;
          {
            // caustics drift with the flow; brighter on each beat (pulsatile flow), dimmed under gel and puddles
            vec2 cuv = vGW.xz * 0.055 + vec2(uTime * 0.012, -uTime * 0.006);
            float ca = causticN(cuv, uTime * 0.35 + 23.0);
            ca = ca * 0.7 + causticN(cuv * 1.7 + 3.1, uTime * 0.27) * 0.3;
            totalEmissiveRadiance += diffuseColor.rgb * vec3(1.6, 1.25, 1.15) * ca * uCaustic * (0.55 + 0.35 * uBeat) * (1.0 - gGel * 0.8) * (1.0 - gPuddle);
          }
          totalEmissiveRadiance *= 1.0 - gGel * 0.7;
          {
            // living tissue scatters light: warm glow pooling in the cells, strongest at grazing angles
            float tNdv = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
            totalEmissiveRadiance += diffuseColor.rgb * (0.03 + pow(1.0 - tNdv, 2.0) * 0.1) * (1.0 - gGel);
          }
          if (gGel > 0.0) {
            float gNdv = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
            // light trapped in the thick middle (subsurface), a glassy fresnel sheen and a bright meniscus line
            totalEmissiveRadiance += gGelCol * (0.04 + gGelThick * 0.14) * gGel;
            totalEmissiveRadiance += mix(gGelCol, vec3(1.0), 0.6) * pow(1.0 - gNdv, 4.0) * 0.18 * gGel;
            totalEmissiveRadiance += mix(gGelCol, vec3(1.0), 0.5) * gGelEdge * gGelEdge * 0.05;
            // studio key glint (view-space, so every puddle catches a crisp highlight on its curved shoulder)
            vec3 kH = normalize(normalize(vec3(-0.35, 0.75, 0.55)) + normalize(vViewPosition));
            float glint = pow(max(0.0, dot(normal, kH)), 160.0) * smoothstep(0.02, 0.2, length(gGelGrad));
            totalEmissiveRadiance += vec3(1.0, 0.96, 0.94) * glint * 0.55 * gGel;
          }`);
    };
    gm.customProgramCacheKey = () => 'ground-' + biome.id;
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(170, 170, 1, 1), gm);
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.receiveShadow = true;
    this.group.add(this.ground);

    // --- props ---
    const glowTint = new THREE.Color(1, 1, 1);
    const mat = makePropMaterial({ glow: glowTint, roughness: 0.36 });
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
    const puddleMat = new THREE.MeshStandardMaterial({ color: biome.puddleTint !== undefined ? new THREE.Color(biome.puddleTint).multiplyScalar(0.3) : new THREE.Color(biome.fog).lerp(new THREE.Color(biome.moss), 0.3).multiplyScalar(1.5), roughness: 0.03, metalness: 0.1, envMapIntensity: 3, transparent: true, opacity: 0.5, depthWrite: false });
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
    if (biome.cells) this.buildCells(Math.round(q.motes * 0.45 * biome.cells));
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

  /** Red blood cells drifting with the flow: biconcave discs that tumble slowly, wrapped in a box around the focus. */
  private buildCells(n: number) {
    if (n <= 0) return;
    const pts: THREE.Vector2[] = [];
    for (let i = 0; i <= 16; i++) {
      const t = i / 16, r = 0.02 + t * 0.48;
      // biconcave profile: thin dimpled centre, fat toroidal rim
      const h = 0.06 + 0.12 * Math.pow(Math.sin(Math.min(1, t * 1.05) * Math.PI * 0.86), 1.6) * (t > 0.92 ? Math.sqrt(Math.max(0, 1 - (t - 0.92) / 0.08)) : 1);
      pts.push(new THREE.Vector2(r, h));
    }
    for (let i = 16; i >= 0; i--) pts.push(new THREE.Vector2(pts[i].x, -pts[i].y));
    const geo = new THREE.LatheGeometry(pts, 24);
    geo.computeVertexNormals();
    // background actors: darker and above the action (the tilt-shift softens them) so they never read as enemies
    const mat = new THREE.MeshPhysicalMaterial({ color: 0x8a1018, roughness: 0.4, sheen: 0.5, sheenColor: new THREE.Color(0xd86a6a), sheenRoughness: 0.5, clearcoat: 0.3, emissive: 0x140203 });
    this.cells = new THREE.InstancedMesh(geo, mat, n);
    this.cells.frustumCulled = false;
    this.cells.castShadow = false;
    const d = new Float32Array(n * 8);
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let i = 0; i < n; i++) {
      d.set([(rnd() - 0.5) * 44, 3.4 + rnd() * 5, (rnd() - 0.5) * 36, rnd() * 6, rnd() * 6, rnd() * 6, 0.5 + rnd() * 0.9, 0.55 + rnd() * 0.6], i * 8);
    }
    this.cellData = d;
    this.group.add(this.cells);
  }

  update(dt: number, time: number, focus: THREE.Vector3) {
    if (this.cells && this.cellData) {
      const d = this.cellData, n = this.cells.count;
      for (let i = 0; i < n; i++) {
        const o = i * 8;
        const surge = 0.55 + this.beat * 0.9; // pulsatile flow: the cells surge on every beat
        d[o] += dt * d[o + 6] * 0.9 * surge; d[o + 2] -= dt * d[o + 6] * 0.35 * surge; // the current flows across the arena
        let x = d[o] - focus.x, z = d[o + 2] - focus.z;
        x = ((x + 22) % 44 + 44) % 44 - 22; z = ((z + 18) % 36 + 36) % 36 - 18;
        d[o] = x + focus.x; d[o + 2] = z + focus.z;
        const y = d[o + 1] + Math.sin(time * 0.7 + d[o + 5]) * 0.25;
        this.cellE.set(d[o + 3] + time * 0.35 * d[o + 6], d[o + 5], d[o + 4] + time * 0.22);
        this.cellQ.setFromEuler(this.cellE);
        const sz = d[o + 7];
        // fade out (shrink) near the wrap edges so nothing pops
        const edge = Math.min(1, (22 - Math.abs(x)) / 3, (18 - Math.abs(z)) / 3);
        this.cellS.setScalar(sz * Math.max(0.001, edge));
        this.cellM4.compose(this.cellT.set(d[o], y, d[o + 2]), this.cellQ, this.cellS);
        this.cells.setMatrixAt(i, this.cellM4);
      }
      this.cells.instanceMatrix.needsUpdate = true;
    }
    propUniforms.uTime.value = time;
    propUniforms.uHeart.value = 1;
    this.groundUniforms.uTime.value = time;
    // heartbeat: lub (strong) then dub (softer) 0.18 s later, ~72 bpm
    const ph = (time * 1.2) % 1;
    this.beat = Math.exp(-ph * 11) + (ph > 0.18 ? 0.55 * Math.exp(-(ph - 0.18) * 13) : 0);
    this.groundUniforms.uBeat.value = this.beat;
    // ground follows the camera focus in whole texture tiles so it never swims
    this.ground.position.set(Math.round(focus.x / 8) * 8, 0, Math.round(focus.z / 8) * 8);
    // moon + shadow frustum follows the action
    this.moon.position.set(focus.x - 10, 16, focus.z + 5);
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
