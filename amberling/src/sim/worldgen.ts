/**
 * Deterministic chunked world layout. Shared by simulation (colliders) and renderer (props), so what you see is
 * exactly what you bump into. Pure data — no rendering imports.
 */
import { hash3, Rng } from '../core/rng.ts';
import { fbm } from '../core/math.ts';
import type { BiomeDef } from '../data/biomes.ts';

export const CHUNK = 18;

export interface Prop {
  type: string;
  x: number;
  y: number;
  rot: number;
  scale: number;
  variant: number; // 0..1 seed for per-instance procedural variation
  collider: number; // 0 = walk-through
  tint: number; // -1..1 hue/value jitter
}

export interface Chunk {
  cx: number;
  cy: number;
  props: Prop[];
  colliders: Prop[];
}

const COLLIDE: Record<string, number> = { pillar: 0.75, ruinwall: 0, rock: 0.8, shrine: 1.1, arch: 0, crystal: 0.6, lantern: 0.3, follicle: 0.95, glomerulus: 1.0 };

/**
 * Composition rules: props come in themed clusters ("vignettes") rather than uniform scatter, so the world reads
 * as intentionally dressed — a ruined colonnade, a mushroom ring around a puddle, a crystal outcrop with bones.
 */
export function generateChunk(cx: number, cy: number, seed: number, biome: BiomeDef): Chunk {
  const rng = new Rng(hash3(cx, cy, seed));
  const props: Prop[] = [];
  const ox = cx * CHUNK, oy = cy * CHUNK;
  const w = biome.props;
  const add = (type: string, x: number, y: number, scale: number, rot = rng.angle()) => {
    // keep the spawn clearing open
    if (Math.hypot(x, y) < 3.2 && type !== 'grass' && type !== 'puddle') return;
    props.push({ type, x, y, rot, scale, variant: rng.next(), collider: (COLLIDE[type] ?? 0) * scale, tint: rng.range(-1, 1) });
  };

  const density = 0.55 + fbm(cx * 0.37, cy * 0.37, 2, seed) * 0.9;
  const vignettes = Math.floor(rng.range(2.2, 4.6) * density);
  for (let v = 0; v < vignettes; v++) {
    const vx = ox + rng.range(2, CHUNK - 2), vy = oy + rng.range(2, CHUNK - 2);
    const theme = rng.weighted(['colonnade', 'grove', 'outcrop', 'shrine', 'boneyard', 'pond', 'rugae', 'follicles', 'nephron'], (t) => {
      switch (t) {
        case 'rugae': return (w.fold ?? 0) + (w.pit ?? 0) * 0.3;
        case 'follicles': return (w.follicle ?? 0);
        case 'nephron': return (w.glomerulus ?? 0);
        case 'colonnade': return (w.pillar ?? 0) + (w.ruinwall ?? 0) * 0.5;
        case 'grove': return (w.mushroom ?? 0) + (w.root ?? 0) * 0.5;
        case 'outcrop': return (w.rock ?? 0) + (w.crystal ?? 0);
        case 'shrine': return (w.shrine ?? 0) * 3;
        case 'boneyard': return (w.bones ?? 0) * 0.8;
        default: return (w.puddle ?? 0) * 0.8;
      }
    })!;
    switch (theme) {
      case 'rugae': { // stomach: parallel mucosal folds with gastric pits in the valleys between them
        const ang = rng.angle(), n = rng.int(3, 6), gap = rng.range(1.3, 1.8);
        for (let k = 0; k < n; k++) {
          const off = (k - (n - 1) / 2) * gap;
          add('fold', vx + Math.cos(ang + 1.57) * off, vy + Math.sin(ang + 1.57) * off, rng.range(0.8, 1.3), ang + rng.range(-0.15, 0.15));
          if (k < n - 1) for (let j = 0; j < rng.int(1, 3); j++) {
            const along = rng.range(-1.6, 1.6), o2 = off + gap * 0.5;
            add('pit', vx + Math.cos(ang + 1.57) * o2 + Math.cos(ang) * along, vy + Math.sin(ang + 1.57) * o2 + Math.sin(ang) * along, rng.range(0.6, 1.1));
          }
        }
        break;
      }
      case 'follicles': { // spleen: white-pulp follicles around a central arteriole, threaded by red-pulp sinusoids
        add('follicle', vx, vy, rng.range(1.0, 1.4));
        for (let k = 0; k < rng.int(2, 5); k++) { const a = rng.angle(), d = rng.range(2.2, 3.4); add('follicle', vx + Math.cos(a) * d, vy + Math.sin(a) * d, rng.range(0.45, 0.8)); }
        for (let k = 0; k < rng.int(1, 3); k++) add('root', vx + rng.range(-2.5, 2.5), vy + rng.range(-2.5, 2.5), rng.range(0.8, 1.5));
        for (let k = 0; k < 6; k++) add('grass', vx + rng.range(-3.5, 3.5), vy + rng.range(-3.5, 3.5), rng.range(0.6, 1.2));
        break;
      }
      case 'nephron': { // kidney: a glomerulus with its tubules, sometimes a crystal (kidney stone) nearby
        add('glomerulus', vx, vy, rng.range(0.9, 1.25));
        for (let k = 0; k < rng.int(2, 4); k++) { const a = rng.angle(); add('root', vx + Math.cos(a) * 2.2, vy + Math.sin(a) * 2.2, rng.range(1.0, 1.6), a); }
        if (rng.chance(w.crystal ?? 0)) add('crystal', vx + rng.range(-3, 3), vy + rng.range(-3, 3), rng.range(0.4, 0.8));
        break;
      }
      case 'colonnade': {
        const ang = rng.angle(), n = rng.int(2, 5), gap = rng.range(2.6, 3.6);
        for (let k = 0; k < n; k++) {
          const px = vx + Math.cos(ang) * gap * k, py = vy + Math.sin(ang) * gap * k;
          if (rng.chance(0.8)) add('pillar', px, py, rng.range(0.8, 1.25));
          else add('rock', px, py, rng.range(0.6, 1));
        }
        if (rng.chance(0.6)) add('ruinwall', vx + Math.cos(ang + 1.57) * 2.4, vy + Math.sin(ang + 1.57) * 2.4, rng.range(0.9, 1.4), ang);
        if (rng.chance(w.arch ?? 0)) add('arch', vx + Math.cos(ang) * gap * n * 0.5, vy + Math.sin(ang) * gap * n * 0.5, rng.range(1, 1.3), ang + Math.PI / 2);
        for (let k = 0; k < 6; k++) add('grass', vx + rng.range(-3, 3), vy + rng.range(-3, 3), rng.range(0.6, 1.2));
        break;
      }
      case 'grove': {
        const hasMush = (w.mushroom ?? 0) > 0;
        const n = hasMush ? rng.int(4, 9) : rng.int(1, 3);
        for (let k = 0; k < n; k++) {
          const a = rng.angle(), d = rng.range(0.4, 2.6);
          add(hasMush ? 'mushroom' : 'root', vx + Math.cos(a) * d, vy + Math.sin(a) * d, rng.range(0.5, 1.5));
        }
        for (let k = 0; k < rng.int(1, 3); k++) add('root', vx + rng.range(-2, 2), vy + rng.range(-2, 2), rng.range(0.8, 1.6));
        for (let k = 0; k < Math.round(8 * Math.min(1, (w.grass ?? 1) / 1.5)); k++) add('grass', vx + rng.range(-3.5, 3.5), vy + rng.range(-3.5, 3.5), rng.range(0.6, 1.3));
        if (rng.chance(w.lantern ?? 0)) add('lantern', vx + rng.range(-1, 1), vy + rng.range(-1, 1), 1);
        break;
      }
      case 'outcrop': {
        const n = rng.int(2, 5);
        for (let k = 0; k < n; k++) add(rng.chance((w.crystal ?? 0) / ((w.crystal ?? 0) + (w.rock ?? 1))) ? 'crystal' : 'rock',
          vx + rng.range(-2.2, 2.2), vy + rng.range(-2.2, 2.2), rng.range(0.5, 1.4));
        if (rng.chance(0.5) && (w.bones ?? 0) > 0) add('bones', vx + rng.range(-2, 2), vy + rng.range(-2, 2), rng.range(0.7, 1.1));
        break;
      }
      case 'shrine': {
        add('shrine', vx, vy, rng.range(0.95, 1.15), rng.angle());
        for (let k = 0; k < 4; k++) {
          const a = k * Math.PI / 2 + rng.range(-0.2, 0.2);
          add(rng.chance(0.5) ? 'lantern' : 'mushroom', vx + Math.cos(a) * 2.6, vy + Math.sin(a) * 2.6, rng.range(0.7, 1));
        }
        break;
      }
      case 'boneyard': {
        for (let k = 0; k < rng.int(3, 6); k++) add('bones', vx + rng.range(-2.5, 2.5), vy + rng.range(-2.5, 2.5), rng.range(0.6, 1.3));
        if (rng.chance(0.4)) add('rock', vx, vy, rng.range(0.6, 1));
        break;
      }
      default: {
        if ((w.puddle ?? 0) > 0) add('puddle', vx, vy, rng.range(1.2, 2.6));
        for (let k = 0; k < rng.int(3, 7); k++) {
          const a = rng.angle(), d = rng.range(1.6, 3.2);
          add(rng.chance(0.5) || !(w.mushroom ?? 0) ? 'grass' : 'mushroom', vx + Math.cos(a) * d, vy + Math.sin(a) * d, rng.range(0.5, 1));
        }
      }
    }
  }
  // sparse ambient scatter
  const scatter = Math.floor(26 * density);
  for (let k = 0; k < scatter; k++) {
    // grass tufts gather in noisy patches instead of uniform noise
    const gx = ox + rng.range(0, CHUNK), gy = oy + rng.range(0, CHUNK);
    if (fbm(gx * 0.15, gy * 0.15, 2, seed + 3) > 0.4) add('grass', gx, gy, rng.range(0.9, 1.8));
  }
  for (let k = 0; k < Math.floor(4 * density); k++) add('rock', ox + rng.range(0, CHUNK), oy + rng.range(0, CHUNK), rng.range(0.18, 0.42));
  if (rng.chance((w.mushroom ?? 0) * 0.5)) add('mushroom', ox + rng.range(0, CHUNK), oy + rng.range(0, CHUNK), rng.range(0.4, 0.8));
  if (rng.chance((w.puddle ?? 0) * 0.4)) add('puddle', ox + rng.range(0, CHUNK), oy + rng.range(0, CHUNK), rng.range(0.8, 1.6));
  if (rng.chance(0.5)) add('rock', ox + rng.range(0, CHUNK), oy + rng.range(0, CHUNK), rng.range(0.25, 0.5));

  return { cx, cy, props, colliders: props.filter((p) => p.collider > 0) };
}

