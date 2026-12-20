import * as THREE from 'three';
import { tileFbm } from '../core/math.ts';
import { Rng } from '../core/rng.ts';

/**
 * Procedural flagstone set: albedo, normal, roughness and an emissive crack mask, all seamlessly tileable.
 * Built once per biome on startup (≈ 40–80 ms at 512²).
 */
export interface GroundTextures { albedo: THREE.DataTexture; normal: THREE.DataTexture; rough: THREE.DataTexture; glow: THREE.DataTexture }

export function makeGroundTextures(size: number, seed: number, stoneA: THREE.Color, stoneB: THREE.Color): GroundTextures {
  const rng = new Rng(seed);
  const cells = 7; // voronoi cells per tile edge
  const fx = new Float32Array(cells * cells), fy = new Float32Array(cells * cells), shade = new Float32Array(cells * cells);
  for (let i = 0; i < cells * cells; i++) { fx[i] = rng.range(0.15, 0.85); fy[i] = rng.range(0.15, 0.85); shade[i] = rng.next(); }
  const height = new Float32Array(size * size);
  const albedo = new Uint8Array(size * size * 4);
  const rough = new Uint8Array(size * size * 4);
  const glow = new Uint8Array(size * size * 4);
  const tmp = new THREE.Color();
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x / size) * cells, v = (y / size) * cells;
      const cx = Math.floor(u), cy = Math.floor(v);
      let d1 = 9, d2 = 9, id = 0;
      for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
        const gx = cx + ox, gy = cy + oy;
        const wx = ((gx % cells) + cells) % cells, wy = ((gy % cells) + cells) % cells;
        const k = wy * cells + wx;
        const px = gx + fx[k], py = gy + fy[k];
        const d = Math.hypot(u - px, v - py);
        if (d < d1) { d2 = d1; d1 = d; id = k; } else if (d < d2) d2 = d;
      }
      const edge = d2 - d1;
      const grout = 1 - Math.min(1, edge / 0.07);
      const n = tileFbm((x / size) * 8, (y / size) * 8, 8, 4, seed);
      const nf = tileFbm((x / size) * 32, (y / size) * 32, 32, 3, seed + 5);
      const crackN = tileFbm((x / size) * 6, (y / size) * 6, 6, 4, seed + 9);
      const crack = Math.max(0, 1 - Math.abs(crackN - 0.5) * 38) * (1 - grout);
      const dome = Math.min(1, edge * 6); // stones are slightly domed
      const h = (1 - grout) * (0.55 + dome * 0.25 + n * 0.25 + nf * 0.08) - crack * 0.35;
      height[y * size + x] = h;
      const s = shade[id];
      tmp.copy(stoneB).lerp(stoneA, s * 0.7 + n * 0.5);
      tmp.multiplyScalar(0.75 + nf * 0.45);
      if (grout > 0) tmp.lerp(new THREE.Color(0.03, 0.035, 0.03), grout * 0.85);
      tmp.multiplyScalar(1 - crack * 0.6);
      const o = (y * size + x) * 4;
      albedo[o] = Math.min(255, tmp.r * 255); albedo[o + 1] = Math.min(255, tmp.g * 255); albedo[o + 2] = Math.min(255, tmp.b * 255); albedo[o + 3] = 255;
      const r = 0.72 + nf * 0.18 + grout * 0.1 - s * 0.12;
      rough[o] = 0; rough[o + 1] = Math.min(255, r * 255); rough[o + 2] = 0; rough[o + 3] = 255;
      const gl = Math.min(1, crack * 1.4 + grout * 0.25 * (shade[id] > 0.8 ? 1 : 0));
      glow[o] = glow[o + 1] = glow[o + 2] = gl * 255; glow[o + 3] = 255;
    }
  }
  // normal from height (Sobel, wrapping)
  const normal = new Uint8Array(size * size * 4);
  const at = (x: number, y: number) => height[(((y + size) % size) * size) + ((x + size) % size)];
  const strength = 2.2;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
    const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
    const l = Math.hypot(dx, dy, 1);
    const o = (y * size + x) * 4;
    normal[o] = ((-dx / l) * 0.5 + 0.5) * 255;
    normal[o + 1] = ((dy / l) * 0.5 + 0.5) * 255;
    normal[o + 2] = ((1 / l) * 0.5 + 0.5) * 255;
    normal[o + 3] = 255;
  }
  const mk = (data: Uint8Array, srgb: boolean) => {
    const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  };
  return { albedo: mk(albedo, true), normal: mk(normal, false), rough: mk(rough, false), glow: mk(glow, false) };
}

/**
 * Living tissue set (all biomes are organs now): soft pillow-shaped cells with wet seams instead of stones and grout,
 * a branching capillary network (the emissive mask, so vessels can pulse), mottled translucent colour and a low,
 * wet roughness. Seamlessly tileable.
 */
