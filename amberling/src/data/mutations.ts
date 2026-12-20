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
  // medicines: extra crit chance against one class of microbe (simple, stackable — no immunity rules)
  critVirus: number;
  critBacteria: number;
  critFungus: number;
  critParasite: number;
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
  critVirus: 0, critBacteria: 0, critFungus: 0, critParasite: 0,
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
  /** a medicine: its own category, so it never takes one of the six passive slots */
  medicine?: boolean;
  /** one-line real-world fact shown under the card (educational) */
  fact?: L;
  /** the capsule's two shell colours when it is swallowed (defaults to colour + white) */
  pill?: [number, number];
}

export const MUTATIONS: MutationDef[] = [
  { id: 'might', icon: 'fang', color: 0xff6a4a, maxLevel: 5, perLevel: { might: 0.08 }, name: { en: 'Interferon', tr: 'İnterferon' }, desc: { en: '+8% damage', tr: '+%8 hasar' }, fact: { en: 'The cells\' alarm protein: it warns nearby cells and rouses immune cells.', tr: 'Hücrelerin alarm proteini: komşu hücreleri uyarır, bağışıklık hücrelerini harekete geçirir.' }, pill: [0xff6a4a, 0xfff0e8] },
  { id: 'haste', icon: 'clock', color: 0x7affd0, maxLevel: 5, perLevel: { cooldown: 0.06 }, name: { en: 'Vitamin C', tr: 'C Vitamini' }, desc: { en: '−6% cooldowns', tr: '−%6 bekleme süresi' }, fact: { en: 'Helps immune cells work; found in oranges, peppers and kiwis.', tr: 'Bağışıklık hücrelerinin çalışmasına yardım eder; portakal, biber ve kivide bulunur.' }, pill: [0xffa53a, 0xfff4dc] },
  { id: 'bulk', icon: 'heart', color: 0xff4a6a, maxLevel: 5, perLevel: { maxHp: 0.14 }, name: { en: 'Iron', tr: 'Demir' }, desc: { en: '+14% max health', tr: '+%14 azami can' }, fact: { en: 'Needed to build hemoglobin, the protein that carries oxygen in red blood cells.', tr: 'Alyuvarlarda oksijen taşıyan hemoglobinin yapımı için gerekir.' }, pill: [0x9a2a2a, 0xe8d8d0] },
  { id: 'membrane', icon: 'shield', color: 0xc8b28a, maxLevel: 5, perLevel: { armor: 1 }, name: { en: 'Zinc', tr: 'Çinko' }, desc: { en: '+1 armor', tr: '+1 zırh' }, fact: { en: 'Helps skin and mucous membranes, the body\'s first wall, repair themselves.', tr: 'Vücudun ilk duvarı olan deri ve mukozanın onarımına yardım eder.' }, pill: [0x9aa8b8, 0xf0f2f4] },
  { id: 'reach', icon: 'ring', color: 0xffd36a, maxLevel: 5, perLevel: { area: 0.1 }, name: { en: 'Histamine', tr: 'Histamin' }, desc: { en: '+10% area', tr: '+%10 alan' }, fact: { en: 'Widens blood vessels so immune cells reach an infection faster.', tr: 'Damarları genişletir; bağışıklık hücreleri enfeksiyona daha hızlı ulaşır.' }, pill: [0xffd36a, 0xfff6e0] },
  { id: 'velocity', icon: 'arrow', color: 0x6ad0ff, maxLevel: 5, perLevel: { projSpeed: 0.12 }, name: { en: 'Adrenaline', tr: 'Adrenalin' }, desc: { en: '+12% projectile speed', tr: '+%12 mermi hızı' }, fact: { en: 'A hormone that speeds up the heart, so blood flows faster.', tr: 'Kalbi hızlandıran bir hormon; kan daha hızlı akar.' }, pill: [0x6ad0ff, 0xeef8ff] },
  { id: 'duration', icon: 'hourglass', color: 0xb08aff, maxLevel: 5, perLevel: { duration: 0.1 }, name: { en: 'Vitamin D', tr: 'D Vitamini' }, desc: { en: '+10% duration', tr: '+%10 süre' }, fact: { en: 'Your skin makes it in sunlight; it keeps the immune system balanced.', tr: 'Deri güneş ışığında üretir; bağışıklığı dengede tutar.' }, pill: [0xffe04a, 0xfffbe8] },
  { id: 'brood', icon: 'eggs', color: 0xffe8b0, maxLevel: 2, perLevel: { amount: 1 }, name: { en: 'Interleukin-2', tr: 'İnterlökin-2' }, desc: { en: '+1 projectile / instance', tr: '+1 mermi / örnek' }, fact: { en: 'A signal that tells immune cells to multiply.', tr: 'Bağışıklık hücrelerine "çoğalın" diyen sinyal.' }, pill: [0xffe8b0, 0xffffff] },
  { id: 'magnet', icon: 'magnet', color: 0x5affb0, maxLevel: 5, perLevel: { magnet: 0.25 }, name: { en: 'Chemokine', tr: 'Kemokin' }, desc: { en: '+25% pickup range', tr: '+%25 toplama menzili' }, fact: { en: 'A chemical trail that calls immune cells to the infection site.', tr: 'Bağışıklık hücrelerini enfeksiyon bölgesine çağıran kimyasal iz.' }, pill: [0x5ad8b0, 0xf0fff8] },
  { id: 'swiftness', icon: 'wing', color: 0x8affff, maxLevel: 5, perLevel: { moveSpeed: 0.07 }, name: { en: 'Glucose', tr: 'Glikoz' }, desc: { en: '+7% move speed', tr: '+%7 hareket hızı' }, fact: { en: 'Sugar from food: the main fuel every cell burns.', tr: 'Besinlerden gelen şeker: her hücrenin ana yakıtı.' }, pill: [0x8affff, 0xffffff] },
  { id: 'regen', icon: 'plus', color: 0x7aff6a, maxLevel: 5, perLevel: { regen: 0.25 }, name: { en: 'Vitamin K', tr: 'K Vitamini' }, desc: { en: '+0.25 health / s', tr: '+0.25 can / sn' }, fact: { en: 'Lets blood clot, so wounds can close; found in green leafy vegetables.', tr: 'Kanın pıhtılaşmasını sağlar, yaralar kapanır; yeşil yapraklı sebzelerde bulunur.' }, pill: [0x5ab04a, 0xf0f8e8] },
  { id: 'luck', icon: 'eye', color: 0xfff06a, maxLevel: 5, perLevel: { crit: 0.05, luck: 0.06 }, name: { en: 'Vitamin A', tr: 'A Vitamini' }, desc: { en: '+5% crit, +6% luck', tr: '+%5 kritik, +%6 şans' }, fact: { en: 'Keeps eyes healthy and helps the body\'s protective linings.', tr: 'Göz sağlığını korur ve vücudun koruyucu zarlarına yardım eder.' }, pill: [0xff9a3a, 0xfff0e0] },
  { id: 'greed', icon: 'mouth', color: 0xffb36a, maxLevel: 5, perLevel: { greed: 0.08 }, name: { en: 'Memory Cell', tr: 'Hafıza Hücresi' }, desc: { en: '+8% experience', tr: '+%8 deneyim' }, fact: { en: 'Remembers a microbe, so the next fight is much faster: this is how vaccines work.', tr: 'Mikrobu hatırlar, ikinci savaş çok daha hızlı olur: aşılar böyle çalışır.' }, pill: [0xffb36a, 0xffffff] },
  { id: 'growth', icon: 'bloat', color: 0xffa04a, maxLevel: 5, perLevel: { growth: 0.14 }, name: { en: 'Protein', tr: 'Protein' }, desc: { en: '+14% mass gained', tr: '+%14 kazanılan kütle' }, fact: { en: 'Antibodies, like you, are made of protein; eggs, beans and fish supply it.', tr: 'Senin gibi antikorlar da proteinden yapılır; yumurta, baklagil ve balıkta bulunur.' }, pill: [0xe8b080, 0xfff4ec] },
  { id: 'viscosity', icon: 'weight', color: 0xd09060, maxLevel: 3, perLevel: { knockback: 0.25 }, name: { en: 'Fibrin', tr: 'Fibrin' }, desc: { en: '+25% knockback dealt & resisted', tr: '+%25 geri itme ve direnç' }, fact: { en: 'Protein threads that knit a blood clot like a net.', tr: 'Kan pıhtısını bir ağ gibi ören protein iplikleri.' }, pill: [0xd09060, 0xf8eee4] },
  { id: 'fragmentation', icon: 'split', color: 0xffc07a, maxLevel: 3, perLevel: { fragments: 1 }, name: { en: 'Mitosis', tr: 'Mitoz' }, desc: { en: '+1 fragment per split', tr: 'Bölünmede +1 parça' } },
  { id: 'recoil', icon: 'recall', color: 0xffd0a0, maxLevel: 4, perLevel: { recall: 0.3 }, name: { en: 'Rebound', tr: 'Geri Tepme' }, desc: { en: '+30% recombine impact', tr: '+%30 birleşme darbesi' } },
  { id: 'fever', icon: 'flame', color: 0xff5a20, maxLevel: 4, perLevel: { burn: 0.07 }, name: { en: 'Fever', tr: 'Ateş' }, desc: { en: '+7% chance to ignite', tr: '+%7 tutuşturma şansı' }, fact: { en: 'A higher body temperature slows many microbes down and speeds up immune cells.', tr: 'Yüksek vücut ısısı birçok mikrobu yavaşlatır, bağışıklık hücrelerini hızlandırır.' }, pill: [0xff5a20, 0xfff0e0] },
  { id: 'toxin', icon: 'skull', color: 0x8aff3a, maxLevel: 4, perLevel: { poison: 0.08 }, name: { en: 'Perforin', tr: 'Perforin' }, desc: { en: '+8% chance to poison', tr: '+%8 zehirleme şansı' }, fact: { en: 'The protein killer T cells use to punch holes in infected cells.', tr: 'Katil T hücrelerinin enfekte hücreleri delmek için kullandığı protein.' }, pill: [0xc04ab0, 0xfbe8f8] },
  { id: 'frost', icon: 'snow', color: 0xa8e8ff, maxLevel: 4, perLevel: { freeze: 0.05 }, name: { en: 'Cold Compress', tr: 'Soğuk Kompres' }, desc: { en: '+5% chance to freeze', tr: '+%5 dondurma şansı' }, fact: { en: 'Cold narrows vessels and calms swelling.', tr: 'Soğuk damarları daraltır ve şişliği yatıştırır.' }, pill: [0xa8e8ff, 0xffffff] },
  { id: 'conductivity', icon: 'bolt', color: 0x9af0ff, maxLevel: 4, perLevel: { shock: 0.08 }, name: { en: 'Conductive Gel', tr: 'İletken Jel' }, desc: { en: '+8% chance to shock', tr: '+%8 şok şansı' } },
  { id: 'thorns', icon: 'thorn', color: 0xa0ff8a, maxLevel: 4, perLevel: { thorns: 0.6 }, name: { en: 'Barbs', tr: 'Dikencikler' }, desc: { en: 'Reflect 60% of contact damage', tr: 'Temas hasarının %60\'ını yansıt' } },
  { id: 'siphon', icon: 'drop', color: 0xff3a5a, maxLevel: 4, perLevel: { siphon: 0.05 }, name: { en: 'Siphon', tr: 'Sifon' }, desc: { en: '5% chance to heal 2 on kill', tr: 'Öldürmede %5 şansla 2 can' } },
  { id: 'revival', icon: 'egg', color: 0xfff0c0, maxLevel: 1, perLevel: { revival: 1 }, minLevel: 10, name: { en: 'Second Skin', tr: 'İkinci Deri' }, desc: { en: 'Revive once at half health', tr: 'Bir kez yarım canla diril' } },

  // ---------------- medicines: each one is extra crit chance against one class of microbe ----------------
  { id: 'penicillin', medicine: true, icon: 'pill', color: 0x5a9aff, maxLevel: 4, perLevel: { critBacteria: 0.15 }, pill: [0x3a7ad8, 0xf4f4ee],
    name: { en: 'Penicillin', tr: 'Penisilin' }, desc: { en: '+15% crit chance vs bacteria', tr: 'Bakterilere karşı +%15 kritik şansı' },
    fact: { en: 'An antibiotic: stops bacteria building their cell wall (Fleming, 1928). It does nothing to viruses.', tr: 'Bir antibiyotik: bakterinin hücre duvarını kurmasını engeller (Fleming, 1928). Virüslere etki etmez.' } },
  { id: 'oseltamivir', medicine: true, icon: 'pill', color: 0xffd84a, maxLevel: 4, perLevel: { critVirus: 0.15 }, pill: [0xf0c030, 0x9a9aa8],
    name: { en: 'Oseltamivir', tr: 'Oseltamivir' }, desc: { en: '+15% crit chance vs viruses', tr: 'Virüslere karşı +%15 kritik şansı' },
    fact: { en: 'An antiviral for the flu: new viruses get stuck to the cell and cannot spread.', tr: 'Grip için bir antiviral: yeni virüsler hücreye takılı kalır, yayılamaz.' } },
  { id: 'fluconazole', medicine: true, icon: 'pill', color: 0xff8ab0, maxLevel: 4, perLevel: { critFungus: 0.15 }, pill: [0xff7aa8, 0xfff0f4],
    name: { en: 'Fluconazole', tr: 'Flukonazol' }, desc: { en: '+15% crit chance vs fungi', tr: 'Mantarlara karşı +%15 kritik şansı' },
    fact: { en: 'An antifungal: blocks ergosterol, a fat-like building block of the fungal membrane.', tr: 'Bir antifungal: mantar zarının yağ benzeri yapı taşı ergosterolü engeller.' } },
  { id: 'albendazole', medicine: true, icon: 'pill', color: 0xff9a3a, maxLevel: 4, perLevel: { critParasite: 0.15 }, pill: [0xff8a2a, 0xfff4e8],
    name: { en: 'Albendazole', tr: 'Albendazol' }, desc: { en: '+15% crit chance vs parasites', tr: 'Parazitlere karşı +%15 kritik şansı' },
    fact: { en: 'An antiparasitic: worms can no longer take up sugar, so they starve.', tr: 'Bir antiparaziter: solucanlar şeker alamaz hale gelir ve aç kalır.' } },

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