export class WorldLayout {
  private chunks = new Map<number, Chunk>();
  readonly seed: number;
  readonly biome: BiomeDef;
  constructor(seed: number, biome: BiomeDef) { this.seed = seed; this.biome = biome; }

  private key(cx: number, cy: number) { return (cx + 32768) * 65536 + (cy + 32768); }

  chunk(cx: number, cy: number): Chunk {
    const k = this.key(cx, cy);
    let c = this.chunks.get(k);
    if (!c) {
      c = generateChunk(cx, cy, this.seed, this.biome);
      this.chunks.set(k, c);
      if (this.chunks.size > 400) {
        // evict oldest entries (Map preserves insertion order)
        let n = 100;
        for (const key of this.chunks.keys()) { if (n-- <= 0) break; this.chunks.delete(key); }
      }
    }
    return c;
  }

  /** Push a circle out of solid props. Returns true if it collided. */
  resolve(pos: { x: number; y: number }, r: number): boolean {
    const cx = Math.floor(pos.x / CHUNK), cy = Math.floor(pos.y / CHUNK);
    let hit = false;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const ch = this.chunk(cx + dx, cy + dy);
      for (const p of ch.colliders) {
        const ddx = pos.x - p.x, ddy = pos.y - p.y;
        const min = r + p.collider;
        const d2 = ddx * ddx + ddy * ddy;
        if (d2 < min * min) {
          const d = Math.sqrt(d2) || 0.0001;
          pos.x = p.x + (ddx / d) * min;
          pos.y = p.y + (ddy / d) * min;
          hit = true;
        }
      }
    }
    return hit;
  }

  /** Cheap single-chunk variant for crowds (enemies only check their own chunk). */
  resolveFast(x: number, y: number, r: number, out: Float32Array): boolean {
    const ch = this.chunk(Math.floor(x / CHUNK), Math.floor(y / CHUNK));
    let hit = false;
    for (const p of ch.colliders) {
      const ddx = x - p.x, ddy = y - p.y;
      const min = r + p.collider;
      const d2 = ddx * ddx + ddy * ddy;
      if (d2 < min * min) {
        const d = Math.sqrt(d2) || 0.0001;
        x = p.x + (ddx / d) * min;
        y = p.y + (ddy / d) * min;
        hit = true;
      }
    }
    out[0] = x; out[1] = y;
    return hit;
  }

  blocked(x: number, y: number, r: number): boolean {
    const ch = this.chunk(Math.floor(x / CHUNK), Math.floor(y / CHUNK));
    for (const p of ch.colliders) if (Math.hypot(x - p.x, y - p.y) < r + p.collider) return true;
    return false;
  }
}
