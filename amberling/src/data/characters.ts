import type { L } from './abilities.ts';
import type { Stats } from './mutations.ts';

export interface CharacterDef {
  id: string;
  name: L;
  desc: L;
  startAbility: string;
  baseHp: number;
  baseSpeed: number;
  baseMass: number;
  stats: Partial<Stats>;
  splitCost: number; // fraction of excess mass consumed per split
  defaultSkin: string;
  unlock: string | null; // quest id
}

export const CHARACTERS: CharacterDef[] = [
  { id: 'pip', startAbility: 'spit', baseHp: 120, baseSpeed: 5.2, baseMass: 10, stats: {}, splitCost: 0.5, defaultSkin: 'amber', unlock: null,
    name: { en: 'Pip', tr: 'Pip' }, desc: { en: 'A curious drop of amber. Balanced, hungry, adorable.', tr: 'Meraklı bir kehribar damlası. Dengeli, aç, sevimli.' } },
  { id: 'molasses', startAbility: 'pulse', baseHp: 150, baseSpeed: 4.6, baseMass: 14, stats: { armor: 1, knockback: 0.25, moveSpeed: -0.05 }, splitCost: 0.45, defaultSkin: 'molasses', unlock: 'q_survive5',
    name: { en: 'Molasses', tr: 'Pekmez' }, desc: { en: 'Thick, slow and very hard to move. Heavy body slams.', tr: 'Koyu, yavaş ve yerinden oynatması çok zor. Ağır gövde darbeleri.' } },
  { id: 'fizz', startAbility: 'static', baseHp: 80, baseSpeed: 6.1, baseMass: 8, stats: { cooldown: 0.1, moveSpeed: 0.1, crit: 0.05 }, splitCost: 0.55, defaultSkin: 'fizz', unlock: 'q_level20',
    name: { en: 'Fizz', tr: 'Fıs' }, desc: { en: 'Carbonated and twitchy. Fast, fragile, electric.', tr: 'Gazlı ve seğirmeli. Hızlı, kırılgan, elektrikli.' } },
  { id: 'clot', startAbility: 'volatile', baseHp: 110, baseSpeed: 5.0, baseMass: 11, stats: { fragments: 2, siphon: 0.05, growth: 0.15 }, splitCost: 0.35, defaultSkin: 'clot', unlock: 'q_gardener',
    name: { en: 'Clot', tr: 'Pıhtı' }, desc: { en: 'Something went wrong in the tree. Splits cheaply, feeds on everything.', tr: 'Ağaçta bir şeyler ters gitti. Ucuza bölünür, her şeyden beslenir.' } },
];
export const CHARACTER_BY_ID: Record<string, CharacterDef> = Object.fromEntries(CHARACTERS.map((c) => [c.id, c]));

/** Material palette of the jelly body. All skins are procedural — colours + optical parameters. */
export interface SkinDef {
  id: string;
  name: L;
  body: number;     // attenuation / body tint
  core: number;     // inner glow
  rim: number;      // fresnel rim colour
  ior: number;
  iridescence: number;
  transmission: number;
  roughness: number;
  unlock: string | null;
  creepy?: boolean; // adds stitches / extra eyes
}

