import * as THREE from 'three';

/**
 * GEL FIELD — every drop of goo that touches the floor, as one living liquid surface.
 *
 * A small half-float height field (two channels: R = the hero's gel, G = microbe slime) covers a window of the floor
 * around the camera focus. Each frame:
 *   1. advect/decay pass: the previous field is re-sampled (scrolling with the window), spreads a little into its
 *      neighbours (liquid flowing out), thins out (evaporation) and dries from the edges;
 *   2. splat pass: footprints, drips, landed droplets, split fragments and dying microbes add smooth bumps of height.
 * The ground shader then treats the field like metaballs: everything above a threshold is gel. Neighbouring blobs
 * merge into one puddle with a single meniscus, thickness tints the colour (Beer–Lambert), the height gradient bends
 * the floor seen through it (refraction) and gives the surface its own normal, so it picks up real specular and
 * environment reflections from the scene lights. Cost: two 256² fills and a handful of instanced quads per frame.
 */

const MAX_SPLATS = 384;

const FS_TRI = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const DECAY_FS = /* glsl */ `
  precision highp float;
  uniform sampler2D uPrev; uniform vec2 uShift; uniform float uTexel; uniform vec2 uKeep; uniform vec2 uDry; uniform float uSpread;
  varying vec2 vUv;
  vec2 tap(vec2 uv) {
    if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return vec2(0.0);
    return texture2D(uPrev, uv).rg;
  }
  void main() {
    vec2 uv = vUv + uShift;
    vec2 c = tap(uv);
    vec2 n = tap(uv + vec2(uTexel, 0.0)) + tap(uv - vec2(uTexel, 0.0)) + tap(uv + vec2(0.0, uTexel)) + tap(uv - vec2(0.0, uTexel));
    // thick gel flows out a little (viscous spreading), thin films don't move
    vec2 flow = clamp((c - 0.25) * 2.0, 0.0, 1.0);
    vec2 h = mix(c, n * 0.25, uSpread * (0.35 + flow));
    // evaporation: proportional thinning + a constant drying rate so films actually vanish
    h = max(vec2(0.0), h * uKeep - uDry);
    gl_FragColor = vec4(min(h, vec2(1.4)), 0.0, 1.0);
  }
`;

const SPLAT_VS = /* glsl */ `
  attribute vec4 aSplat;  // world x, world z, radius, amount
  attribute vec2 aChan;   // channel weights (hero gel, microbe slime)
  uniform vec2 uCenter; uniform float uSize;
  varying vec2 vQ; varying vec2 vAmt;
  void main() {
    vQ = position.xy;
    vAmt = aChan * aSplat.w;
    vec2 w = aSplat.xy + position.xy * aSplat.z;
    gl_Position = vec4((w - uCenter) / (uSize * 0.5), 0.0, 1.0);
  }
`;

const SPLAT_FS = /* glsl */ `
  precision highp float;
  varying vec2 vQ; varying vec2 vAmt;
  void main() {
    float d2 = dot(vQ, vQ);
    if (d2 > 1.0) discard;
    float f = (1.0 - d2); f *= f;          // smooth compact bump (C1 at the rim) — merges like a metaball
    gl_FragColor = vec4(vAmt * f, 0.0, 0.0);
  }
`;

export interface GelUniforms {
  uGelTex: { value: THREE.Texture | null };
  uGelCenter: { value: THREE.Vector2 };
  uGelSize: { value: number };
  uGelTexel: { value: number };
  uGelOn: { value: number };
  uGelColA: { value: THREE.Color };
  uGelColB: { value: THREE.Color };
  uGelTime: { value: number };
}

export function makeGelUniforms(): GelUniforms {
  return {
    uGelTex: { value: null }, uGelCenter: { value: new THREE.Vector2() }, uGelSize: { value: 48 }, uGelTexel: { value: 1 / 256 },
    uGelOn: { value: 0 }, uGelColA: { value: new THREE.Color(0xd0141e) }, uGelColB: { value: new THREE.Color(0x7ad84a) }, uGelTime: { value: 0 },
  };
}

