/**
 * The simulation. Pure TypeScript, no rendering — runs identically in the browser, in node (balance lab) and in tests.
 * Fixed timestep; all randomness from the seeded Rng; presentation is driven only through the Fx queue.
 */
import { Rng, hashString } from '../core/rng.ts';
import { clamp, finite, distSqPointSeg } from '../core/math.ts';
import { SpatialHash } from '../core/spatial.ts';
import { Fx, FxQueue } from '../core/fx.ts';
import { EnemyStore, ProjectileStore, PickupStore, ZoneStore, FragmentStore, PU, ZK, PK } from './stores.ts';
import { WorldLayout } from './worldgen.ts';
import { ABILITIES, ABILITY_BY_ID, abilityStatsAt, maxLevelFor } from '../data/abilities.ts';
import { MUTATIONS, MUTATION_BY_ID, SYNERGIES, ZERO_STATS, type Stats } from '../data/mutations.ts';
import { ENEMIES, ENEMY_INDEX, BOSS_BY_ID, type PathogenKind } from '../data/enemies.ts';
import { CHARACTER_BY_ID, type CharacterDef } from '../data/characters.ts';
import { BIOME_BY_ID, type BiomeDef } from '../data/biomes.ts';
import { PLAYER, RUN, PHASES, FORMATIONS, ELITES, META_UPGRADES, xpForLevel, enemyHpMul, enemyDmgMul, type Phase } from '../data/balance.ts';
import type { Choice, OwnedAbility, RunConfig, Bud, BeamVis } from './types.ts';
import { SRC, DF } from './types.ts';
import { updateAbilities, castLevelBlast } from './combat.ts';
import { Boss, spawnBoss } from './bosses.ts';
import type { RunSummary } from '../data/quests.ts';

export const ABIL_GIDX: Record<string, number> = Object.fromEntries(ABILITIES.map((a, i) => [a.id, i]));

export interface PlayerState {
  x: number; y: number; px: number; py: number; vx: number; vy: number;
  hp: number; maxHp: number; mass: number; coreMass: number; radius: number;
  level: number; xp: number; xpNext: number;
  invuln: number; alive: boolean; facing: number; speed: number; crawl: number;
  slowT: number; slowAmt: number; pullX: number; pullY: number;
  splitCd: number; lastHurtT: number; revives: number;
}

export interface RunStats {
  kills: number; damageTaken: number; firstHitAt: number; xpGained: number; maxMass: number;
  damageBy: Record<string, number>; deathCause: string; evolvedAt: Record<string, number>;
  levelTimes: number[]; peakEnemies: number; peakProjectiles: number; splits: number; recalls: number;
  bestRecallKills: number; bossesKilled: string[]; bossesSeen: string[]; freezes: number; poisons: number;
  fossils: number; chests: number; synergiesFound: string[]; enemiesSeen: string[]; procsDropped: number;
}

const DIRS = new Float32Array(2);

export function srcKey(src: number): string {
  if (src < ABILITIES.length) return ABILITIES[src].id;
  switch (src) {
    case SRC.Slam: return 'slam';
    case SRC.Recall: return 'recall';
    case SRC.Bite: return 'bite';
    case SRC.Status: return 'status';
    case SRC.Network: return 'network';
    case SRC.Thorns: return 'thorns';
    case SRC.Supernova: return 'supernova';
    default: return 'other';
  }
}

export class World {
  readonly cfg: RunConfig;
  readonly rng: Rng;
  readonly layout: WorldLayout;
  readonly biome: BiomeDef;
  readonly character: CharacterDef;
  readonly fx = new FxQueue();
  readonly enemies: EnemyStore;
  readonly proj = new ProjectileStore(RUN.maxProjectiles);
  readonly hostile = new ProjectileStore(RUN.maxHostile);
  readonly pickups = new PickupStore(RUN.maxPickups);
  readonly zones = new ZoneStore(RUN.maxZones);
  readonly frags = new FragmentStore(RUN.maxFragments);
  readonly grid: SpatialHash;
  bosses: Boss[] = [];
  buds: Bud[] = [];
  beams: BeamVis[] = [];
  /** orbiting seeds this tick, flat [x, y, r, abilityIndex]* (presentation only) */
  orbs: number[] = [];
  time = 0;
  tick = 0;
  stamp = 1;
  over = false;
  won = false;
  victoryShown = false;
  player: PlayerState;
  abilities: OwnedAbility[] = [];
  mutations: Record<string, number> = {};
  stats: Stats = { ...ZERO_STATS };
  synergies = new Set<string>();
  pendingLevels = 0;
  choices: Choice[] | null = null;
  chestRewards: Choice[] | null = null;
  pendingChests = 0;
  rerolls = 0;
  banishes = 0;
  banished = new Set<string>();
  view = { w: 13, h: 9 };
  input = { x: 0, y: 0, action: false };
  run: RunStats;
  fossils = 0;
  castCounter = 0;
  procBudget = 0;
  maxEnemies: number;
  bossIntroT = 0;
  activeBoss: Boss | null = null;
  recallActive = false;
  recallMass = 0;
  recallId = 0;
  recallKills = 0;
  recallWindow = 0;
  private spawnAcc = 0;
  private nextFormation = 0;
  private nextElite: number;
  private eliteCount = 0;
  private nextBoss = 0;
  private bossCycle = 0;
  private relocateT = 0;
  private podT = 3;
  private delayed: { t: number; fn: () => void }[] = [];
  private deadList: number[] = [];
  private tmpPos = { x: 0, y: 0 };

  constructor(cfg: RunConfig) {
    this.cfg = cfg;
    this.rng = new Rng(cfg.seed);
    this.biome = BIOME_BY_ID[cfg.biome] ?? BIOME_BY_ID.mossgrave;
    this.character = CHARACTER_BY_ID[cfg.character] ?? CHARACTER_BY_ID.pip;
    this.layout = new WorldLayout(hashString(cfg.seed + ':' + this.biome.id), this.biome);
    this.maxEnemies = cfg.mobile ? RUN.maxEnemiesMobile : RUN.maxEnemies;
    this.enemies = new EnemyStore(this.maxEnemies + 40);
    this.grid = new SpatialHash(2, this.maxEnemies + 40);
    const ch = this.character;
    this.player = {
      x: 0, y: 0, px: 0, py: 0, vx: 0, vy: 0, hp: ch.baseHp, maxHp: ch.baseHp, mass: ch.baseMass, coreMass: ch.baseMass,
      radius: PLAYER.baseRadius, level: 1, xp: 0, xpNext: xpForLevel(1), invuln: 1.5, alive: true, facing: Math.PI / 2, crawl: 0,
      speed: ch.baseSpeed, slowT: 0, slowAmt: 0, pullX: 0, pullY: 0, splitCd: 0, lastHurtT: -9, revives: 0,
    };
    this.run = {
      kills: 0, damageTaken: 0, firstHitAt: 1e9, xpGained: 0, maxMass: ch.baseMass, damageBy: {}, deathCause: '', evolvedAt: {},
      levelTimes: [], peakEnemies: 0, peakProjectiles: 0, splits: 0, recalls: 0, bestRecallKills: 0, bossesKilled: [], bossesSeen: [],
      freezes: 0, poisons: 0, fossils: 0, chests: 0, synergiesFound: [], enemiesSeen: [], procsDropped: 0,
    };
    this.rerolls = 1 + (cfg.meta['m_reroll'] ?? 0);
    this.banishes = (cfg.meta['m_banish'] ?? 0);
    this.nextElite = ELITES.firstAt;
    if (cfg.startTime) {
      this.time = cfg.startTime;
      while (this.nextFormation < FORMATIONS.length && FORMATIONS[this.nextFormation].t < this.time) this.nextFormation++;
      while (this.nextElite < this.time) this.nextElite += ELITES.every;
      while (this.nextBoss < RUN.bossTimes.length && RUN.bossTimes[this.nextBoss] < this.time) this.nextBoss++;
    }
    this.addAbility(ch.startAbility);
    this.recomputeStats();
    this.player.hp = this.player.maxHp;
    this.player.revives = this.stats.revival;
  }

  // =====================================================================================
  // build & stats
  // =====================================================================================
  addAbility(id: string): OwnedAbility | null {
    const def = ABILITY_BY_ID[id];
    if (!def) return null;
    const existing = this.abilities.find((a) => a.def.id === id);
    if (existing) return existing;
    const a: OwnedAbility = { def, level: 1, cd: 0.4, gidx: ABIL_GIDX[id], st: abilityStatsAt(def, 1), rt: { a: 0, b: 0, c: 0, d: 0, active: 0, t: 0 }, casts: 0 };
    this.abilities.push(a);
    if (!this.run.damageBy[id]) this.run.damageBy[id] = 0;
    this.refreshSynergies();
    return a;
  }

  levelAbility(id: string) {
    const a = this.abilities.find((x) => x.def.id === id);
    if (!a) return;
    const max = maxLevelFor(a.def, this.cfg.attune[id] ?? 0);
    if (a.level >= max) return;
    a.level++;
    a.st = abilityStatsAt(a.def, a.level);
  }

  evolve(baseId: string) {
    const a = this.abilities.find((x) => x.def.id === baseId);
    if (!a || !a.def.evolvesInto) return;
    const into = ABILITY_BY_ID[a.def.evolvesInto];
    a.def = into;
    a.level = 1;
    a.gidx = ABIL_GIDX[into.id];
    a.st = abilityStatsAt(into, 1);
    a.rt.active = 0; a.rt.t = 0;
    if (!this.run.damageBy[into.id]) this.run.damageBy[into.id] = 0;
    this.run.evolvedAt[into.id] = this.time;
    this.fx.push(Fx.Evolve, this.player.x, this.player.y, 0, 0, 0, into.id);
    this.refreshSynergies();
  }

  addMutation(id: string) {
    const m = MUTATION_BY_ID[id];
    if (!m) return;
    const lv = this.mutations[id] ?? 0;
    if (lv >= m.maxLevel) return;
    this.mutations[id] = lv + 1;
    const hadRevival = this.stats.revival;
    this.recomputeStats();
    if (this.stats.revival > hadRevival) this.player.revives += this.stats.revival - hadRevival;
    this.refreshSynergies();
  }

  recomputeStats() {
    const s: Stats = { ...ZERO_STATS };
    const addS = (d: Partial<Stats>, mul = 1) => { for (const k in d) { const key = k as keyof Stats; s[key] += (d[key] ?? 0) * mul; } };
    addS(this.character.stats);
    for (const mu of META_UPGRADES) { const r = this.cfg.meta[mu.id] ?? 0; if (r > 0) addS(mu.perRank, Math.min(r, mu.ranks)); }
    for (const id in this.mutations) { const m = MUTATION_BY_ID[id]; if (m) addS(m.perLevel, this.mutations[id]); }
    s.cooldown = Math.min(0.6, s.cooldown);
    s.crit = clamp(s.crit, 0, 0.9);
    this.stats = s;
    this.updateMassDerived();
  }

