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
  { id: 'mite', behavior: 'chase', hp: 9, speed: 2.4, damage: 6, radius: 0.38, weight: 1, xp: 1, biomass: 0.04, color: 0x6a8a9a, accent: 0xff4a6a, shape: 'mite',
    name: { en: 'Button Mite', tr: 'Düğme Akar' }, lore: { en: 'Sews its own eyes on. Never the same twice.', tr: 'Gözlerini kendisi diker. Hiçbiri aynı değil.' } },
  { id: 'skitter', behavior: 'flank', hp: 7, speed: 4.3, damage: 5, radius: 0.34, weight: 0.6, xp: 1, biomass: 0.03, color: 0x3a4a5e, accent: 0xa0ff6a, shape: 'skitter',
    name: { en: 'Skitterling', tr: 'Tıkırtı' }, lore: { en: 'All legs, no manners.', tr: 'Hep bacak, hiç terbiye.' } },
  { id: 'bloat', behavior: 'tank', hp: 80, speed: 1.35, damage: 14, radius: 0.85, weight: 6, xp: 5, biomass: 0.45, color: 0x8a7a9a, accent: 0xffd06a, shape: 'bloat',
    name: { en: 'Grub Bloat', tr: 'Şişko Kurtçuk' }, lore: { en: 'Full of something. Do not ask what.', tr: 'İçi bir şeyle dolu. Ne olduğunu sorma.' } },
  { id: 'ram', behavior: 'charge', hp: 34, speed: 1.9, damage: 16, radius: 0.6, weight: 3, xp: 3, biomass: 0.18, color: 0x5e4a3a, accent: 0xff8a3a, shape: 'ram',
    name: { en: 'Ram Beetle', tr: 'Koç Böceği' }, lore: { en: 'Stares. Stomps. Charges.', tr: 'Bakar. Tepinir. Hücum eder.' } },
  { id: 'spitter', behavior: 'ranged', hp: 20, speed: 1.9, damage: 9, radius: 0.45, weight: 1.2, xp: 2, biomass: 0.1, color: 0x4a6a4a, accent: 0xd0ff3a, shape: 'spitter',
    name: { en: 'Gob Toad', tr: 'Balgam Kurbağa' }, lore: { en: 'Returns the favour.', tr: 'İyiliğe iyilikle karşılık verir.' } },
  { id: 'twin', behavior: 'splitter', hp: 26, speed: 2.1, damage: 8, radius: 0.55, weight: 1.6, xp: 2, biomass: 0.12, color: 0x9a5a7a, accent: 0xffffff, shape: 'twin',
    name: { en: 'Twinling', tr: 'İkizcik' }, lore: { en: 'Two of them were always in there.', tr: 'İçinde hep iki tane vardı.' } },
  { id: 'twinlet', behavior: 'swarmling', hp: 8, speed: 3.1, damage: 5, radius: 0.32, weight: 0.6, xp: 1, biomass: 0.02, color: 0xb06a8a, accent: 0xffffff, shape: 'twinlet',
    name: { en: 'Twinlet', tr: 'İkizceğiz' }, lore: { en: 'Half of a bad idea.', tr: 'Kötü bir fikrin yarısı.' } },
  { id: 'shell', behavior: 'shield', hp: 46, speed: 1.6, damage: 11, radius: 0.62, weight: 4, xp: 3, biomass: 0.15, color: 0x5a6a7a, accent: 0x9ad8ff, shape: 'shell',
    name: { en: 'Shellback', tr: 'Kabuksırt' }, lore: { en: 'Hit it from behind. It hates that.', tr: 'Arkadan vur. Bundan nefret eder.' } },
  { id: 'popcap', behavior: 'exploder', hp: 14, speed: 2.7, damage: 22, radius: 0.48, weight: 1, xp: 2, biomass: 0.05, color: 0xa04a3a, accent: 0xffe06a, shape: 'popcap',
    name: { en: 'Popcap', tr: 'Patlar Mantar' }, lore: { en: 'Giggles right before.', tr: 'Hemen öncesinde kıkırdar.' } },
  { id: 'weaver', behavior: 'mold', hp: 30, speed: 1.8, damage: 8, radius: 0.52, weight: 2, xp: 3, biomass: 0.12, color: 0x5a7a5a, accent: 0xa0ff9a, shape: 'weaver',
    name: { en: 'Mold Weaver', tr: 'Küf Örücü' }, lore: { en: 'Leaves a carpet nobody asked for.', tr: 'Kimsenin istemediği bir halı bırakır.' } },
  { id: 'moth', behavior: 'support', hp: 24, speed: 2.5, damage: 6, radius: 0.5, weight: 0.8, xp: 3, biomass: 0.08, color: 0x8a8ab0, accent: 0xffe0ff, shape: 'moth',
    name: { en: 'Hymn Moth', tr: 'İlahi Güvesi' }, lore: { en: 'Sings the others brave.', tr: 'Diğerlerine cesaret şarkısı söyler.' } },
  { id: 'leech', behavior: 'leech', hp: 40, speed: 2.9, damage: 4, radius: 0.5, weight: 1.5, xp: 4, biomass: 0.5, color: 0x3a2a3a, accent: 0xff2a4a, shape: 'leech',
    name: { en: 'Sap Leech', tr: 'Özsu Sülüğü' }, lore: { en: 'Drinks your mass. Grows fat on it.', tr: 'Kütleni içer. Onunla şişmanlar.' } },
  { id: 'stalker', behavior: 'stalker', hp: 260, speed: 2.9, damage: 20, radius: 0.9, weight: 8, xp: 18, biomass: 1, color: 0x2a2a3a, accent: 0xff3a3a, shape: 'stalker',
    name: { en: 'Hollow Stalker', tr: 'Oyuk Takipçi' }, lore: { en: 'An elite hunter. Carries treasure in its gut.', tr: 'Seçkin bir avcı. Midesinde hazine taşır.' } },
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
  { id: 'gardener', hp: 2600, radius: 2.2, color: 0x4a3a2a, accent: 0xb0ff6a,
    name: { en: 'The Hollow Gardener', tr: 'Oyuk Bahçıvan' }, title: { en: 'It plants what it catches.', tr: 'Yakaladığını eker.' } },
  { id: 'devourer', hp: 5200, radius: 0.95, color: 0x7ad8ff, accent: 0xffffff,
    name: { en: 'The Glass Devourer', tr: 'Cam Yiyici' }, title: { en: 'Every piece of it is hungry.', tr: 'Her parçası aç.' } },
  { id: 'firstdrop', hp: 9800, radius: 2.6, color: 0xff7a20, accent: 0xfff0a0,
    name: { en: 'The First Drop', tr: 'İlk Damla' }, title: { en: 'Where every amberling came from.', tr: 'Bütün kehribarcıkların geldiği yer.' } },
];
export const BOSS_BY_ID: Record<string, BossDef> = Object.fromEntries(BOSSES.map((b) => [b.id, b]));
