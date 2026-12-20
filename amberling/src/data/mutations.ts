import type { L } from './abilities.ts';

/** Every stat the player build can modify. Additive unless the name says otherwise. See BALANCE.md for formulas. */
export interface Stats {
  might: number;        // +% damage (additive pool)
  area: number;         // +% area
  cooldown: number;     // % cooldown reduction (additive, capped at 60%)
  amount: number;       // +projectiles / instances
  projSpeed: number;    // +% projectile speed
  duration: number;     // +% duration
  moveSpeed: number;    // +% move speed
  maxHp: number;        // +% max health
  armor: number;        // flat damage reduction
  regen: number;        // hp per second
  magnet: number;       // +% pickup radius
  crit: number;         // crit chance (0..1)
  critMult: number;     // crit damage multiplier
  greed: number;        // +% xp
  growth: number;       // +% mass gain
  knockback: number;    // +% knockback dealt and resisted
  fragments: number;    // +fragments per split
  recall: number;       // +% recall impact damage
  burn: number;         // chance to ignite
  poison: number;       // chance to poison
  freeze: number;       // chance to freeze
  shock: number;        // chance to shock (shocked take +25% dmg)
  thorns: number;       // % of contact damage reflected
  siphon: number;       // chance to heal on kill
  revival: number;      // extra lives
  luck: number;         // +% luck for rare cards and drops
  // rare flags
  glassBody: number;
  hollowHeart: number;
  gluttony: number;
  echo: number;
  supernova: number;
  twinSoul: number;
}

export const ZERO_STATS: Stats = {
  might: 0, area: 0, cooldown: 0, amount: 0, projSpeed: 0, duration: 0, moveSpeed: 0, maxHp: 0, armor: 0,
  regen: 0, magnet: 0, crit: 0.05, critMult: 2, greed: 0, growth: 0, knockback: 0, fragments: 0, recall: 0,
  burn: 0, poison: 0, freeze: 0, shock: 0, thorns: 0, siphon: 0, revival: 0, luck: 0,
  glassBody: 0, hollowHeart: 0, gluttony: 0, echo: 0, supernova: 0, twinSoul: 0,
};

export interface MutationDef {
  id: string;
  name: L;
  desc: L;
  maxLevel: number;
  perLevel: Partial<Stats>;
  rare?: boolean;
  minLevel?: number; // player level required before it can be offered
  icon: string;
  color: number;
}

