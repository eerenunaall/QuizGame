import * as THREE from 'three';

/**
 * Shared material for every procedural prop: vertex colours, a per-vertex glow attribute (bioluminescence,
 * crystals, runes), per-vertex wind sway and per-instance tint. One shader program for the whole world dressing.
 */
export const propUniforms = {
  uTime: { value: 0 },
  uWind: { value: new THREE.Vector2(0.6, 0.3) },
  uGlowPulse: { value: 1 },
  uPlayerPos: { value: new THREE.Vector3() },
  uPlayerRadius: { value: 0.6 },
  /** 1 = the body's heartbeat drives the dressing (vessels swell and flush with each beat) */
  uHeart: { value: 0 },
};

export function makePropMaterial(opts: { roughness?: number; metalness?: number; glow?: THREE.Color; transparent?: boolean } = {}): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: opts.roughness ?? 0.85,
    metalness: opts.metalness ?? 0,
  });
  const glow = opts.glow ?? new THREE.Color(1, 1, 1);
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = propUniforms.uTime;
    sh.uniforms.uWind = propUniforms.uWind;
    sh.uniforms.uGlowPulse = propUniforms.uGlowPulse;
    sh.uniforms.uPlayerPos = propUniforms.uPlayerPos;
    sh.uniforms.uPlayerRadius = propUniforms.uPlayerRadius;
    sh.uniforms.uHeart = propUniforms.uHeart;
    sh.uniforms.uGlowTint = { value: glow };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float aGlow;
        attribute float aSway;
        uniform float uTime;
        uniform vec2 uWind;
        uniform vec3 uPlayerPos;
        uniform float uPlayerRadius;
        uniform float uHeart;
        varying float vGlow;
        varying vec3 vWPos;
        varying float vBeat;
        // lub-dub at 72 bpm: a sharp first beat and a softer second one
        float heartBeat(float t) {
          float ph = fract(t * 1.2);
          return exp(-ph * 11.0) + (ph > 0.18 ? 0.55 * exp(-(ph - 0.18) * 13.0) : 0.0);
        }`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vGlow = aGlow;
        #ifdef USE_INSTANCING
          vec3 iw = (modelMatrix * instanceMatrix * vec4(0.,0.,0.,1.)).xyz;
        #else
          vec3 iw = (modelMatrix * vec4(0.,0.,0.,1.)).xyz;
        #endif
        float sw = aSway * aSway;
        float ph = uTime * 1.7 + iw.x * 0.35 + iw.z * 0.27;
        transformed.x += sw * (sin(ph) * 0.12 + sin(ph * 2.3) * 0.04) * uWind.x;
        transformed.z += sw * (cos(ph * 0.8) * 0.08) * uWind.y;
        // creatures brushing through grass push it aside
        vec2 away = iw.xz - uPlayerPos.xz;
        float dd = length(away);
        float push = sw * smoothstep(uPlayerRadius + 1.4, uPlayerRadius * 0.6, dd) * 0.55;
        transformed.xz += normalize(away + 1e-4) * push;
        // the pulse: it travels across the tissue (a small delay with distance), blood-red parts swell the most
        #ifdef USE_COLOR
          float red = clamp(color.r - color.g * 1.4, 0.0, 1.0);
        #else
          float red = 0.0;
        #endif
        vBeat = heartBeat(uTime - iw.x * 0.012 - iw.z * 0.008) * uHeart;
        transformed += objectNormal * vBeat * (0.012 + red * 0.07);
        vBeat *= red;
        transformed.y -= push * 0.4;`)
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
        #ifdef USE_INSTANCING
          vWPos = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
        #else
          vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        #endif`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uGlowPulse;
        uniform float uTime;
        uniform vec3 uGlowTint;
        varying float vGlow;
        varying vec3 vWPos;
        varying float vBeat;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float pulse = 0.75 + 0.25 * sin(uTime * 1.3 + vWPos.x * 0.7 + vWPos.z * 0.5);
        totalEmissiveRadiance += diffuseColor.rgb * uGlowTint * vGlow * pulse * uGlowPulse * 1.7;
        totalEmissiveRadiance += diffuseColor.rgb * vBeat * 0.55; // vessels flush with each beat
        {
          // wet living tissue: light scatters under the surface — a warm inner glow and a bright translucent rim
          float pNdv = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
          // painted contour: a soft dark line where the surface turns away (toon ink, kept warm so tissue stays quiet)
          float pInk = 1.0 - smoothstep(0.1, 0.26, pNdv);
          diffuseColor.rgb *= mix(1.0, 0.38, pInk);
          totalEmissiveRadiance += diffuseColor.rgb * (0.03 + pow(1.0 - pNdv, 2.5) * 0.16); // set dressing stays quiet: only gameplay glows
        }`);
  };
  m.customProgramCacheKey = () => 'prop-' + glow.getHexString() + (opts.roughness ?? 0.85);
  return m;
}
