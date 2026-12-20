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
  cells?: number;     // drifting red blood cells (0..1 density) for the bloodstream biome
  puddleTint?: number; // body fluid in the puddles (plasma, gastric acid, filtrate)
}

export const BIOMES: BiomeDef[] = [
  {
    id: 'mossgrave', unlock: null,
    name: { en: 'Bloodstream', tr: 'Kan Damarı' },
    desc: { en: 'Your body has about 100,000 km of blood vessels — enough to circle the Earth more than twice.', tr: 'Vücudunda yaklaşık 100.000 km kan damarı var — Dünya\'nın etrafını iki kezden fazla dolaşacak kadar.' },
    fog: 0x1c0408, fogDensity: 0.032, sky: 0x120205, ambient: 0x6a3040, ground: 0x1a0406, moon: 0xffd8d0, moonIntensity: 2.4,
    hemiGround: 0x2a0608, accentLight: 0xff8a7a,
    stoneA: 0x4a1620, stoneB: 0x2a0a12, moss: 0x5a1426, crack: 0xff3a4a, crackGlow: 0.5, puddles: 0,
    props: { rock: 0.9, mushroom: 0, grass: 0.6, root: 1.1, puddle: 0, pillar: 0, ruinwall: 0, crystal: 0, bones: 0, shrine: 0, arch: 0, lantern: 0 },
    enemyMul: { weaver: 1.3, moth: 1.2 },
    particles: 0xffb0a0, cells: 1, puddleTint: 0x8a3a10,
  },
  {
    id: 'glasshollow', unlock: 'q_devourer_seen',
    name: { en: 'Lungs', tr: 'Akciğer' },
    desc: { en: 'About 480 million tiny air sacs (alveoli) swap oxygen into your blood.', tr: 'Yaklaşık 480 milyon minik hava kesesi (alveol) kanına oksijen verir.' },
    fog: 0x2a1420, fogDensity: 0.026, sky: 0x1a0a12, ambient: 0xb07890, ground: 0x1a0a10, moon: 0xfff0f0, moonIntensity: 2.2,
    hemiGround: 0x3a1420, accentLight: 0xffb0c0,
    stoneA: 0x8a4656, stoneB: 0x5a2434, moss: 0x9a5a6a, crack: 0xff7a8a, crackGlow: 0.4, puddles: 0, cells: 0.4,
    // alveolar sacs, cilia on the airway lining, capillaries, and Aspergillus (it really does infect lungs)
    props: { follicle: 1.8, mushroom: 0.7, grass: 0.5, root: 0.8, rock: 0.3, puddle: 0, pillar: 0, ruinwall: 0, crystal: 0, bones: 0, shrine: 0, arch: 0, lantern: 0 },
    enemyMul: { shell: 1.5, skitter: 1.3 },
    particles: 0xffe0e8,
  },
  {
    id: 'caldera', unlock: 'q_win',
    name: { en: 'Fever Front', tr: 'Ateş Cephesi' },
    desc: { en: 'Inflamed tissue. Fever slows germs down and speeds your defenders up.', tr: 'İltihaplı doku. Ateş mikropları yavaşlatır, savunucularını hızlandırır.' },
    fog: 0x1c0806, fogDensity: 0.03, sky: 0x140604, ambient: 0x8a4030, ground: 0x140806, moon: 0xffc8a0, moonIntensity: 2.0,
    hemiGround: 0x2a0c06, accentLight: 0xff7a3a,
    stoneA: 0x6a1a12, stoneB: 0x3a0c08, moss: 0x8a2a14, crack: 0xffa040, crackGlow: 0.9, puddles: 0.1,
    // swollen, inflamed tissue: lumps, pus-filled sacs, dilated capillaries
    props: { rock: 1.0, follicle: 0.8, root: 1.3, mushroom: 0.3, grass: 0.4, puddle: 0.3, pillar: 0, ruinwall: 0, crystal: 0, bones: 0, shrine: 0, arch: 0, lantern: 0 },
    enemyMul: { popcap: 1.6, ram: 1.4, bloat: 1.2 },
    particles: 0xffa060,
  },
  {
    id: 'stomach', unlock: 'q_kills1000',
    name: { en: 'Stomach', tr: 'Mide' },
    desc: { en: 'Stomach acid (pH 1–2) kills most germs. The lining protects itself with mucus and replaces its surface cells every few days.', tr: 'Mide asidi (pH 1–2) çoğu mikrobu öldürür. Mide duvarı kendini mukusla korur ve yüzey hücrelerini birkaç günde bir yeniler.' },
    fog: 0x1e0c06, fogDensity: 0.03, sky: 0x140804, ambient: 0x8a5030, ground: 0x1a0c06, moon: 0xffe0b0, moonIntensity: 2.3,
    hemiGround: 0x2a1404, accentLight: 0xc8ff4a,
    stoneA: 0x6a3024, stoneB: 0x3a160e, moss: 0x8a4a2a, crack: 0xe08a3a, crackGlow: 0.45, puddles: 0.7,
    props: { fold: 2.4, pit: 1.6, rock: 0.5, grass: 0.5, puddle: 0, mushroom: 0.5, root: 0.2, pillar: 0, ruinwall: 0, crystal: 0, bones: 0, shrine: 0, arch: 0, lantern: 0 },
    enemyMul: { spitter: 1.4, bloat: 1.3 },
    particles: 0xe8ff9a, puddleTint: 0x9ac81a,
  },
  {
    id: 'spleen', unlock: 'q_gardener',
    name: { en: 'Spleen', tr: 'Dalak' },
    desc: { en: 'The spleen filters your blood: its red pulp removes worn-out red cells (they live about 120 days), its white pulp trains immune cells.', tr: 'Dalak kanını süzer: kırmızı pulpası ömrünü dolduran alyuvarları ayıklar (yaklaşık 120 gün yaşarlar), beyaz pulpası bağışıklık hücrelerini eğitir.' },
    fog: 0x1a0612, fogDensity: 0.03, sky: 0x10030a, ambient: 0x6a3a6a, ground: 0x18040e, moon: 0xe8c8ff, moonIntensity: 2.3,
    hemiGround: 0x2a0a20, accentLight: 0xc8a0ff,
    stoneA: 0x5a1630, stoneB: 0x30081a, moss: 0x6a1a3a, crack: 0xff4a8a, crackGlow: 0.4, puddles: 0.3,
    props: { follicle: 2.0, root: 1.2, rock: 0.7, grass: 1.0, puddle: 0.5, mushroom: 0, pillar: 0, ruinwall: 0, crystal: 0, bones: 0, shrine: 0, arch: 0, lantern: 0 },
    enemyMul: { twin: 1.3, popcap: 1.3 },
    particles: 0xe0c0ff, cells: 0.7,
  },
  {
    id: 'kidney', unlock: 'q_level20',
    name: { en: 'Kidney', tr: 'Böbrek' },
    desc: { en: 'Your kidneys filter about 180 litres of plasma a day through tiny capillary knots called glomeruli; only 1–2 litres become urine.', tr: 'Böbreklerin glomerül denen minik kılcal yumaklarla günde yaklaşık 180 litre plazma süzer; bunun yalnızca 1–2 litresi idrar olur.' },
    fog: 0x160a0a, fogDensity: 0.03, sky: 0x0e0606, ambient: 0x6a4a40, ground: 0x160a08, moon: 0xfff0d0, moonIntensity: 2.4,
    hemiGround: 0x24100a, accentLight: 0xffe07a,
    stoneA: 0x5a2a22, stoneB: 0x341410, moss: 0x6a3020, crack: 0xffd04a, crackGlow: 0.45, puddles: 0.5,
    props: { glomerulus: 1.8, root: 1.6, crystal: 0.9, rock: 0.5, grass: 0.5, puddle: 0.8, mushroom: 0, pillar: 0, ruinwall: 0, bones: 0, shrine: 0, arch: 0, lantern: 0 },
    enemyMul: { shell: 1.3, ram: 1.3 },
    particles: 0xffe8a0, cells: 0.3, puddleTint: 0xd8a830,
  },
];
export const BIOME_BY_ID: Record<string, BiomeDef> = Object.fromEntries(BIOMES.map((b) => [b.id, b]));