/** Ground-shader chunk: declarations (goes after #include <common>). Needs vGW (world position) from the host. */
export const GEL_DECL = /* glsl */ `
  uniform sampler2D uGelTex; uniform vec2 uGelCenter; uniform float uGelSize; uniform float uGelTexel; uniform float uGelOn;
  uniform vec3 uGelColA; uniform vec3 uGelColB; uniform float uGelTime;
  float gGel = 0.0; float gGelThick = 0.0; vec2 gGelGrad = vec2(0.0); vec3 gGelCol = vec3(1.0); float gGelEdge = 0.0;
  vec2 gelTap(vec2 uv) { return texture2D(uGelTex, uv).rg; }
  void gelSample(vec2 wxz) {
    if (uGelOn < 0.5) return;
    vec2 uv = (wxz - uGelCenter) / uGelSize + 0.5;
    float fade = smoothstep(0.0, 0.08, uv.x) * smoothstep(1.0, 0.92, uv.x) * smoothstep(0.0, 0.08, uv.y) * smoothstep(1.0, 0.92, uv.y);
    vec2 c = gelTap(uv) * fade;
    float h = c.r + c.g;
    // metaball threshold: separate drops merge into one puddle with a crisp, slightly soft meniscus
    gGel = smoothstep(0.16, 0.3, h);
    if (gGel <= 0.0) return;
    float t = uGelTexel;
    float hx = dot(gelTap(uv + vec2(t, 0.0)) - gelTap(uv - vec2(t, 0.0)), vec2(1.0));
    float hz = dot(gelTap(uv + vec2(0.0, t)) - gelTap(uv - vec2(0.0, t)), vec2(1.0));
    gGelGrad = vec2(hx, hz) * fade / (2.0 * t * uGelSize);   // d(height)/d(metre)
    // the meniscus: where the threshold is crossed the surface curves down to the floor
    gGelEdge = gGel * (1.0 - gGel) * 4.0;
    gGelThick = 1.0 - exp(-max(0.0, h - 0.2) * 2.2);
    gGelCol = mix(uGelColA, uGelColB, c.g / max(1e-4, h));
  }
`;

export class GelField {
  readonly uniforms: GelUniforms;
  private rt: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
  private read = 0;
  private res: number;
  private size: number;
  private center = new THREE.Vector2();
  private hasCenter = false;
  private cam = new THREE.Camera();
  private decayScene = new THREE.Scene();
  private decayMat: THREE.ShaderMaterial;
  private splatScene = new THREE.Scene();
  private splats: THREE.InstancedMesh;
  private aSplat: THREE.InstancedBufferAttribute;
  private aChan: THREE.InstancedBufferAttribute;
  private splatMat: THREE.ShaderMaterial;
  private n = 0;
  enabled = true;

