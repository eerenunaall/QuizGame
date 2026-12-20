import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { installToonLighting } from './toon.ts';
installToonLighting();

/**
 * Ground-truth AO, but blind to things that should not occlude: lines/points (base class), anything transparent,
 * and objects flagged userData.noAO (the ray-marched hero's proxy box, glow sprites).
 */
class GameAO extends GTAOPass {
  _overrideVisibility() {
    // @ts-expect-error private in the base class typings
    super._overrideVisibility();
    // @ts-expect-error private in the base class typings
    const cache = this._visibilityCache as THREE.Object3D[];
    this.scene.traverse((o) => {
      if (!o.visible) return;
      const m = (o as THREE.Mesh).material as THREE.Material | undefined;
      if (o.userData.noAO || (m && !Array.isArray(m) && (m.transparent || (m as THREE.MeshPhysicalMaterial).transmission > 0))) { o.visible = false; cache.push(o); }
    });
  }
}

export type QualityName = 'ultra' | 'high' | 'medium' | 'low' | 'battery';

export interface Quality {
  name: QualityName;
  pixelRatio: number;
  shadows: boolean;
  shadowSize: number;
  bloom: boolean;
  post: boolean;
  propRadius: number;
  motes: number;
  lanternLights: number;
  variants: number;
  particles: number;
  transmission: boolean;
  maxFps: number;
  /** screen-space ground-truth ambient occlusion (desktop tiers) */
  ao?: boolean;
}

export const QUALITY: Record<QualityName, Quality> = {
  ultra: { name: 'ultra', ao: true, pixelRatio: 2, shadows: true, shadowSize: 2048, bloom: true, post: true, propRadius: 2, motes: 160, lanternLights: 4, variants: 5, particles: 6000, transmission: true, maxFps: 240 },
  high: { name: 'high', ao: true, pixelRatio: 1.5, shadows: true, shadowSize: 2048, bloom: true, post: true, propRadius: 2, motes: 120, lanternLights: 4, variants: 4, particles: 4000, transmission: true, maxFps: 240 },
  medium: { name: 'medium', pixelRatio: 1.25, shadows: true, shadowSize: 1024, bloom: true, post: true, propRadius: 1, motes: 80, lanternLights: 2, variants: 3, particles: 2500, transmission: true, maxFps: 120 },
  low: { name: 'low', pixelRatio: 1, shadows: false, shadowSize: 512, bloom: false, post: true, propRadius: 1, motes: 80, lanternLights: 1, variants: 2, particles: 1200, transmission: false, maxFps: 60 },
  battery: { name: 'battery', pixelRatio: 0.75, shadows: false, shadowSize: 512, bloom: false, post: false, propRadius: 1, motes: 40, lanternLights: 0, variants: 2, particles: 600, transmission: false, maxFps: 30 },
};

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uVignette: { value: 0.9 },
    uAberration: { value: 0.0015 },
    uHurt: { value: 0 },
    uFlash: { value: 0 },
    uGrain: { value: 0.035 },
    uSat: { value: 1.08 },
    uDesat: { value: 0 },
    uLift: { value: new THREE.Color(0.004, 0.006, 0.012) },
    uContrast: { value: 1.12 },
  },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float uTime, uVignette, uAberration, uHurt, uFlash, uGrain, uSat, uDesat, uContrast; uniform vec3 uLift;
    varying vec2 vUv;
    float rnd(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + uTime * 7.13) * 43758.5453); }
    void main(){
      vec2 c = vUv - 0.5;
      float r2 = dot(c, c);
      float ab = uAberration * (1.0 + uHurt * 6.0) * r2 * 4.0;
      vec3 col;
      col.r = texture2D(tDiffuse, vUv + c * ab).r;
      col.g = texture2D(tDiffuse, vUv).g;
      col.b = texture2D(tDiffuse, vUv - c * ab).b;
      // split-tone: cool shadows, warm highlights (amber pops against teal night)
      // contrast around mid-grey in log-ish space: deeper shadows without clipping highlights
      col = max(col, 0.0);
      col = pow(col / 0.18, vec3(uContrast)) * 0.18 / (1.0 + max(vec3(0.0), col - 1.0) * (uContrast - 1.0));
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col += uLift * (1.0 - smoothstep(0.0, 0.25, l));
      col = mix(col, col * vec3(1.06, 1.0, 0.92), smoothstep(0.3, 1.2, l));
      col = mix(vec3(l), col, uSat * (1.0 - uDesat));
      // vignette + hurt pulse
      float vig = smoothstep(0.85, 0.15, r2 * uVignette * 2.2);
      col *= mix(0.55, 1.0, vig);
      col = mix(col, col * vec3(1.4, 0.35, 0.3), uHurt * (1.0 - vig) * 0.8);
      col += uFlash;
      col += (rnd(vUv * 913.0) - 0.5) * uGrain * (0.4 + l);
      gl_FragColor = vec4(col, 1.0);
    }`,
};

/**
 * Tilt-shift depth of field (separable, 2 passes): a sharp band through the action, soft foreground and
 * background — the "living diorama" look that hides LOD seams and pulls the eye to the creature.
 */
const TiltShader = {
  uniforms: { tDiffuse: { value: null }, uDir: { value: new THREE.Vector2(1, 0) }, uRes: { value: new THREE.Vector2(1, 1) }, uFocus: { value: 0.52 }, uBand: { value: 0.22 }, uAmount: { value: 2.2 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform vec2 uDir; uniform vec2 uRes; uniform float uFocus, uBand, uAmount;
    varying vec2 vUv;
    void main(){
      float off = abs(vUv.y - uFocus);
      // the far (top) half blurs a little sooner than the near (bottom) half
      float band = uBand * (vUv.y > uFocus ? 0.85 : 1.15);
      float k = smoothstep(band, band + 0.32, off);
      vec2 st = uDir / uRes * uAmount * k;
      vec4 c = texture2D(tDiffuse, vUv) * 0.227027;
      c += (texture2D(tDiffuse, vUv + st * 1.384615) + texture2D(tDiffuse, vUv - st * 1.384615)) * 0.316216;
      c += (texture2D(tDiffuse, vUv + st * 3.230769) + texture2D(tDiffuse, vUv - st * 3.230769)) * 0.070270;
      gl_FragColor = c;
    }`,
};