  /** mass → radius, max hp, speed, pickup range. Called every tick. */
  updateMassDerived() {
    const p = this.player, s = this.stats, ch = this.character;
    p.mass = clamp(finite(p.mass, p.coreMass), 3, PLAYER.massCap);
    p.radius = PLAYER.baseRadius * Math.cbrt(p.mass / 10);
    const oldMax = p.maxHp;
    p.maxHp = Math.max(1, ch.baseHp * (1 + s.maxHp) + (p.mass - 10) * PLAYER.hpPerMass);
    if (p.maxHp > oldMax && oldMax > 0) p.hp += p.maxHp - oldMax;
    p.hp = Math.min(p.hp, p.maxHp);
    const massMul = clamp(1.1 - 0.06 * Math.log2(Math.max(1, p.mass) / 10), 0.74, 1.14);
    p.speed = ch.baseSpeed * (1 + s.moveSpeed) * massMul;
  }

  refreshSynergies() {
    const has = (id: string) => this.abilities.some((a) => a.def.id === id) || (this.mutations[id] ?? 0) > 0;
    for (const syn of SYNERGIES) {
      if (this.synergies.has(syn.id)) continue;
      if (syn.needs.every((n) => n.split('|').some(has))) {
        this.synergies.add(syn.id);
        this.run.synergiesFound.push(syn.id);
        this.fx.push(Fx.Synergy, this.player.x, this.player.y, 0, 0, 0, syn.id);
      }
    }
  }

  has(syn: string) { return this.synergies.has(syn); }
  owns(id: string) { return this.abilities.some((a) => a.def.id === id); }

  dmgMul(): number { return (1 + this.stats.might) * (this.stats.glassBody ? 1.8 : 1); }
  cdMul(): number { return 1 - this.stats.cooldown; }
  areaMul(): number { return 1 + this.stats.area; }
  durMul(): number { return 1 + this.stats.duration; }
  speedMul(): number { return 1 + this.stats.projSpeed; }

  // =====================================================================================
  // main step
  // =====================================================================================
  step(dt: number) {
    if (this.over || this.choices || this.chestRewards) return;
    this.tick++;
    this.time += dt;
    this.procBudget = RUN.procBudgetPerTick;
    const p = this.player;
    p.px = p.x; p.py = p.y;
    const E = this.enemies;
    for (let i = 0; i < E.count; i++) { E.px[i] = E.x[i]; E.py[i] = E.y[i]; }
    for (let i = 0; i < this.proj.count; i++) { this.proj.px[i] = this.proj.x[i]; this.proj.py[i] = this.proj.y[i]; }
    for (let i = 0; i < this.hostile.count; i++) { this.hostile.px[i] = this.hostile.x[i]; this.hostile.py[i] = this.hostile.y[i]; }
    for (let i = 0; i < this.pickups.count; i++) { this.pickups.px[i] = this.pickups.x[i]; this.pickups.py[i] = this.pickups.y[i]; }
    for (let i = 0; i < this.frags.count; i++) { this.frags.px[i] = this.frags.x[i]; this.frags.py[i] = this.frags.y[i]; }
    for (const b of this.bosses) b.savePrev();

    this.grid.rebuild(E.x, E.y, E.count);
    this.orbs.length = 0;
    this.updatePlayer(dt);
    this.updateDirector(dt);
    this.updateEnemies(dt);
    for (const b of this.bosses) if (b.alive) b.update(this, dt);
    updateAbilities(this, dt);
    this.updateProjectiles(dt);
    this.updateHostile(dt);
    this.updateZones(dt);
    this.updateFragments(dt);
    this.updatePickups(dt);
    this.updateDelayed(dt);
    this.sweep();

    this.run.peakEnemies = Math.max(this.run.peakEnemies, E.count);
    this.run.peakProjectiles = Math.max(this.run.peakProjectiles, this.proj.count + this.hostile.count);
    this.run.maxMass = Math.max(this.run.maxMass, p.mass);
    if (this.bossIntroT > 0) this.bossIntroT -= dt;

    if (this.pendingLevels > 0 && !this.choices) this.offerLevelUp();
    else if (this.pendingChests > 0 && !this.choices && !this.chestRewards) this.openChest();
  }

  later(t: number, fn: () => void) { if (this.delayed.length < 256) this.delayed.push({ t, fn }); }

  private updateDelayed(dt: number) {
    for (let i = this.delayed.length - 1; i >= 0; i--) {
      const d = this.delayed[i];
      d.t -= dt;
      if (d.t <= 0) { this.delayed.splice(i, 1); d.fn(); }
    }
  }

