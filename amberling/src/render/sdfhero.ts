import * as THREE from 'three';

/**
 * SDF HERO — the antibody champion, drawn by sphere-tracing a signed distance field inside a proxy box.
 *
 * Why SDF instead of triangles: every part (head, Y-arms, fork "hands", Fc tail, brows) blends into every other
 * part with a smooth-min, so there are no seams, no faceting and no stuck-on pieces; the face is painted onto the
 * surface analytically, so it deforms with the body; and the lighting gets real ambient occlusion, soft
 * self-shadowing and thickness-based translucency from the distance field for free.
 *
 * Look: a translucent jelly Y. The surface gets toon-banded light with colour-shifted shadows, hard catchlights
 * and a thin-film rim; then the refracted ray is followed through the jelly to pick up drifting bubbles and any
 * swallowed medicine capsules, which dissolve into a coloured cloud. Output is premultiplied alpha.
 *
 * Anti-aliasing: the closest distance a missed ray came to the surface gives a sub-pixel coverage value, plus a
 * thin ink outline and a soft halo.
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
uniform vec3 uSL, uEL, uHL, uSR, uER, uHR; // shoulder, elbow, lobe tip
uniform vec2 uFork;        // binding-tip "open" L, R (strike flare)
uniform vec3 uTailM, uTailT;
uniform vec3 uSquash;      // x = vertical scale, yz = lean (x,z)
uniform float uMuscle;     // 0..1 how pumped the arms are (from damage items)
// swallowed pills: xyz = local centre, w = dissolve 0..1 (negative = none); axis; two shell colours
uniform vec4 uPill[4];
uniform vec3 uPillAx[4];
uniform vec3 uPillA[4];
uniform vec3 uPillB[4];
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

float gId; // 0 gel, 2 binding tip, 3 face region, 6 pill (outside the gel)

float arm(vec3 p, vec3 S, vec3 E, vec3 H, float open, out float tip) {
  float m = uMuscle;
  float d = sdCap(p, S, E, 0.19 + m * 0.02, 0.17 + m * 0.03);
  d = smin(d, sdCap(p, E, H, 0.17 + m * 0.03, 0.2), 0.12);
  // pumped: a round bulge mid-arm (the "bicep" of a gel)
  d = smin(d, length(p - mix(S, E, 0.75)) - (0.17 + m * 0.13), 0.1);
  // the rounded binding lobe at the end of the arm
  vec3 ax = normalize(H - E);
  float lobe = length(p - H - ax * 0.05) - 0.225;
  d = smin(d, lobe, 0.1);
  // strike: the binding site at the very tip swells and splits open
  vec3 side = normalize(cross(ax, vec3(0.0, 0.0, 1.0)));
  float o = max(open, 0.0);
  vec3 t1 = H + ax * 0.2 + side * 0.07 * o, t2 = H + ax * 0.2 - side * 0.07 * o;
  tip = min(length(p - t1), length(p - t2)) - (0.1 + 0.035 * o);
  return smin(d, tip, 0.06);
}

float pillD(vec3 p, int i) {
  vec4 P = uPill[i];
  if (P.w < 0.0) return 1e3;
  float w = P.w;
  vec3 ax = uPillAx[i];
  float r = 0.062 * (1.0 - w * 0.75);
  float d = sdCap(p, P.xyz - ax * 0.08 * (1.0 - w * 0.5), P.xyz + ax * 0.08 * (1.0 - w * 0.5), r, r);
  // eaten away by the gel as it dissolves
  vec3 q = (p - P.xyz) * 38.0;
  d += w * 0.02 * (sin(q.x + uTime * 3.0) * sin(q.y * 1.1 - uTime * 2.0) * sin(q.z * 0.9 + uTime));
  return d;
}

float pills(vec3 p, out int which) {
  float d = 1e3; which = -1;
  for (int i = 0; i < 4; i++) { float e = pillD(p, i); if (e < d) { d = e; which = i; } }
  return d;
}

float gel(vec3 p, out float tipD, out float bodyD) {
  p.xz -= uSquash.yz * (p.y + 0.9);
  p.y /= uSquash.x; p.xz *= sqrt(uSquash.x);
  // the hinge region: a plump, slightly pear-shaped core (where the face lives)
  float core = sdEll(p - vec3(0.0, -0.1, 0.0), vec3(0.35 + uMuscle * 0.03, 0.34, 0.31));
  // the stem (Fc): tapers down into a dripping tail
  float stem = sdCap(p, vec3(0.0, -0.2, 0.0), uTailM, 0.3, 0.2);
  stem = smin(stem, sdCap(p, uTailM, uTailT, 0.2, 0.085), 0.16);
  // a drip that stretches off the tail and lets go
  float ph = fract(uTime * 0.42);
  vec3 dp = uTailT + vec3(0.05, -0.04 - ph * ph * 0.42, 0.02);
  float drop = length(p - dp) - 0.055 * (0.6 + 0.4 * sin(ph * 3.14159));
  float neck = sdCap(p, uTailT + vec3(0.0, 0.02, 0.0), dp, 0.05, 0.022) + smoothstep(0.55, 0.75, ph) * 0.2;
  stem = smin(stem, smin(neck, drop, 0.05), 0.07);
  float tl, tr;
  float aL = arm(p, uSL, uEL, uHL, uFork.x, tl);
  float aR = arm(p, uSR, uER, uHR, uFork.y, tr);
  float d = smin(core, stem, 0.28);
  d = smin(d, aL, 0.15);
  d = smin(d, aR, 0.15);
  tipD = min(tl, tr) - d;
  bodyD = core;
  return d * min(uSquash.x, 1.0 / sqrt(uSquash.x)) * 0.9;
}

float map(vec3 p) {
  float tipD, bodyD;
  float d = gel(p, tipD, bodyD);
  int w;
  float pd = pills(p, w);
  gId = 0.0;
  if (tipD < 0.01) gId = 2.0;
  if (p.z > 0.08 && p.y > -0.45 && p.y < 0.28 && abs(p.x) < 0.42) gId = 3.0;
  if (pd < d) gId = 6.0;
  return min(d, pd);
}

float gelOnly(vec3 p) { float a, b; return gel(p, a, b); }

vec3 calcNormal(vec3 p) {
  const vec2 k = vec2(1.0, -1.0); const float e = 0.0015;
  return normalize(k.xyy * map(p + k.xyy * e) + k.yyx * map(p + k.yyx * e) + k.yxy * map(p + k.yxy * e) + k.xxx * map(p + k.xxx * e));
}

float softShadow(vec3 ro, vec3 rd) {
  float res = 1.0, t = 0.06;
  for (int i = 0; i < 14; i++) {
    float h = map(ro + rd * t);
    res = min(res, 10.0 * h / t);
    t += clamp(h, 0.03, 0.22);
    if (res < 0.01 || t > 1.8) break;
  }
  return clamp(res, 0.0, 1.0);
}

float calcAO(vec3 p, vec3 n) {
  float o = 0.0, s = 1.0;
  for (int i = 1; i <= 4; i++) {
    float h = 0.04 * float(i);
    o += (h - map(p + n * h)) * s; s *= 0.7;
  }
  return clamp(1.0 - o * 2.6, 0.0, 1.0);
}

// bubbles drifting up through the jelly
float bubbles(vec3 p) {
  float d = 1e3;
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    float ph = fract(uTime * (0.07 + fi * 0.011) + fi * 0.173);
    vec3 c = vec3(0.15 * sin(fi * 1.7 + uTime * 0.5 + ph * 4.0), -0.75 + ph * 0.95, 0.09 * cos(fi * 2.3 + uTime * 0.4));
    float r = (0.022 + 0.022 * fract(fi * 0.618)) * sin(ph * 3.14159);
    d = min(d, length(p - c) - r);
  }
  return d;
}

// ---- painted face (analytic decals) ----
float sdSeg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0)); }

vec3 face(vec3 p, vec3 col, inout float gloss, inout float opaque, inout vec3 emis) {
  vec2 q = p.xy - vec2(0.0, 0.0);
  float aa = 0.006;
  // eyes: big, round, glossy, set wide on the hinge
  for (int s = 0; s < 2; s++) {
    float sx = s == 0 ? -1.0 : 1.0;
    vec2 c = vec2(sx * 0.15, -0.02);
    vec2 e = (q - c) / vec2(0.118, 0.132);
    float r = length(e);
    float eye = 1.0 - smoothstep(1.0 - aa * 14.0, 1.0, r);
    float lidY = mix(1.15, -1.05, uBlink) + (e.x * sx) * uAngry * 0.55 - uAngry * 0.22;
    float open = 1.0 - smoothstep(lidY - 0.06, lidY + 0.06, e.y);
    vec2 ip = e - vec2(uLook.x * 0.22, uLook.y * 0.18 - 0.04);
    float ir = length(ip / vec2(0.8, 0.84));
    vec3 sclera = vec3(0.96, 0.98, 1.0) * (0.82 + 0.18 * smoothstep(0.9, 0.1, e.y + 0.3));
    // deep navy iris, lifting to a bright ring at the bottom (light bouncing in the lens)
    vec3 iris = mix(uIris * 0.35, uIris * 2.4 + vec3(0.02, 0.08, 0.18), smoothstep(-0.1, -0.8, ip.y) * smoothstep(0.82, 0.45, ir));
    vec3 ec = mix(sclera, iris, 1.0 - smoothstep(0.8, 0.84, ir));
    ec = mix(ec, vec3(0.0, 0.0, 0.03), 1.0 - smoothstep(0.4, 0.44, length(ip / vec2(0.8, 0.84))));
    // highlights mirror the key light: one big, one small (classic toon catchlights)
    float h1 = 1.0 - smoothstep(0.17, 0.2, length((e - vec2(-0.26, 0.3)) / vec2(1.0, 0.85)));
    float h2 = 1.0 - smoothstep(0.07, 0.1, length(e - vec2(0.28, -0.32)));
    ec = mix(ec, vec3(1.0), max(h1, h2 * 0.9));
    emis += vec3(1.0) * max(h1, h2) * eye * open * 0.25;
    float ring = smoothstep(0.14, 0.02, abs(r - 1.0));
    float lash = smoothstep(0.1, 0.03, abs(e.y - lidY)) * step(r, 1.06);
    vec3 inside = mix(col * 0.85, ec, open);
    col = mix(col, inside, eye);
    col = mix(col, uInk, max(lash * eye * 0.9, ring * 0.7 * max(open, 0.3)));
    opaque = max(opaque, eye);
    gloss = mix(gloss, 1.4, eye * open);
  }
  // brows only show up with emotion (they are painted, not sculpted, like the rest of the face)
  float bShow = clamp(uAngry * 1.4 + abs(uBrow) * 6.0, 0.0, 1.0);
  for (int s = 0; s < 2; s++) {
    float sx = s == 0 ? -1.0 : 1.0;
    vec2 a = vec2(sx * 0.24, 0.15 + uBrow * 0.06), b = vec2(sx * 0.08, 0.14 + uBrow * 0.05 - uAngry * 0.05);
    float bl = 1.0 - smoothstep(0.012, 0.02, sdSeg(q, a, b));
    col = mix(col, uInk, bl * bShow);
    opaque = max(opaque, bl * bShow);
  }
  // mouth: a small "u" smile that opens into a round O / D
  vec2 m = q - vec2(0.0, -0.17);
  float w = 0.064 + uMouth * 0.02;
  float curve = uSmile * 6.0 * m.x * m.x - uSmile * 0.012 + m.x * 0.08 * uAngry;
  float yc = m.y - curve;
  float hh = mix(0.003, 0.055, uMouth) * max(0.0, 1.0 - (m.x / w) * (m.x / w));
  float inMouth = step(abs(m.x), w) * (1.0 - smoothstep(hh - 0.004, hh + 0.004, abs(yc + hh * 0.6)));
  float line = (1.0 - smoothstep(0.008, 0.014, abs(yc))) * (1.0 - smoothstep(w - 0.008, w + 0.004, abs(m.x)));
  vec3 mc = mix(vec3(0.04, 0.05, 0.16), vec3(0.95, 0.4, 0.5), smoothstep(0.0, -hh * 1.2, yc + hh * 0.2) * uMouth);
  float teeth = uTeeth * step(hh * 0.15, yc + hh * 0.6) * step(0.3, uMouth);
  mc = mix(mc, vec3(1.0, 0.98, 0.95), teeth);
  col = mix(col, mc, inMouth);
  col = mix(col, uInk, line * (1.0 - inMouth) * 0.95);
  opaque = max(opaque, max(inMouth, line));
  // blush
  for (int s = 0; s < 2; s++) {
    float sx = s == 0 ? -1.0 : 1.0;
    float c = length((q - vec2(sx * 0.25, -0.15)) / vec2(1.0, 0.6));
    col = mix(col, vec3(1.0, 0.55, 0.75), (1.0 - smoothstep(0.02, 0.07, c)) * 0.35);
  }
  return col;
}

// toon ramp: three soft-edged bands (a painted look, not a gradient)
float toon(float x) {
  return 0.32 + 0.38 * smoothstep(-0.06, 0.06, x) + 0.3 * smoothstep(0.5, 0.6, x);
}

vec3 thinFilm(float x) { return 0.5 + 0.5 * cos(6.2832 * (x + vec3(0.0, 0.33, 0.67))); }

void main() {
  vec3 ro = (uInvModel * vec4(uCamPos, 1.0)).xyz;
  vec3 rd = normalize(vLocal - ro);
  float t = length(vLocal - ro);
  float t0 = t;
  float minD = 1e9, tMin = t;
  bool hit = false;
  for (int i = 0; i < 110; i++) {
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
  float ink = uOutline * pw * 1.3;
  if (!hit && minD < pw * 0.75) { hit = true; t = tMin; }
  if (!hit) {
    // silhouette: thin ink line, then a soft cyan halo bleeding off the gel
    float a = 1.0 - smoothstep(ink, ink + pw * 1.2, minD);
    float halo = (1.0 - smoothstep(0.0, 0.05, minD)) * 0.12 * uGlow;
    if (a + halo <= 0.01) discard;
    vec3 pp = ro + rd * tMin;
    vec4 clip = uViewProj * uModel * vec4(pp, 1.0);
    gl_FragDepth = clamp((clip.z / clip.w) * 0.5 + 0.5, 0.0, 1.0);
    vec3 hc = uRimCol * halo;
    gl_FragColor = vec4(uInk * 0.7 * a + hc * (1.0 - a), max(a * 0.9, 0.0)); // premultiplied
    return;
  }
  vec3 p = ro + rd * t;
  float id = gId;
  vec3 n = calcNormal(p);
  vec3 v = -rd;
  vec3 L = normalize(uLightDir);
  float ndl = dot(n, L);
  float sh = softShadow(p + n * 0.03, L);
  float occ = calcAO(p, n);
  float lit = toon(ndl * mix(0.4, 1.0, smoothstep(0.2, 0.6, sh)));
  float fres = pow(1.0 - max(dot(n, v), 0.0), 2.5);
  vec3 hv = normalize(L + v);
  float nh = max(dot(n, hv), 0.0);
  vec4 wp = uModel * vec4(p, 1.0);
  vec4 clip = uViewProj * wp;
  gl_FragDepth = clamp((clip.z / clip.w) * 0.5 + 0.5, 0.0, 1.0);
  float fd = length(wp.xyz - uCamPos);
  float fog = 1.0 - exp(-uFogDensity * uFogDensity * fd * fd);

  if (id > 5.5) {
    // a pill that is still outside the jelly: glossy two-tone capsule
    int w; pills(p, w);
    vec3 pa = uPillA[0], pb = uPillB[0], ax = uPillAx[0]; vec4 P = uPill[0];
    for (int i = 1; i < 4; i++) if (i == w) { pa = uPillA[i]; pb = uPillB[i]; ax = uPillAx[i]; P = uPill[i]; }
    vec3 pc = dot(p - P.xyz, ax) > 0.0 ? pa : pb;
    vec3 c = pc * (toon(ndl) * uLightCol + uSky * 0.2) + uLightCol * smoothstep(0.9, 0.93, nh) + uRimCol * fres * 0.5;
    c = mix(c, uFogColor, fog);
    gl_FragColor = vec4(c, 1.0);
    return;
  }

  // ---------- the gel ----------
  // body colour: deep at the core and the tail, bright and minty at the crown and the lobes
  float gy = smoothstep(-0.85, 0.55, p.y);
  vec3 col = mix(uBase2, uBase, gy * 0.75 + 0.25);
  float gloss = 1.0, opaque = 0.0;
  vec3 emis = vec3(0.0);
  if (id > 2.5) col = face(p, col, gloss, opaque, emis);
  if (id > 1.5 && id < 2.5) { col = mix(col, uTipCol, 0.7); emis += uTipCol * (0.25 + 0.1 * sin(uTime * 5.0)) * uGlow; }

  // look inside: follow the refracted ray through the jelly, picking up bubbles, pills and their dissolving colour
  vec3 rr = refract(rd, n, 0.75);
  vec3 inner = vec3(0.0);
  float innerA = 0.0;
  float thick = 0.0;
  {
    float s = 0.02;
    for (int i = 0; i < 26; i++) {
      vec3 q = p + rr * s;
      float g = gelOnly(q);
      if (g > 0.0) { thick = s - g; break; } // left the jelly
      int w;
      float pd = pills(q, w);
      float bd = bubbles(q);
      // dissolving medicine clouds the gel around the pill
      for (int k = 0; k < 4; k++) {
        vec4 P = uPill[k];
        if (P.w < 0.0) continue;
        float cl = exp(-length(q - P.xyz) * (8.0 - P.w * 5.0)) * smoothstep(0.0, 0.2, P.w) * (1.0 - smoothstep(0.75, 1.0, P.w));
        inner += mix(uPillA[k], uPillB[k], 0.2) * cl * 0.08 * (1.0 - innerA);
      }
      if (pd < 0.004 && innerA < 0.9) {
        vec3 P = uPill[0].xyz, ax = uPillAx[0], pa = uPillA[0], pb = uPillB[0];
        for (int k = 1; k < 4; k++) if (k == w) { P = uPill[k].xyz; ax = uPillAx[k]; pa = uPillA[k]; pb = uPillB[k]; }
        vec3 pc = dot(q - P, ax) > 0.0 ? pa : pb;
        // fizzing edge as it melts
        inner += pc * 1.1 * (1.0 - innerA) * 0.9;
        innerA += (1.0 - innerA) * 0.9;
        break;
      }
      if (bd < 0.004) {
        // a bubble: bright rim, hollow middle
        inner += mix(uBase, vec3(1.0), 0.4) * 0.1 * (1.0 - innerA);
        innerA += (1.0 - innerA) * 0.1;
        s += 0.06;
        continue;
      }
      float st = clamp(min(-g, min(pd, bd)), 0.01, 0.05);
      s += st;
      thick = s;
    }
  }

  thick = clamp(-gelOnly(p - n * 0.22), 0.0, 0.22) / 0.22 * 0.6;
  // gel lighting: toon bands + colour-shifted shadows (shadow side goes deep blue, not grey)
  vec3 shadeCol = mix(uBase2 * vec3(0.55, 0.6, 0.9), vec3(1.0), lit);
  vec3 amb = mix(uGround, uSky, n.y * 0.5 + 0.5) * 0.25 * (0.5 + 0.5 * occ);
  vec3 c = col * (uLightCol * 0.72 * shadeCol + amb);
  // light scattering inside the jelly: the thin arms and tail glow, strongest against the light
  float through = pow(clamp(dot(v, -L) * 0.5 + 0.5, 0.0, 1.0), 2.0);
  c += uBase * (0.05 + 0.25 * through) * (1.0 - smoothstep(0.1, 0.55, thick)) * (1.0 - opaque);
  // a soft glow pooled at the bottom of the gel, like light collected in a lens
  c += uBase * smoothstep(0.1, -0.7, p.y) * 0.1 * (1.0 - opaque);
  // inner objects, tinted by the gel they are seen through
  c = mix(c, inner * mix(vec3(1.0), uBase * 1.2, 0.35) + c * 0.35, innerA * (1.0 - opaque));
  c += inner * (1.0 - innerA) * (1.0 - opaque);
  // toon specular: a hard-edged hot spot + a long soft streak (wet, glassy)
  float spec = smoothstep(0.972, 0.98, nh) * 0.6 + smoothstep(0.82, 0.9, nh) * 0.06;
  // second catchlight from the upper rim (studio window)
  vec3 L2 = normalize(vec3(0.45, 0.8, 0.25) + v * 0.3);
  spec += smoothstep(0.93, 0.95, max(dot(reflect(-v, n), L2), 0.0)) * 0.45;
  c += uLightCol * spec * gloss * mix(0.4, 1.0, sh);
  // rim: bright cyan fresnel with a thin-film shimmer (soap-bubble colours on the skin of the gel)
  vec3 irid = thinFilm(fres * 1.4 + n.y * 0.35 + uTime * 0.03);
  c += (uRimCol * 0.45 + irid * 0.2) * fres * (0.5 + 0.5 * occ) * (1.0 - opaque * 0.7);
  c += emis;
  c = mix(c, vec3(1.0, 0.98, 0.95), uFlash);
  c = mix(c, uFogColor, fog);
  // jelly is mostly opaque (it is coloured), thinner and more see-through at the lobes and edges
  float a = clamp(0.7 + thick * 0.45 + fres * 0.25 + innerA * 0.2, 0.0, 0.97);
  a = max(a, opaque);
  gl_FragColor = vec4(c * a, a); // premultiplied
}`;

export interface HeroPalette { base: number; base2: number; rim: number; tip: number; iris: number; ink: number }
export const ANTIBODY_GOLD: HeroPalette = { base: 0xf6b640, base2: 0xc04a1a, rim: 0xffd8a0, tip: 0x4fe8ff, iris: 0x1a7ac0, ink: 0x2a0c06 };
export const ANTIBODY_ICE: HeroPalette = { base: 0x6ae8e4, base2: 0x1466a8, rim: 0xc8fff8, tip: 0xa8fff0, iris: 0x14286a, ink: 0x062a3e };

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
  /** 0..1: how pumped the arms are (eases toward muscleTarget) */
  muscle = 0; muscleTarget = 0;
  /** pills in flight / dissolving: phase < 0.35 = flying in, then sinking, then dissolving */
  private pillT = [-1, -1, -1, -1];
  private pillFrom: THREE.Vector3[] = [0, 1, 2, 3].map(() => new THREE.Vector3());
  private pillSpin = [0, 0, 0, 0];
  /** called when a pill has fully dissolved (for a colour pulse / sound) */
  onDissolved: ((a: THREE.Color) => void) | null = null;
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
      uFlash: { value: 0 }, uOutline: { value: 1 }, uGlow: { value: 1 }, uMuscle: { value: 0 },
      uPill: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, 0, -1)) },
      uPillAx: { value: [0, 1, 2, 3].map(() => new THREE.Vector3(1, 0, 0)) },
      uPillA: { value: [0, 1, 2, 3].map(() => new THREE.Color()) },
      uPillB: { value: [0, 1, 2, 3].map(() => new THREE.Color()) },
    };
    // premultiplied blending: the jelly lets a little of the world through, its edges stay crisp
    this.mat = new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: true,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor, premultipliedAlpha: true });
    this.mesh = new THREE.Mesh(new THREE.BoxGeometry(2.5, 2.5, 2.5), this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.userData.noAO = true;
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
    mk(new THREE.SphereGeometry(0.4, 12, 10));
    for (let i = 0; i < 3; i++) mk(new THREE.CapsuleGeometry(0.19, 1, 3, 8));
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
    this.kd.set(-0.8 * e[0] + 0.9 * e[4] + 0.35 * e[8], -0.8 * e[1] + 0.9 * e[5] + 0.35 * e[9], -0.8 * e[2] + 0.9 * e[6] + 0.35 * e[10]);
    this.kd.y = Math.max(0.35, this.kd.y);
    this.setLight(this.kd.normalize(), this.kc, sky, ground);
  }
  private kd = new THREE.Vector3(); private kc = new THREE.Color(1.0, 0.96, 0.92);

  setLight(dirWorld: THREE.Vector3, col: THREE.Color, sky: THREE.Color, ground: THREE.Color) {
    // into local space (rotation only)
    this.tmpM.copy(this.mesh.matrixWorld).invert();
    this.u.uLightDir.value.copy(dirWorld).transformDirection(this.tmpM);
    this.u.uLightCol.value.copy(col);
    this.u.uSky.value.copy(sky);
    this.u.uGround.value.copy(ground);
  }

  /**
   * A medicine was taken: a capsule (two shell colours) drops in from above, plops into the jelly, sinks to the
   * core and fizzes away. Up to four at once.
   */
  swallow(colA: number, colB: number) {
    let k = this.pillT.indexOf(-1);
    if (k < 0) k = this.pillT.reduce((b, v, i, arr) => (v > arr[b] ? i : b), 0);
    this.pillT[k] = 0;
    this.pillSpin[k] = (k * 1.7 + this.time * 3.1) % (Math.PI * 2);
    this.pillFrom[k].set((k - 1.5) * 0.18, 1.15, 0.1);
    this.u.uPillA.value[k].set(colA); this.u.uPillB.value[k].set(colB);
  }

  private updatePills(dt: number) {
    const P = this.u.uPill.value as THREE.Vector4[], AX = this.u.uPillAx.value as THREE.Vector3[];
    const FLY = 0.45, SINK = 0.7, MELT = 2.4;
    for (let k = 0; k < 4; k++) {
      let t = this.pillT[k];
      if (t < 0) { P[k].w = -1; continue; }
      t += dt; this.pillT[k] = t;
      const a = this.pillSpin[k] + t * 5;
      const home = this.vA.set((k - 1.5) * 0.07, -0.48 - (k % 2) * 0.07, -0.04);
      if (t < FLY) {
        // falls from above the head with a little arc
        const f = t / FLY;
        P[k].set(this.pillFrom[k].x * (1 - f), 1.15 - f * f * 0.85, this.pillFrom[k].z * (1 - f) + Math.sin(f * Math.PI) * 0.12, 0);
        AX[k].set(Math.cos(a), Math.sin(a) * 0.6, Math.sin(a) * 0.5).normalize();
        if (f + dt / FLY >= 1) { this.squash.v -= 3.5; }
      } else if (t < FLY + SINK) {
        const f = (t - FLY) / SINK, e = 1 - (1 - f) * (1 - f);
        P[k].set(home.x * e, 0.3 + (home.y - 0.3) * e, 0.12 * (1 - e) + home.z * e, 0.02);
        AX[k].set(Math.cos(a * 0.3), Math.sin(a * 0.3) * 0.4, 0.3).normalize();
      } else if (t < FLY + SINK + MELT) {
        const f = (t - FLY - SINK) / MELT;
        P[k].set(home.x + Math.sin(t * 2 + k) * 0.02, home.y + f * 0.12, home.z, 0.02 + f * 0.98);
      } else {
        this.pillT[k] = -1; P[k].w = -1;
        // the medicine kicks in: a little stretch and a flash of its colour
        this.squash.v += 2.5; this.u.uFlash.value = Math.max(this.u.uFlash.value, 0.18);
        this.onDissolved?.(this.u.uPillA.value[k]);
      }
    }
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
    this.raiseL.target = 0.66 + Math.sin(t * 1.7) * 0.06; this.raiseR.target = 0.66 + Math.sin(t * 1.7 + 1.3) * 0.06;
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
      S.set(side * 0.16, 0.16, 0.0);
      const idle = this.vA.set(Math.sin(raise) * side, Math.cos(raise), -0.05).normalize();
      const goal = reach >= 0 ? this.vB.set(side * 0.22, 0.18, 1).normalize() : this.vB.set(side * 0.75, 0.45, -0.7).normalize();
      const dir = this.vC.copy(idle).lerp(goal, Math.min(1.2, Math.abs(reach))).normalize();
      E.copy(S).addScaledVector(dir, 0.3 + this.muscle * 0.03);
      // the forearm curls inward (toward the body midline) with bend
      const curl = this.vB.set(-side, 0.4, 0.3).normalize();
      const d2 = this.vA.copy(dir).lerp(curl, THREE.MathUtils.clamp(bend * 0.35, -0.3, 0.5)).normalize();
      H.copy(E).addScaledVector(d2, 0.27);
    };
    armPts(-1, this.raiseL.x, this.reachL.x, this.bendL.x, u.uSL.value, u.uEL.value, u.uHL.value);
    armPts(1, this.raiseR.x, this.reachR.x, this.bendR.x, u.uSR.value, u.uER.value, u.uHR.value);
    u.uFork.value.set(Math.max(-0.4, this.forkL.x), Math.max(-0.4, this.forkR.x));
    const sw = this.sway.x;
    u.uTailM.value.set(sw * 0.5, -0.5, -0.02 - this.leanZ.x * 0.3);
    u.uTailT.value.set(sw * 1.5 + Math.sin(t * 2.6) * 0.04, -0.82, -0.1 - this.leanZ.x * 0.9 - speed01 * 0.12);
    this.muscle += (this.muscleTarget - this.muscle) * Math.min(1, dt * 1.5);
    u.uMuscle.value = this.muscle;
    this.updatePills(dt);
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
      m.scale.set(r / 0.19, len, r / 0.19);
    };
    place(armL, u.uSL.value, u.uHL.value, 0.19);
    place(armR, u.uSR.value, u.uHR.value, 0.19);
    place(tail, this.vC.set(0, -0.2, 0), u.uTailT.value, 0.22);
  }
}
