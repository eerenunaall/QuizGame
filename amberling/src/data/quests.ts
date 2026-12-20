import type { L } from './abilities.ts';
import { ABILITIES } from './abilities.ts';

export interface Lifetime {
  kills: number;
  runs: number;
  wins: number;
  timePlayed: number;
  bestTime: number;
  bestLevel: number;
  maxMass: number;
  damageByAbility: Record<string, number>;
  evolved: string[];
  synergies: string[];
  bossesKilled: Record<string, number>;
  bossesSeen: string[];
  freezes: number;
  poisons: number;
  enemiesSeen: string[];
  mutationsSeen: string[];
  abilitiesSeen: string[];
  endlessBest: number;
  recalls: number;
  bestRecallKills: number;
}

export interface RunSummary {
  won: boolean;
  endless: boolean;
  time: number;
  kills: number;
  level: number;
  maxMass: number;
  damageTaken: number;
  firstHitAt: number;
  evolved: string[];
  synergies: string[];
  bossesKilled: string[];
  bossesSeen: string[];
  biome: string;
  character: string;
  splits: number;
  recalls: number;
  bestRecallKills: number;
  fossils: number;
  seed: string;
  damageByAbility: Record<string, number>;
  freezes: number;
  poisons: number;
}

export interface QuestReward {
  skin?: string;
  accessory?: string;
  character?: string;
  ability?: string;
  biome?: string;
  attune?: string; // ability id gains +1 max level (item stat expansion)
  fossils?: number;
}

export interface QuestDef {
  id: string;
  name: L;
  desc: L;
  reward: QuestReward;
  /** Return [current, target] — completion when current >= target. */
  progress: (life: Lifetime, run?: RunSummary) => [number, number];
}

const q = (id: string, en: string, tr: string, den: string, dtr: string, reward: QuestReward, progress: QuestDef['progress']): QuestDef =>
  ({ id, name: { en, tr }, desc: { en: den, tr: dtr }, reward, progress });