export const MUTATIONS: MutationDef[] = [
  { id: 'might', icon: 'fang', color: 0xff6a4a, maxLevel: 5, perLevel: { might: 0.08 }, name: { en: 'Acid Glands', tr: 'Asit Bezleri' }, desc: { en: '+8% damage', tr: '+%8 hasar' } },
  { id: 'haste', icon: 'clock', color: 0x7affd0, maxLevel: 5, perLevel: { cooldown: 0.06 }, name: { en: 'Quick Metabolism', tr: 'Hızlı Metabolizma' }, desc: { en: '−6% cooldowns', tr: '−%6 bekleme süresi' } },
  { id: 'bulk', icon: 'heart', color: 0xff4a6a, maxLevel: 5, perLevel: { maxHp: 0.14 }, name: { en: 'Thick Body', tr: 'Kalın Gövde' }, desc: { en: '+14% max health', tr: '+%14 azami can' } },
  { id: 'membrane', icon: 'shield', color: 0xc8b28a, maxLevel: 5, perLevel: { armor: 1 }, name: { en: 'Rubber Membrane', tr: 'Lastik Zar' }, desc: { en: '+1 armor', tr: '+1 zırh' } },
  { id: 'reach', icon: 'ring', color: 0xffd36a, maxLevel: 5, perLevel: { area: 0.1 }, name: { en: 'Sprawl', tr: 'Yayılma' }, desc: { en: '+10% area', tr: '+%10 alan' } },
  { id: 'velocity', icon: 'arrow', color: 0x6ad0ff, maxLevel: 5, perLevel: { projSpeed: 0.12 }, name: { en: 'Pressurised Sacs', tr: 'Basınçlı Keseler' }, desc: { en: '+12% projectile speed', tr: '+%12 mermi hızı' } },
  { id: 'duration', icon: 'hourglass', color: 0xb08aff, maxLevel: 5, perLevel: { duration: 0.1 }, name: { en: 'Slow Digestion', tr: 'Yavaş Sindirim' }, desc: { en: '+10% duration', tr: '+%10 süre' } },
  { id: 'brood', icon: 'eggs', color: 0xffe8b0, maxLevel: 2, perLevel: { amount: 1 }, name: { en: 'Brood Sacs', tr: 'Kuluçka Keseleri' }, desc: { en: '+1 projectile / instance', tr: '+1 mermi / örnek' } },
  { id: 'magnet', icon: 'magnet', color: 0x5affb0, maxLevel: 5, perLevel: { magnet: 0.25 }, name: { en: 'Pheromones', tr: 'Feromonlar' }, desc: { en: '+25% pickup range', tr: '+%25 toplama menzili' } },
  { id: 'swiftness', icon: 'wing', color: 0x8affff, maxLevel: 5, perLevel: { moveSpeed: 0.07 }, name: { en: 'Slick Underside', tr: 'Kaygan Taban' }, desc: { en: '+7% move speed', tr: '+%7 hareket hızı' } },
  { id: 'regen', icon: 'plus', color: 0x7aff6a, maxLevel: 5, perLevel: { regen: 0.25 }, name: { en: 'Clotting', tr: 'Pıhtılaşma' }, desc: { en: '+0.25 health / s', tr: '+0.25 can / sn' } },
  { id: 'luck', icon: 'eye', color: 0xfff06a, maxLevel: 5, perLevel: { crit: 0.05, luck: 0.06 }, name: { en: 'Third Eye', tr: 'Üçüncü Göz' }, desc: { en: '+5% crit, +6% luck', tr: '+%5 kritik, +%6 şans' } },
  { id: 'greed', icon: 'mouth', color: 0xffb36a, maxLevel: 5, perLevel: { greed: 0.08 }, name: { en: 'Appetite', tr: 'İştah' }, desc: { en: '+8% experience', tr: '+%8 deneyim' } },
  { id: 'growth', icon: 'bloat', color: 0xffa04a, maxLevel: 5, perLevel: { growth: 0.14 }, name: { en: 'Swelling', tr: 'Şişkinlik' }, desc: { en: '+14% mass gained', tr: '+%14 kazanılan kütle' } },
  { id: 'viscosity', icon: 'weight', color: 0xd09060, maxLevel: 3, perLevel: { knockback: 0.25 }, name: { en: 'Viscosity', tr: 'Ağdalılık' }, desc: { en: '+25% knockback dealt & resisted', tr: '+%25 geri itme ve direnç' } },
  { id: 'fragmentation', icon: 'split', color: 0xffc07a, maxLevel: 3, perLevel: { fragments: 1 }, name: { en: 'Mitosis', tr: 'Mitoz' }, desc: { en: '+1 fragment per split', tr: 'Bölünmede +1 parça' } },
  { id: 'recoil', icon: 'recall', color: 0xffd0a0, maxLevel: 4, perLevel: { recall: 0.3 }, name: { en: 'Rebound', tr: 'Geri Tepme' }, desc: { en: '+30% recombine impact', tr: '+%30 birleşme darbesi' } },
  { id: 'fever', icon: 'flame', color: 0xff5a20, maxLevel: 4, perLevel: { burn: 0.07 }, name: { en: 'Fever', tr: 'Ateş' }, desc: { en: '+7% chance to ignite', tr: '+%7 tutuşturma şansı' } },
  { id: 'toxin', icon: 'skull', color: 0x8aff3a, maxLevel: 4, perLevel: { poison: 0.08 }, name: { en: 'Toxin', tr: 'Toksin' }, desc: { en: '+8% chance to poison', tr: '+%8 zehirleme şansı' } },
  { id: 'frost', icon: 'snow', color: 0xa8e8ff, maxLevel: 4, perLevel: { freeze: 0.05 }, name: { en: 'Cold Plasma', tr: 'Soğuk Plazma' }, desc: { en: '+5% chance to freeze', tr: '+%5 dondurma şansı' } },
  { id: 'conductivity', icon: 'bolt', color: 0x9af0ff, maxLevel: 4, perLevel: { shock: 0.08 }, name: { en: 'Conductive Gel', tr: 'İletken Jel' }, desc: { en: '+8% chance to shock', tr: '+%8 şok şansı' } },
  { id: 'thorns', icon: 'thorn', color: 0xa0ff8a, maxLevel: 4, perLevel: { thorns: 0.6 }, name: { en: 'Barbs', tr: 'Dikencikler' }, desc: { en: 'Reflect 60% of contact damage', tr: 'Temas hasarının %60\'ını yansıt' } },
  { id: 'siphon', icon: 'drop', color: 0xff3a5a, maxLevel: 4, perLevel: { siphon: 0.05 }, name: { en: 'Siphon', tr: 'Sifon' }, desc: { en: '5% chance to heal 2 on kill', tr: 'Öldürmede %5 şansla 2 can' } },
  { id: 'revival', icon: 'egg', color: 0xfff0c0, maxLevel: 1, perLevel: { revival: 1 }, minLevel: 10, name: { en: 'Second Skin', tr: 'İkinci Deri' }, desc: { en: 'Revive once at half health', tr: 'Bir kez yarım canla diril' } },

  // ---------------- rare, game-changing ----------------
  { id: 'glassbody', rare: true, minLevel: 8, icon: 'crystal', color: 0xe0f8ff, maxLevel: 1, perLevel: { glassBody: 1 }, name: { en: 'Glass Body', tr: 'Cam Gövde' }, desc: { en: 'Deal ×1.8 damage. Take ×1.6 damage.', tr: '×1.8 hasar ver. ×1.6 hasar al.' } },
  { id: 'hollowheart', rare: true, minLevel: 8, icon: 'hollow', color: 0xffc8f0, maxLevel: 1, perLevel: { hollowHeart: 1 }, name: { en: 'Hollow Heart', tr: 'Oyuk Kalp' }, desc: { en: 'Kills sometimes bud a free fragment.', tr: 'Öldürmeler bazen bedava parça tomurcuklandırır.' } },
  { id: 'gluttony', rare: true, minLevel: 6, icon: 'bloat', color: 0xff8a3a, maxLevel: 1, perLevel: { gluttony: 1 }, name: { en: 'Gluttony', tr: 'Oburluk' }, desc: { en: 'Absorbing heals and permanently grows core mass.', tr: 'Emmek iyileştirir ve çekirdek kütleyi kalıcı büyütür.' } },
  { id: 'echo', rare: true, minLevel: 10, icon: 'echo', color: 0xc0a0ff, maxLevel: 1, perLevel: { echo: 1 }, name: { en: 'Echo Cell', tr: 'Yankı Hücresi' }, desc: { en: 'Every 4th ability cast repeats.', tr: 'Her 4. yetenek kullanımı tekrarlanır.' } },
  { id: 'supernova', rare: true, minLevel: 8, icon: 'sun', color: 0xfff0a0, maxLevel: 1, perLevel: { supernova: 1 }, name: { en: 'Supernova Core', tr: 'Süpernova Çekirdeği' }, desc: { en: 'Level-ups detonate a huge blast.', tr: 'Seviye atlamak dev bir patlama yaratır.' } },
  { id: 'twinsoul', rare: true, minLevel: 10, icon: 'twin', color: 0xffe0a0, maxLevel: 1, perLevel: { twinSoul: 1 }, name: { en: 'Twin Soul', tr: 'İkiz Ruh' }, desc: { en: 'Recombination strikes twice.', tr: 'Birleşme iki kez vurur.' } },
];