/** Renderer, camera rig and post-processing chain. */
export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  composer: EffectComposer | null = null;
  grade: ShaderPass | null = null;
  bloom: UnrealBloomPass | null = null;
  tilt: ShaderPass[] = [];
  /** 0..1 — the menu turns the diorama blur off, gameplay turns it on */
  tiltAmount = 1;
  quality: Quality;
  // camera rig state
  focus = new THREE.Vector3();
  private camPos = new THREE.Vector3();
  private lookAhead = new THREE.Vector2();
  private focusV = new THREE.Vector2();
  trauma = 0;
  zoom = 1;
  zoomTarget = 1;
  shakeScale = 1;
  private time = 0;

  constructor(canvas: HTMLCanvasElement, q: Quality, opts: { preserveDrawingBuffer?: boolean } = {}) {
    this.quality = q;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: q.pixelRatio <= 1.25, powerPreference: 'high-performance', preserveDrawingBuffer: !!opts.preserveDrawingBuffer, stencil: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.pixelRatio));
    this.renderer.shadowMap.enabled = q.shadows;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.camera = new THREE.PerspectiveCamera(36, 1, 0.5, 140);
    this.buildPost();
    this.resize();
  }

  private buildPost() {
    const q = this.quality;
    if (!q.post) { this.composer = null; return; }
    const size = this.renderer.getSize(new THREE.Vector2());
    // MSAA on every preset that can afford it: clean silhouettes are the cheapest "AAA" signal there is
    const rt = new THREE.WebGLRenderTarget(Math.max(1, size.x), Math.max(1, size.y), { type: THREE.HalfFloatType, samples: q.name === 'low' ? 2 : 4 });
    const composer = new EffectComposer(this.renderer, rt);
    composer.addPass(new RenderPass(this.scene, this.camera));
    if (q.ao) {
      const ao = new GameAO(this.scene, this.camera, Math.max(1, size.x), Math.max(1, size.y));
      ao.updateGtaoMaterial({ radius: 1.1, distanceExponent: 1.4, thickness: 2.0, scale: 1.25, samples: 12, distanceFallOff: 1 });
      ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
      ao.blendIntensity = 1;
      composer.addPass(ao);
    }
    if (q.bloom) {
      this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.5, 0.6, 0.9);
      composer.addPass(this.bloom);
    }
    this.tilt = [];
    if (q.name === 'ultra' || q.name === 'high' || q.name === 'medium') {
      for (const dir of [new THREE.Vector2(1, 0), new THREE.Vector2(0, 1)]) {
        const p = new ShaderPass(TiltShader);
        p.uniforms.uDir.value = dir;
        composer.addPass(p);
        this.tilt.push(p);
      }
    }
    this.grade = new ShaderPass(GradeShader);
    composer.addPass(this.grade);
    composer.addPass(new OutputPass());
    this.composer = composer;
  }

  setQuality(q: Quality) {
    this.quality = q;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.pixelRatio));
    this.renderer.shadowMap.enabled = q.shadows;
    this.composer?.dispose();
    this.bloom = null; this.grade = null;
    this.buildPost();
    this.resize();
  }

  resize(w = window.innerWidth, h = window.innerHeight) {
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // portrait screens need a wider field of view to show as much of the arena
    this.camera.fov = w < h ? 52 : 36;
    this.camera.updateProjectionMatrix();
    this.composer?.setSize(w, h);
    const pr = this.renderer.getPixelRatio();
    for (const p of this.tilt) p.uniforms.uRes.value.set(w * pr, h * pr);
  }

  addTrauma(t: number) { this.trauma = Math.min(1, this.trauma + t * this.shakeScale); }

  /** Smooth follow with look-ahead, zoom by size, and noise-based shake. */
  updateCamera(dt: number, tx: number, tz: number, vx: number, vz: number, radius: number, snap = false) {
    this.time += dt;
    this.lookAhead.x += (vx * 0.28 - this.lookAhead.x) * Math.min(1, dt * 2.5);
    this.lookAhead.y += (vz * 0.22 - this.lookAhead.y) * Math.min(1, dt * 2.5);
    this.zoomTarget = 1 + Math.max(0, radius - 0.62) * 0.8; // legs widen the silhouette: give it room
    this.zoom += (this.zoomTarget - this.zoom) * Math.min(1, dt * 1.5);
    const fx = tx + this.lookAhead.x, fz = tz + this.lookAhead.y;
    if (snap) { this.focus.set(fx, 0, fz); this.focusV.set(0, 0); }
    else {
      // critically-damped spring follow: no lag-then-snap, no overshoot, velocity carries through direction
      // changes, so the camera glides instead of tracking (sub-stepped so long frames stay stable)
      const w = 7.5, n = Math.max(1, Math.ceil(dt / (1 / 120))), h = dt / n;
      for (let i = 0; i < n; i++) {
        this.focusV.x += (w * w * (fx - this.focus.x) - 2 * w * this.focusV.x) * h;
        this.focusV.y += (w * w * (fz - this.focus.z) - 2 * w * this.focusV.y) * h;
        this.focus.x += this.focusV.x * h;
        this.focus.z += this.focusV.y * h;
      }
    }
    const portrait = this.camera.aspect < 1;
    const dist = 13 * this.zoom * (portrait ? 1.08 : 1);
    const pitch = 0.98; // ~56° down — elevated isometric read with depth
    this.camPos.set(this.focus.x, Math.sin(pitch) * dist, this.focus.z + Math.cos(pitch) * dist);
    const sh = this.trauma * this.trauma;
    const n = (o: number) => Math.sin(this.time * 37 + o) * 0.6 + Math.sin(this.time * 61 + o * 2.1) * 0.4;
    this.camera.position.set(this.camPos.x + n(1) * sh * 0.55, this.camPos.y + n(2) * sh * 0.35, this.camPos.z + n(3) * sh * 0.45);
    this.camera.lookAt(this.focus.x, 0.5, this.focus.z);
    this.camera.rotateZ(n(4) * sh * 0.025);
    this.trauma = Math.max(0, this.trauma - dt * 1.6);
  }

  /** World-space half extents of the visible ground area (used for off-screen spawning). */
  viewHalfExtents(): { w: number; h: number } {
    const d = this.camera.position.y / Math.sin(0.98);
    const hh = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * d;
    return { w: hh * this.camera.aspect + 1.5, h: hh * 1.25 + 1.5 };
  }

  render(dt: number) {
    if (this.grade) this.grade.uniforms.uTime.value += dt;
    for (const p of this.tilt) { p.enabled = this.tiltAmount > 0.01; p.uniforms.uAmount.value = 2.4 * this.tiltAmount * this.renderer.getPixelRatio(); }
    if (this.composer) this.composer.render(dt);
    else this.renderer.render(this.scene, this.camera);
  }
}
