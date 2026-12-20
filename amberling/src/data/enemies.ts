import type { L } from './abilities.ts';

export type Behavior =
  | 'chase' | 'flank' | 'tank' | 'charge' | 'ranged' | 'splitter' | 'shield'
  | 'exploder' | 'mold' | 'support' | 'leech' | 'stalker' | 'swarmling';

export interface EnemyDef {
  id: string;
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
  { id: 'mite', behavior: 'chase', hp: 9, speed: 2.4, damage: 5, radius: 0.38, weight: 1, xp: 1, biomass: 0.04, color: 0x7ad84a, accent: 0xff4a6a, shape: 'mite',
    name: { en: 'Common Virus', tr: 'Sıradan Virüs' }, lore: { en: 'Viruses are ~100x smaller than a cell. They cannot live on their own: they hijack your cells to copy themselves.', tr: 'Virüsler bir hücreden ~100 kat küçüktür. Kendi başlarına yaşayamaz, çoğalmak için hücrelerini ele geçirirler.' } },
  { id: 'skitter', behavior: 'flank', hp: 7, speed: 4.1, damage: 4, radius: 0.34, weight: 0.6, xp: 1, biomass: 0.03, color: 0x5ab0d8, accent: 0xd0ff6a, shape: 'skitter',
    name: { en: 'Flagellum Bacillus', tr: 'Kamçılı Basil' }, lore: { en: 'Rod-shaped bacterium. Its flagellum spins like a tiny propeller — over 100 turns per second.', tr: 'Çubuk şeklinde bir bakteri. Kamçısı minik bir pervane gibi döner — saniyede 100 turdan fazla.' } },
  { id: 'bloat', behavior: 'tank', hp: 80, speed: 1.35, damage: 14, radius: 0.85, weight: 6, xp: 5, biomass: 0.45, color: 0xe8c890, accent: 0xffd06a, shape: 'bloat',
    name: { en: 'Budding Yeast', tr: 'Tomurcuk Maya' }, lore: { en: 'Candida is a fungus, not a bacterium. It multiplies by budding little copies off its side.', tr: 'Candida bir mantardır, bakteri değil. Yanından küçük kopyalar tomurcuklandırarak çoğalır.' } },
  { id: 'ram', behavior: 'charge', hp: 34, speed: 1.9, damage: 13, radius: 0.6, weight: 3, xp: 3, biomass: 0.18, color: 0xff7a3a, accent: 0xffd08a, shape: 'ram',
    name: { en: 'Spirochete', tr: 'Spiroket' }, lore: { en: 'Corkscrew-shaped bacterium. It drills forward by twisting its whole body.', tr: 'Tirbuşon şeklinde bir bakteri. Bütün gövdesini burarak ileri doğru delip geçer.' } },
  { id: 'spitter', behavior: 'ranged', hp: 18, speed: 1.9, damage: 7, radius: 0.45, weight: 1.2, xp: 2, biomass: 0.1, color: 0x9ad83a, accent: 0xf0ff6a, shape: 'spitter',
    name: { en: 'Toxin Bacterium', tr: 'Toksin Bakterisi' }, lore: { en: 'Some bacteria hurt you with poisons called toxins. Tetanus and diphtheria vaccines teach your body to neutralise them.', tr: 'Bazı bakteriler toksin denen zehirlerle zarar verir. Tetanoz ve difteri aşıları vücuduna bu zehirleri etkisiz kılmayı öğretir.' } },
  { id: 'twin', behavior: 'splitter', hp: 26, speed: 2.1, damage: 8, radius: 0.55, weight: 1.6, xp: 2, biomass: 0.12, color: 0x7a7aff, accent: 0xffffff, shape: 'twin',
    name: { en: 'Diplococcus', tr: 'Diplokok' }, lore: { en: 'Bacteria multiply by splitting in two. In perfect conditions some can double every 20 minutes.', tr: 'Bakteriler ikiye bölünerek çoğalır. Uygun koşullarda bazıları her 20 dakikada bir ikiye katlanır.' } },
  { id: 'twinlet', behavior: 'swarmling', hp: 8, speed: 3.1, damage: 5, radius: 0.32, weight: 0.6, xp: 1, biomass: 0.02, color: 0x9aa0ff, accent: 0xffffff, shape: 'twinlet',
    name: { en: 'Coccus', tr: 'Kok' }, lore: { en: 'A single round bacterium. "Coccus" comes from the Greek word kokkos, "berry/grain".', tr: 'Tek bir yuvarlak bakteri. "Kok" kelimesi Yunanca "tane" anlamındaki kokkos kelimesinden gelir.' } },
  { id: 'shell', behavior: 'shield', hp: 46, speed: 1.6, damage: 11, radius: 0.62, weight: 4, xp: 3, biomass: 0.15, color: 0xc8a070, accent: 0xffe0a0, shape: 'shell',
    name: { en: 'Endospore', tr: 'Endospor' }, lore: { en: 'Some bacteria hide in a tough shell called a spore and can survive for years. Hit the soft back!', tr: 'Bazı bakteriler spor denen sert bir kabuğa saklanır ve yıllarca dayanabilir. Yumuşak arkasından vur!' } },
  { id: 'popcap', behavior: 'exploder', hp: 14, speed: 2.7, damage: 22, radius: 0.48, weight: 1, xp: 2, biomass: 0.05, color: 0xf0a0b8, accent: 0xffe06a, shape: 'popcap',
    name: { en: 'Infected Cell', tr: 'Enfekte Hücre' }, lore: { en: 'When a virus fills a cell with copies, the cell bursts (lysis) and releases hundreds of new viruses.', tr: 'Virüs bir hücreyi kopyalarıyla doldurunca hücre patlar (liziz) ve yüzlerce yeni virüs salar.' } },
  { id: 'weaver', behavior: 'mold', hp: 30, speed: 1.8, damage: 8, radius: 0.52, weight: 2, xp: 3, biomass: 0.12, color: 0x5ac87a, accent: 0xa0ff9a, shape: 'weaver',
    name: { en: 'Biofilm Colony', tr: 'Biyofilm Kolonisi' }, lore: { en: 'Bacteria can build a slimy shared shelter called a biofilm. Dental plaque is a biofilm — brush your teeth!', tr: 'Bakteriler biyofilm denen yapışkan ortak bir sığınak örebilir. Diş plağı da bir biyofilmdir — dişlerini fırçala!' } },
  { id: 'moth', behavior: 'support', hp: 24, speed: 2.5, damage: 6, radius: 0.5, weight: 0.8, xp: 3, biomass: 0.08, color: 0xb08aff, accent: 0xffe0ff, shape: 'moth',
    name: { en: 'Giardia', tr: 'Giardia' }, lore: { en: 'A single-celled parasite whose underside looks like a smiling face. Spread by dirty water.', tr: 'Alt yüzü gülen bir yüze benzeyen tek hücreli bir parazit. Kirli suyla bulaşır.' } },
  { id: 'leech', behavior: 'leech', hp: 40, speed: 2.9, damage: 4, radius: 0.5, weight: 1.5, xp: 4, biomass: 0.5, color: 0xd8a090, accent: 0xff2a4a, shape: 'leech',
    name: { en: 'Hookworm', tr: 'Kancalı Kurt' }, lore: { en: 'A tiny worm that hooks onto the gut and drinks blood. Wearing shoes outdoors helps prevent it.', tr: 'Bağırsağa tutunup kan emen minik bir kurt. Dışarıda ayakkabı giymek korunmaya yardımcı olur.' } },
  { id: 'stalker', behavior: 'stalker', hp: 260, speed: 2.9, damage: 16, radius: 0.9, weight: 8, xp: 18, biomass: 1, color: 0x6ad8c0, accent: 0xff3a3a, shape: 'stalker',
    name: { en: 'Giant Amoeba', tr: 'Dev Amip' }, lore: { en: 'Amoebas crawl by pushing out "false feet" (pseudopods) — just like you do. An elite hunter.', tr: 'Amipler "yalancı ayak" (psödopod) uzatarak sürünür — tıpkı senin gibi. Seçkin bir avcı.' } },
];