export const SKINS: SkinDef[] = [
  { id: 'amber', body: 0xff9a1f, core: 0xffd27a, rim: 0xffe9b0, ior: 1.45, iridescence: 0.15, transmission: 1, roughness: 0.08, unlock: null, name: { en: 'Amber', tr: 'Kehribar' } },
  { id: 'molasses', body: 0x8a3a10, core: 0xff8a3a, rim: 0xffb070, ior: 1.5, iridescence: 0.05, transmission: 0.85, roughness: 0.12, unlock: null, name: { en: 'Molasses', tr: 'Pekmez' } },
  { id: 'fizz', body: 0x3ad8ff, core: 0xd0fbff, rim: 0xffffff, ior: 1.33, iridescence: 0.6, transmission: 1, roughness: 0.04, unlock: null, name: { en: 'Soda', tr: 'Gazoz' } },
  { id: 'clot', body: 0xb0101e, core: 0xff5a4a, rim: 0xffa0a0, ior: 1.42, iridescence: 0.1, transmission: 0.95, roughness: 0.1, unlock: null, creepy: true, name: { en: 'Clot', tr: 'Pıhtı' } },
  { id: 'honeyglass', body: 0xffc43a, core: 0xfff2b0, rim: 0xffffff, ior: 1.52, iridescence: 0.45, transmission: 1, roughness: 0.02, unlock: 'q_kills1000', name: { en: 'Honey Glass', tr: 'Bal Camı' } },
  { id: 'glacier', body: 0x5ab0ff, core: 0xe0f4ff, rim: 0xe8ffff, ior: 1.31, iridescence: 0.35, transmission: 1, roughness: 0.06, unlock: 'q_freeze', name: { en: 'Glacier Resin', tr: 'Buzul Reçinesi' } },
  { id: 'voidtar', body: 0x2a1040, core: 0xb05aff, rim: 0xd8a0ff, ior: 1.6, iridescence: 0.9, transmission: 0.8, roughness: 0.05, unlock: 'q_devourer', name: { en: 'Void Tar', tr: 'Boşluk Katranı' } },
  { id: 'toxic', body: 0x6aff2a, core: 0xe8ffb0, rim: 0xf0ffc0, ior: 1.4, iridescence: 0.25, transmission: 1, roughness: 0.07, unlock: 'q_poison', name: { en: 'Toxic Lime', tr: 'Zehirli Limon' } },
  { id: 'rose', body: 0xff7ab0, core: 0xffe0f0, rim: 0xffffff, ior: 1.48, iridescence: 0.7, transmission: 1, roughness: 0.03, unlock: 'q_mass120', name: { en: 'Rose Quartz', tr: 'Pembe Kuvars' } },
  { id: 'gilded', body: 0xffb000, core: 0xffffff, rim: 0xfff6c0, ior: 2.0, iridescence: 1, transmission: 0.7, roughness: 0.01, unlock: 'q_win', name: { en: 'Gilded', tr: 'Yaldızlı' } },
  { id: 'mothgrave', body: 0xd8d0c0, core: 0xffe8d0, rim: 0xffffff, ior: 1.36, iridescence: 0.2, transmission: 0.75, roughness: 0.2, unlock: 'q_nohit', creepy: true, name: { en: 'Mothgrave', tr: 'Güve Mezarı' } },
  { id: 'ghost', body: 0xc8f0ff, core: 0xffffff, rim: 0xffffff, ior: 1.15, iridescence: 0.4, transmission: 1, roughness: 0.0, unlock: 'q_endless20', name: { en: 'Ghost Sap', tr: 'Hayalet Özsu' } },
];
export const SKIN_BY_ID: Record<string, SkinDef> = Object.fromEntries(SKINS.map((s) => [s.id, s]));

export interface AccessoryDef { id: string; name: L; unlock: string | null }
export const ACCESSORIES: AccessoryDef[] = [
  { id: 'none', unlock: null, name: { en: 'None', tr: 'Yok' } },
  { id: 'sprout', unlock: null, name: { en: 'Sprout', tr: 'Filiz' } },
  { id: 'acorn', unlock: 'q_kills5000', name: { en: 'Acorn Cap', tr: 'Meşe Şapkası' } },
  { id: 'antennae', unlock: 'q_synergy3', name: { en: 'Moth Antennae', tr: 'Güve Antenleri' } },
  { id: 'mushroom', unlock: 'q_biome3', name: { en: 'Mushroom Cap', tr: 'Mantar Şapka' } },
  { id: 'bonecrown', unlock: 'q_firstdrop', name: { en: 'Bone Crown', tr: 'Kemik Taç' } },
  { id: 'halo', unlock: 'q_evolve6', name: { en: 'Tiny Halo', tr: 'Minik Hale' } },
];
