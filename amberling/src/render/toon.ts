import * as THREE from 'three';

/**
 * Stylised light for the whole world. Patches three's physical direct-light term once, before any material
 * compiles, so every MeshStandard/MeshPhysical surface gets painted light bands instead of a smooth falloff:
 *   shadow side → soft core shadow band → lit band → small hot band facing the light.
 * The band edges are slightly soft (a brush edge, not pixel-hard) and the specular lobe is thresholded into a
 * crisp highlight shape. Shadow-map shadows multiply in unchanged, so cast shadows keep their soft PCF edge.
 */
let done = false;
export function installToonLighting() {
  if (done) return;
  done = true;
  const chunk = THREE.ShaderChunk.lights_physical_pars_fragment;
  // the line break between the two statements differs between the source and the bundled build
  const a = /float dotNL = saturate\( dot\( geometryNormal, directLight\.direction \) \);\s*vec3 irradiance = dotNL \* directLight\.color;/;
  if (!a.test(chunk)) { console.warn('toon: physical light chunk changed, toon ramp not installed'); return; }
  let c = chunk.replace(a, `float rawNL = dot( geometryNormal, directLight.direction );
	float dotNL = toonRamp( rawNL );
	vec3 irradiance = dotNL * directLight.color;`);
  // thresholded specular: same lobe, cut into a shape
  const b = 'reflectedLight.directSpecular += irradiance * specularBRDF * material.multiScatteringCompensation;';
  if (c.includes(b)) c = c.replace(b, 'reflectedLight.directSpecular += irradiance * toonSpec( specularBRDF ) * material.multiScatteringCompensation;');
  THREE.ShaderChunk.lights_physical_pars_fragment = `
float toonRamp( float x ) {
	// 0 | 0.42 | 0.78 | 1.0 — with brush-soft edges
	return 0.42 * smoothstep( -0.02, 0.1, x ) + 0.36 * smoothstep( 0.3, 0.42, x ) + 0.22 * smoothstep( 0.72, 0.82, x );
}
vec3 toonSpec( vec3 s ) {
	float m = max( s.r, max( s.g, s.b ) );
	return s / max( m, 1e-4 ) * ( smoothstep( 0.35, 0.55, m ) * 0.9 + m * 0.15 );
}
` + c;
}
