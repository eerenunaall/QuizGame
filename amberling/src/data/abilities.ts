/**
 * Data-driven ability definitions. Every number that shapes an ability lives here.
 * Levels are cumulative deltas applied on top of `base`. Levels 7–8 are "Attuned" tiers that only exist once the
 * matching mastery quest is completed (see quests.ts) — this is the quest-driven item stat expansion.
 */
export interface L { en: string; tr: string }

export type AbilityKind =
  | 'projectile' | 'lash' | 'orbit' | 'beam' | 'trail' | 'homing'
  | 'spines' | 'chain' | 'well' | 'summon' | 'pulse' | 'volatile';

export interface AbilityStats {
  damage: number;
  cooldown: number;
  amount: number;
  area: number;
  speed: number;
  pierce: number;
  duration: number;
  knockback: number;
  bounce: number;
  tick: number;
  range: number;
}

export type AbilityDelta = Partial<AbilityStats>;

export interface AbilityDef {
  id: string;
  kind: AbilityKind;
  name: L;
  desc: L;
  color: number; // hex, used by VFX + icons
  icon: string; // procedural icon recipe id
  base: AbilityStats;
  levels: AbilityDelta[]; // levels[0] = level 2 delta … ; attuned tiers are the final two entries
  evolvesWith?: string; // passive id required at any level
  evolvesInto?: string;
  evolved?: boolean;
  unlockedByDefault: boolean;
  flags?: string[];
}

const S = (o: Partial<AbilityStats>): AbilityStats => ({
  damage: 10, cooldown: 1, amount: 1, area: 1, speed: 10, pierce: 0, duration: 1,
  knockback: 0.6, bounce: 0, tick: 0.5, range: 9, ...o,
});

