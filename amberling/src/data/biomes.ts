import type { L } from './abilities.ts';

export interface BiomeDef {
  id: string;
  name: L;
  desc: L;
  unlock: string | null;
  // lighting & atmosphere
  fog: number;
  fogDensity: number;
  sky: number;
  ambient: number;
  ground: number;
  moon: number;
  moonIntensity: number;
  hemiGround: number;
  accentLight: number;
  // procedural ground palette
  stoneA: number;
  stoneB: number;
  moss: number;
  crack: number;      // emissive crack colour (lava / crystal glow / bioluminescence)
  crackGlow: number;
  puddles: number;    // 0..1 coverage
  // prop density weights
  props: Record<string, number>;
  // enemy weight multipliers by id
  enemyMul: Record<string, number>;
  particles: number;  // ambient floating motes colour
}

export const BIOMES: BiomeDef[] = [
  {
    id: 'mossgrave', unlock: null,
    name: { en: 'Mossgrave Ruins', tr: 'Yosunmezar Harabeleri' },
    desc: { en: 'Drowned temples where the old tree bled.', tr: 'Yaşlı ağacın kanadığı batık tapınaklar.' },
    fog: 0x0d1a22, fogDensity: 0.028, sky: 0x0a141c, ambient: 0x3a5a70, ground: 0x0f1418, moon: 0xa8c8ff, moonIntensity: 2.2,
    hemiGround: 0x1a2416, accentLight: 0x6affd8,
    stoneA: 0x3a4248, stoneB: 0x262c31, moss: 0x3c5a2a, crack: 0x40ffc8, crackGlow: 0.35, puddles: 0.35,
    props: { pillar: 1, ruinwall: 1, rock: 1.2, mushroom: 1.4, grass: 2.4, root: 1, crystal: 0.3, bones: 0.5, shrine: 0.15, puddle: 1, arch: 0.25, lantern: 0.4 },
    enemyMul: { weaver: 1.3, moth: 1.2 },
    particles: 0x9affd8,
  },
  {
    id: 'glasshollow', unlock: 'q_devourer_seen',
    name: { en: 'Glasshollow', tr: 'Camoyuk' },
    desc: { en: 'A cave of singing crystal. Everything reflects.', tr: 'Şarkı söyleyen kristal bir mağara. Her şey yansır.' },
    fog: 0x0e0c24, fogDensity: 0.026, sky: 0x0b0a1e, ambient: 0x4a4a90, ground: 0x10101c, moon: 0xc8b8ff, moonIntensity: 2.0,
    hemiGround: 0x141030, accentLight: 0xa07aff,
    stoneA: 0x2e3048, stoneB: 0x1c1d30, moss: 0x2a2a5a, crack: 0x8aa8ff, crackGlow: 0.5, puddles: 0.6,
    props: { pillar: 0.4, ruinwall: 0.3, rock: 1.2, mushroom: 0.6, grass: 0.6, root: 0.3, crystal: 2.6, bones: 0.7, shrine: 0.15, puddle: 1.6, arch: 0.2, lantern: 0.2 },
    enemyMul: { shell: 1.5, skitter: 1.3 },
    particles: 0xc8b8ff,
  },
  {
    id: 'caldera', unlock: 'q_win',
    name: { en: 'Ember Caldera', tr: 'Kor Kalderası' },
    desc: { en: 'Basalt and boiling sap. The air tastes of smoke.', tr: 'Bazalt ve kaynayan özsu. Hava duman tadında.' },
    fog: 0x1c0e0a, fogDensity: 0.03, sky: 0x140806, ambient: 0x704030, ground: 0x140c0a, moon: 0xffb890, moonIntensity: 1.8,
    hemiGround: 0x2a1008, accentLight: 0xff6a2a,
    stoneA: 0x2a2422, stoneB: 0x161210, moss: 0x3a2010, crack: 0xff5a10, crackGlow: 0.9, puddles: 0.1,
    props: { pillar: 0.6, ruinwall: 0.5, rock: 2.0, mushroom: 0.3, grass: 0.4, root: 0.8, crystal: 0.6, bones: 1.2, shrine: 0.2, puddle: 0.3, arch: 0.15, lantern: 0.6 },
    enemyMul: { popcap: 1.6, ram: 1.4, bloat: 1.2 },
    particles: 0xffa060,
  },
];
export const BIOME_BY_ID: Record<string, BiomeDef> = Object.fromEntries(BIOMES.map((b) => [b.id, b]));
