import type { L } from './abilities.ts';

export type Behavior =
  | 'chase' | 'flank' | 'tank' | 'charge' | 'ranged' | 'splitter' | 'shield'
  | 'exploder' | 'mold' | 'support' | 'leech' | 'stalker' | 'swarmling';

/** Pathogen class. Colour-coded for readability (virus = acid green, bacteria = violet, fungus = yellow,
 * parasite = orange) and used by medicine passives (crit chance against one class). */
export type PathogenKind = 'virus' | 'bacteria' | 'fungus' | 'parasite';
export const KINDS: PathogenKind[] = ['virus', 'bacteria', 'fungus', 'parasite'];
export const KIND_COLOR: Record<PathogenKind, number> = { virus: 0x9aff3a, bacteria: 0xb46aff, fungus: 0xffe23a, parasite: 0xff8a2a };
export const KIND_NAME: Record<PathogenKind, L> = {
  virus: { en: 'Virus', tr: 'Virüs' }, bacteria: { en: 'Bacterium', tr: 'Bakteri' },
  fungus: { en: 'Fungus', tr: 'Mantar' }, parasite: { en: 'Parasite', tr: 'Parazit' },
};

export interface EnemyDef {
  id: string;
  kind: PathogenKind;
  name: L;
  lore: L;
  behavior: Behavior;
  hp: number;
  speed: number;
  damage: number;
  radius: number;
  weight: number; // knockback resistance
  xp: number;
  biomass: number; // chance to drop a biomass chunk
  color: number;
  accent: number;
  shape: string; // procedural body recipe for the renderer
}