export const ENEMY_INDEX: Record<string, number> = Object.fromEntries(ENEMIES.map((e, i) => [e.id, i]));
export const ENEMY_BY_ID: Record<string, EnemyDef> = Object.fromEntries(ENEMIES.map((e) => [e.id, e]));

export interface BossDef {
  id: string;
  name: L;
  title: L;
  hp: number;
  radius: number;
  color: number;
  accent: number;
}

export const BOSSES: BossDef[] = [
  { id: 'gardener', hp: 2600, radius: 2.2, color: 0x5ad86a, accent: 0xff5ab0,
    name: { en: 'Influenza', tr: 'Grip Virüsü (İnfluenza)' }, title: { en: 'Changes its spikes every year — so the flu vaccine is updated every year.', tr: 'Dikenlerini her yıl değiştirir — bu yüzden grip aşısı her yıl yenilenir.' } },
  { id: 'devourer', hp: 5200, radius: 0.95, color: 0x8ad8ff, accent: 0xffffff,
    name: { en: 'Ebola', tr: 'Ebola' }, title: { en: 'A thread-shaped virus, first identified in 1976. Spread through body fluids, stopped by vaccines and careful hygiene.', tr: "İplik şeklinde bir virüs, ilk kez 1976'da tanımlandı. Vücut sıvılarıyla bulaşır; aşı ve dikkatli hijyenle durdurulur." } },
  { id: 'firstdrop', hp: 9800, radius: 2.6, color: 0xb07ad8, accent: 0xfff0a0,
    name: { en: 'Variola (Smallpox)', tr: 'Çiçek Virüsü (Variola)' }, title: { en: 'The only human disease ever wiped out — thanks to vaccines, declared eradicated in 1980.', tr: "İnsanlıkta tamamen yok edilen tek hastalık — aşılar sayesinde 1980'de eradike edildi." } },
];
export const BOSS_BY_ID: Record<string, BossDef> = Object.fromEntries(BOSSES.map((b) => [b.id, b]));