export const ABILITIES: AbilityDef[] = [
  {
    id: 'spit', kind: 'projectile', color: 0xffa62b, icon: 'drop', unlockedByDefault: true,
    name: { en: 'Antibody Shot', tr: 'Antikor Atışı' },
    desc: { en: 'Fires Y-shaped antibodies that tag and hit the nearest microbe.', tr: 'En yakın mikrobu işaretleyip vuran Y şeklinde antikorlar fırlatır.' },
    base: S({ damage: 11, cooldown: 0.95, amount: 1, speed: 15, duration: 1.1, range: 10 }),
    levels: [{ amount: 1 }, { damage: 5 }, { amount: 1 }, { pierce: 1 }, { damage: 5, cooldown: -0.12 }, { amount: 1, damage: 4 }, { damage: 8, pierce: 1 }],
    evolvesWith: 'velocity', evolvesInto: 'barrage',
  },
  {
    id: 'lash', kind: 'lash', color: 0xff7aa8, icon: 'lash', unlockedByDefault: true,
    name: { en: 'Crystal Sword', tr: 'Kristal Kılıç' },
    desc: { en: 'Slashes everything in front. Inspired by perforin, the protein killer cells use to punch holes in infected cells.', tr: 'Önündeki her şeyi keser. Öldürücü hücrelerin enfekte hücreleri delmek için kullandığı perforin proteininden esinlenir.' },
    base: S({ damage: 15, cooldown: 1.25, amount: 1, area: 1, knockback: 1.2, range: 3.4 }),
    levels: [{ amount: 1 }, { damage: 6 }, { area: 0.15, damage: 4 }, { damage: 6 }, { area: 0.2, cooldown: -0.15 }, { damage: 10 }, { area: 0.25, damage: 8 }],
    evolvesWith: 'bulk', evolvesInto: 'scythe',
  },
  {
    id: 'orbit', kind: 'orbit', color: 0xb6ff5a, icon: 'orbit', unlockedByDefault: true,
    name: { en: 'Complement Orbit', tr: 'Kompleman Yörüngesi' },
    desc: { en: 'Complement proteins circle you and pop whatever they touch.', tr: 'Kompleman proteinleri etrafında döner, değdiğini patlatır.' },
    base: S({ damage: 9, cooldown: 3.2, duration: 2.6, amount: 2, speed: 3.2, area: 1, range: 2.1, knockback: 0.8 }),
    levels: [{ amount: 1 }, { damage: 4, speed: 0.4 }, { duration: 0.6, area: 0.15 }, { amount: 1 }, { damage: 5, cooldown: -0.4 }, { amount: 1, duration: 0.6 }, { damage: 7, area: 0.2 }],
    evolvesWith: 'duration', evolvesInto: 'halo',
  },
  {
    id: 'beam', kind: 'beam', color: 0xffe07a, icon: 'beam', unlockedByDefault: true,
    name: { en: 'Oxidative Burst', tr: 'Oksidatif Patlama' },
    desc: { en: 'A sweeping beam of reactive oxygen — the "bleach" neutrophils use on germs.', tr: 'Süpürücü bir reaktif oksijen ışını — nötrofillerin mikroplara kullandığı "çamaşır suyu".' },
    base: S({ damage: 5, cooldown: 2.6, duration: 1.1, tick: 0.12, area: 1, range: 9, speed: 1.6, knockback: 0.2 }),
    levels: [{ damage: 2 }, { duration: 0.3 }, { range: 1.5, area: 0.2 }, { damage: 2, cooldown: -0.3 }, { amount: 1 }, { damage: 3, duration: 0.3 }, { damage: 3, area: 0.3 }],
    evolvesWith: 'reach', evolvesInto: 'sunlance',
  },
  {
    id: 'trail', kind: 'trail', color: 0x9a6bff, icon: 'trail', unlockedByDefault: true,
    name: { en: 'NET Trail', tr: 'NET İzi' },
    desc: { en: 'Leaves sticky DNA nets (neutrophil traps) that slow and digest microbes.', tr: 'Mikropları yavaşlatıp sindiren yapışkan DNA ağları (nötrofil tuzakları) bırakır.' },
    base: S({ damage: 4, cooldown: 0.32, duration: 2.6, tick: 0.45, area: 1, knockback: 0 }),
    levels: [{ damage: 2 }, { area: 0.2 }, { duration: 0.8 }, { damage: 2 }, { area: 0.25, duration: 0.6 }, { damage: 3 }, { area: 0.3, damage: 3 }],
    evolvesWith: 'swiftness', evolvesInto: 'tarcarpet',
  },
  {
    id: 'homing', kind: 'homing', color: 0x5ad8ff, icon: 'homing', unlockedByDefault: true,
    name: { en: 'Chemokine Seekers', tr: 'Kemokin İzciler' },
    desc: { en: 'Little helpers that follow chemical signals straight to the infection.', tr: 'Kimyasal sinyalleri izleyerek doğruca enfeksiyona giden minik yardımcılar.' },
    base: S({ damage: 8, cooldown: 1.5, amount: 2, speed: 8.5, duration: 2.6, range: 12, knockback: 0.4 }),
    levels: [{ amount: 1 }, { damage: 4 }, { speed: 2, cooldown: -0.15 }, { amount: 1 }, { damage: 5 }, { amount: 2 }, { damage: 6, pierce: 1 }],
    evolvesWith: 'brood', evolvesInto: 'swarm',
  },
  {
    id: 'spines', kind: 'spines', color: 0xffc46b, icon: 'spines', unlockedByDefault: true,
    name: { en: 'Defensin Spines', tr: 'Defensin Dikenleri' },
    desc: { en: 'Fires a ring of defensins, tiny natural antibiotics your body makes.', tr: 'Vücudunun ürettiği minik doğal antibiyotikler olan defensinlerden bir halka fırlatır.' },
    base: S({ damage: 9, cooldown: 2.1, amount: 6, speed: 12, pierce: 1, duration: 0.8 }),
    levels: [{ amount: 2 }, { damage: 4 }, { pierce: 1 }, { amount: 2, cooldown: -0.2 }, { damage: 5 }, { amount: 4 }, { damage: 6, pierce: 1 }],
    evolvesWith: 'might', evolvesInto: 'fossilnova',
  },
  {
    id: 'static', kind: 'chain', color: 0x8ff3ff, icon: 'static', unlockedByDefault: true,
    name: { en: 'Lysozyme Coat', tr: 'Lizozim Zarı' },
    desc: { en: 'Your membrane carries lysozyme (also found in tears) that cracks bacterial walls nearby.', tr: 'Zarın lizozim taşır (gözyaşında da bulunur); yakındaki bakterilerin duvarını çatlatır.' },
    base: S({ damage: 12, cooldown: 1.45, amount: 3, range: 5.5, knockback: 0.2 }),
    levels: [{ amount: 1 }, { damage: 5 }, { range: 1 }, { amount: 2, cooldown: -0.15 }, { damage: 6 }, { amount: 2 }, { damage: 8 }],
    evolvesWith: 'conductivity', evolvesInto: 'storm',
  },
  {
    id: 'well', kind: 'well', color: 0xc07bff, icon: 'well', unlockedByDefault: false,
    name: { en: 'Phagosome', tr: 'Fagozom' },
    desc: { en: 'Opens a digesting bubble that pulls microbes in — like a cell eating a germ.', tr: 'Mikropları içine çeken sindirim kesesi açar — tıpkı bir hücrenin mikrop yemesi gibi.' },
    base: S({ damage: 5, cooldown: 5.2, duration: 3, tick: 0.3, area: 1, range: 2.6, knockback: 0 }),
    levels: [{ damage: 2 }, { area: 0.2 }, { duration: 0.8 }, { amount: 1 }, { damage: 3, cooldown: -0.6 }, { area: 0.25 }, { damage: 4, duration: 0.6 }],
    evolvesWith: 'growth', evolvesInto: 'horizon',
  },
  {
    id: 'mimic', kind: 'summon', color: 0xffd0a0, icon: 'mimic', unlockedByDefault: false,
    name: { en: 'Memory Cells', tr: 'Bellek Hücreleri' },
    desc: { en: 'Clones that remember the enemy and fight on their own. This is why vaccines work!', tr: 'Düşmanı hatırlayan ve kendi başına savaşan klonlar. Aşıların işe yaramasının sebebi bu!' },
    base: S({ damage: 6, cooldown: 7.5, duration: 7, amount: 1, speed: 13, range: 8 }),
    levels: [{ amount: 1 }, { damage: 3 }, { duration: 2 }, { amount: 1 }, { damage: 3, cooldown: -1 }, { amount: 1 }, { damage: 4, duration: 2 }],
    evolvesWith: 'haste', evolvesInto: 'broodmother',
  },
  {
    id: 'pulse', kind: 'pulse', color: 0xff9a5a, icon: 'pulse', unlockedByDefault: true,
    name: { en: 'Cytokine Wave', tr: 'Sitokin Dalgası' },
    desc: { en: 'Sends an alarm signal through the crowd that knocks microbes back.', tr: 'Kalabalığa mikropları geri iten bir alarm sinyali yollar.' },
    base: S({ damage: 12, cooldown: 2.8, area: 1, range: 3.6, knockback: 3.2 }),
    levels: [{ damage: 5 }, { range: 0.6 }, { cooldown: -0.35 }, { damage: 6 }, { range: 0.8, knockback: 1 }, { damage: 8 }, { range: 1, damage: 6 }],
    evolvesWith: 'membrane', evolvesInto: 'heartquake',
  },
  {
    id: 'volatile', kind: 'volatile', color: 0xff5a3c, icon: 'bomb', unlockedByDefault: false,
    name: { en: 'Histamine Drips', tr: 'Histamin Damlaları' },
    desc: { en: 'Drops popping inflammation bubbles. Split fragments burst on return.', tr: 'Patlayan iltihap kabarcıkları bırakır. Bölünen parçalar dönüşte patlar.' },
    base: S({ damage: 22, cooldown: 2.1, amount: 1, area: 1, range: 2.1, duration: 1, knockback: 1.6 }),
    levels: [{ amount: 1 }, { damage: 8 }, { range: 0.4 }, { amount: 1, cooldown: -0.25 }, { damage: 10 }, { amount: 1 }, { damage: 12, range: 0.4 }],
    evolvesWith: 'fragmentation', evolvesInto: 'chaindet',
  },

  // ---------------- evolutions ----------------
  {
    id: 'barrage', kind: 'projectile', evolved: true, color: 0xffb840, icon: 'drop', unlockedByDefault: true,
    name: { en: 'Antibody Storm', tr: 'Antikor Fırtınası' },
    desc: { en: 'Endless ricocheting antibodies that shatter into fragments.', tr: 'Sekip parçalara ayrılan bitmeyen antikorlar.' },
    base: S({ damage: 26, cooldown: 0.34, amount: 3, speed: 19, pierce: 2, bounce: 2, duration: 1.3, range: 12 }),
    levels: [], flags: ['shards'],
  },
  {
    id: 'scythe', kind: 'lash', evolved: true, color: 0xff5f93, icon: 'lash', unlockedByDefault: true,
    name: { en: 'Killer-T Blade', tr: 'Katil-T Kılıcı' },
    desc: { en: 'A full spinning slash that drains what it cuts.', tr: 'Kestiğini emen tam tur bir kılıç savuruşu.' },
    base: S({ damage: 38, cooldown: 0.9, amount: 1, area: 1.6, knockback: 1.8, range: 4.4 }),
    levels: [], flags: ['spin', 'slow', 'drain'],
  },
  {
    id: 'halo', kind: 'orbit', evolved: true, color: 0xd8ff6a, icon: 'orbit', unlockedByDefault: true,
    name: { en: 'Membrane Attack Halo', tr: 'Zar Saldırı Halesi' },
    desc: { en: 'A permanent crown of complement that never stops.', tr: 'Hiç durmayan kalıcı bir kompleman tacı.' },
    base: S({ damage: 22, cooldown: 0, duration: 9999, amount: 6, speed: 4.2, area: 1.4, range: 2.8, knockback: 1.2 }),
    levels: [], flags: ['permanent'],
  },
  {
    id: 'sunlance', kind: 'beam', evolved: true, color: 0xfff1a8, icon: 'beam', unlockedByDefault: true,
    name: { en: 'Fever Lance', tr: 'Ateş Mızrağı' },
    desc: { en: 'Twin beams that burn germs along their path. Fever helps your body fight.', tr: 'Yolundaki mikropları yakan ikiz ışınlar. Ateş vücudunun savaşmasına yardım eder.' },
    base: S({ damage: 12, cooldown: 1.6, duration: 1.8, tick: 0.1, area: 1.8, range: 14, speed: 2, amount: 2 }),
    levels: [], flags: ['burn'],
  },
  {
    id: 'tarcarpet', kind: 'trail', evolved: true, color: 0x7a4dff, icon: 'trail', unlockedByDefault: true,
    name: { en: 'NET Carpet', tr: 'NET Halısı' },
    desc: { en: 'Wide DNA nets that root microbes in place.', tr: 'Mikropları yerinde çivileyen geniş DNA ağları.' },
    base: S({ damage: 12, cooldown: 0.22, duration: 4.2, tick: 0.35, area: 2.2, knockback: 0 }),
    levels: [], flags: ['root'],
  },
  {
    id: 'swarm', kind: 'homing', evolved: true, color: 0x6ae6ff, icon: 'homing', unlockedByDefault: true,
    name: { en: 'Chemokine Swarm', tr: 'Kemokin Sürüsü' },
    desc: { en: 'A cloud of seekers that split on kill.', tr: 'Öldürünce bölünen izci bulutu.' },
    base: S({ damage: 16, cooldown: 0.9, amount: 6, speed: 12, duration: 3, range: 14, pierce: 1 }),
    levels: [], flags: ['splitOnKill'],
  },
  {
    id: 'fossilnova', kind: 'spines', evolved: true, color: 0xffd38a, icon: 'spines', unlockedByDefault: true,
    name: { en: 'Defensin Nova', tr: 'Defensin Novası' },
    desc: { en: 'Spines that shatter again on impact.', tr: 'Çarpınca yeniden parçalanan dikenler.' },
    base: S({ damage: 20, cooldown: 1.4, amount: 16, speed: 15, pierce: 2, duration: 0.9 }),
    levels: [], flags: ['shatter'],
  },
  {
    id: 'storm', kind: 'chain', evolved: true, color: 0xb0f8ff, icon: 'static', unlockedByDefault: true,
    name: { en: 'Lysozyme Storm', tr: 'Lizozim Fırtınası' },
    desc: { en: 'Constant arcs; fragments become conductors.', tr: 'Sürekli arklar; parçaların iletkene döner.' },
    base: S({ damage: 22, cooldown: 0.55, amount: 8, range: 7.5 }),
    levels: [], flags: ['rods'],
  },
  {
    id: 'horizon', kind: 'well', evolved: true, color: 0xa25bff, icon: 'well', unlockedByDefault: true,
    name: { en: 'Giant Phagosome', tr: 'Dev Fagozom' },
    desc: { en: 'Digested microbes become your mass. Ends in a burst.', tr: 'Sindirilen mikroplar kütlen olur. Bir patlamayla biter.' },
    base: S({ damage: 12, cooldown: 3.6, duration: 3.6, tick: 0.22, area: 1.6, range: 3.6, amount: 2 }),
    levels: [], flags: ['feed', 'burst'],
  },
  {
    id: 'broodmother', kind: 'summon', evolved: true, color: 0xffe0b8, icon: 'mimic', unlockedByDefault: true,
    name: { en: 'Germinal Center', tr: 'Germinal Merkez' },
    desc: { en: 'Permanent memory cells that hunt and fire volleys.', tr: 'Avlayıp yaylım ateşi açan kalıcı bellek hücreleri.' },
    base: S({ damage: 12, cooldown: 2.5, duration: 9999, amount: 4, speed: 15, range: 10 }),
    levels: [], flags: ['permanent', 'volley'],
  },
  {
    id: 'heartquake', kind: 'pulse', evolved: true, color: 0xff7a3a, icon: 'pulse', unlockedByDefault: true,
    name: { en: 'Cytokine Storm', tr: 'Sitokin Fırtınası' },
    desc: { en: 'A double alarm wave that stuns. (In real life a cytokine storm is dangerous — balance matters!)', tr: 'Sersemleten çift alarm dalgası. (Gerçekte sitokin fırtınası tehlikelidir — denge önemli!)' },
    base: S({ damage: 34, cooldown: 2.0, range: 5.2, knockback: 4.2 }),
    levels: [], flags: ['double', 'stun', 'massScale'],
  },
  {
    id: 'chaindet', kind: 'volatile', evolved: true, color: 0xff3a2a, icon: 'bomb', unlockedByDefault: true,
    name: { en: 'Histamine Cascade', tr: 'Histamin Zinciri' },
    desc: { en: 'Each burst seeds smaller bursts. Fragments become bombs.', tr: 'Her patlama küçük patlamalar eker. Parçalar bombaya döner.' },
    base: S({ damage: 48, cooldown: 1.5, amount: 3, area: 1.3, range: 2.8, knockback: 2 }),
    levels: [], flags: ['cluster'],
  },
];

export const ABILITY_BY_ID: Record<string, AbilityDef> = Object.fromEntries(ABILITIES.map((a) => [a.id, a]));
export const BASE_ABILITY_LEVELS = 6; // levels 1..6 always; 7..8 via attunement quests

export function abilityStatsAt(def: AbilityDef, level: number): AbilityStats {
  const s: AbilityStats = { ...def.base };
  for (let i = 0; i < level - 1 && i < def.levels.length; i++) {
    const d = def.levels[i];
    for (const k in d) {
      const key = k as keyof AbilityStats;
      s[key] += d[key] ?? 0;
    }
  }
  s.cooldown = Math.max(0.05, s.cooldown);
  return s;
}

export function maxLevelFor(def: AbilityDef, attunement: number): number {
  if (def.evolved) return 1;
  return Math.min(def.levels.length + 1, BASE_ABILITY_LEVELS + Math.max(0, Math.min(2, attunement)));
}