export const ENEMIES: EnemyDef[] = [
  { id: 'mite', kind: 'virus', behavior: 'chase', hp: 9, speed: 2.4, damage: 5, radius: 0.38, weight: 1, xp: 1, biomass: 0.04, color: 0x8ae83a, accent: 0xd8ff6a, shape: 'mite',
    name: { en: 'Rhinovirus', tr: 'Rinovirüs' }, lore: { en: 'The most common cause of the common cold. There are more than 100 types — that is why you can catch a cold again and again.', tr: 'Nezlenin (soğuk algınlığı) en sık sebebi. 100\'den fazla türü var — bu yüzden nezleye tekrar tekrar yakalanabilirsin.' } },
  { id: 'skitter', kind: 'bacteria', behavior: 'flank', hp: 7, speed: 4.1, damage: 4, radius: 0.34, weight: 0.6, xp: 1, biomass: 0.03, color: 0xa070ff, accent: 0xe0c8ff, shape: 'skitter',
    name: { en: 'E. coli', tr: 'E. coli' }, lore: { en: 'Most E. coli in your gut are harmless, even helpful — but a few kinds make you sick. Its flagellum spins like a propeller, up to ~100 turns a second.', tr: 'Bağırsağındaki E. coli\'lerin çoğu zararsızdır, hatta faydalıdır — ama bazı türleri hasta eder. Kamçısı pervane gibi döner, saniyede ~100 tura kadar.' } },
  { id: 'bloat', kind: 'fungus', behavior: 'tank', hp: 80, speed: 1.35, damage: 14, radius: 0.85, weight: 6, xp: 5, biomass: 0.45, color: 0xf0d840, accent: 0xfff4a0, shape: 'bloat',
    name: { en: 'Candida', tr: 'Candida' }, lore: { en: 'Candida is a yeast — a fungus, not a bacterium. It multiplies by budding little copies off its side.', tr: 'Candida bir mayadır — yani mantar, bakteri değil. Yanından küçük kopyalar tomurcuklandırarak çoğalır.' } },
  { id: 'ram', kind: 'bacteria', behavior: 'charge', hp: 34, speed: 1.9, damage: 13, radius: 0.6, weight: 3, xp: 3, biomass: 0.18, color: 0xc060e8, accent: 0xf0b0ff, shape: 'ram',
    name: { en: 'Borrelia', tr: 'Borrelia' }, lore: { en: 'A corkscrew-shaped bacterium spread by ticks (Lyme disease). It drills through tissue by twisting its whole body.', tr: 'Kenelerle bulaşan, tirbuşon şeklinde bir bakteri (Lyme hastalığı). Bütün gövdesini burarak dokuların içinde ilerler.' } },
  { id: 'spitter', kind: 'bacteria', behavior: 'ranged', hp: 18, speed: 1.9, damage: 7, radius: 0.45, weight: 1.2, xp: 2, biomass: 0.1, color: 0x8a50e0, accent: 0xd8a0ff, shape: 'spitter',
    name: { en: 'Tetanus Bacillus', tr: 'Tetanoz Basili' }, lore: { en: 'Lives in soil and can enter through deep wounds. Its toxin makes muscles cramp. The tetanus vaccine protects you.', tr: 'Toprakta yaşar, derin yaralardan girebilir. Salgıladığı toksin kasları kasar. Tetanoz aşısı seni korur.' } },
  { id: 'twin', kind: 'bacteria', behavior: 'splitter', hp: 26, speed: 2.1, damage: 8, radius: 0.55, weight: 1.6, xp: 2, biomass: 0.12, color: 0xb080ff, accent: 0xffffff, shape: 'twin',
    name: { en: 'Pneumococcus', tr: 'Pnömokok' }, lore: { en: 'Travels in pairs (a diplococcus). It can cause pneumonia — and there is a vaccine against it.', tr: 'İkili halde dolaşır (diplokok). Zatürreye yol açabilir — ve ona karşı bir aşı vardır.' } },
  { id: 'twinlet', kind: 'bacteria', behavior: 'swarmling', hp: 8, speed: 3.1, damage: 5, radius: 0.32, weight: 0.6, xp: 1, biomass: 0.02, color: 0xc8a0ff, accent: 0xffffff, shape: 'twinlet',
    name: { en: 'Coccus', tr: 'Kok' }, lore: { en: 'A single round bacterium. Bacteria multiply by splitting in two — some can do it every 20 minutes!', tr: 'Tek bir yuvarlak bakteri. Bakteriler ikiye bölünerek çoğalır — bazıları bunu her 20 dakikada bir yapabilir!' } },
  { id: 'shell', kind: 'bacteria', behavior: 'shield', hp: 46, speed: 1.6, damage: 11, radius: 0.62, weight: 4, xp: 3, biomass: 0.15, color: 0x9a78c8, accent: 0xe8d8ff, shape: 'shell',
    name: { en: 'Bacterial Spore', tr: 'Bakteri Sporu' }, lore: { en: 'When times get hard, some bacteria turn into a thick-shelled spore. Spores can even survive boiling water.', tr: 'Zor zamanlarda bazı bakteriler kalın kabuklu bir spora dönüşür. Sporlar kaynar suya bile dayanabilir.' } },
  { id: 'popcap', kind: 'virus', behavior: 'exploder', hp: 14, speed: 2.7, damage: 22, radius: 0.48, weight: 1, xp: 2, biomass: 0.05, color: 0xc8e85a, accent: 0x9aff3a, shape: 'popcap',
    name: { en: 'Infected Cell', tr: 'Enfekte Hücre' }, lore: { en: 'A body cell taken over by a virus and filled with virus copies. When it bursts, it releases hundreds of new viruses.', tr: 'Bir virüsün ele geçirip kopyalarıyla doldurduğu bir vücut hücresi. Patladığında yüzlerce yeni virüs saçar.' } },
  { id: 'weaver', kind: 'bacteria', behavior: 'mold', hp: 30, speed: 1.8, damage: 8, radius: 0.52, weight: 2, xp: 3, biomass: 0.12, color: 0x7a50d0, accent: 0xc8a8ff, shape: 'weaver',
    name: { en: 'Biofilm (Pseudomonas)', tr: 'Biyofilm (Pseudomonas)' }, lore: { en: 'Bacteria weave a sticky slime city and live together. The slime shield protects them from medicines.', tr: 'Bakteriler yapışkan bir sümük şehri örüp birlikte yaşar. Bu kalkan onları ilaçlara karşı korur.' } },
  { id: 'moth', kind: 'parasite', behavior: 'support', hp: 24, speed: 2.5, damage: 6, radius: 0.5, weight: 0.8, xp: 3, biomass: 0.08, color: 0xff9a3a, accent: 0xffe0b0, shape: 'moth',
    name: { en: 'Giardia', tr: 'Giardia' }, lore: { en: 'A pear-shaped parasite with eight flagella, spread by dirty water. It looks like it has a face!', tr: 'Kirli sularla bulaşan, sekiz kamçılı armut şeklinde bir parazit. Sanki bir yüzü var gibi görünür!' } },
  { id: 'leech', kind: 'parasite', behavior: 'leech', hp: 40, speed: 2.9, damage: 4, radius: 0.5, weight: 1.5, xp: 4, biomass: 0.5, color: 0xe8803a, accent: 0xff4a2a, shape: 'leech',
    name: { en: 'Hookworm', tr: 'Kancalı Kurt' }, lore: { en: 'A tiny worm that can enter through bare feet and hooks onto the gut wall to drink blood. Wearing shoes protects you.', tr: 'Çıplak ayaktan girebilen, bağırsak duvarına tutunup kan emen minik bir kurt. Ayakkabı giymek seni korur.' } },
  { id: 'stalker', kind: 'parasite', behavior: 'stalker', hp: 260, speed: 2.9, damage: 16, radius: 0.9, weight: 8, xp: 18, biomass: 1, color: 0xffa860, accent: 0xff3a1a, shape: 'stalker',
    name: { en: 'Entamoeba', tr: 'Entamoeba' }, lore: { en: 'An amoeba spread by dirty water. It crawls by pushing out "false feet" (pseudopods) — an elite hunter.', tr: 'Kirli sularla bulaşan bir amip. "Yalancı ayak" (psödopod) uzatarak sürünür — seçkin bir avcı.' } },
];

