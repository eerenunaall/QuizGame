import * as THREE from 'three';

/**
 * SDF HERO — the antibody champion, drawn by sphere-tracing a signed distance field inside a proxy box.
 *
 * Why SDF instead of triangles: every part (head, Y-arms, fork "hands", Fc tail, brows) blends into every other
 * part with a smooth-min, so there are no seams, no faceting and no stuck-on pieces; the face is painted onto the
 * surface analytically, so it deforms with the body; and the lighting gets real ambient occlusion, soft
 * self-shadowing and thickness-based translucency from the distance field for free.
 *
 * Anti-aliasing: the closest distance a missed ray came to the surface gives a sub-pixel coverage value, written
 * through alpha-to-coverage (the scene renders into a multisampled target), plus a thin ink outline.
 *
 * Biology: an antibody (IgG) is a Y — two arms (Fab) whose tips bind one exact shape on a microbe, a stem (Fc)
 * that immune cells grab, and a flexible hinge between them. The forked hands are the two chains at each tip.
 */

const VS = /* glsl */ `
varying vec3 vLocal;
void main() {
  vLocal = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const FS = /* glsl */ `
precision highp float;
uniform mat4 uInvModel;
uniform mat4 uModel;
uniform mat4 uViewProj;
uniform vec3 uCamPos;
uniform float uPix;        // pixel footprint per unit distance, in local units
uniform float uTime;
// rig (local space)
uniform vec3 uSL, uEL, uHL, uSR, uER, uHR; // shoulder, elbow, hand
uniform vec2 uFork;        // fork open L, R
uniform vec3 uTailM, uTailT;
uniform vec3 uSquash;      // x = vertical scale, yz = lean (x,z)
// face
uniform float uBlink, uMouth, uSmile, uBrow, uAngry, uTeeth;
uniform vec2 uLook;
// look
uniform vec3 uBase, uBase2, uRimCol, uTipCol, uIris, uInk;
uniform vec3 uLightDir, uLightCol, uSky, uGround;
uniform vec3 uFogColor; uniform float uFogDensity;
uniform float uFlash, uOutline, uGlow;
varying vec3 vLocal;

float smin(float a, float b, float k) { float h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * 0.25; }
float sdEll(vec3 p, vec3 r) { float k0 = length(p / r); float k1 = length(p / (r * r)); return k0 * (k0 - 1.0) / k1; }
float sdCap(vec3 p, vec3 a, vec3 b, float ra, float rb) {
  vec3 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h) - mix(ra, rb, h);
}

float gId; // 0 body, 1 brow, 2 hand tip glow, 3 head (face region)

float arm(vec3 p, vec3 S, vec3 E, vec3 H, float open, out float tip) {
  float d = sdCap(p, S, E, 0.13, 0.115);
  d = smin(d, sdCap(p, E, H, 0.115, 0.13), 0.07);
  // two antibody domains per segment: soft beads
  d = smin(d, length(p - mix(S, E, 0.6)) - 0.14, 0.06);
  d = smin(d, length(p - H) - 0.16, 0.06);
  // fork: heavy + light chain tips, the antigen-binding cleft between them
  vec3 ax = normalize(H - E);
  vec3 side = normalize(cross(ax, vec3(0.0, 0.0, 1.0)));
  vec3 f1 = H + ax * 0.17 + side * (0.06 + open * 0.07);
  vec3 f2 = H + ax * 0.17 - side * (0.06 + open * 0.07);
  float fk = min(sdCap(p, H, f1, 0.11, 0.07), sdCap(p, H, f2, 0.11, 0.07));
  tip = min(length(p - f1) - 0.072, length(p - f2) - 0.072);
  return smin(d, fk, 0.06);
}