export const QUESTS: QuestDef[] = [
  q('q_survive5', 'Stubborn Drop', 'İnatçı Damla', 'Survive 5 minutes in one run.', 'Bir koşuda 5 dakika hayatta kal.', { character: 'molasses', fossils: 20 }, (l) => [Math.min(l.bestTime, 300), 300]),
  q('q_level20', 'Fizzy Ambition', 'Köpüklü Hırs', 'Reach level 20.', '20. seviyeye ulaş.', { character: 'fizz', fossils: 20 }, (l) => [Math.min(l.bestLevel, 20), 20]),
  q('q_gardener', 'Weed Killer', 'Ot Kıran', 'Defeat the Hollow Gardener.', 'Oyuk Bahçıvan\'ı yen.', { character: 'clot', ability: 'volatile', fossils: 40 }, (l) => [Math.min(l.bossesKilled['gardener'] ?? 0, 1), 1]),
  q('q_devourer_seen', 'Something Glitters', 'Bir Şey Parlıyor', 'Survive until the Glass Devourer appears.', 'Cam Yiyici gelene dek hayatta kal.', { biome: 'glasshollow', ability: 'well', fossils: 30 }, (l) => [l.bossesSeen.includes('devourer') ? 1 : 0, 1]),
  q('q_devourer', 'Glass Jaw', 'Cam Çene', 'Defeat the Glass Devourer.', 'Cam Yiyici\'yi yen.', { skin: 'voidtar', ability: 'mimic', fossils: 60 }, (l) => [Math.min(l.bossesKilled['devourer'] ?? 0, 1), 1]),
  q('q_firstdrop', 'Back to the Source', 'Kaynağa Dönüş', 'Defeat the First Drop.', 'İlk Damla\'yı yen.', { accessory: 'bonecrown', fossils: 100 }, (l) => [Math.min(l.bossesKilled['firstdrop'] ?? 0, 1), 1]),
  q('q_win', 'Healthy Forever', 'Sonsuza Dek Sağlıklı', 'Win a run.', 'Bir koşu kazan.', { skin: 'gilded', biome: 'caldera', fossils: 80 }, (l) => [Math.min(l.wins, 1), 1]),
  q('q_kills1000', 'Sticky Fingers', 'Yapışkan Parmaklar', 'Defeat 1,000 creatures (lifetime).', '1.000 yaratık yen (toplam).', { skin: 'honeyglass', fossils: 25 }, (l) => [Math.min(l.kills, 1000), 1000]),
  q('q_kills5000', 'Forest Floor', 'Orman Tabanı', 'Defeat 5,000 creatures (lifetime).', '5.000 yaratık yen (toplam).', { accessory: 'acorn', fossils: 50 }, (l) => [Math.min(l.kills, 5000), 5000]),
  q('q_freeze', 'Cold Snap', 'Ani Soğuk', 'Freeze 150 creatures (lifetime).', '150 yaratık dondur (toplam).', { skin: 'glacier', fossils: 25 }, (l) => [Math.min(l.freezes, 150), 150]),
  q('q_poison', 'Bad Batch', 'Bozuk Parti', 'Poison 400 creatures (lifetime).', '400 yaratık zehirle (toplam).', { skin: 'toxic', fossils: 25 }, (l) => [Math.min(l.poisons, 400), 400]),
  q('q_mass120', 'Big Boned', 'İri Kemikli', 'Reach 120 mass in one run.', 'Bir koşuda 120 kütleye ulaş.', { skin: 'rose', fossils: 30 }, (l) => [Math.min(Math.floor(l.maxMass), 120), 120]),
  q('q_nohit', 'Untouched', 'Dokunulmamış', 'Take no damage for the first 3 minutes.', 'İlk 3 dakika hiç hasar alma.', { skin: 'mothgrave', fossils: 40 }, (_l, r) => [r ? Math.min(r.firstHitAt, 180) : 0, 180]),
  q('q_synergy3', 'Chemistry', 'Kimya', 'Discover 3 synergies.', '3 sinerji keşfet.', { accessory: 'antennae', fossils: 30 }, (l) => [Math.min(l.synergies.length, 3), 3]),
  q('q_evolve6', 'Metamorphosis', 'Başkalaşım', 'Discover 6 evolutions.', '6 evrim keşfet.', { accessory: 'halo', fossils: 60 }, (l) => [Math.min(l.evolved.length, 6), 6]),
  q('q_biome3', 'Tourist', 'Turist', 'Survive 5 minutes in the Ember Caldera.', 'Kor Kalderası\'nda 5 dakika hayatta kal.', { accessory: 'mushroom', fossils: 40 }, (_l, r) => [r && r.biome === 'caldera' ? Math.min(r.time, 300) : 0, 300]),
  q('q_endless20', 'No Brakes', 'Fren Yok', 'Survive 20 minutes in Endless mode.', 'Sonsuz modda 20 dakika hayatta kal.', { skin: 'ghost', fossils: 120 }, (l) => [Math.min(l.endlessBest, 1200), 1200]),
  q('q_recall25', 'Homecoming', 'Eve Dönüş', 'Kill 25 creatures with one recombination.', 'Tek birleşmeyle 25 yaratık öldür.', { fossils: 50 }, (l) => [Math.min(l.bestRecallKills, 25), 25]),
  // ---- mastery / attunement: quests expand item (ability) stats ----
  ...ABILITIES.filter((a) => !a.evolved).flatMap((a) => [
    q(`q_m1_${a.id}`, `${a.name.en} Mastery I`, `${a.name.tr} Ustalığı I`,
      `Deal 20,000 total damage with ${a.name.en}. Unlocks Attuned level 7.`,
      `${a.name.tr} ile toplam 20.000 hasar ver. Uyumlu 7. seviyeyi açar.`,
      { attune: a.id, fossils: 15 }, (l: Lifetime) => [Math.min(Math.floor(l.damageByAbility[a.id] ?? 0), 20000), 20000]),
    q(`q_m2_${a.id}`, `${a.name.en} Mastery II`, `${a.name.tr} Ustalığı II`,
      `Evolve ${a.name.en}. Unlocks Attuned level 8.`,
      `${a.name.tr} yeteneğini evrimleştir. Uyumlu 8. seviyeyi açar.`,
      { attune: a.id, fossils: 25 }, (l: Lifetime) => [l.evolved.includes(a.evolvesInto ?? '') ? 1 : 0, 1]),
  ]),
];

export const QUEST_BY_ID: Record<string, QuestDef> = Object.fromEntries(QUESTS.map((x) => [x.id, x]));