export const ENEMY_INDEX: Record<string, number> = Object.fromEntries(ENEMIES.map((e, i) => [e.id, i]));
export const ENEMY_BY_ID: Record<string, EnemyDef> = Object.fromEntries(ENEMIES.map((e) => [e.id, e]));

export interface BossDef {
  id: string;
  kind: PathogenKind;
  name: L;
  title: L;
  hp: number;
  radius: number;
  color: number;
  accent: number;
}

export const BOSSES: BossDef[] = [
  { id: 'gardener', kind: 'virus', hp: 2600, radius: 2.2, color: 0x5ad86a, accent: 0xff5ab0,
    name: { en: 'Influenza', tr: 'Grip Virüsü (İnfluenza)' }, title: { en: 'Changes its spikes every year — so the flu vaccine is updated every year.', tr: 'Dikenlerini her yıl değiştirir — bu yüzden grip aşısı her yıl yenilenir.' } },
  { id: 'devourer', kind: 'virus', hp: 5200, radius: 0.95, color: 0x9ae070, accent: 0xffffff,
    name: { en: 'Ebola', tr: 'Ebola' }, title: { en: 'A thread-shaped virus, first identified in 1976. Spread through body fluids, stopped by vaccines and careful hygiene.', tr: "İplik şeklinde bir virüs, ilk kez 1976'da tanımlandı. Vücut sıvılarıyla bulaşır; aşı ve dikkatli hijyenle durdurulur." } },
  { id: 'firstdrop', kind: 'virus', hp: 9800, radius: 2.6, color: 0xb8e040, accent: 0xfff0a0,
    name: { en: 'Variola (Smallpox)', tr: 'Çiçek Virüsü (Variola)' }, title: { en: 'The only human disease ever wiped out — thanks to vaccines, declared eradicated in 1980.', tr: "İnsanlıkta tamamen yok edilen tek hastalık — aşılar sayesinde 1980'de eradike edildi." } },
];
export const BOSS_BY_ID: Record<string, BossDef> = Object.fromEntries(BOSSES.map((b) => [b.id, b]));