export const MUTATION_BY_ID: Record<string, MutationDef> = Object.fromEntries(MUTATIONS.map((m) => [m.id, m]));

/** Cross-system synergies — activate automatically when their conditions are met. */
export interface SynergyDef {
  id: string;
  name: L;
  desc: L;
  needs: string[]; // ability or mutation ids (any level). An entry "a|b" means either.
}

export const SYNERGIES: SynergyDef[] = [
  { id: 'napalm', needs: ['trail|tarcarpet', 'fever'], name: { en: 'Napalm Tar', tr: 'Napalm Katran' }, desc: { en: 'Your puddles burn.', tr: 'Gölcüklerin yanar.' } },
  { id: 'network', needs: ['static|storm', 'fragmentation'], name: { en: 'Lightning Network', tr: 'Şimşek Ağı' }, desc: { en: 'Fragments are linked by arcs that cut microbes.', tr: 'Parçalar mikropları kesen arklarla bağlanır.' } },
  { id: 'implosion', needs: ['well|horizon', 'volatile|chaindet'], name: { en: 'Implosion', tr: 'İçe Çöküş' }, desc: { en: 'Wells collapse into explosions.', tr: 'Kuyular patlamayla çöker.' } },
  { id: 'shatter', needs: ['frost', 'pulse|heartquake'], name: { en: 'Shatter', tr: 'Tuzla Buz' }, desc: { en: 'Pulses shatter frozen microbes for ×3 damage.', tr: 'Nabız donmuş mikrobu ×3 hasarla parçalar.' } },
  { id: 'corrosion', needs: ['toxin', 'spit|barrage'], name: { en: 'Corrosion', tr: 'Aşınma' }, desc: { en: 'Antibodies always poison; poisoned microbes take +20%.', tr: 'Antikorlar hep zehirler; zehirli mikrop +%20 hasar alır.' } },
  { id: 'gravrecall', needs: ['well|horizon', 'recoil'], name: { en: 'Gravity Recall', tr: 'Kütleçekim Dönüşü' }, desc: { en: 'Recombining drags microbes toward you.', tr: 'Birleşme mikropları sana doğru sürükler.' } },
  { id: 'livingorbit', needs: ['orbit|halo', 'growth'], name: { en: 'Living Orbit', tr: 'Canlı Yörünge' }, desc: { en: 'Orbit size and damage grow with your mass.', tr: 'Yörünge boyutu ve hasarı kütlenle büyür.' } },
  { id: 'barbedbulk', needs: ['thorns', 'membrane'], name: { en: 'Barbed Bulk', tr: 'Dikenli Kütle' }, desc: { en: 'Body slams deal double and reflect fully.', tr: 'Gövde darbeleri iki kat vurur ve tam yansıtır.' } },
  { id: 'broodswarm', needs: ['mimic|broodmother', 'fragmentation'], name: { en: 'Brood Swarm', tr: 'Kuluçka Sürüsü' }, desc: { en: 'Fragments spit like buds.', tr: 'Parçalar tomurcuklar gibi tükürür.' } },
];