  constructor(uniforms: GelUniforms, res = 256, size = 44) {
    this.uniforms = uniforms;
    this.res = res; this.size = size;
    const mk = () => new THREE.WebGLRenderTarget(res, res, {
      type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
      depthBuffer: false, stencilBuffer: false, generateMipmaps: false,
    });
    this.rt = [mk(), mk()];
    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.decayMat = new THREE.ShaderMaterial({
      uniforms: { uPrev: { value: null }, uShift: { value: new THREE.Vector2() }, uTexel: { value: 1 / res }, uKeep: { value: new THREE.Vector2(1, 1) }, uDry: { value: new THREE.Vector2() }, uSpread: { value: 0.1 } },
      vertexShader: FS_TRI, fragmentShader: DECAY_FS, depthTest: false, depthWrite: false,
    });
    const tm = new THREE.Mesh(tri, this.decayMat); tm.frustumCulled = false;
    this.decayScene.add(tm);

    const q = new THREE.PlaneGeometry(2, 2);
    this.aSplat = new THREE.InstancedBufferAttribute(new Float32Array(MAX_SPLATS * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.aChan = new THREE.InstancedBufferAttribute(new Float32Array(MAX_SPLATS * 2), 2).setUsage(THREE.DynamicDrawUsage);
    q.setAttribute('aSplat', this.aSplat); q.setAttribute('aChan', this.aChan);
    this.splatMat = new THREE.ShaderMaterial({
      uniforms: { uCenter: { value: this.center }, uSize: { value: size } },
      vertexShader: SPLAT_VS, fragmentShader: SPLAT_FS, depthTest: false, depthWrite: false,
      // pure ONE/ONE accumulation (AdditiveBlending would weight by the fragment's alpha)
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation,
      blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, transparent: true,
    });
    this.splats = new THREE.InstancedMesh(q, this.splatMat, MAX_SPLATS);
    this.splats.frustumCulled = false;
    this.splats.count = 0;
    this.splatScene.add(this.splats);

    uniforms.uGelSize.value = size;
    uniforms.uGelTexel.value = 1 / res;
    uniforms.uGelOn.value = 1;
  }

  /** Add gel at a world position. channel 0 = hero gel, 1 = microbe slime. amount ≈ peak height (0.3 ≈ a thin film). */
  splat(x: number, z: number, radius: number, amount: number, channel = 0) {
    if (!this.enabled || this.n >= MAX_SPLATS) return;
    const i = this.n++;
    this.aSplat.setXYZW(i, x, z, radius, amount);
    this.aChan.setXY(i, channel === 0 ? 1 : 0, channel === 0 ? 0 : 1);
  }

  /** A smear between two points (a dragged trail) as a few overlapping splats. */
  smear(x0: number, z0: number, x1: number, z1: number, radius: number, amount: number, channel = 0) {
    const d = Math.hypot(x1 - x0, z1 - z0);
    const steps = Math.min(6, Math.max(1, Math.ceil(d / (radius * 0.7))));
    for (let k = 1; k <= steps; k++) { const t = k / steps; this.splat(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, radius, amount / Math.sqrt(steps), channel); }
  }

  clear(renderer: THREE.WebGLRenderer) {
    const prev = renderer.getRenderTarget();
    for (const r of this.rt) { renderer.setRenderTarget(r); renderer.setClearColor(0x000000, 0); renderer.clear(true, false, false); }
    renderer.setRenderTarget(prev);
    this.n = 0;
  }

  update(renderer: THREE.WebGLRenderer, dt: number, focusX: number, focusZ: number) {
    this.uniforms.uGelTime.value += dt;
    if (!this.enabled) { this.uniforms.uGelOn.value = 0; this.n = 0; return; }
    this.uniforms.uGelOn.value = 1;
    // window follows the focus in whole texels (no swimming), shifting the stored field with it
    const texel = this.size / this.res;
    const nx = Math.round(focusX / texel) * texel, nz = Math.round(focusZ / texel) * texel;
    const shift = this.decayMat.uniforms.uShift.value as THREE.Vector2;
    if (!this.hasCenter) { this.center.set(nx, nz); this.hasCenter = true; shift.set(0, 0); }
    else { shift.set((nx - this.center.x) / this.size, (nz - this.center.y) / this.size); this.center.set(nx, nz); }
    if (Math.abs(shift.x) > 0.5 || Math.abs(shift.y) > 0.5) shift.set(9, 9); // teleport: everything falls out of the window

    const d = Math.min(dt, 0.1);
    const u = this.decayMat.uniforms;
    (u.uKeep.value as THREE.Vector2).set(Math.exp(-d / 7.5), Math.exp(-d / 5));   // hero gel ~7 s, microbe slime ~5 s
    (u.uDry.value as THREE.Vector2).set(d * 0.035, d * 0.05);
    u.uSpread.value = Math.min(0.5, d * 4);
    u.uPrev.value = this.rt[this.read].texture;

    const prevTarget = renderer.getRenderTarget();
    const prevAuto = renderer.autoClear;
    const write = this.rt[1 - this.read];
    renderer.autoClear = false;
    renderer.setRenderTarget(write);
    renderer.render(this.decayScene, this.cam);
    if (this.n > 0) {
      this.splats.count = this.n;
      this.aSplat.needsUpdate = true; this.aChan.needsUpdate = true;
      this.aSplat.addUpdateRange(0, this.n * 4); this.aChan.addUpdateRange(0, this.n * 2);
      renderer.render(this.splatScene, this.cam);
    }
    renderer.setRenderTarget(prevTarget);
    renderer.autoClear = prevAuto;
    this.read = 1 - this.read;
    this.n = 0;
    this.uniforms.uGelTex.value = this.rt[this.read].texture;
    this.uniforms.uGelCenter.value.copy(this.center);
  }

  /** QA helper: centroid / max of each channel in world space. */
  stats(renderer: THREE.WebGLRenderer) {
    const r = this.rt[this.read], buf = new Uint16Array(this.res * this.res * 4);
    renderer.readRenderTargetPixels(r, 0, 0, this.res, this.res, buf);
    const out = [0, 1].map((c) => {
      let sum = 0, sx = 0, sz = 0, mx = 0, cnt = 0;
      for (let y = 0; y < this.res; y++) for (let x = 0; x < this.res; x++) {
        const v = THREE.DataUtils.fromHalfFloat(buf[(y * this.res + x) * 4 + c]);
        if (v > 0.16) cnt++;
        sum += v; mx = Math.max(mx, v);
        sx += v * ((x + 0.5) / this.res - 0.5) * this.size; sz += v * ((y + 0.5) / this.res - 0.5) * this.size;
      }
      return { max: mx, area: cnt * (this.size / this.res) ** 2, cx: this.center.x + sx / Math.max(1e-6, sum), cz: this.center.y + sz / Math.max(1e-6, sum) };
    });
    return out;
  }

  dispose() { for (const r of this.rt) r.dispose(); this.splats.geometry.dispose(); this.decayMat.dispose(); this.splatMat.dispose(); }
}