  // =====================================================================================
  // player
  // =====================================================================================
  private updatePlayer(dt: number) {
    const p = this.player;
    if (!p.alive) return;
    this.updateMassDerived();
    let ix = finite(this.input.x), iy = finite(this.input.y);
    const il = Math.hypot(ix, iy);
    if (il > 1) { ix /= il; iy /= il; }
    let spd = p.speed;
    if (p.slowT > 0) { p.slowT -= dt; spd *= 1 - p.slowAmt; }
    const tx = ix * spd, ty = iy * spd;
    const massK = clamp((p.mass - 10) / 120, 0, 1);
    const accel = PLAYER.accelSmall + (PLAYER.accelLarge - PLAYER.accelSmall) * massK;
    // slime handling: magnitude and heading are steered separately
    const cur = Math.hypot(p.vx, p.vy), tgt = Math.hypot(tx, ty);
    const accK = tgt >= cur ? accel : accel * PLAYER.glide;
    let mag = cur + (tgt - cur) * (1 - Math.exp(-accK * dt));
    if (tgt > 0.01 && cur > 0.9) {
      const a0 = Math.atan2(p.vy, p.vx), a1 = Math.atan2(ty, tx);
      let da = a1 - a0;
      while (da > Math.PI) da -= Math.PI * 2;
      while (da < -Math.PI) da += Math.PI * 2;
      const turn = PLAYER.turnSmall + (PLAYER.turnLarge - PLAYER.turnSmall) * massK;
      const step = clamp(da, -turn * dt, turn * dt);
      // a near-reversal also bleeds speed: the body squashes against its own momentum before it swings around
      if (Math.abs(da) > 2.5) mag *= 1 - Math.min(0.5, dt * 3);
      const a = a0 + step;
      p.vx = Math.cos(a) * mag; p.vy = Math.sin(a) * mag;
    } else if (tgt > 0.01) {
      // from (almost) standing still: start straight toward the input, no wind-up
      const k = 1 - Math.exp(-accel * dt);
      p.vx += (tx - p.vx) * k; p.vy += (ty - p.vy) * k;
    } else if (cur > 1e-4) {
      p.vx *= mag / cur; p.vy *= mag / cur;
    }
    // amoeboid crawl: a gentle surge/settle rhythm tied to distance travelled (averages out to the same speed)
    p.crawl += Math.hypot(p.vx, p.vy) * dt * 0.9;
    const surge = 1 + PLAYER.crawlPulse * Math.sin(p.crawl * Math.PI * 2);
    p.x += (p.vx * surge + p.pullX) * dt;
    p.y += (p.vy * surge + p.pullY) * dt;
    p.pullX *= Math.exp(-dt * 6); p.pullY *= Math.exp(-dt * 6);
    if (il > 0.1) p.facing = Math.atan2(iy, ix);
    this.tmpPos.x = p.x; this.tmpPos.y = p.y;
    if (this.layout.resolve(this.tmpPos, p.radius * 0.9)) { p.x = this.tmpPos.x; p.y = this.tmpPos.y; }
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) { p.x = p.px; p.y = p.py; p.vx = 0; p.vy = 0; }
    p.invuln = Math.max(0, p.invuln - dt);
    if (this.stats.regen > 0) p.hp = Math.min(p.maxHp, p.hp + this.stats.regen * dt);
    // excess mass slowly evaporates back toward the core
    const excess = p.mass - p.coreMass;
    if (excess > 0) p.mass -= excess * PLAYER.massDecay * dt;
    p.splitCd = Math.max(0, p.splitCd - dt);
    if (this.input.action) { this.input.action = false; this.action(); }
  }

  /** The single optional button: split when whole, recall when fragments are out. */
  action() {
    if (this.frags.count > 0) this.recall();
    else this.split();
  }

  split(): boolean {
    const p = this.player;
    if (p.splitCd > 0 || !p.alive) return false;
    const excess = p.mass - p.coreMass * 0.7;
    if (excess < PLAYER.splitMinExcess) return false;
    const n = clamp(3 + Math.floor(this.stats.fragments), 1, RUN.maxFragments);
    const spend = excess * this.character.splitCost + 2;
    p.mass -= spend;
    const each = spend / n;
    const life = PLAYER.fragmentLife * this.durMul();
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + this.rng.range(-0.2, 0.2);
      this.frags.add(p.x + Math.cos(a) * p.radius, p.y + Math.sin(a) * p.radius, Math.cos(a) * 9, Math.sin(a) * 9, each, life);
    }
    p.splitCd = PLAYER.splitCooldown;
    this.run.splits++;
    this.fx.push(Fx.Split, p.x, p.y, n, spend);
    this.updateMassDerived();
    return true;
  }

  recall(): boolean {
    if (this.frags.count === 0 || this.recallActive) return false;
    this.recallActive = true;
    this.recallMass = 0;
    this.recallId++;
    this.recallKills = 0;
    this.recallWindow = 1.5;
    for (let i = 0; i < this.frags.count; i++) this.frags.state[i] = 1;
    this.run.recalls++;
    this.fx.push(Fx.RecallStart, this.player.x, this.player.y, this.frags.count);
    return true;
  }

  hurtPlayer(amount: number, fromX: number, fromY: number, cause: string): boolean {
    const p = this.player;
    if (!p.alive || p.invuln > 0 || this.bossIntroT > 0) return false;
    let dmg = amount * (this.stats.glassBody ? 1.6 : 1) - this.stats.armor;
    dmg = Math.max(1, finite(dmg, 1));
    p.hp -= dmg;
    p.invuln = PLAYER.invuln;
    p.lastHurtT = this.time;
    this.run.damageTaken += dmg;
    if (this.run.firstHitAt > this.time) this.run.firstHitAt = this.time;
    const dx = p.x - fromX, dy = p.y - fromY, d = Math.hypot(dx, dy) || 1;
    const kb = 3 / (1 + p.mass / 40) / (1 + this.stats.knockback);
    p.vx += (dx / d) * kb * 3; p.vy += (dy / d) * kb * 3;
    this.fx.push(Fx.PlayerHurt, p.x, p.y, dmg, Math.atan2(-dy, -dx), dmg / p.maxHp);
    if (p.hp <= 0) {
      if (p.revives > 0) {
        p.revives--;
        p.hp = p.maxHp * 0.5;
        p.invuln = 2.5;
        this.fx.push(Fx.Revive, p.x, p.y);
        this.explode(p.x, p.y, 7, 200 * this.dmgMul(), SRC.Supernova, 0, 5);
      } else {
        p.hp = 0;
        p.alive = false;
        this.over = true;
        this.run.deathCause = cause;
        this.fx.push(Fx.Death, p.x, p.y);
      }
    }
    return true;
  }

  heal(amount: number) {
    const p = this.player;
    if (!p.alive) return;
    const before = p.hp;
    p.hp = Math.min(p.maxHp, p.hp + amount);
    if (p.hp - before > 0.5) this.fx.push(Fx.Heal, p.x, p.y, p.hp - before);
  }

  gainMass(m: number) {
    const p = this.player;
    p.mass = Math.min(PLAYER.massCap, p.mass + m * (1 + this.stats.growth));
    if (this.stats.gluttony) { p.coreMass = Math.min(160, p.coreMass + m * 0.08); this.heal(m * 0.5); }
  }

  gainXp(v: number) {
    const p = this.player;
    const amt = v * (1 + this.stats.greed);
    p.xp += amt;
    this.run.xpGained += amt;
    let guard = 0;
    while (p.xp >= p.xpNext && guard++ < 50) {
      p.xp -= p.xpNext;
      p.level++;
      p.xpNext = xpForLevel(p.level);
      this.pendingLevels++;
      this.run.levelTimes.push(this.time);
      this.fx.push(Fx.LevelUp, p.x, p.y, p.level);
      p.coreMass = Math.min(120, p.coreMass + 0.35);
      if (this.stats.supernova) castLevelBlast(this);
    }
  }

  // =====================================================================================
  // level up / chests
  // =====================================================================================
  private choicePool(): Choice[] {
    const pool: Choice[] = [];
    const slotsA = this.abilities.length < 6;
    const normalMuts = Object.keys(this.mutations).filter((id) => !MUTATION_BY_ID[id]?.rare && !MUTATION_BY_ID[id]?.medicine).length;
    const slotsM = normalMuts < 6;
    for (const a of this.abilities) {
      if (a.def.evolved) continue;
      const max = maxLevelFor(a.def, this.cfg.attune[a.def.id] ?? 0);
      if (a.level < max) pool.push({ kind: 'ability', id: a.def.id, level: a.level + 1 });
    }
    if (slotsA) {
      for (const def of ABILITIES) {
        if (def.evolved || this.banished.has(def.id)) continue;
        if (this.abilities.some((a) => a.def.id === def.id || a.def.id === def.evolvesInto)) continue;
        if (!def.unlockedByDefault && !this.cfg.unlockedAbilities.includes(def.id)) continue;
        pool.push({ kind: 'ability', id: def.id, level: 1 });
      }
    }
    for (const m of MUTATIONS) {
      if (this.banished.has(m.id)) continue;
      const lv = this.mutations[m.id] ?? 0;
      if (lv >= m.maxLevel) continue;
      if ((m.minLevel ?? 0) > this.player.level) continue;
      if (lv === 0 && !m.rare && !m.medicine && !slotsM) continue;
      pool.push({ kind: 'mutation', id: m.id, level: lv + 1, rare: m.rare });
    }
    return pool;
  }

  private weightOf(c: Choice): number {
    if (c.rare) return 0.05 * (1 + this.stats.luck * 3);
    if (c.kind === 'ability') {
      if (c.level === 1) return this.abilities.length < 3 ? 1.3 : 0.8;
      return 1.25;
    }
    const lv = this.mutations[c.id] ?? 0;
    // owned mutations needed for an evolution are nudged up so builds can come together
    const evoNeed = this.abilities.some((a) => a.def.evolvesWith === c.id);
    return (lv > 0 ? 1.0 : 0.75) * (evoNeed ? 1.6 : 1);
  }

  rollChoices(n: number): Choice[] {
    const pool = this.choicePool();
    const out: Choice[] = [];
    for (let k = 0; k < n && pool.length; k++) {
      const c = this.rng.weighted(pool, (x) => this.weightOf(x));
      if (!c) break;
      out.push(c);
      pool.splice(pool.indexOf(c), 1);
    }
    if (out.length === 0) {
      out.push({ kind: 'heal', id: 'snack', level: 1 });
      out.push({ kind: 'fossil', id: 'fossil', level: 1 });
    }
    return out;
  }

  private offerLevelUp() {
    const n = 3 + (this.rng.chance(0.1 + this.stats.luck * 0.5) ? 1 : 0);
    this.choices = this.rollChoices(n);
  }

  choose(index: number) {
    const c = this.choices?.[index];
    if (!c) return;
    this.applyChoice(c);
    this.choices = null;
    this.pendingLevels = Math.max(0, this.pendingLevels - 1);
    if (this.pendingLevels > 0) this.offerLevelUp();
  }

  reroll(): boolean {
    if (!this.choices || this.rerolls <= 0) return false;
    this.rerolls--;
    this.choices = this.rollChoices(this.choices.length);
    return true;
  }

  banish(index: number): boolean {
    const c = this.choices?.[index];
    if (!c || this.banishes <= 0 || c.level > 1) return false;
    this.banishes--;
    this.banished.add(c.id);
    this.choices = this.rollChoices(this.choices!.length);
    return true;
  }

  skip() {
    if (!this.choices) return;
    this.choices = null;
    this.pendingLevels = Math.max(0, this.pendingLevels - 1);
    this.heal(this.player.maxHp * 0.1);
    if (this.pendingLevels > 0) this.offerLevelUp();
  }

  applyChoice(c: Choice) {
    switch (c.kind) {
      case 'ability': if (c.level === 1) this.addAbility(c.id); else this.levelAbility(c.id); break;
      case 'mutation': this.addMutation(c.id); break;
      case 'evolve': this.evolve(c.id); break;
      case 'heal': this.heal(this.player.maxHp * 0.3); break;
      case 'fossil': this.fossils += 10; this.run.fossils += 10; break;
    }
  }

  evolutionsAvailable(): OwnedAbility[] {
    return this.abilities.filter((a) => !a.def.evolved && a.def.evolvesInto && a.level >= 6 && (this.mutations[a.def.evolvesWith ?? ''] ?? 0) > 0);
  }

  private openChest() {
    this.pendingChests--;
    this.run.chests++;
    const rewards: Choice[] = [];
    const evo = this.evolutionsAvailable();
    if (evo.length) {
      const a = evo[0];
      rewards.push({ kind: 'evolve', id: a.def.id, level: 1 });
    }
    const roll = this.rng.next() + this.stats.luck * 0.3;
    const count = roll > 0.92 ? 5 : roll > 0.6 ? 3 : 1;
    while (rewards.length < count) {
      const pool = this.choicePool().filter((c) => c.level > 1 || c.kind === 'mutation');
      const c = this.rng.weighted(pool, (x) => this.weightOf(x));
      if (!c) { rewards.push({ kind: 'fossil', id: 'fossil', level: 1 }); continue; }
      rewards.push(c);
      this.applyChoice(c);
    }
    if (rewards[0]?.kind === 'evolve') this.applyChoice(rewards[0]);
    this.chestRewards = rewards;
    this.fx.push(Fx.ChestOpen, this.player.x, this.player.y, rewards.length);
  }

  ackChest() { this.chestRewards = null; }

  /** Headless/bot helper: resolve any pending UI decision with a simple heuristic. */
  autoResolve(pick: (choices: Choice[]) => number = () => 0) {
    let guard = 0;
    while ((this.choices || this.chestRewards) && guard++ < 100) {
      if (this.chestRewards) this.ackChest();
      if (this.choices) this.choose(pick(this.choices));
    }
  }

  // =====================================================================================
  // enemy director
  // =====================================================================================
  private phaseAt(t: number): { pop: number; rate: number; ph: Phase } {
    let i = 0;
    while (i < PHASES.length - 1 && PHASES[i + 1].t <= t) i++;
    const a = PHASES[i], b = PHASES[Math.min(PHASES.length - 1, i + 1)];
    const k = b.t > a.t ? clamp((t - a.t) / (b.t - a.t), 0, 1) : 0;
    return { pop: a.pop + (b.pop - a.pop) * k, rate: a.rate + (b.rate - a.rate) * k, ph: a };
  }

  private pickEnemy(ph: Phase): number {
    const ids = Object.keys(ph.weights);
    const id = this.rng.weighted(ids, (x) => ph.weights[x] * (this.biome.enemyMul[x] ?? 1)) ?? 'mite';
    return ENEMY_INDEX[id] ?? 0;
  }

  spawnPoint(margin = 2, bias = 0.5): { x: number; y: number } {
    const p = this.player;
    const w = this.view.w + margin, h = this.view.h + margin;
    for (let tries = 0; tries < 6; tries++) {
      let x: number, y: number;
      const sp = Math.hypot(p.vx, p.vy);
      if (sp > 1 && this.rng.chance(bias)) {
        // ahead of the player's motion, so you run INTO pressure rather than being chased forever
        const a = Math.atan2(p.vy, p.vx) + this.rng.range(-0.7, 0.7);
        const t = Math.min(w / Math.abs(Math.cos(a) || 1e-3), h / Math.abs(Math.sin(a) || 1e-3));
        x = p.x + Math.cos(a) * t; y = p.y + Math.sin(a) * t;
      } else {
        let r = this.rng.next() * 4 * (w + h);
        if (r < 2 * w) { x = p.x - w + r; y = p.y - h; }
        else if ((r -= 2 * w) < 2 * h) { x = p.x + w; y = p.y - h + r; }
        else if ((r -= 2 * h) < 2 * w) { x = p.x + w - r; y = p.y + h; }
        else { r -= 2 * w; x = p.x - w; y = p.y + h - r; }
      }
      if (!this.layout.blocked(x, y, 0.8)) return { x, y };
    }
    return { x: p.x + w, y: p.y };
  }

  spawnEnemy(type: number, x: number, y: number, elite = false): number {
    const E = this.enemies;
    if (E.count >= this.maxEnemies + 30) return -1;
    const def = ENEMIES[type];
    const i = E.add(type, x, y);
    if (i < 0) return -1;
    const hpMul = enemyHpMul(this.time) * (this.cfg.mode === 'endless' ? 1 + Math.max(0, this.time - 810) / 300 : 1);
    E.maxHp[i] = E.hp[i] = def.hp * hpMul * (elite ? ELITES.hpMul : 1);
    E.speed[i] = def.speed * (1 + Math.min(0.35, this.time / 2400)) * this.rng.range(0.92, 1.08);
    E.dmg[i] = def.damage * enemyDmgMul(this.time) * (elite ? 1.5 : 1);
    E.radius[i] = def.radius * (elite ? ELITES.sizeMul : 1);
    E.weight[i] = def.weight * (elite ? 3 : 1);
    E.elite[i] = elite ? 1 : 0;
    E.xp[i] = def.xp * (elite ? 8 : 1);
    E.timer[i] = this.rng.range(0, 2);
    E.aux[i] = this.rng.next();
    if (!this.run.enemiesSeen.includes(def.id)) this.run.enemiesSeen.push(def.id);
    if (elite) this.fx.push(Fx.EliteSpawn, x, y, type);
    return i;
  }

  private updateDirector(dt: number) {
    const t = this.time;
    const { pop, rate, ph } = this.phaseAt(t);
    const E = this.enemies;
    const target = Math.min(pop * (this.activeBoss ? 0.7 : 1), this.maxEnemies);
    const boost = E.count < target * 0.6 ? 2.2 : 1;
    this.spawnAcc += rate * boost * dt;
    let guard = 0;
    while (this.spawnAcc >= 1 && E.count < target && guard++ < 40) {
      this.spawnAcc -= 1;
      const pt = this.spawnPoint();
      this.spawnEnemy(this.pickEnemy(ph), pt.x, pt.y);
    }
    if (E.count >= target) this.spawnAcc = Math.min(this.spawnAcc, 1);

    // scripted formations
    const cycle = this.cfg.mode === 'endless' ? Math.floor(t / 900) : 0;
    while (this.nextFormation < FORMATIONS.length && FORMATIONS[this.nextFormation].t + cycle * 900 <= t) {
      this.formation(FORMATIONS[this.nextFormation]);
      this.nextFormation++;
      if (this.nextFormation >= FORMATIONS.length && this.cfg.mode === 'endless') this.nextFormation = 0;
      break;
    }
    // elites
    if (t >= this.nextElite) {
      this.nextElite += ELITES.every;
      this.eliteCount++;
      const pt = this.spawnPoint(3);
      const type = this.eliteCount % ELITES.stalkerEvery === 0 ? ENEMY_INDEX.stalker : this.pickEnemy(ph);
      this.spawnEnemy(type, pt.x, pt.y, type !== ENEMY_INDEX.stalker);
    }
    // bosses
    const bossT = RUN.bossTimes[this.nextBoss];
    if (bossT !== undefined && t >= bossT + this.bossCycle * 810) {
      const id = RUN.bossIds[this.nextBoss];
      const pt = this.spawnPoint(4, 0);
      const boss = spawnBoss(this, BOSS_BY_ID[id], pt.x, pt.y, 1 + this.bossCycle * 0.9);
      this.bosses.push(boss);
      this.activeBoss = boss;
      this.bossIntroT = 2.2;
      if (!this.run.bossesSeen.includes(id)) this.run.bossesSeen.push(id);
      this.fx.push(Fx.BossIntro, pt.x, pt.y, 0, 0, 0, id);
      this.nextBoss++;
      if (this.nextBoss >= RUN.bossTimes.length && this.cfg.mode === 'endless') { this.nextBoss = 0; this.bossCycle++; }
    }
    // keep pressure: relocate stragglers that fell far behind
    this.relocateT -= dt;
    if (this.relocateT <= 0) {
      this.relocateT = 0.5;
      const far = Math.max(this.view.w, this.view.h) * 2.3 + 4;
      const p = this.player;
      for (let i = 0; i < E.count; i++) {
        if (E.hp[i] <= 0 || E.elite[i]) continue;
        const dx = E.x[i] - p.x, dy = E.y[i] - p.y;
        if (dx * dx + dy * dy > far * far) {
          const pt = this.spawnPoint(2, 0.8);
          E.x[i] = E.px[i] = pt.x; E.y[i] = E.py[i] = pt.y;
          E.state[i] = 0;
        }
      }
    }
    // breakable bloom pods to give the map texture
    this.podT -= dt;
    if (this.podT <= 0) {
      this.podT = 9 + this.rng.range(0, 6);
      let pods = 0;
      for (let i = 0; i < this.pickups.count; i++) if (this.pickups.kind[i] === PU.Pod) pods++;
      if (pods < 4) { const pt = this.spawnPoint(-1, 0.7); this.pickups.add(PU.Pod, pt.x, pt.y, 1); }
    }
  }

  private formation(f: (typeof FORMATIONS)[number]) {
    const type = ENEMY_INDEX[f.enemy] ?? 0;
    const p = this.player;
    const R = Math.max(this.view.w, this.view.h) + 2;
    switch (f.kind) {
      case 'ring':
        for (let k = 0; k < f.count; k++) { const a = (k / f.count) * Math.PI * 2; this.spawnEnemy(type, p.x + Math.cos(a) * R, p.y + Math.sin(a) * R * 0.8); }
        break;
      case 'swarm': {
        const a = this.rng.angle();
        for (let k = 0; k < f.count; k++) this.spawnEnemy(type, p.x + Math.cos(a) * R + this.rng.range(-2, 2), p.y + Math.sin(a) * R + this.rng.range(-2, 2));
        break;
      }
      case 'stampede': {
        const side = this.rng.sign();
        for (let k = 0; k < f.count; k++) {
          const i = this.spawnEnemy(type, p.x + side * (this.view.w + 3), p.y + (k - f.count / 2) * 1.6);
          if (i >= 0) { this.enemies.state[i] = 1; this.enemies.timer[i] = 0.5 + k * 0.05; this.enemies.aux[i] = side > 0 ? Math.PI : 0; }
        }
        break;
      }
      case 'pincer':
        for (let k = 0; k < f.count; k++) {
          const s = k % 2 ? 1 : -1;
          this.spawnEnemy(type, p.x + s * (this.view.w + 2) + this.rng.range(-1, 1), p.y + this.rng.range(-this.view.h, this.view.h));
        }
        break;
    }
  }

  // =====================================================================================
  // enemies
  // =====================================================================================
  private updateEnemies(dt: number) {
    const E = this.enemies, p = this.player, n = E.count;
    const fr = this.frags;
    for (let i = 0; i < n; i++) {
      if (E.hp[i] <= 0) continue;
      const def = ENEMIES[E.type[i]];
      E.age[i] += dt;
      E.flash[i] = Math.max(0, E.flash[i] - dt * 6);
      E.slamCd[i] -= dt; E.cdA[i] -= dt; E.cdB[i] -= dt; E.cdC[i] -= dt;
      // ---- status effects ----
      if (E.burnT[i] > 0 || E.poisonT[i] > 0) {
        E.dotTick[i] -= dt;
        if (E.dotTick[i] <= 0) {
          E.dotTick[i] = 0.5;
          let d = 0;
          if (E.burnT[i] > 0) d += E.burnDps[i] * 0.5;
          if (E.poisonT[i] > 0) d += E.poisonDps[i] * 0.5;
          if (d > 0) this.damageEnemy(i, d, SRC.Status, E.x[i], E.y[i], 0, 2, 0);
          if (E.hp[i] <= 0) continue;
        }
        E.burnT[i] -= dt; E.poisonT[i] -= dt;
      }
      if (E.slowT[i] > 0) E.slowT[i] -= dt;
      if (E.shockT[i] > 0) E.shockT[i] -= dt;
      if (E.buffT[i] > 0) E.buffT[i] -= dt;
      const frozen = E.freezeT[i] > 0;
      if (frozen) E.freezeT[i] -= dt;
      const stunned = E.stunT[i] > 0;
      if (stunned) E.stunT[i] -= dt;

      // ---- target: player, or a nearer fragment (distraction) ----
      let tx = p.x, ty = p.y;
      let tdx = tx - E.x[i], tdy = ty - E.y[i];
      let td = Math.hypot(tdx, tdy) || 0.001;
      if (fr.count > 0 && td > 2) {
        for (let f = 0; f < fr.count; f++) {
          if (fr.state[f] !== 0) continue;
          const fdx = fr.x[f] - E.x[i], fdy = fr.y[f] - E.y[i];
          const fd = Math.hypot(fdx, fdy);
          if (fd < 5 && fd < td * 0.7) { tx = fr.x[f]; ty = fr.y[f]; tdx = fdx; tdy = fdy; td = fd || 0.001; }
        }
      }
      let mx = tdx / td, my = tdy / td;
      let spd = E.speed[i] * (E.buffT[i] > 0 ? 1.3 : 1) * (E.slowT[i] > 0 ? 1 - E.slowAmt[i] : 1);
      if (frozen || stunned) spd = 0;

      // ---- behaviour ----
      if (!frozen && !stunned) switch (def.behavior) {
        case 'flank': {
          // swing wide, then cut in — approaches from the side the player is not looking at
          const side = E.aux[i] < 0.5 ? 1 : -1;
          const w = clamp((td - 2) / 6, 0, 1) * 0.9;
          const ox = -my * side, oy = mx * side;
          mx = mx * (1 - w) + ox * w; my = my * (1 - w) + oy * w;
          const l = Math.hypot(mx, my) || 1; mx /= l; my /= l;
          break;
        }
        case 'charge':
        case 'stalker': {
          const isStalker = def.behavior === 'stalker';
          E.timer[i] -= dt;
          if (E.state[i] === 0) {
            if (td < (isStalker ? 9 : 7) && E.timer[i] <= 0 && td > 1.5) { E.state[i] = 1; E.timer[i] = isStalker ? 0.55 : 0.75; E.aux[i] = Math.atan2(tdy, tdx); this.fx.push(Fx.Telegraph, E.x[i], E.y[i], 1, E.aux[i], isStalker ? 9 : 7); }
          } else if (E.state[i] === 1) {
            spd = 0;
            E.aux[i] = Math.atan2(tdy, tdx) * 0.15 + E.aux[i] * 0.85; // slight tracking while winding up
            if (E.timer[i] <= 0) { E.state[i] = 2; E.timer[i] = isStalker ? 0.45 : 0.6; }
          } else if (E.state[i] === 2) {
            mx = Math.cos(E.aux[i]); my = Math.sin(E.aux[i]);
            spd = E.speed[i] * (isStalker ? 6 : 4.5);
            if (E.timer[i] <= 0) { E.state[i] = 3; E.timer[i] = 0.8; }
          } else {
            spd *= 0.3;
            if (E.timer[i] <= 0) { E.state[i] = 0; E.timer[i] = isStalker ? 2.5 : 1.5; }
          }
          break;
        }
        case 'ranged': {
          E.timer[i] -= dt;
          const want = 6.5;
          if (td < want - 1) { mx = -mx; my = -my; }
          else if (td < want + 1.5) { const s = E.aux[i] < 0.5 ? 1 : -1; const ox = -my * s, oy = mx * s; mx = ox; my = oy; spd *= 0.6; }
          if (E.timer[i] <= 0 && td < 9.5) {
            E.timer[i] = 3.7 + this.rng.range(0, 1.3);
            const lead = 0.35;
            const ax = tx + p.vx * lead - E.x[i], ay = ty + p.vy * lead - E.y[i];
            const al = Math.hypot(ax, ay) || 1;
            const h = this.hostile.add(PK.Glob, E.x[i], E.y[i], (ax / al) * 6.3, (ay / al) * 6.3, 2.6, E.dmg[i], 0.26);
            if (h >= 0) this.fx.push(Fx.EnemyShoot, E.x[i], E.y[i], 0, Math.atan2(ay, ax));
          }
          break;
        }
        case 'exploder': {
          if (E.state[i] === 0 && td < 1.7) { E.state[i] = 1; E.timer[i] = 0.85; this.fx.push(Fx.Telegraph, E.x[i], E.y[i], 2, 0, 2.3); }
          if (E.state[i] === 1) {
            spd *= 0.35;
            E.timer[i] -= dt;
            E.flash[i] = 0.5 + 0.5 * Math.sin(E.timer[i] * 40);
            if (E.timer[i] <= 0) { this.popcapBlast(i); continue; }
          }
          break;
        }
        case 'mold': {
          E.timer[i] -= dt;
          if (E.timer[i] <= 0) {
            E.timer[i] = 1.7;
            const z = this.zones.add(ZK.Mold, E.x[i], E.y[i], 1.1 + E.radius[i], 6, E.dmg[i] * 0.4, 0.5, 1);
            if (z < 0) E.timer[i] = 3;
          }
          break;
        }
        case 'support': {
          // hover at a distance, singing buffs into the crowd
          if (td < 5) { mx = -mx; my = -my; }
          E.timer[i] -= dt;
          if (E.timer[i] <= 0) {
            E.timer[i] = 3;
            this.grid.query(E.x[i], E.y[i], 4, (j) => { if (j !== i && E.hp[j] > 0) { E.buffT[j] = 3; E.hp[j] = Math.min(E.maxHp[j], E.hp[j] + E.maxHp[j] * 0.08); } });
            this.fx.push(Fx.Pulse, E.x[i], E.y[i], 4, 1);
          }
          break;
        }
        case 'tank':
        case 'chase':
        case 'splitter':
        case 'swarmling':
        case 'shield':
        case 'leech':
        default:
          break;
      }

      // integrate
      E.vx[i] *= Math.exp(-7 * dt); E.vy[i] *= Math.exp(-7 * dt);
      let nx = E.x[i] + (mx * spd + E.vx[i]) * dt;
      let ny = E.y[i] + (my * spd + E.vy[i]) * dt;
      if (spd > 0.05) { E.fx[i] = E.fx[i] * 0.85 + mx * 0.15; E.fy[i] = E.fy[i] * 0.85 + my * 0.15; }
      // separation (soft crowd)
      const ri = E.radius[i];
      let sepX = 0, sepY = 0, cnt = 0;
      this.grid.query(nx, ny, ri * 2 + 0.4, (j) => {
        if (j === i || E.hp[j] <= 0) return;
        const dx = nx - E.x[j], dy = ny - E.y[j];
        const min = ri + E.radius[j];
        const d2 = dx * dx + dy * dy;
        if (d2 < min * min && d2 > 1e-6) {
          const d = Math.sqrt(d2);
          const push = (min - d) / d * (E.weight[j] / (E.weight[i] + E.weight[j]));
          sepX += dx * push; sepY += dy * push;
          if (++cnt >= 6) return true;
        }
      });
      nx += sepX * 0.6; ny += sepY * 0.6;
      if (this.layout.resolveFast(nx, ny, ri, DIRS)) { nx = DIRS[0]; ny = DIRS[1]; }
      E.x[i] = finite(nx, E.px[i]); E.y[i] = finite(ny, E.py[i]);

      // ---- contact with player ----
      if (!p.alive) continue;
      const cdx = p.x - E.x[i], cdy = p.y - E.y[i];
      const reach = p.radius + ri;
      const cd2 = cdx * cdx + cdy * cdy;
      if (cd2 < reach * reach) {
        if (!frozen) {
          if (def.behavior === 'leech') {
            // drinks mass instead of blood
            const drink = 3.2 * dt;
            if (p.mass > p.coreMass * 0.6) { p.mass -= drink; E.radius[i] = Math.min(def.radius * 1.6, E.radius[i] + drink * 0.02); E.hp[i] = Math.min(E.maxHp[i] * 1.5, E.hp[i] + drink * 4); }
            if (E.cdC[i] <= 0) { E.cdC[i] = 0.8; this.hurtPlayer(E.dmg[i], E.x[i], E.y[i], def.id); }
          } else if (this.hurtPlayer(E.dmg[i], E.x[i], E.y[i], def.id)) {
            if (this.stats.thorns > 0) {
              const mul = this.has('barbedbulk') ? 1 : this.stats.thorns;
              this.damageEnemy(i, E.dmg[i] * mul * 2, SRC.Thorns, p.x, p.y, 0.5, 1, 0);
              this.fx.push(Fx.Thorns, E.x[i], E.y[i]);
            }
          }
        }
        // body slam — mass is a weapon
        if (E.slamCd[i] <= 0 && E.hp[i] > 0) {
          E.slamCd[i] = PLAYER.slamInterval;
          const relV = Math.hypot(p.vx, p.vy);
          const slam = (PLAYER.slamBase + p.mass * PLAYER.slamPerMass) * (0.6 + relV * 0.1) * (this.has('barbedbulk') ? 2 : 1);
          this.damageEnemy(i, slam, SRC.Slam, p.x, p.y, 1.2 + p.mass * 0.02, 0, DF.Crit);
          this.fx.push(Fx.Slam, E.x[i], E.y[i], slam);
        }
        // overlap resolution so the player is never stuck inside crowds
        const d = Math.sqrt(cd2) || 0.001;
        const push = (reach - d) * (p.mass / (p.mass + E.weight[i] * 6));
        E.x[i] -= (cdx / d) * push; E.y[i] -= (cdy / d) * push;
      }
    }
  }

  private popcapBlast(i: number) {
    const E = this.enemies;
    const x = E.x[i], y = E.y[i];
    const dmg = E.dmg[i];
    E.hp[i] = 0;
    this.markDead(i);
    this.fx.push(Fx.Explosion, x, y, 2.3, 1);
    const p = this.player;
    if (Math.hypot(p.x - x, p.y - y) < 2.3 + p.radius * 0.5) this.hurtPlayer(dmg, x, y, 'popcap');
    // friendly fire: popcaps hurt their own crowd (chain reactions!)
    this.stamp++;
    this.grid.query(x, y, 2.6, (j) => {
      if (j === i || E.hp[j] <= 0 || E.stamp[j] === this.stamp) return;
      E.stamp[j] = this.stamp;
      if (Math.hypot(E.x[j] - x, E.y[j] - y) < 2.3 + E.radius[j]) this.damageEnemy(j, dmg * 1.5, SRC.Env, x, y, 2, 1, 0);
    });
  }

  // =====================================================================================
  // damage
  // =====================================================================================
  /** crit chance against one class of microbe: the base chance plus that class's medicine (capped at 95%) */
  critChance(kind: PathogenKind): number {
    const s = this.stats;
    const extra = kind === 'virus' ? s.critVirus : kind === 'bacteria' ? s.critBacteria : kind === 'fungus' ? s.critFungus : s.critParasite;
    return Math.min(0.95, s.crit + extra);
  }

  /**
   * Damage pipeline: base × (1 + Σ additive might) × Π multipliers (glass body, shock, corrosion, shatter) × crit.
   * `depth` bounds proc recursion; procs beyond RUN.maxProcDepth or the per-tick budget are dropped.
   */
  damageEnemy(i: number, base: number, src: number, sx: number, sy: number, kb: number, depth: number, flags: number): boolean {
    const E = this.enemies;
    if (E.hp[i] <= 0) return false;
    let dmg = finite(base);
    if (dmg <= 0) return false;
    if (src < 200) dmg *= this.dmgMul();
    else if (src === SRC.Slam || src === SRC.Recall || src === SRC.Bite) dmg *= this.dmgMul();
    if (E.shockT[i] > 0) dmg *= 1.25;
    if (E.poisonT[i] > 0 && this.has('corrosion')) dmg *= 1.2;
    if ((flags & DF.Shatter) && E.freezeT[i] > 0) { dmg *= 3; E.freezeT[i] = 0; }
    const def = ENEMIES[E.type[i]];
    if (def.behavior === 'shield') {
      const dx = sx - E.x[i], dy = sy - E.y[i], d = Math.hypot(dx, dy) || 1;
      if ((dx / d) * E.fx[i] + (dy / d) * E.fy[i] > 0.35) dmg *= 0.3;
    }
    let crit = false;
    if ((flags & DF.Crit || src < 200) && this.rng.chance(this.critChance(def.kind))) { dmg *= this.stats.critMult; crit = true; }
    const dealt = Math.min(dmg, E.hp[i]);
    E.hp[i] -= dmg;
    E.flash[i] = 1;
    const key = srcKey(src);
    this.run.damageBy[key] = (this.run.damageBy[key] ?? 0) + dealt;
    // knockback
    if (kb > 0) {
      const dx = E.x[i] - sx, dy = E.y[i] - sy, d = Math.hypot(dx, dy) || 1;
      const f = (kb * 6 * (1 + this.stats.knockback)) / E.weight[i];
      E.vx[i] += (dx / d) * f; E.vy[i] += (dy / d) * f;
    }
    // statuses
    if (depth < 3) {
      const s = this.stats;
      if (flags & DF.Burn || (s.burn > 0 && this.rng.chance(s.burn))) { E.burnT[i] = 3; E.burnDps[i] = Math.max(E.burnDps[i], dmg * 0.35); }
      if (flags & DF.Poison || (s.poison > 0 && this.rng.chance(s.poison))) { if (E.poisonT[i] <= 0) this.run.poisons++; E.poisonT[i] = 5; E.poisonDps[i] = Math.max(E.poisonDps[i], dmg * 0.25); }
      if (s.freeze > 0 && E.freezeT[i] <= 0 && this.rng.chance(s.freeze) && !E.elite[i]) { E.freezeT[i] = 1.4; this.run.freezes++; this.fx.push(Fx.Freeze, E.x[i], E.y[i]); }
      if (s.shock > 0 && this.rng.chance(s.shock)) E.shockT[i] = 2;
      if (flags & DF.Slow) { E.slowT[i] = 1.5; E.slowAmt[i] = Math.max(E.slowAmt[i], 0.45); }
      if (flags & DF.Root) { E.slowT[i] = 0.6; E.slowAmt[i] = 0.92; }
      if (flags & DF.Stun && !E.elite[i]) E.stunT[i] = 0.6;
      if (flags & DF.Drain) this.heal(dmg * 0.02);
    }
    this.fx.push(crit ? Fx.Crit : Fx.Hit, E.x[i], E.y[i], dmg, Math.atan2(E.y[i] - sy, E.x[i] - sx), src);
    if (E.hp[i] <= 0) { this.killEnemy(i, src, depth); return true; }
    return false;
  }

  private markDead(i: number) {
    this.deadList.push(i);
  }

  private killEnemy(i: number, src: number, depth: number) {
    const E = this.enemies, p = this.player;
    const def = ENEMIES[E.type[i]];
    const x = E.x[i], y = E.y[i];
    E.hp[i] = 0;
    this.markDead(i);
    this.run.kills++;
    if (this.recallWindow > 0) this.recallKills++;
    const dist = Math.hypot(x - p.x, y - p.y);
    const engulf = src === SRC.Slam || src === SRC.Recall || dist < p.radius + 1.1;
    this.fx.push(Fx.Kill, x, y, E.radius[i], E.type[i], engulf ? 1 : 0);
    if (engulf) {
      this.gainMass(E.xp[i] * PLAYER.absorbMassPerXp + 0.4);
      this.gainXp(E.xp[i]);
      this.fx.push(Fx.Absorb, x, y, E.xp[i], E.type[i], E.elite[i]);
    } else {
      this.dropXp(x, y, E.xp[i]);
      if (this.rng.chance(def.biomass)) this.pickups.add(PU.Biomass, x + this.rng.range(-0.3, 0.3), y + this.rng.range(-0.3, 0.3), PLAYER.biomassMass);
    }
    if (E.elite[i]) {
      this.pickups.add(PU.Chest, x, y, 1);
      this.pickups.add(PU.Fossil, x + 0.6, y, 5);
    }
    if (def.behavior === 'splitter') {
      for (let k = 0; k < 2; k++) {
        const j = this.spawnEnemy(ENEMY_INDEX.twinlet, x + (k ? 0.4 : -0.4), y);
        if (j >= 0) { E.vx[j] = (k ? 4 : -4); }
      }
    }
    if (def.behavior === 'exploder' && E.state[i] !== 2) {
      E.state[i] = 2;
      // dying popcaps still pop, but weaker and they don't hurt the player
      this.fx.push(Fx.Explosion, x, y, 1.8, 1);
      this.stamp++;
      const st = this.stamp;
      this.grid.query(x, y, 2.2, (j) => {
        if (j === i || E.hp[j] <= 0 || E.stamp[j] === st) return;
        E.stamp[j] = st;
        if (Math.hypot(E.x[j] - x, E.y[j] - y) < 1.8 + E.radius[j] && depth < 4) this.damageEnemy(j, E.dmg[i] * 1.2 + 8, SRC.Env, x, y, 1.5, depth + 1, 0);
      });
    }
    // on-kill procs (bounded)
    const s = this.stats;
    if (s.siphon > 0 && this.rng.chance(s.siphon)) this.heal(2);
    if (s.hollowHeart && this.frags.count < RUN.maxFragments && this.rng.chance(0.04) && depth < RUN.maxProcDepth) {
      this.frags.add(x, y, 0, 0, 1.5, PLAYER.fragmentLife * 0.6);
    }
    // feeding wells
    for (let z = 0; z < this.zones.count; z++) {
      if (this.zones.kind[z] === ZK.Well && (this.zones.flags[z] & 1) && Math.hypot(this.zones.x[z] - x, this.zones.y[z] - y) < this.zones.r[z]) {
        this.gainMass(E.xp[i] * 0.4);
        this.fx.push(Fx.Absorb, x, y, E.xp[i], E.type[i], 0);
        break;
      }
    }
    if (src < ABILITIES.length && ABILITIES[src].flags?.includes('splitOnKill') && depth < RUN.maxProcDepth && this.procBudget > 0) {
      this.procBudget -= 2;
      for (let k = 0; k < 2; k++) {
        const a = this.rng.angle();
        const pi = this.proj.add(PK.Homing, x, y, Math.cos(a) * 9, Math.sin(a) * 9, 1.6, 10, 0.18);
        if (pi >= 0) { this.proj.abil[pi] = src; this.proj.depth[pi] = depth + 1; this.proj.flags[pi] = 1; }
      }
    } else if (src < ABILITIES.length && ABILITIES[src].flags?.includes('splitOnKill')) this.run.procsDropped++;
  }

  dropXp(x: number, y: number, v: number) {
    const PUk = this.pickups;
    if (PUk.count > 1150) this.mergeXp();
    PUk.add(PU.Xp, x + this.rng.range(-0.2, 0.2), y + this.rng.range(-0.2, 0.2), v);
  }

  /** Too many shards on the floor: far ones condense into one big shard (value preserved). */
  private mergeXp() {
    const P = this.pickups, p = this.player;
    let sum = 0, mx = 0, my = 0, first = true;
    for (let i = P.count - 1; i >= 0; i--) {
      if (P.kind[i] !== PU.Xp || P.state[i] !== 0) continue;
      if (Math.hypot(P.x[i] - p.x, P.y[i] - p.y) < 14) continue;
      if (first) { mx = P.x[i]; my = P.y[i]; first = false; }
      sum += P.value[i];
      P.remove(i);
    }
    if (sum > 0) P.add(PU.Xp, mx, my, sum);
  }

  /** Area damage to enemies and bosses. Returns hit count. */
  explode(x: number, y: number, r: number, dmg: number, src: number, depth: number, kb: number, flags = 0): number {
    const E = this.enemies;
    this.stamp++;
    const st = this.stamp;
    let hits = 0;
    this.grid.query(x, y, r + 1, (j) => {
      if (E.hp[j] <= 0 || E.stamp[j] === st) return;
      E.stamp[j] = st;
      const dx = E.x[j] - x, dy = E.y[j] - y;
      const rr = r + E.radius[j];
      if (dx * dx + dy * dy < rr * rr) { this.damageEnemy(j, dmg, src, x, y, kb, depth, flags); hits++; }
    });
    for (const b of this.bosses) if (b.alive) hits += b.hitCircle(this, x, y, r, dmg, src) ? 1 : 0;
    return hits;
  }

  /** Damage along a thick segment (beams, lashes, recall paths). */
  damageSegment(ax: number, ay: number, bx: number, by: number, width: number, dmg: number, src: number, depth: number, kb: number, flags: number, stampOverride = 0): number {
    const E = this.enemies;
    const st = stampOverride || ++this.stamp;
    const cx = (ax + bx) / 2, cy = (ay + by) / 2;
    const half = Math.hypot(bx - ax, by - ay) / 2 + width + 1;
    let hits = 0;
    this.grid.query(cx, cy, half, (j) => {
      if (E.hp[j] <= 0 || E.stamp[j] === st) return;
      const rr = width + E.radius[j];
      if (distSqPointSeg(E.x[j], E.y[j], ax, ay, bx, by) < rr * rr) {
        E.stamp[j] = st;
        this.damageEnemy(j, dmg, src, ax, ay, kb, depth, flags);
        hits++;
      }
    });
    for (const b of this.bosses) if (b.alive) hits += b.hitSegment(this, ax, ay, bx, by, width, dmg, src) ? 1 : 0;
    return hits;
  }

  /** Nearest living enemy or boss body within r. Writes into out; returns true if found. */
  nearestTarget(x: number, y: number, r: number, out: { x: number; y: number; i: number; boss: Boss | null }, excludeStamp = 0): boolean {
    const E = this.enemies;
    let best = r * r, found = false;
    this.grid.query(x, y, r, (j) => {
      if (E.hp[j] <= 0 || (excludeStamp && E.stamp[j] === excludeStamp)) return;
      const dx = E.x[j] - x, dy = E.y[j] - y;
      const d2 = dx * dx + dy * dy;
      if (d2 < best) { best = d2; out.x = E.x[j]; out.y = E.y[j]; out.i = j; out.boss = null; found = true; }
    });
    for (const b of this.bosses) {
      if (!b.alive || b.introT > 0) continue;
      const hit = b.nearestPoint(x, y);
      const d2 = (hit.x - x) ** 2 + (hit.y - y) ** 2;
      if (d2 < best) { best = d2; out.x = hit.x; out.y = hit.y; out.i = -1; out.boss = b; found = true; }
    }
    return found;
  }

  // =====================================================================================
  // projectiles
  // =====================================================================================
  private updateProjectiles(dt: number) {
    const P = this.proj, E = this.enemies;
    const tgt = { x: 0, y: 0, i: -1, boss: null as Boss | null };
    for (let i = 0; i < P.count; i++) {
      P.life[i] -= dt;
      if (P.life[i] <= 0) { this.projDead(i); continue; }
      if (P.kind[i] === PK.Homing) {
        // steer toward the nearest prey, re-acquiring when the target dies
        if (this.nearestTarget(P.x[i], P.y[i], 9, tgt)) {
          const dx = tgt.x - P.x[i], dy = tgt.y - P.y[i], d = Math.hypot(dx, dy) || 1;
          const sp = P.speed[i];
          const turn = 1 - Math.exp(-dt * 7);
          P.vx[i] += ((dx / d) * sp - P.vx[i]) * turn;
          P.vy[i] += ((dy / d) * sp - P.vy[i]) * turn;
        }
      }
      P.x[i] += P.vx[i] * dt;
      P.y[i] += P.vy[i] * dt;
      const r = P.radius[i];
      let dead = false;
      this.grid.query(P.x[i], P.y[i], r + 1, (j) => {
        if (E.hp[j] <= 0) return;
        const dx = E.x[j] - P.x[i], dy = E.y[j] - P.y[i];
        const rr = r + E.radius[j];
        if (dx * dx + dy * dy > rr * rr) return;
        if (P.hasHit(i, E.uid[j])) return;
        P.markHit(i, E.uid[j]);
        const flags = (P.flags[i] & 2 ? DF.Poison : 0) | DF.Crit;
        this.damageEnemy(j, P.dmg[i], P.abil[i], P.x[i] - P.vx[i] * 0.05, P.y[i] - P.vy[i] * 0.05, P.knock[i], P.depth[i], flags);
        this.onProjHit(i, E.x[j], E.y[j]);
        if (P.pierce[i] > 0) { P.pierce[i]--; return; }
        if (P.bounce[i] > 0) { this.bounceProj(i, E.uid[j]); return; }
        dead = true;
        return true;
      });
      if (!dead) {
        for (const b of this.bosses) {
          if (!b.alive) continue;
          if (b.hitCircle(this, P.x[i], P.y[i], r, P.dmg[i], P.abil[i], true)) {
            this.onProjHit(i, P.x[i], P.y[i]);
            if (P.pierce[i] > 0) P.pierce[i]--; else dead = true;
            break;
          }
        }
      }
      if (dead) this.projDead(i);
    }
    // compact
    for (let i = P.count - 1; i >= 0; i--) if (P.life[i] <= -100) P.remove(i);
  }

  private bounceProj(i: number, uid: number) {
    const P = this.proj, E = this.enemies;
    P.bounce[i]--;
    const t = { x: 0, y: 0, i: -1, boss: null as Boss | null };
    this.stamp++;
    // exclude the one we just hit
    for (let j = 0; j < E.count; j++) if (E.uid[j] === uid) { E.stamp[j] = this.stamp; break; }
    if (this.nearestTarget(P.x[i], P.y[i], 6, t, this.stamp)) {
      const dx = t.x - P.x[i], dy = t.y - P.y[i], d = Math.hypot(dx, dy) || 1;
      P.vx[i] = (dx / d) * P.speed[i]; P.vy[i] = (dy / d) * P.speed[i];
      P.life[i] = Math.max(P.life[i], 0.6);
    }
  }

  private onProjHit(i: number, x: number, y: number) {
    const P = this.proj;
    const ab = P.abil[i] < ABILITIES.length ? ABILITIES[P.abil[i]] : null;
    if (!ab || P.depth[i] >= RUN.maxProcDepth || this.procBudget <= 0) return;
    if (ab.flags?.includes('shards') && P.pierce[i] === 0 && P.bounce[i] === 0) {
      this.procBudget -= 2;
      for (let k = 0; k < 2; k++) {
        const a = Math.atan2(P.vy[i], P.vx[i]) + (k ? 0.6 : -0.6);
        const s = this.proj.add(PK.Shard, x, y, Math.cos(a) * 12, Math.sin(a) * 12, 0.35, P.dmg[i] * 0.4, 0.12);
        if (s >= 0) { this.proj.abil[s] = P.abil[i]; this.proj.depth[s] = P.depth[i] + 1; }
      }
    }
    if (ab.flags?.includes('shatter')) {
      this.procBudget -= 3;
      for (let k = 0; k < 3; k++) {
        const a = this.rng.angle();
        const s = this.proj.add(PK.Shard, x, y, Math.cos(a) * 11, Math.sin(a) * 11, 0.3, P.dmg[i] * 0.35, 0.12);
        if (s >= 0) { this.proj.abil[s] = P.abil[i]; this.proj.depth[s] = P.depth[i] + 1; }
      }
    }
  }

  private projDead(i: number) { this.proj.life[i] = -100; }

  private updateHostile(dt: number) {
    const H = this.hostile, p = this.player, F = this.frags;
    for (let i = H.count - 1; i >= 0; i--) {
      H.life[i] -= dt;
      H.x[i] += H.vx[i] * dt; H.y[i] += H.vy[i] * dt;
      if (H.life[i] <= 0 || this.layout.blocked(H.x[i], H.y[i], 0.05)) { H.remove(i); continue; }
      const rr = p.radius + H.radius[i];
      if (p.alive && (p.x - H.x[i]) ** 2 + (p.y - H.y[i]) ** 2 < rr * rr) {
        this.hurtPlayer(H.dmg[i], H.x[i] - H.vx[i], H.y[i] - H.vy[i], 'projectile');
        this.fx.push(Fx.Splat, H.x[i], H.y[i], 0.4, H.kind[i]);
        H.remove(i);
        continue;
      }
      for (let f = 0; f < F.count; f++) {
        const fr = 0.3 + Math.cbrt(F.mass[f]) * 0.2;
        if ((F.x[f] - H.x[i]) ** 2 + (F.y[f] - H.y[i]) ** 2 < (fr + H.radius[i]) ** 2) { F.hp[f] -= H.dmg[i]; H.life[i] = 0; break; }
      }
    }
  }

  // =====================================================================================
  // zones
  // =====================================================================================
  private updateZones(dt: number) {
    const Z = this.zones, E = this.enemies, p = this.player;
    for (let z = Z.count - 1; z >= 0; z--) {
      Z.life[z] -= dt;
      const kind = Z.kind[z];
      if (Z.hostile[z]) {
        const inside = p.alive && Math.hypot(p.x - Z.x[z], p.y - Z.y[z]) < Z.r[z] + p.radius * 0.4;
        if (kind === ZK.Mold || kind === ZK.Root) {
          if (inside) {
            p.slowT = 0.2; p.slowAmt = kind === ZK.Root ? 0.55 : 0.35;
            Z.tickT[z] -= dt;
            if (Z.tickT[z] <= 0 && Z.dmg[z] > 0) { Z.tickT[z] = Z.tick[z]; this.hurtPlayer(Z.dmg[z], Z.x[z], Z.y[z], 'mold'); }
          }
        } else if (kind === ZK.Bramble) {
          if (inside) this.hurtPlayer(Z.dmg[z], Z.x[z], Z.y[z], 'bramble');
        } else if (kind === ZK.Telegraph && Z.life[z] <= 0) {
          this.fx.push(Fx.Explosion, Z.x[z], Z.y[z], Z.r[z], 2);
          if (inside) this.hurtPlayer(Z.dmg[z], Z.x[z], Z.y[z], 'boss');
          if (Z.flags[z] & 1) this.zones.add(ZK.Root, Z.x[z], Z.y[z], Z.r[z] * 0.9, 3, 0, 1, 1);
        } else if (kind === ZK.Shockline && Z.life[z] <= 0) {
          if (p.alive && distSqPointSeg(p.x, p.y, Z.x[z], Z.y[z], Z.ax[z], Z.ay[z]) < (Z.r[z] + p.radius) ** 2) this.hurtPlayer(Z.dmg[z], Z.x[z], Z.y[z], 'boss');
        }
      } else {
        if (kind === ZK.Trail || kind === ZK.Well) {
          const isWell = kind === ZK.Well;
          if (isWell) {
            // gravity: pull prey inward
            const pr = Z.r[z] * 1.7;
            this.grid.query(Z.x[z], Z.y[z], pr, (j) => {
              if (E.hp[j] <= 0 || E.elite[j]) return;
              const dx = Z.x[z] - E.x[j], dy = Z.y[z] - E.y[j], d = Math.hypot(dx, dy);
              if (d < pr && d > 0.2) { const f = (5.5 / E.weight[j]) * dt * 6; E.vx[j] += (dx / d) * f; E.vy[j] += (dy / d) * f; }
            });
          }
          Z.tickT[z] -= dt;
          if (Z.tickT[z] <= 0) {
            Z.tickT[z] = Z.tick[z];
            let flags = 0;
            if (kind === ZK.Trail) flags |= (Z.flags[z] & 2 ? DF.Root : DF.Slow) | (Z.flags[z] & 4 ? DF.Burn : 0);
            this.explode(Z.x[z], Z.y[z], Z.r[z], Z.dmg[z], Z.abil[z], Z.depth[z] + 1, 0, flags);
          }
          if (Z.life[z] <= 0 && isWell && (Z.flags[z] & 2)) {
            // collapse burst (Event Horizon / Implosion)
            this.fx.push(Fx.Explosion, Z.x[z], Z.y[z], Z.r[z] * 1.4, 3);
            this.explode(Z.x[z], Z.y[z], Z.r[z] * 1.4, Z.dmg[z] * 8, Z.abil[z], Z.depth[z] + 1, 3);
          }
        } else if (kind === ZK.Bomb && Z.life[z] <= 0) {
          this.fx.push(Fx.Explosion, Z.x[z], Z.y[z], Z.r[z], 0);
          this.explode(Z.x[z], Z.y[z], Z.r[z], Z.dmg[z], Z.abil[z], Z.depth[z] + 1, 1.8);
          if ((Z.flags[z] & 1) && Z.depth[z] < RUN.maxProcDepth && this.procBudget > 0) {
            this.procBudget -= 2;
            for (let k = 0; k < 2; k++) {
              const a = this.rng.angle(), d = this.rng.range(1.2, 2.2);
              const nz = this.zones.add(ZK.Bomb, Z.x[z] + Math.cos(a) * d, Z.y[z] + Math.sin(a) * d, Z.r[z] * 0.7, 0.45, Z.dmg[z] * 0.5, 0, 0);
              if (nz >= 0) { this.zones.abil[nz] = Z.abil[z]; this.zones.depth[nz] = Z.depth[z] + 1; this.zones.flags[nz] = 1; }
            }
          }
        }
      }
      if (Z.life[z] <= 0) Z.remove(z);
    }
  }

  // =====================================================================================
  // fragments
  // =====================================================================================
  private updateFragments(dt: number) {
    const F = this.frags, E = this.enemies, p = this.player;
    const tgt = { x: 0, y: 0, i: -1, boss: null as Boss | null };
    if (this.recallWindow > 0) {
      this.recallWindow -= dt;
      if (this.recallWindow <= 0) this.run.bestRecallKills = Math.max(this.run.bestRecallKills, this.recallKills);
    }
    let anyOut = false;
    for (let f = F.count - 1; f >= 0; f--) {
      const fr = 0.3 + Math.cbrt(F.mass[f]) * 0.22;
      if (F.state[f] === 0) {
        anyOut = true;
        F.life[f] -= dt;
        if (F.life[f] <= 0) { F.state[f] = 1; if (!this.recallActive) { this.recallActive = true; this.recallMass = 0; this.recallId++; this.recallKills = 0; this.recallWindow = 1.5; this.fx.push(Fx.RecallStart, p.x, p.y, F.count); } }
        let tx: number, ty: number, sp = PLAYER.fragmentSpeed * (1 + this.stats.moveSpeed);
        if (this.nearestTarget(F.x[f], F.y[f], 7, tgt)) { tx = tgt.x; ty = tgt.y; }
        else { const a = (F.id[f] * 2.39996) + this.time * 0.6; tx = p.x + Math.cos(a) * 2.6; ty = p.y + Math.sin(a) * 2.6; sp *= 0.8; }
        const dx = tx - F.x[f], dy = ty - F.y[f], d = Math.hypot(dx, dy) || 1;
        const k = 1 - Math.exp(-dt * 5);
        F.vx[f] += ((dx / d) * sp - F.vx[f]) * k;
        F.vy[f] += ((dy / d) * sp - F.vy[f]) * k;
        F.x[f] += F.vx[f] * dt; F.y[f] += F.vy[f] * dt;
        // bite
        F.cd[f] -= dt;
        if (F.cd[f] <= 0) {
          let bit = false;
          this.grid.query(F.x[f], F.y[f], fr + 1, (j) => {
            if (E.hp[j] <= 0) return;
            const rr = fr + E.radius[j];
            if ((E.x[j] - F.x[f]) ** 2 + (E.y[j] - F.y[f]) ** 2 < rr * rr) {
              this.damageEnemy(j, 3 + F.mass[f] * 0.9, SRC.Bite, F.x[f], F.y[f], 0.4, 1, DF.Crit);
              F.hp[f] -= E.dmg[j] * 0.35;
              bit = true;
            }
          });
          if (bit) F.cd[f] = 0.45;
        }
        // brood swarm: fragments spit like buds
        if (this.has('broodswarm')) {
          F.shoot[f] -= dt;
          if (F.shoot[f] <= 0 && this.nearestTarget(F.x[f], F.y[f], 7, tgt)) {
            F.shoot[f] = 1.1;
            const dx2 = tgt.x - F.x[f], dy2 = tgt.y - F.y[f], d2 = Math.hypot(dx2, dy2) || 1;
            const s = this.proj.add(PK.Bud, F.x[f], F.y[f], (dx2 / d2) * 13, (dy2 / d2) * 13, 0.8, 6 + F.mass[f], 0.14);
            if (s >= 0) this.proj.abil[s] = ABIL_GIDX['mimic'];
          }
        }
        // collect shards for the mother
        for (let q = 0; q < this.pickups.count; q++) {
          if (this.pickups.state[q] !== 0 || this.pickups.kind[q] > PU.Biomass) continue;
          if ((this.pickups.x[q] - F.x[f]) ** 2 + (this.pickups.y[q] - F.y[f]) ** 2 < 1.3) this.pickups.state[q] = 1;
        }
        if (F.hp[f] <= 0) { this.fragmentDies(f); continue; }
      } else {
        // recall: fly home, cutting through everything on the way
        const dx = p.x - F.x[f], dy = p.y - F.y[f], d = Math.hypot(dx, dy) || 1;
        const sp = PLAYER.recallSpeed;
        F.vx[f] = (dx / d) * sp; F.vy[f] = (dy / d) * sp;
        const ox = F.x[f], oy = F.y[f];
        F.x[f] += F.vx[f] * dt; F.y[f] += F.vy[f] * dt;
        const pathDmg = (PLAYER.pathBase + F.mass[f] * PLAYER.pathPerMass) * (1 + this.stats.recall);
        const rid = this.recallId;
        this.grid.query((ox + F.x[f]) / 2, (oy + F.y[f]) / 2, fr + sp * dt + 1, (j) => {
          if (E.hp[j] <= 0 || E.recallStamp[j] === rid) return;
          const rr = fr + 0.25 + E.radius[j];
          if (distSqPointSeg(E.x[j], E.y[j], ox, oy, F.x[f], F.y[f]) < rr * rr) {
            E.recallStamp[j] = rid;
            this.damageEnemy(j, pathDmg, SRC.Recall, ox, oy, 0.8, 1, DF.Crit);
          }
        });
        if (this.has('gravrecall')) {
          this.grid.query(F.x[f], F.y[f], 3, (j) => {
            if (E.hp[j] <= 0) return;
            E.vx[j] += (dx / d) * 18 * dt * 6 / E.weight[j]; E.vy[j] += (dy / d) * 18 * dt * 6 / E.weight[j];
          });
        }
        if (d < p.radius + sp * dt) {
          this.recallMass += F.mass[f] * PLAYER.recallReturn;
          if (this.owns('volatile') || this.owns('chaindet')) {
            const a = this.abilities.find((x) => x.def.id === 'volatile' || x.def.id === 'chaindet')!;
            this.explode(F.x[f], F.y[f], 2, a.st.damage * 0.6, a.gidx, 1, 1.5);
            this.fx.push(Fx.Explosion, F.x[f], F.y[f], 2, 0);
          }
          F.remove(f);
        }
      }
    }
    // lightning network between fragments
    if (anyOut && this.has('network')) {
      const a = this.abilities.find((x) => x.def.id === 'static' || x.def.id === 'storm');
      if (a && (this.tick % 15) === 0) {
        const dmg = a.st.damage * 0.45;
        let lx = p.x, ly = p.y;
        for (let f = 0; f < F.count; f++) {
          if (F.state[f] !== 0) continue;
          this.damageSegment(lx, ly, F.x[f], F.y[f], 0.35, dmg, SRC.Network, 1, 0.1, 0);
          lx = F.x[f]; ly = F.y[f];
        }
      }
    }
    if (this.recallActive && F.count === 0) {
      this.recallActive = false;
      this.recallImpact(this.recallMass);
      if (this.stats.twinSoul) { const m = this.recallMass; this.later(0.3, () => this.recallImpact(m * 0.7)); }
    }
  }

  private fragmentDies(f: number) {
    const F = this.frags;
    if (this.owns('volatile') || this.owns('chaindet')) {
      const a = this.abilities.find((x) => x.def.id === 'volatile' || x.def.id === 'chaindet')!;
      this.explode(F.x[f], F.y[f], 2.2, a.st.damage, a.gidx, 1, 1.5);
      this.fx.push(Fx.Explosion, F.x[f], F.y[f], 2.2, 0);
    }
    this.fx.push(Fx.Splat, F.x[f], F.y[f], 0.6, 99);
    F.remove(f);
    if (F.count === 0 && !this.recallActive) this.recallMass = 0;
  }

  private recallImpact(mass: number) {
    const p = this.player;
    p.mass += mass;
    this.updateMassDerived();
    const r = 2.2 + Math.sqrt(Math.max(0, mass)) * 0.42;
    const dmg = (PLAYER.recallBase + mass * PLAYER.recallPerMass) * (1 + this.stats.recall);
    this.explode(p.x, p.y, r, dmg, SRC.Recall, 0, 3 + mass * 0.05, DF.Crit);
    this.fx.push(Fx.RecallImpact, p.x, p.y, r, mass);
    if (this.abilities.some((a) => a.def.id === 'storm')) {
      // lightning rods discharge on homecoming
      this.explode(p.x, p.y, r * 1.3, dmg * 0.4, ABIL_GIDX['storm'], 1, 0, 0);
    }
  }

  // =====================================================================================
  // pickups
  // =====================================================================================
  private updatePickups(dt: number) {
    const P = this.pickups, p = this.player;
    const magnet = (PLAYER.pickupBase + p.radius * 1.2) * (1 + this.stats.magnet);
    for (let i = P.count - 1; i >= 0; i--) {
      P.age[i] += dt;
      const kind = P.kind[i];
      const dx = p.x - P.x[i], dy = p.y - P.y[i];
      const d = Math.hypot(dx, dy) || 0.001;
      if (kind === PU.Pod) {
        if (p.alive && d < p.radius + 0.7) { this.popPod(i); continue; }
        if (d > 60) P.remove(i);
        continue;
      }
      if (P.state[i] === 0) {
        if (kind === PU.Chest || kind === PU.Heal || kind === PU.Vacuum || kind === PU.Fossil) {
          if (d < p.radius + 0.6) { this.collect(i); continue; }
          if (d < magnet * 0.6) P.state[i] = 1;
        } else if (d < magnet) {
          P.state[i] = 1;
          // anticipation: a tiny hop away before being sucked in
          P.vx[i] = (-dx / d) * 2.5; P.vy[i] = (-dy / d) * 2.5;
        }
      } else {
        const acc = 55 + P.age[i] * 2;
        P.vx[i] += (dx / d) * acc * dt; P.vy[i] += (dy / d) * acc * dt;
        const sp = Math.hypot(P.vx[i], P.vy[i]);
        const max = 26;
        if (sp > max) { P.vx[i] *= max / sp; P.vy[i] *= max / sp; }
        P.x[i] += P.vx[i] * dt; P.y[i] += P.vy[i] * dt;
        if (d < p.radius + 0.25 || Math.hypot(p.x - P.x[i], p.y - P.y[i]) < p.radius + 0.25) { this.collect(i); continue; }
      }
    }
  }

  private collect(i: number) {
    const P = this.pickups, p = this.player;
    const v = P.value[i], x = P.x[i], y = P.y[i];
    switch (P.kind[i]) {
      case PU.Xp: this.gainXp(v); this.fx.push(Fx.XpPickup, x, y, v); break;
      case PU.Biomass: this.gainMass(v); this.heal(v * 0.4); this.fx.push(Fx.Absorb, x, y, v, 255, 0); break;
      case PU.Heal: this.heal(p.maxHp * 0.3); break;
      case PU.Vacuum:
        for (let k = 0; k < P.count; k++) if (P.kind[k] === PU.Xp) P.state[k] = 1;
        this.fx.push(Fx.Vacuum, x, y);
        break;
      case PU.Chest: this.pendingChests++; break;
      case PU.Fossil: this.fossils += v; this.run.fossils += v; this.fx.push(Fx.XpPickup, x, y, v, 1); break;
    }
    P.remove(i);
  }

  private popPod(i: number) {
    const P = this.pickups;
    const x = P.x[i], y = P.y[i];
    P.remove(i);
    this.fx.push(Fx.PodPop, x, y);
    const r = this.rng.next();
    if (r < 0.35) P.add(PU.Heal, x, y, 1);
    else if (r < 0.5) P.add(PU.Vacuum, x, y, 1);
    else if (r < 0.8) P.add(PU.Fossil, x, y, 3);
    else P.add(PU.Biomass, x, y, PLAYER.biomassMass * 2);
  }

  // =====================================================================================
  // cleanup
  // =====================================================================================
  private sweep() {
    if (this.deadList.length === 0) return;
    const E = this.enemies;
    // remove highest indices first so swap-remove never moves a pending-dead entry into a lower slot unnoticed
    this.deadList.sort((a, b) => b - a);
    let last = -1;
    for (const i of this.deadList) {
      if (i === last) continue;
      last = i;
      if (i < E.count && E.hp[i] <= 0) E.remove(i);
    }
    this.deadList.length = 0;
    // safety net: anything still dead (e.g. killed twice) gets cleaned
    for (let i = E.count - 1; i >= 0; i--) if (E.hp[i] <= 0) E.remove(i);
  }

  bossDefeated(b: Boss) {
    this.run.bossesKilled.push(b.def.id);
    this.pendingChests += 1;
    this.fossils += b.def.id === 'firstdrop' ? 80 : b.def.id === 'devourer' ? 40 : 20;
    this.run.fossils += b.def.id === 'firstdrop' ? 80 : b.def.id === 'devourer' ? 40 : 20;
    for (let k = 0; k < 24; k++) this.dropXp(b.x + this.rng.range(-3, 3), b.y + this.rng.range(-3, 3), 6);
    this.pickups.add(PU.Vacuum, b.x, b.y, 1);
    this.pickups.add(PU.Chest, b.x + 1, b.y, 1); // bosses always drop a cocoon (evolution chance)
    if (this.activeBoss === b) this.activeBoss = this.bosses.find((x) => x.alive && x !== b) ?? null;
    if (b.def.id === 'firstdrop' && this.cfg.mode !== 'endless') {
      this.won = true;
      this.fx.push(Fx.Victory, this.player.x, this.player.y);
      this.later(2.5, () => { this.over = true; });
    }
  }

  summary(): RunSummary {
    return {
      won: this.won, endless: this.cfg.mode === 'endless', time: this.time, kills: this.run.kills, level: this.player.level,
      maxMass: this.run.maxMass, damageTaken: this.run.damageTaken, firstHitAt: Math.min(this.run.firstHitAt, this.time),
      evolved: Object.keys(this.run.evolvedAt), synergies: [...this.run.synergiesFound], bossesKilled: [...this.run.bossesKilled],
      bossesSeen: [...this.run.bossesSeen], biome: this.biome.id, character: this.character.id, splits: this.run.splits,
      recalls: this.run.recalls, bestRecallKills: Math.max(this.run.bestRecallKills, this.recallKills), fossils: this.run.fossils + Math.floor(this.run.kills / 40) + Math.floor(this.time / 30),
      seed: this.cfg.seed, damageByAbility: { ...this.run.damageBy }, freezes: this.run.freezes, poisons: this.run.poisons,
    };
  }
}
