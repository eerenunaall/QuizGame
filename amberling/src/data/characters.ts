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
    name: { en: 'Alyu', tr: 'Alyu' }, desc: { en: 'A red blood cell who refused to just carry oxygen. Antibody shield, crystal sword, six sticky feet.', tr: 'Sadece oksijen taşımayı reddeden bir alyuvar. Antikor kalkanı, kristal kılıç, altı yapışkan ayak.' } },
  { id: 'molasses', startAbility: 'pulse', baseHp: 150, baseSpeed: 4.6, baseMass: 14, stats: { armor: 1, knockback: 0.25, moveSpeed: -0.05 }, splitCost: 0.45, defaultSkin: 'molasses', unlock: 'q_survive5',
    name: { en: 'Macro', tr: 'Makro' }, desc: { en: 'A macrophage — "big eater". Slow, heavy, swallows germs whole.', tr: 'Bir makrofaj — "büyük yiyici". Yavaş, ağır, mikropları bütün yutar.' } },
  { id: 'fizz', startAbility: 'static', baseHp: 80, baseSpeed: 6.1, baseMass: 8, stats: { cooldown: 0.1, moveSpeed: 0.1, crit: 0.05 }, splitCost: 0.55, defaultSkin: 'fizz', unlock: 'q_level20',
    name: { en: 'Neutro', tr: 'Nötro' }, desc: { en: 'A neutrophil, always first to the infection. Fast, fragile, electric.', tr: 'Bir nötrofil; enfeksiyona hep ilk o yetişir. Hızlı, kırılgan, elektrikli.' } },
  { id: 'clot', startAbility: 'volatile', baseHp: 110, baseSpeed: 5.0, baseMass: 11, stats: { fragments: 2, siphon: 0.05, growth: 0.15 }, splitCost: 0.35, defaultSkin: 'clot', unlock: 'q_gardener',
    name: { en: 'Platelet', tr: 'Trombo' }, desc: { en: 'A platelet — really a cell fragment. Splits cheaply, plugs every wound.', tr: 'Bir trombosit — aslında bir hücre parçası. Ucuza bölünür, her yarayı tıkar.' } },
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
  dimple?: number;  // red-blood-cell crown dimple (0..1)
  glyphs?: number;  // antibody marks on the skin (0..1, default 1)
}

export const SKINS: SkinDef[] = [
  { id: 'amber', body: 0xe0141e, core: 0xff6a5a, rim: 0xffc0b8, ior: 1.45, iridescence: 0.15, transmission: 0.55, roughness: 0.06, dimple: 1, unlock: null, name: { en: 'Erythro Red', tr: 'Alyuvar Kırmızısı' } },
  { id: 'molasses', body: 0xd8c8f0, core: 0x9a6aff, rim: 0xffffff, ior: 1.5, iridescence: 0.05, transmission: 0.85, roughness: 0.12, unlock: null, name: { en: 'Macrophage', tr: 'Makrofaj' } },
  { id: 'fizz', body: 0xc8f0ff, core: 0x6ab0ff, rim: 0xffffff, ior: 1.33, iridescence: 0.6, transmission: 1, roughness: 0.04, unlock: null, name: { en: 'Neutrophil', tr: 'Nötrofil' } },
  { id: 'clot', body: 0xf0d070, core: 0xffa040, rim: 0xfff0c0, ior: 1.42, iridescence: 0.1, transmission: 0.95, roughness: 0.1, unlock: null, creepy: true, name: { en: 'Platelet', tr: 'Trombosit' } },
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