float map(vec3 p) {
  // squash & lean (volume-preserving-ish)
  p.xz -= uSquash.yz * (p.y + 0.9);
  p.y /= uSquash.x; p.xz *= sqrt(uSquash.x);
  float head = sdEll(p - vec3(0.0, 0.0, 0.0), vec3(0.5, 0.47, 0.44));
  float tail = sdCap(p, vec3(0.0, -0.25, -0.02), uTailM, 0.3, 0.2);
  tail = smin(tail, sdCap(p, uTailM, uTailT, 0.2, 0.07), 0.12);
  float tl, tr;
  float aL = arm(p, uSL, uEL, uHL, uFork.x, tl);
  float aR = arm(p, uSR, uER, uHR, uFork.y, tr);
  // the stem is two heavy chains twisted together: a soft helical groove
  float tw = atan(p.z, p.x) * 2.0 + p.y * 11.0;
  tail += 0.018 * sin(tw) * smoothstep(-0.35, -0.55, p.y);
  float d = smin(head, tail, 0.22);
  d = smin(d, aL, 0.07);
  d = smin(d, aR, 0.07);
  // brows: raised ridges riding the forehead
  float bs = uBrow * 0.05;
  float ang = uAngry * 0.35;
  vec3 bl = vec3(-0.18, 0.25 + bs, 0.37), br = vec3(0.18, 0.25 + bs, 0.37);
  float brow = min(
    sdCap(p, bl + vec3(-0.07, -0.07 * ang + 0.01, -0.02), bl + vec3(0.06, 0.06 * ang - 0.01, 0.0), 0.022, 0.018),
    sdCap(p, br + vec3(-0.06, 0.06 * ang - 0.01, 0.0), br + vec3(0.07, -0.07 * ang + 0.01, -0.02), 0.018, 0.022));
  // hinge belt: the disulfide bonds that lock the chains together, worn as a golden band + Y buckle
  vec3 bp = p - vec3(0.0, -0.3, 0.0);
  float belt = length(vec2(length(bp.xz * vec2(1.0, 1.06)) - 0.355, bp.y)) - 0.042;
  float buckle = sdEll(p - vec3(0.0, -0.3, 0.385), vec3(0.085, 0.085, 0.035));
  float gold = min(belt, buckle);
  gId = 0.0;
  if (head < 0.03 && p.z > 0.1 && p.y > -0.32) gId = 3.0;
  float tip = min(tl, tr);
  if (tip < d + 0.012) gId = 2.0;
  if (brow < d) gId = 1.0;
  d = min(d, brow);
  if (gold < d + 0.004) gId = buckle < belt ? 5.0 : 4.0;
  d = smin(d, gold, 0.012);
  return d * min(uSquash.x, 1.0 / sqrt(uSquash.x)) * 0.9;
}

vec3 calcNormal(vec3 p) {
  const vec2 k = vec2(1.0, -1.0); const float e = 0.0015;
  return normalize(k.xyy * map(p + k.xyy * e) + k.yyx * map(p + k.yyx * e) + k.yxy * map(p + k.yxy * e) + k.xxx * map(p + k.xxx * e));
}

float softShadow(vec3 ro, vec3 rd) {
  float res = 1.0, t = 0.06;
  for (int i = 0; i < 18; i++) {
    float h = map(ro + rd * t);
    res = min(res, 10.0 * h / t);
    t += clamp(h, 0.025, 0.2);
    if (res < 0.01 || t > 1.8) break;
  }
  return clamp(res, 0.0, 1.0);
}

float calcAO(vec3 p, vec3 n) {
  float o = 0.0, s = 1.0;
  for (int i = 1; i <= 4; i++) {
    float h = 0.035 * float(i);
    o += (h - map(p + n * h)) * s; s *= 0.7;
  }
  return clamp(1.0 - o * 3.2, 0.0, 1.0);
}

// ---- painted face (analytic decals in head space) ----
float sdSeg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0)); }