export function makeTissueTextures(size: number, seed: number, cellA: THREE.Color, cellB: THREE.Color, vein: THREE.Color): GroundTextures {
  const rng = new Rng(seed);
  const cells = 11;
  const fx = new Float32Array(cells * cells), fy = new Float32Array(cells * cells), shade = new Float32Array(cells * cells);
  for (let i = 0; i < cells * cells; i++) { fx[i] = rng.range(0.2, 0.8); fy[i] = rng.range(0.2, 0.8); shade[i] = rng.next(); }
  const height = new Float32Array(size * size);
  const albedo = new Uint8Array(size * size * 4), rough = new Uint8Array(size * size * 4), glow = new Uint8Array(size * size * 4);
  const tmp = new THREE.Color(), seamC = cellB.clone().multiplyScalar(0.55).lerp(vein, 0.15), veinC = vein.clone().multiplyScalar(0.55);
  const hi = cellA.clone().lerp(new THREE.Color(1, 0.9, 0.88), 0.18);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // domain-warped voronoi: cells are rounded and irregular, never a tiling pattern
      const wx = (tileFbm((x / size) * 4, (y / size) * 4, 4, 3, seed + 21) - 0.5) * 0.9;
      const wy = (tileFbm((x / size) * 4 + 7.3, (y / size) * 4, 4, 3, seed + 22) - 0.5) * 0.9;
      const u = (x / size) * cells + wx, v = (y / size) * cells + wy;
      const cx = Math.floor(u), cy = Math.floor(v);
      let d1 = 9, d2 = 9, id = 0;
      for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
        const gx = cx + ox, gy = cy + oy;
        const k = (((gy % cells) + cells) % cells) * cells + (((gx % cells) + cells) % cells);
        const d = Math.hypot(u - (gx + fx[k]), v - (gy + fy[k]));
        if (d < d1) { d2 = d1; d1 = d; id = k; } else if (d < d2) d2 = d;
      }
      const edge = d2 - d1;
      const pillow = smoothstepJS(0.0, 0.55, edge);                    // soft rounded dome per cell, no creases
      const n = tileFbm((x / size) * 8, (y / size) * 8, 8, 4, seed);
      const nf = tileFbm((x / size) * 32, (y / size) * 32, 32, 3, seed + 5);
      // capillaries: two scales of ridged noise lines, thinned and broken up so they branch
      const v1 = tileFbm((x / size) * 3, (y / size) * 3, 3, 5, seed + 9), v2 = tileFbm((x / size) * 7, (y / size) * 7, 7, 4, seed + 13);
      const vein1 = Math.max(0, 1 - Math.abs(v1 - 0.5) * 26) * smoothstepJS(0.35, 0.6, n);
      const vein2 = Math.max(0, 1 - Math.abs(v2 - 0.5) * 40) * smoothstepJS(0.45, 0.7, nf + n * 0.4) * 0.7;
      const vein = Math.min(1, vein1 + vein2);
      const h = pillow * 0.75 + n * 0.2 + nf * 0.05 + vein1 * 0.08;
      height[y * size + x] = h;
      tmp.copy(cellB).lerp(cellA, 0.35 + shade[id] * 0.35 + pillow * 0.3);
      tmp.lerp(hi, Math.pow(pillow, 3) * 0.35 * (0.5 + n));               // translucent bright centres
      tmp.multiplyScalar(0.82 + nf * 0.3);
      tmp.lerp(seamC, (1 - pillow) * 0.6);                                   // wet seams: deeper, not black
      tmp.lerp(veinC, vein * 0.75);
      const o = (y * size + x) * 4;
      albedo[o] = Math.min(255, tmp.r * 255); albedo[o + 1] = Math.min(255, tmp.g * 255); albedo[o + 2] = Math.min(255, tmp.b * 255); albedo[o + 3] = 255;
      const r = 0.55 + nf * 0.16 + pillow * 0.12 - vein * 0.06;               // wet everywhere, wettest in the seams
      rough[o] = 0; rough[o + 1] = Math.max(0, Math.min(255, r * 255)); rough[o + 2] = 0; rough[o + 3] = 255;
      const gl = Math.min(1, vein1 * 1.1 + vein2 * 0.5);
      glow[o] = glow[o + 1] = glow[o + 2] = gl * 255; glow[o + 3] = 255;
    }
  }
  const normal = new Uint8Array(size * size * 4);
  const at = (x: number, y: number) => height[(((y + size) % size) * size) + ((x + size) % size)];
  const strength = 0.4;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = (at(x + 1, y) - at(x - 1, y)) * strength, dy = (at(x, y + 1) - at(x, y - 1)) * strength;
    const l = Math.hypot(dx, dy, 1), o = (y * size + x) * 4;
    normal[o] = ((-dx / l) * 0.5 + 0.5) * 255; normal[o + 1] = ((dy / l) * 0.5 + 0.5) * 255; normal[o + 2] = ((1 / l) * 0.5 + 0.5) * 255; normal[o + 3] = 255;
  }
  const mk = (data: Uint8Array, srgb: boolean) => {
    const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true; t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  };
  return { albedo: mk(albedo, true), normal: mk(normal, false), rough: mk(rough, false), glow: mk(glow, false) };
}
const smoothstepJS = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Soft radial sprite used by particles, contact shadows and glows. */
export function makeRadialTexture(size = 64, falloff = 2.2): THREE.DataTexture {
  const d = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = (x + 0.5) / size * 2 - 1, dy = (y + 0.5) / size * 2 - 1;
    const r = Math.min(1, Math.hypot(dx, dy));
    const a = Math.pow(1 - r, falloff);
    const o = (y * size + x) * 4;
    d[o] = d[o + 1] = d[o + 2] = 255; d[o + 3] = a * 255;
  }
  const t = new THREE.DataTexture(d, size, size, THREE.RGBAFormat);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}