vec3 face(vec3 p, vec3 col, inout float gloss, inout vec3 emis) {
  vec2 q = p.xy - vec2(0.0, 0.02);
  float aa = 0.006;
  // cheeks
  for (int s = 0; s < 2; s++) {
    float sx = s == 0 ? -1.0 : 1.0;
    float c = length((q - vec2(sx * 0.27, -0.09)) / vec2(1.0, 0.7));
    col = mix(col, col * vec3(1.15, 0.72, 0.78) + vec3(0.06, 0.0, 0.01), (1.0 - smoothstep(0.03, 0.1, c)) * 0.55);
  }
  // eyes
  for (int s = 0; s < 2; s++) {
    float sx = s == 0 ? -1.0 : 1.0;
    vec2 c = vec2(sx * 0.175, 0.07);
    vec2 e = (q - c) / vec2(0.112, 0.14);
    float r = length(e);
    float eye = 1.0 - smoothstep(1.0 - aa * 12.0, 1.0, r);
    // upper lid: closes with blink, tilts inward when angry
    float lidY = mix(1.15, -1.05, uBlink) - (e.x * sx) * uAngry * 0.55 * -1.0 - uAngry * 0.18;
    float open = 1.0 - smoothstep(lidY - 0.05, lidY + 0.05, e.y);
    vec2 ip = e - vec2(uLook.x * 0.32, uLook.y * 0.25 - 0.06);
    float ir = length(ip / vec2(0.72, 0.8));
    vec3 sclera = vec3(0.93, 0.93, 0.96) * (0.8 + 0.2 * smoothstep(0.9, 0.2, e.y + 0.35)); // lid shadow on top
    vec3 iris = mix(uIris * 0.18, uIris * 1.1, smoothstep(0.7, -0.7, ip.y));
    iris = mix(iris, uIris * 0.12, smoothstep(0.5, 0.8, ir)); // limbal ring
    vec3 ec = mix(sclera, iris, 1.0 - smoothstep(0.76, 0.8, ir));
    ec = mix(ec, vec3(0.01), 1.0 - smoothstep(0.38, 0.42, length(ip / vec2(0.72, 0.8))));
    // highlights: big soft key + small fill, they do not follow the pupil (they mirror the light)
    float h1 = 1.0 - smoothstep(0.12, 0.15, length(e - vec2(0.24, 0.34)));
    float h2 = 1.0 - smoothstep(0.07, 0.1, length(e - vec2(-0.3, -0.34)));
    ec = mix(ec, vec3(1.0), max(h1, h2 * 0.85));
    emis += vec3(1.0) * max(h1, h2) * eye * open * 0.15;
    // lash line along the lid + a thin ink ring
    float lash = smoothstep(0.09, 0.03, abs(e.y - lidY)) * step(r, 1.08);
    float ring = smoothstep(0.16, 0.02, abs(r - 1.0));
    vec3 lidCol = col * 0.92;
    vec3 inside = mix(lidCol, ec, open);
    col = mix(col, inside, eye);
    col = mix(col, uInk, max(lash * eye * 0.95, ring * 0.85 * max(open, 0.25)));
    gloss = mix(gloss, 1.0, eye * open);
  }
  // mouth: smile curve that opens into a soft D shape
  vec2 m = q - vec2(0.0, -0.14);
  float w = 0.11 + uMouth * 0.03;
  float curve = uSmile * 3.2 * m.x * m.x - uSmile * 0.018 + m.x * 0.08 * uAngry;
  float yc = m.y - curve;
  float hh = mix(0.004, 0.075, uMouth) * max(0.0, 1.0 - (m.x / w) * (m.x / w));
  float inMouth = step(abs(m.x), w) * (1.0 - smoothstep(hh - 0.004, hh + 0.004, abs(yc + hh * 0.6)));
  float line = (1.0 - smoothstep(0.008, 0.014, abs(yc))) * (1.0 - smoothstep(w - 0.01, w + 0.004, abs(m.x)));
  vec3 mc = mix(vec3(0.18, 0.02, 0.04), vec3(0.85, 0.3, 0.35), smoothstep(0.0, -hh * 1.2, yc + hh * 0.2) * uMouth);
  float teeth = uTeeth * step(hh * 0.15, yc + hh * 0.6) * step(0.3, uMouth);
  mc = mix(mc, vec3(1.0, 0.98, 0.95), teeth * step(0.5, fract(m.x * 28.0)) * 0.0 + teeth);
  col = mix(col, mc, inMouth);
  col = mix(col, uInk, line * (1.0 - inMouth) * 0.9);
  return col;
}

void main() {
  vec3 ro = (uInvModel * vec4(uCamPos, 1.0)).xyz;
  vec3 rd = normalize(vLocal - ro);
  // start at the box surface
  float t = length(vLocal - ro);
  float t0 = t;
  float minD = 1e9, tMin = t;
  bool hit = false;
  for (int i = 0; i < 128; i++) {
    vec3 p = ro + rd * t;
    float d = map(p);
    float pw = uPix * t;
    if (d < minD) { minD = d; tMin = t; }
    if (d < pw * 0.5) { hit = true; break; }
    t += d * 0.95;
    if (t > t0 + 3.6) break;
    if (abs(p.x) > 1.3 || abs(p.y) > 1.3 || abs(p.z) > 1.3) break;
  }
  float pw = uPix * tMin;
  float ink = uOutline * pw * 1.6;
  // a ray that ran out of steps while hugging the surface is a hit, not a silhouette
  if (!hit && minD < pw * 0.75) { hit = true; t = tMin; }
  if (!hit) {
    // silhouette: thin ink band + sub-pixel coverage
    float a = 1.0 - smoothstep(ink, ink + pw * 1.2, minD);
    if (a <= 0.01) discard;
    vec3 pp = ro + rd * tMin;
    vec4 clip = uViewProj * uModel * vec4(pp, 1.0);
    gl_FragDepth = clamp((clip.z / clip.w) * 0.5 + 0.5, 0.0, 1.0);
    gl_FragColor = vec4(uInk * 0.6, a);
    return;
  }
  vec3 p = ro + rd * t;
  float id = gId;
  vec3 n = calcNormal(p);
  vec3 v = -rd;
  vec3 L = normalize(uLightDir);

  // albedo: two-tone gradient, a touch darker toward the tail, brighter crown
  float gy = smoothstep(-0.9, 0.6, p.y);
  vec3 col = mix(uBase2, uBase, gy);
  float gloss = 0.6;
  vec3 emis = vec3(0.0);
  if (id > 2.5) col = face(p, col, gloss, emis);
  if (id > 0.5 && id < 1.5) { col = uInk * 1.6; gloss = 0.3; }
  if (id > 1.5 && id < 2.5) { col = uTipCol; emis += uTipCol * (0.3 + 0.12 * sin(uTime * 5.0)) * uGlow; }
  float metal = 0.0;
  if (id > 3.5) {
    col = vec3(1.0, 0.72, 0.3); metal = 1.0; gloss = 1.0;
    if (id > 4.5) {
      // Y emblem on the buckle
      vec2 b = p.xy - vec2(0.0, -0.3);
      float y = min(min(sdSeg(b, vec2(0.0, -0.05), vec2(0.0, 0.0)), sdSeg(b, vec2(0.0, 0.0), vec2(-0.04, 0.045))), sdSeg(b, vec2(0.0, 0.0), vec2(0.04, 0.045)));
      float ym = 1.0 - smoothstep(0.009, 0.016, y);
      col = mix(col, uTipCol, ym);
      emis += uTipCol * ym * 1.2 * uGlow;
    }
  }

  float occ = calcAO(p, n);
  float sh = softShadow(p + n * 0.03, L);
  // stylised wrap diffuse with a soft terminator
  float ndl = dot(n, L);
  float dif = smoothstep(-0.15, 0.55, ndl) * mix(0.35, 1.0, sh);
  vec3 amb = mix(uGround, uSky, n.y * 0.5 + 0.5) * (0.2 + 0.55 * occ);
  // coloured shadows: the shadow side leans toward the deep base tone instead of grey
  vec3 shade = mix(uBase2 * 0.55, vec3(1.0), dif);
  // translucency: light that travelled through thin parts (arms, fork, tail tip) glows the base colour
  float inner = -map(p - n * 0.16);
  float thin = 1.0 - clamp(inner / 0.16, 0.0, 1.0);
  vec3 sss = uBase2 * (0.06 + 0.4 * pow(clamp(dot(v, -L) * 0.5 + 0.5, 0.0, 1.0), 2.0)) * thin;
  sss += uBase2 * 0.05 * (1.0 - occ * 0.5); // light pooling in the jelly
  // spec: crisp stylised highlight + broad sheen
  vec3 hv = normalize(L + v);
  float nh = max(dot(n, hv), 0.0);
  float spec = smoothstep(0.86, 0.9, pow(nh, 40.0)) * 0.9 + pow(nh, 18.0) * 0.25;
  spec *= gloss * sh;
  float fres = pow(1.0 - max(dot(n, v), 0.0), 3.0);
  vec3 rim = uRimCol * fres * (0.55 + 0.45 * smoothstep(0.0, 0.6, -ndl)) * occ;
  vec3 env = mix(uGround, uSky * 1.1, smoothstep(-0.2, 0.7, reflect(-v, n).y)) * fres * gloss * 0.6;

  vec3 c;
  if (metal > 0.5) {
    vec3 rf = reflect(-v, n);
    vec3 envM = mix(uGround * 0.6, uSky * 1.6, smoothstep(-0.3, 0.8, rf.y)) + uLightCol * pow(max(dot(rf, L), 0.0), 24.0) * 2.0;
    c = col * envM * (0.4 + 0.6 * occ) + col * uLightCol * dif * 0.35 + emis;
  } else {
    c = col * (uLightCol * dif * 1.1 + amb) * shade + sss + uLightCol * spec + rim + env + emis;
  }
  c = mix(c, vec3(1.0, 0.95, 0.92), uFlash);
  // fog (matches FogExp2)
  vec4 wp = uModel * vec4(p, 1.0);
  float fd = length(wp.xyz - uCamPos);
  c = mix(c, uFogColor, 1.0 - exp(-uFogDensity * uFogDensity * fd * fd));
  vec4 clip = uViewProj * wp;
  gl_FragDepth = clamp((clip.z / clip.w) * 0.5 + 0.5, 0.0, 1.0);
  // anti-aliased silhouette edge for hits too (grazing)
  gl_FragColor = vec4(c, 1.0);
}`;

export interface HeroPalette { base: number; base2: number; rim: number; tip: number; iris: number; ink: number }
export const ANTIBODY_GOLD: HeroPalette = { base: 0xf6b640, base2: 0xc04a1a, rim: 0xffd8a0, tip: 0x4fe8ff, iris: 0x1a7ac0, ink: 0x2a0c06 };
export const ANTIBODY_ICE: HeroPalette = { base: 0x86d8ff, base2: 0x3a36c0, rim: 0xb8f4ff, tip: 0xffc850, iris: 0xe0601a, ink: 0x0a0c2a };

class S1 { x: number; v = 0; target: number; k: number; c: number;
  constructor(x: number, k: number, c: number) { this.x = x; this.target = x; this.k = k; this.c = c; }
  step(dt: number) { this.v += ((this.target - this.x) * this.k - this.v * this.c) * dt; this.x += this.v * dt; }
}

export class SdfHero {
  readonly root = new THREE.Group();
  readonly mesh: THREE.Mesh;
  private mat: THREE.ShaderMaterial;
  readonly u: Record<string, THREE.IUniform>;
  private proxies: THREE.Mesh[] = [];
  private time = 0;
  // animation state
  private raiseL = new S1(0.62, 90, 11); private raiseR = new S1(0.62, 90, 11);
  private reachL = new S1(0, 150, 13); private reachR = new S1(0, 150, 13);
  private leanX = new S1(0, 70, 9); private leanZ = new S1(0, 70, 9);
  private twist = new S1(0, 130, 12); private lunge = new S1(0, 140, 12); private recoil = new S1(0, 90, 8);
  private lastV = new THREE.Vector2();
  private aimYaw = 0;
  private vA = new THREE.Vector3(); private vB = new THREE.Vector3(); private vC = new THREE.Vector3();
  private bendL = new S1(0.25, 90, 10); private bendR = new S1(0.25, 90, 10);
  private forkL = new S1(0.3, 140, 10); private forkR = new S1(0.3, 140, 10);
  private squash = new S1(1, 220, 9);
  private sway = new S1(0, 40, 5);
  private blinkT = 1.2; private blink = 0;
  private strikeT = -1; private strikeSide = 1;
  private tmpM = new THREE.Matrix4();
  private tmpV = new THREE.Vector2();
  smile = 0.7; mouth = 0.05; angry = 0; brow = 0; teeth = 0;
  /** when driven externally: eyelid openness (1 = open) and gaze (−1..1); own idle blink/look are skipped */
  /** lean back toward a high camera (radians) so the face reads from a top-down view */
  pitch = 0;
  external = false; open = 1; readonly look = new THREE.Vector2();

  constructor(pal: HeroPalette = ANTIBODY_GOLD) {
    const c = (h: number) => new THREE.Color(h);
    const V = () => new THREE.Vector3();
    this.u = {
      uInvModel: { value: new THREE.Matrix4() }, uModel: { value: new THREE.Matrix4() }, uViewProj: { value: new THREE.Matrix4() },
      uCamPos: { value: V() }, uPix: { value: 0.002 }, uTime: { value: 0 },
      uSL: { value: V() }, uEL: { value: V() }, uHL: { value: V() }, uSR: { value: V() }, uER: { value: V() }, uHR: { value: V() },
      uFork: { value: new THREE.Vector2() }, uTailM: { value: V() }, uTailT: { value: V() }, uSquash: { value: new THREE.Vector3(1, 0, 0) },
      uBlink: { value: 0 }, uMouth: { value: 0 }, uSmile: { value: 0.7 }, uBrow: { value: 0 }, uAngry: { value: 0 }, uTeeth: { value: 0 },
      uLook: { value: new THREE.Vector2() },
      uBase: { value: c(pal.base) }, uBase2: { value: c(pal.base2) }, uRimCol: { value: c(pal.rim) }, uTipCol: { value: c(pal.tip) },
      uIris: { value: c(pal.iris) }, uInk: { value: c(pal.ink) },
      uLightDir: { value: new THREE.Vector3(-0.4, 0.8, 0.45) }, uLightCol: { value: new THREE.Color(1, 0.95, 0.9) },
      uSky: { value: c(0x9aa8d0) }, uGround: { value: c(0x4a1a20) },
      uFogColor: { value: c(0x000000) }, uFogDensity: { value: 0 },
      uFlash: { value: 0 }, uOutline: { value: 1 }, uGlow: { value: 1 },
    };
    this.mat = new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: VS, fragmentShader: FS, alphaToCoverage: true, transparent: false });
    this.mesh = new THREE.Mesh(new THREE.BoxGeometry(2.5, 2.5, 2.5), this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.onBeforeRender = (renderer, scene, camera) => {
      this.mesh.updateMatrixWorld();
      this.u.uModel.value.copy(this.mesh.matrixWorld);
      this.u.uInvModel.value.copy(this.mesh.matrixWorld).invert();
      this.u.uViewProj.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      this.u.uCamPos.value.setFromMatrixPosition(camera.matrixWorld);
      renderer.getDrawingBufferSize(this.tmpV);
      const fov = (camera as THREE.PerspectiveCamera).fov ?? 40;
      const sc = this.mesh.matrixWorld.getMaxScaleOnAxis();
      // pixel footprint at distance t (t is in local units, so world/local scale cancels)
      this.u.uPix.value = (2 * Math.tan(THREE.MathUtils.degToRad(fov) / 2)) / Math.max(1, this.tmpV.y);
      void sc;
      const f = scene.fog as THREE.FogExp2 | null;
      if (f && 'density' in f) { this.u.uFogColor.value.copy(f.color); this.u.uFogDensity.value = f.density; }
    };
    this.root.add(this.mesh);

    // shadow casters: invisible capsules following the rig (the SDF itself is not in the shadow pass)
    const pm = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
    const mk = (g: THREE.BufferGeometry) => { const m = new THREE.Mesh(g, pm); m.castShadow = true; this.mesh.add(m); this.proxies.push(m); return m; };
    mk(new THREE.SphereGeometry(0.44, 12, 10));
    for (let i = 0; i < 3; i++) mk(new THREE.CapsuleGeometry(0.13, 1, 3, 8));
  }

  setPalette(p: HeroPalette) {
    this.u.uBase.value.set(p.base); this.u.uBase2.value.set(p.base2); this.u.uRimCol.value.set(p.rim);
    this.u.uTipCol.value.set(p.tip); this.u.uIris.value.set(p.iris); this.u.uInk.value.set(p.ink);
  }

  /** target: local direction of the strike (x right, z forward) — the body twists to face it */
  aim(lx: number, lz: number) { this.aimYaw = Math.max(-1.3, Math.min(1.3, Math.atan2(lx, lz))); }

  /** studio key light that follows the camera (upper-left, slightly in front) so the hero always reads */
  setKeyFromCamera(cam: THREE.Camera, sky: THREE.Color, ground: THREE.Color) {
    const e = cam.matrixWorld.elements;
    // camera right = col 0, up = col 1, back (toward viewer) = col 2
    this.kd.set(-0.55 * e[0] + 0.8 * e[4] + 0.6 * e[8], -0.55 * e[1] + 0.8 * e[5] + 0.6 * e[9], -0.55 * e[2] + 0.8 * e[6] + 0.6 * e[10]);
    this.kd.y = Math.max(0.35, this.kd.y);
    this.setLight(this.kd.normalize(), this.kc, sky, ground);
  }
  private kd = new THREE.Vector3(); private kc = new THREE.Color(1.2, 1.1, 1.02);

  setLight(dirWorld: THREE.Vector3, col: THREE.Color, sky: THREE.Color, ground: THREE.Color) {
    // into local space (rotation only)
    this.tmpM.copy(this.mesh.matrixWorld).invert();
    this.u.uLightDir.value.copy(dirWorld).transformDirection(this.tmpM);
    this.u.uLightCol.value.copy(col);
    this.u.uSky.value.copy(sky);
    this.u.uGround.value.copy(ground);
  }

  /** strike with one arm: wind up behind, punch toward the target with the fork open, snap it shut (binding) */
  attack(side = 1) { this.strikeT = 0; this.strikeSide = side; }
  hit() { this.squash.v -= 4; this.recoil.v -= 6; this.u.uFlash.value = 0.55; }

  /**
   * @param yaw facing (radians, 0 = +z); vx/vz world velocity; scale = world size of one local unit
   */
  update(dt: number, x: number, z: number, yaw: number, vx: number, vz: number, scale = 1) {
    dt = Math.min(dt, 1 / 20);
    this.time += dt;
    const t = this.time;
    this.root.position.set(x, 0, z);
    this.root.scale.setScalar(scale);
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const lvx = vx * c - vz * s, lvz = vx * s + vz * c; // local (x right, z forward)
    const ax = (lvx - this.lastV.x) / dt, az = (lvz - this.lastV.y) / dt;
    this.lastV.set(lvx, lvz);
    const speed = Math.hypot(vx, vz), speed01 = Math.min(1, speed / 6);

    // body: lean into motion, overshoot on stops, twist + lunge on strikes
    this.leanX.target = THREE.MathUtils.clamp(lvx * 0.02 + ax * 0.004, -0.22, 0.22);
    this.leanZ.target = THREE.MathUtils.clamp(lvz * 0.03 + az * 0.004, -0.2, 0.3);
    this.squash.target = 1 + Math.sin(t * 2.0 + 0.6) * 0.02 - speed01 * 0.03;
    this.sway.target = Math.sin(t * 1.6) * 0.08 - lvx * 0.03;
    this.twist.target = 0; this.lunge.target = 0; this.recoil.target = 0;

    // arms: raised in the Y at rest, trailing back a little when moving
    this.raiseL.target = 0.6 + Math.sin(t * 1.7) * 0.06; this.raiseR.target = 0.6 + Math.sin(t * 1.7 + 1.3) * 0.06;
    this.reachL.target = -speed01 * 0.3; this.reachR.target = -speed01 * 0.3;
    this.bendL.target = 0.28 + Math.sin(t * 2.3) * 0.06; this.bendR.target = 0.28 + Math.sin(t * 2.3 + 1) * 0.06;
    this.forkL.target = 0.25 + Math.sin(t * 3.1) * 0.08; this.forkR.target = 0.25 + Math.sin(t * 3.1 + 2) * 0.08;
    if (this.strikeT >= 0) {
      this.strikeT += dt;
      const k = this.strikeT, R = this.strikeSide > 0;
      const reach = R ? this.reachR : this.reachL, fork = R ? this.forkR : this.forkL, bend = R ? this.bendR : this.bendL;
      if (k < 0.09) { reach.target = -0.9; bend.target = 0.9; fork.target = 0.05; this.twist.target = this.aimYaw * 0.6 + this.strikeSide * 0.3; this.squash.target = 0.93; }
      else if (k < 0.2) { reach.target = 1.15; bend.target = -0.1; fork.target = 1.1; this.twist.target = this.aimYaw - this.strikeSide * 0.35; this.lunge.target = 0.35; this.squash.target = 1.07; }
      else if (k < 0.36) { reach.target = 1.0; bend.target = 0.05; fork.target = -0.35; this.twist.target = this.aimYaw * 0.8 - this.strikeSide * 0.15; this.lunge.target = 0.2; }
      else { this.strikeT = -1; this.aimYaw = 0; }
    }
    const springs = [this.raiseL, this.raiseR, this.reachL, this.reachR, this.bendL, this.bendR, this.forkL, this.forkR,
      this.squash, this.sway, this.leanX, this.leanZ, this.twist, this.lunge, this.recoil];
    for (const sp of springs) { sp.step(dt * 0.5); sp.step(dt * 0.5); }

    this.root.rotation.y = yaw + this.twist.x;
    this.mesh.position.set(0, 1.2 + Math.sin(t * 2.0) * 0.06, this.lunge.x + this.recoil.x * 0.05);
    this.mesh.rotation.set(this.recoil.x * 0.04 - this.pitch, 0, Math.sin(t * 1.3) * 0.03 - this.leanX.x * 0.6);

    // rig → uniforms
    const u = this.u;
    const armPts = (side: number, raise: number, reach: number, bend: number, S: THREE.Vector3, E: THREE.Vector3, H: THREE.Vector3) => {
      S.set(side * 0.36, 0.12, 0.0);
      const idle = this.vA.set(Math.sin(raise) * side, Math.cos(raise), -0.05).normalize();
      const goal = reach >= 0 ? this.vB.set(side * 0.22, 0.18, 1).normalize() : this.vB.set(side * 0.75, 0.45, -0.7).normalize();
      const dir = this.vC.copy(idle).lerp(goal, Math.min(1.2, Math.abs(reach))).normalize();
      E.copy(S).addScaledVector(dir, 0.3);
      // the forearm curls inward (toward the body midline) with bend
      const curl = this.vB.set(-side, 0.4, 0.3).normalize();
      const d2 = this.vA.copy(dir).lerp(curl, THREE.MathUtils.clamp(bend * 0.6, -0.3, 0.7)).normalize();
      H.copy(E).addScaledVector(d2, 0.28);
    };
    armPts(-1, this.raiseL.x, this.reachL.x, this.bendL.x, u.uSL.value, u.uEL.value, u.uHL.value);
    armPts(1, this.raiseR.x, this.reachR.x, this.bendR.x, u.uSR.value, u.uER.value, u.uHR.value);
    u.uFork.value.set(Math.max(-0.4, this.forkL.x), Math.max(-0.4, this.forkR.x));
    const sw = this.sway.x;
    u.uTailM.value.set(sw * 0.5, -0.55, -0.04 - this.leanZ.x * 0.3);
    u.uTailT.value.set(sw * 1.5 + Math.sin(t * 2.6) * 0.04, -0.85, -0.14 - this.leanZ.x * 0.9 - speed01 * 0.12);
    u.uSquash.value.set(this.squash.x, this.leanX.x * 0.5, this.leanZ.x * 0.5);
    u.uTime.value = t;
    u.uFlash.value *= Math.exp(-dt * 9);

    // face
    if (this.external) {
      u.uBlink.value = THREE.MathUtils.clamp(1 - this.open, 0, 1);
      u.uLook.value.copy(this.look);
    } else {
      this.blinkT -= dt;
      if (this.blinkT < 0) { this.blink = 1; this.blinkT = 2.2 + ((Math.sin(t * 12.9898) * 43758.5) % 1 + 1) % 1 * 2.5; }
      this.blink = Math.max(0, this.blink - dt * 6);
      u.uBlink.value = Math.sin(this.blink * Math.PI);
      u.uLook.value.set(Math.sin(t * 0.7) * 0.25, Math.sin(t * 0.5) * 0.1);
    }
    u.uSmile.value = this.smile; u.uMouth.value = this.mouth; u.uAngry.value = this.angry; u.uBrow.value = this.brow; u.uTeeth.value = this.teeth;

    // shadow proxies
    const [head, armL, armR, tail] = this.proxies;
    head.position.set(0, 0.02, 0);
    const place = (m: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3, r: number) => {
      m.position.copy(a).add(b).multiplyScalar(0.5);
      const d = this.vA.copy(b).sub(a); const len = d.length();
      m.quaternion.setFromUnitVectors(this.vB.set(0, 1, 0), d.normalize());
      m.scale.set(r / 0.13, len, r / 0.13);
    };
    place(armL, u.uSL.value, u.uHL.value, 0.13);
    place(armR, u.uSR.value, u.uHR.value, 0.13);
    place(tail, this.vC.set(0, -0.2, 0), u.uTailT.value, 0.16);
  }
}
