import './ui/style.css';
import * as THREE from 'three';
import { Stage, QUALITY, type QualityName, type Quality } from './render/stage.ts';
import { Environment } from './render/environment.ts';
import { Amberling } from './render/amber.ts';
import { GelField } from './render/gelfield.ts';
import { CreatureRenderer } from './render/creatures.ts';
import { EntityRenderer } from './render/entities.ts';
import { BossRenderer } from './render/bossview.ts';
import { Particles, Rings, Decals, FlashLights, Gibs } from './render/vfx.ts';
import { makeRadialTexture } from './render/textures.ts';
import { World } from './sim/world.ts';
import { WorldLayout } from './sim/worldgen.ts';
import { Bot, type BotProfile } from './sim/bot.ts';
import type { RunConfig, RunMode } from './sim/types.ts';
import { Fx, type FxEvent } from './core/fx.ts';
import { hashString } from './core/rng.ts';
import { ABILITIES } from './data/abilities.ts';
import { ENEMIES } from './data/enemies.ts';
import { BIOME_BY_ID } from './data/biomes.ts';
import { SKIN_BY_ID } from './data/characters.ts';
import { SYNERGIES, MUTATION_BY_ID } from './data/mutations.ts';
import type { Choice } from './sim/types.ts';
import { ABILITY_BY_ID } from './data/abilities.ts';
import { RUN } from './data/balance.ts';
import { load, store, defaultSave, recordRun, attunements, unlockedAbilities, buyMeta, refundMeta, type SaveData } from './persist/save.ts';
import { audio } from './audio/audio.ts';
import { Input } from './input/input.ts';
import { UI } from './ui/ui.ts';
import { setLang, t, tl } from './ui/i18n.ts';
import { srcKey } from './sim/world.ts';

/**
 * Game controller: owns the state machine (menu → playing ⇄ paused/levelup/chest → results), the fixed-timestep
 * simulation loop with render interpolation, and the translation of simulation events into juice
 * (particles, rings, decals, lights, camera trauma, hit-stop, slow-mo, sound, floating numbers).
 *
 * QA / capture URL params: ?q=<quality>&autoplay=<botProfile>&seed=<s>&char=<id>&biome=<id>&skin=<id>&t=<startTime>
 *   &mode=<normal|endless>&lang=<tr|en>&manual (frames advance only through window.__step for deterministic capture)
 */

type State = 'menu' | 'playing' | 'paused' | 'levelup' | 'chest' | 'results';

const params = new URLSearchParams(location.search);
const canvas = document.getElementById('c') as HTMLCanvasElement;
const uiRoot = document.getElementById('ui') as HTMLElement;
const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;

let save: SaveData = load();
setLang((params.get('lang') as 'tr' | 'en') ?? save.settings.lang);

function pickQuality(): Quality {
  const forced = params.get('q') as QualityName | null;
  if (forced && QUALITY[forced]) return QUALITY[forced];
  const s = save.settings.quality;
  if (s !== 'auto') return QUALITY[s];
  return isTouch || Math.min(window.innerWidth, window.innerHeight) < 600 ? QUALITY.medium : QUALITY.high;
}

let quality = pickQuality();
const stage = new Stage(canvas, quality, { preserveDrawingBuffer: params.has('manual') });
const input = new Input(canvas);
let state: State = 'menu';
let world: World | null = null;
let env: Environment | null = null;
let envKey = '';
let gel: GelField | null = null;
const lastTrail = new THREE.Vector2(NaN, NaN);
const amber = new Amberling();
const heroSky = new THREE.Color(), heroGround = new THREE.Color();
stage.scene.add(amber.root);

// ------------------------------------------------------------------------------------------------- presentation pools
const shadowTex = makeRadialTexture(64, 1.6);
const creatures = new CreatureRenderer(RUN.maxEnemies + 40, shadowTex);
const entities = new EntityRenderer({ proj: RUN.maxProjectiles, hostile: RUN.maxHostile, pickups: RUN.maxPickups, zones: RUN.maxZones, frags: RUN.maxFragments });
const bossView = new BossRenderer();
const sparks = new Particles(quality.particles, false);
const goo = new Particles(Math.round(quality.particles * 0.5), true);
const rings = new Rings(28);
const gibs = new Gibs(quality.name === 'battery' ? 40 : 160);
const decals = new Decals(quality.name === 'battery' ? 60 : 160);
const flashes = new FlashLights(quality.name === 'low' || quality.name === 'battery' ? 0 : 2, stage.scene);
const gameGroup = new THREE.Group();
gameGroup.add(gibs.group, creatures.group, entities.group, bossView.group, sparks.points, goo.points, rings.group, decals.mesh);
stage.scene.add(gameGroup);
goo.onLand = (x, z, s, r, g, b) => {
  // landed goo joins the floor gel: the hero's red into its channel, everything else is microbe slime
  if (gel) gel.splat(x, z, s * 2.0, 0.22, r > g * 1.8 && r > b * 1.5 ? 0 : 1);
  else if (Math.random() < 0.5) decals.add(x, z, s * 2.2, tmpC.setRGB(r * 0.8, g * 0.8, b * 0.8), 10);
};
const tmpC = new THREE.Color();
// the creature's own trace: sticky footprints that fade, and drips from its tail / snapping strands
const prints = new Decals(quality.name === 'battery' ? 36 : 120);
gameGroup.add(prints.mesh);
const PRINT = new THREE.Color(0x4a060c);
amber.onFootPlant = (x, z, size, impact) => {
  if (gel) gel.splat(x, z, size * 1.9, 0.4 + Math.min(0.4, impact * 0.25), 0);
  else if (state !== 'menu') prints.add(x, z, size, PRINT, 2.6);
};
amber.onDrip = (x, y, z, size) => goo.emit(x, y, z, (Math.random() - 0.5) * 0.4, -0.5, (Math.random() - 0.5) * 0.4, 0.9, size * 2.2, AMBER_DRIP, 14, 0.5, false);
const AMBER_DRIP = new THREE.Color(0xd8202a);
entities.trail = (x, y, z, c, size) => sparks.emit(x, y, z, 0, 0.3, 0, 0.16, size, c, 0, 4);

// ------------------------------------------------------------------------------------------------- ui
const ui = new UI(uiRoot, {
  save: () => save,
  persist: () => { store(save); },
  startRun: (o) => startRun(o.mode, o.seed),
  choose: (i) => { if (!world) return; const c = world.choices?.[i]; world.choose(i); swallowChoice(c); afterChoice(); },
  reroll: () => { if (world?.reroll()) ui.showLevelUp(world, world.choices!); },
  banish: (i) => { if (world?.banish(i)) { if (world.choices) ui.showLevelUp(world, world.choices); else afterChoice(); } },
  skip: () => { world?.skip(); afterChoice(); },
  ackChest: () => { world?.ackChest(); afterChoice(); },
  resume: () => resume(),
  pause: () => pause(),
  giveUp: () => { if (world) { world.player.hp = 0; world.run.deathCause = 'giveup'; world.over = true; } resume(); },
  toMenu: () => toMenu(),
  action: () => input.queueAction(),
  applySettings: () => applySettings(),
  previewSkin: (skin, acc) => amber.setSkin(SKIN_BY_ID[skin] ?? SKIN_BY_ID.amber, acc),
  buy: (id) => { const ok = buyMeta(save, id); if (ok) { store(save); audio.play('chest'); } return ok; },
  refund: () => { refundMeta(save); store(save); },
  resetSave: () => { save = defaultSave(); store(save); setLang(save.settings.lang); amber.setSkin(SKIN_BY_ID.amber, 'sprout'); },
  sfx: (n) => { audio.unlock(); audio.play(n); },
  setLang: (l) => { save.settings.lang = l; setLang(l); store(save); },
});
input.onNav = (dx, dy, c, b) => { if (state !== 'playing') ui.nav(dx, dy, c, b); };

function applySettings() {
  const s = save.settings;
  audio.volume.master = s.master; audio.volume.sfx = s.sfx; audio.volume.music = s.music;
  audio.applyVolume();
  stage.shakeScale = s.shake;
  const q = pickQuality();
  if (q.name !== quality.name) { quality = q; stage.setQuality(q); envKey = ''; }
}
applySettings();

// unlock audio on first interaction (autoplay policy)
const unlockAudio = () => { audio.unlock(); if (state === 'menu') audio.startMusic(); };
window.addEventListener('pointerdown', unlockAudio);
window.addEventListener('keydown', unlockAudio);

// ------------------------------------------------------------------------------------------------- environment
function ensureEnv(biomeId: string, layout: WorldLayout, key: string) {
  if (key === envKey && env) return;
  env?.dispose();
  const biome = BIOME_BY_ID[biomeId] ?? BIOME_BY_ID.mossgrave;
  env = new Environment(stage.renderer, stage.scene, biome, layout, { shadows: quality.shadows, shadowSize: quality.shadowSize, propRadius: quality.propRadius, motes: quality.motes, lanternLights: quality.lanternLights, variants: quality.variants });
  envKey = key;
  gel?.dispose();
  // the living gel layer (battery mode falls back to cheap footprint decals)
  gel = quality.name === 'battery' ? null : new GelField(env.gel, quality.name === 'low' ? 128 : 256);
  lastTrail.set(NaN, NaN);
}

// ------------------------------------------------------------------------------------------------- run lifecycle
let bot: Bot | null = null;
let acc = 0;
let hitStop = 0;
let timeScale = 1;
let timeScaleTarget = 1;
let runStartedAt = 0;
let tutorialT = 0;
let deathCause = '';
let resultsShown = false;
let overT = 0;
let numbersThisFrame = 0;
const dmgAcc = new Map<number, { sum: number; x: number; y: number; crit: boolean }>();
let dmgFlushT = 0;
function flushDamageNumbers(dt: number) {
  dmgFlushT -= dt;
  if (dmgFlushT > 0) return;
  dmgFlushT = 0.17;
  if (!dmgAcc.size) return;
  const list = [...dmgAcc.values()].sort((a, b) => b.sum - a.sum).slice(0, 5);
  dmgAcc.clear();
  for (const b of list) {
    const [sx, sy, vis] = toScreen(b.x, 1.1, b.y);
    if (vis) ui.damageNumber(sx, sy, String(Math.max(1, Math.round(b.sum))), b.crit ? 'crit' : '');
  }
}
let hurtPulse = 0;
let flashPulse = 0;

function startRun(mode: RunMode, seed: string) {
  audio.unlock();
  ui.closeOverlay();
  const sel = save.selected;
  const cfg: RunConfig = {
    seed, character: params.get('char') ?? sel.character, biome: params.get('biome') ?? sel.biome, mode,
    meta: save.meta, attune: attunements(save), unlockedAbilities: unlockedAbilities(save), mobile: isTouch,
    startTime: params.has('t') ? Number(params.get('t')) : undefined,
  };
  world = new World(cfg);
  refreshHeroBuild(world);
  ensureEnv(world.biome.id, world.layout, 'run:' + seed + ':' + world.biome.id + ':' + quality.name);
  const skin = params.get('skin') ?? sel.skin;
  amber.setSkin(SKIN_BY_ID[skin] ?? SKIN_BY_ID.amber, sel.accessory);
  amber.revive();
  sparks.clear(); goo.clear(); gibs.clear(); gel?.clear(stage.renderer);
  ui.clearFloating();
  acc = 0; hitStop = 0; timeScale = 1; timeScaleTarget = 1; resultsShown = false; deathCause = ''; overT = 0;
  runStartedAt = performance.now();
  const ap = params.get('autoplay') as BotProfile | null;
  bot = ap ? new Bot(ap, hashString(seed)) : null;
  state = 'playing';
  // QA: fast-forward a real bot-played run (no rendering) so late-game captures show an authentic build
  const ff = Number(params.get('ff') ?? 0);
  if (bot && ff > 0) {
    const step = 1 / RUN.tickRate;
    while (world.time < ff && !world.over) {
      bot.act(world, step);
      world.view.w = viewExt.w; world.view.h = viewExt.h;
      world.step(step);
      world.fx.clear();
      if (world.choices || world.chestRewards) world.autoResolve((c) => bot!.pick(world!, c));
    }
  }
  stage.updateCamera(0, world.player.x, world.player.y, 0, 0, world.player.radius, true);
  ui.showHud(true, isTouch);
  tutorialT = save.seenTutorial || bot ? 0 : 9;
  if (tutorialT > 0) ui.showTutorial([t('tutorial_move'), t('tutorial_auto'), t('tutorial_split')]);
  audio.boss = false;
  audio.startMusic();
  stage.updateCamera(0, world.player.x, world.player.y, 0, 0, world.player.radius, true);
}

/** a chosen medicine / nutrient arrives as a capsule that the jelly swallows and dissolves */
function swallowChoice(c: Choice | undefined) {
  if (!c || c.kind !== 'mutation' || !amber.sdf) return;
  const m = MUTATION_BY_ID[c.id];
  if (!m) return;
  const [a, b] = m.pill ?? [m.color, 0xf4f4f0];
  amber.sdf.swallow(a, b);
  pendingBuild = true;
}
let pendingBuild = false;
function onPillDissolved() { if (world && pendingBuild) { refreshHeroBuild(world); audio.play('xp'); } }

/** the build, as the body shows it (see Amber.setBuild) */
function refreshHeroBuild(w: World) {
  const tint = new THREE.Color(0, 0, 0);
  let n = 0;
  for (const [id, lv] of Object.entries(w.mutations)) {
    const m = MUTATION_BY_ID[id];
    if (!m || !lv) continue;
    tint.add(new THREE.Color((m.pill ?? [m.color])[0]).multiplyScalar(lv));
    n += lv;
  }
  const s = w.stats;
  amber.setBuild(Math.min(1, s.might / 0.4 + s.armor * 0.06), n ? tint.multiplyScalar(1 / n) : null, Math.min(0.32, n * 0.022), 1 + Math.min(0.2, s.maxHp * 0.28));
}

function afterChoice() {
  if (!world) return;
  ui.closeOverlay();
  state = 'playing';
  input.clear();
  // a sliver of slow motion after a choice lets the player re-read the field
  timeScale = 0.35; timeScaleTarget = 1;
}

function pause() {
  if (state !== 'playing' || !world) return;
  state = 'paused';
  input.clear();
  ui.showPause(world);
  audio.suspend();
}

function resume() {
  if (!world) return;
  ui.closeOverlay();
  state = 'playing';
  input.clear();
  audio.resume();
}

function toMenu() {
  ui.closeOverlay();
  world = null;
  state = 'menu';
  audio.resume();
  audio.boss = false;
  audio.intensity = 0;
  ui.showHud(false, false);
  sparks.clear(); goo.clear(); gibs.clear(); gel?.clear(stage.renderer);
  amber.revive();
  amber.setSkin(SKIN_BY_ID[save.selected.skin] ?? SKIN_BY_ID.amber, save.selected.accessory);
  ui.showTitle();
}

function endRun() {
  if (!world || resultsShown) return;
  resultsShown = true;
  const s = world.summary();
  const fresh = bot ? [] : recordRun(save, s, world.cfg.mode);
  if (!bot) { save.seenTutorial = true; store(save); }
  state = 'results';
  const cause = deathCause || world.run.deathCause;
  ui.showResults(world, s, fresh, causeName(cause));
  audio.boss = false;
}

function causeName(c: string): string {
  const e = ENEMIES.find((x) => x.id === c);
  if (e) return c;
  return c;
}

// ------------------------------------------------------------------------------------------------- fx → juice
const C = (h: number) => new THREE.Color(h);
const abilColor = ABILITIES.map((a) => C(a.color));
const enemyColor = ENEMIES.map((e) => C(e.color).lerp(C(0xffffff), 0.15));
const enemyGoo = ENEMIES.map((e) => C(e.accent).lerp(C(e.color), 0.5));
const AMBER = C(0xff4a3a), WHITE = C(0xffffff), HEAL = C(0x8aff7a), ICE = C(0xbfe8ff), RED = C(0xff3a2a), PURPLE = C(0xb07aff), GOLD = C(0xffd27a);
const EXPLO = [AMBER, C(0xff5a2a), PURPLE, C(0xff8a2a), GOLD, RED];
const proj = new THREE.Vector3();

function toScreen(x: number, y: number, z: number): [number, number, boolean] {
  proj.set(x, y, z).project(stage.camera);
  return [(proj.x * 0.5 + 0.5) * window.innerWidth, (-proj.y * 0.5 + 0.5) * window.innerHeight, proj.z < 1];
}

function distToPlayer(x: number, y: number) { return world ? Math.hypot(world.player.x - x, world.player.y - y) : 99; }
function pan(x: number) { return world ? Math.max(-1, Math.min(1, (x - world.player.x) / 12)) : 0; }

function handleFx(e: FxEvent) {
  const w = world!;
  const reduced = save.settings.reducedFlashes;
  switch (e.type) {
    case Fx.Hit:
    case Fx.Crit: {
      const crit = e.type === Fx.Crit;
      const col = abilColor[e.c] ?? AMBER;
      sparks.burst(e.x, e.y, crit ? 5 : 1, crit ? 5 : 3, col, crit ? 0.3 : 0.18, 0.22, { y: 0.6, dir: e.b, spread: 1.6, up: 0.4 });
      // damage numbers are pooled per patch of ground and flushed a few times a second: fewer, meaningful
      // numbers instead of a confetti storm (crits keep their own colour)
      if (save.settings.damageNumbers && distToPlayer(e.x, e.y) < 16) {
        const key = Math.round(e.x / 1.6) * 4096 + Math.round(e.y / 1.6);
        let b = dmgAcc.get(key);
        if (!b) { b = { sum: 0, x: e.x, y: e.y, crit: false }; dmgAcc.set(key, b); }
        b.sum += e.a; b.x = e.x; b.y = e.y; b.crit ||= crit;
      }
      audio.play(crit ? 'crit' : 'hit', 0.6, pan(e.x));
      break;
    }
    case Fx.Kill: {
      const ty = e.b, engulf = e.c === 1;
      const col = enemyGoo[ty] ?? AMBER;
      if (!engulf) {
        creatures.kill(ty, e.x, e.y, Math.random() * Math.PI * 2);
        gel?.splat(e.x, e.y, (ENEMIES[ty]?.radius ?? 0.5) * 1.2, 0.36, 1);
        if (distToPlayer(e.x, e.y) < 18) {
          const body = enemyColor[ty] ?? WHITE;
          for (let k = 0; k < 2; k++) gibs.spawn(1, e.x, e.y, 0.07 + Math.random() * 0.05, body);
        }
      }
      // splatter, not orbs: few, small, darker than the living microbe so it never reads as a pickup
      goo.burst(e.x, e.y, engulf ? 3 : 5, engulf ? 3 : 4.5, tmpC.copy(col).multiplyScalar(0.5), 0.14 + e.a * 0.1, 0.55, { y: 0.5, up: 1.2, gravity: 16, drag: 1.2, decal: true });
      sparks.burst(e.x, e.y, 4, 4, enemyColor[ty] ?? WHITE, 0.25, 0.3);
      if (engulf) {
        const p = w.player;
        for (let k = 0; k < 6; k++) {
          const dx = p.x - e.x, dz = p.y - e.y, d = Math.hypot(dx, dz) || 1;
          sparks.emit(e.x, 0.6, e.y, (dx / d) * 9 + (Math.random() - 0.5) * 3, 1.5, (dz / d) * 9 + (Math.random() - 0.5) * 3, 0.22, 0.3, AMBER, 0, 3);
        }
        amber.gulp(e.x, e.y, e.a > 0.6);
        audio.play('gulp', 1, pan(e.x));
      } else audio.play('kill', 1, pan(e.x));
      if (!gel && Math.random() < 0.6) decals.add(e.x, e.y, 0.6 + e.a * 1.4, tmpC.copy(col).multiplyScalar(0.7), 12);
      break;
    }
    case Fx.Absorb: amber.gulp(e.x, e.y, e.c > 0); break;
    case Fx.XpPickup: audio.play('xp'); if (e.b === 1) sparks.burst(w.player.x, w.player.y, 3, 2, GOLD, 0.2, 0.3, { y: 0.9 }); break;
    case Fx.PlayerHurt: {
      const p = w.player;
      amber.hit(p.x + Math.cos(e.b) * 2, p.y + Math.sin(e.b) * 2, Math.min(1.4, 0.5 + e.c * 4));
      stage.addTrauma(0.22 + e.c * 1.2);
      hurtPulse = Math.min(1, hurtPulse + 0.5 + e.c * 2);
      goo.burst(p.x, p.y, 5, 4, AMBER, 0.3, 0.8, { y: 0.6, up: 1, gravity: 14, decal: true, dir: e.b + Math.PI, spread: 2.4 });
      const [sx, sy, vis] = toScreen(p.x, 1.6, p.y);
      if (vis && save.settings.damageNumbers) ui.damageNumber(sx, sy, '-' + Math.round(e.a), 'hurt');
      audio.play('hurt');
      if (e.c > 0.15) hitStop = Math.max(hitStop, 0.05);
      break;
    }
    case Fx.LevelUp:
      amber.levelUp();
      rings.spawn(e.x, e.y, 4, GOLD, 0.6);
      sparks.burst(e.x, e.y, 30, 4, GOLD, 0.3, 0.9, { y: 0.4, up: 2, gravity: -2 });
      audio.play('levelup');
      break;
    case Fx.Split:
      if (e.c !== 1) { amber.split(); audio.play('split'); }
      goo.burst(e.x, e.y, 10, 5, AMBER, 0.3, 0.8, { up: 1.3, gravity: 14, decal: true });
      break;
    case Fx.RecallStart: audio.play('recall'); rings.spawn(e.x, e.y, 3, AMBER, 0.4); break;
    case Fx.RecallImpact: {
      amber.recombine(Math.min(2, e.b / 40));
      rings.spawn(e.x, e.y, e.a * 1.3, AMBER, 0.55);
      rings.spawn(e.x, e.y, e.a * 0.8, WHITE, 0.35, 0.6);
      sparks.burst(e.x, e.y, 40, 9, AMBER, 0.4, 0.6, { up: 0.6 });
      goo.burst(e.x, e.y, 14, 7, AMBER, 0.35, 0.9, { up: 1.2, gravity: 14, decal: true });
      flashes.flash(e.x, e.y, AMBER, 30, 12);
      stage.addTrauma(0.55);
      hitStop = Math.max(hitStop, 0.08);
      if (!reduced) flashPulse = 0.08;
      audio.play('impact');
      break;
    }
    case Fx.Explosion: {
      const col = EXPLO[e.b] ?? AMBER;
      rings.spawn(e.x, e.y, e.a * 1.15, col, 0.4);
      sparks.burst(e.x, e.y, Math.min(40, 10 + e.a * 8), 3 + e.a * 2.5, col, 0.35, 0.45, { up: 0.8 });
      if (e.b === 1 || e.b === 3) goo.burst(e.x, e.y, 6, 4, col, 0.3, 0.7, { gravity: 14, up: 1.2, decal: true });
      flashes.flash(e.x, e.y, col, 10 + e.a * 6, 4 + e.a * 3);
      const d = distToPlayer(e.x, e.y);
      stage.addTrauma(Math.max(0, 0.25 - d * 0.02) * Math.min(2, e.a / 2));
      audio.play('explode', Math.min(1.5, e.a / 2), pan(e.x));
      break;
    }
    case Fx.Shoot: if (e.c === 0) amber.attack(w.player.facing, 0.45); if (e.s === 'spit' || e.s === 'barrage' || e.s === 'spines' || e.s === 'homing') audio.play('shoot', 1); break;
    case Fx.Lash: amber.attack(e.b, 1); entities.lash(e.x, e.y, e.a, e.b, e.c === 1, ABILITY_BY_ID[e.s]?.color ?? 0xff7aa8); audio.play('lash'); break;
    case Fx.Pulse: {
      const col = e.b === 1 ? PURPLE : abilColor[ABILITIES.findIndex((a) => a.id === 'pulse')] ?? AMBER;
      rings.spawn(e.x, e.y, e.a, col, 0.45);
      if (e.b !== 1) { stage.addTrauma(0.06); audio.play('pop'); }
      break;
    }
    case Fx.Chain: entities.bolt(e.x, e.y, e.a, e.b, ABILITY_BY_ID[e.s]?.color ?? 0x9ad8ff); sparks.burst(e.a, e.b, 4, 3, ICE, 0.25, 0.25); audio.play('zap', 1, pan(e.a)); break;
    case Fx.Beam: audio.play('beam'); break;
    case Fx.Splat: goo.burst(e.x, e.y, 6, 3, e.b === 99 ? AMBER : C(0xd0208a), 0.2, 0.5, { gravity: 14, up: 1, decal: true }); break;
    case Fx.ChestOpen: for (const r of w.chestRewards ?? []) swallowChoice(r); audio.play('chest'); rings.spawn(e.x, e.y, 5, GOLD, 0.8); sparks.burst(e.x, e.y, 50, 6, GOLD, 0.35, 1, { up: 2, gravity: 3 }); break;
    case Fx.BossIntro: ui.bossIntro(e.s); audio.play('boss'); audio.boss = true; stage.addTrauma(0.4); rings.spawn(e.x, e.y, 6, RED, 1.2); break;
    case Fx.BossPhase: stage.addTrauma(0.6); rings.spawn(e.x, e.y, 7, RED, 0.8); audio.play('boss'); hitStop = 0.12; break;
    case Fx.BossDeath:
      rings.spawn(e.x, e.y, 10, GOLD, 1.2); rings.spawn(e.x, e.y, 6, WHITE, 0.8);
      sparks.burst(e.x, e.y, 120, 10, GOLD, 0.45, 1.4, { up: 1.5, gravity: 4 });
      goo.burst(e.x, e.y, 30, 8, C(0x8a3a10), 0.5, 1.2, { up: 1.5, gravity: 14, decal: true });
      flashes.flash(e.x, e.y, GOLD, 60, 20);
      stage.addTrauma(1);
      timeScale = 0.15; timeScaleTarget = 1;
      if (!reduced) flashPulse = 0.25;
      audio.play('explode', 2);
      if (!w.bosses.some((b) => b.alive && b.dying <= 0)) audio.boss = false;
      break;
    case Fx.Telegraph: entities.telegraph(e.a, e.x, e.y, e.b, e.c); break;
    case Fx.EliteSpawn: rings.spawn(e.x, e.y, 2.5, RED, 0.7); break;
    case Fx.Heal: {
      sparks.burst(e.x, e.y, 12, 2, HEAL, 0.3, 0.8, { up: 2, gravity: -3 });
      const [sx, sy, vis] = toScreen(e.x, 1.6, e.y);
      if (vis && save.settings.damageNumbers && e.a >= 1) ui.damageNumber(sx, sy, '+' + Math.round(e.a), 'heal');
      audio.play('heal');
      break;
    }
    case Fx.PodPop: audio.play('pop'); goo.burst(e.x, e.y, 10, 4, C(0x9a6a8a), 0.3, 0.8, { gravity: 14, up: 1.2, decal: true }); break;
    case Fx.Evolve: {
      const def = ABILITY_BY_ID[e.s];
      ui.toast(t('evolution') + ' ' + tl(def?.name), tl(def?.desc));
      amber.levelUp();
      rings.spawn(e.x, e.y, 9, def ? C(def.color) : GOLD, 1.1);
      sparks.burst(e.x, e.y, 80, 7, def ? C(def.color) : GOLD, 0.4, 1.2, { up: 2, gravity: 2 });
      audio.play('evolve');
      break;
    }
    case Fx.Death:
      amber.die();
      deathCause = w.run.deathCause;
      timeScale = 0.2; timeScaleTarget = 0.2;
      audio.play('death');
      stage.addTrauma(0.7);
      break;
    case Fx.Victory: audio.play('victory'); rings.spawn(e.x, e.y, 12, GOLD, 2); break;
    case Fx.Thorns: sparks.burst(e.x, e.y, 3, 3, C(0xd0a060), 0.2, 0.25); audio.play('thorns'); break;
    case Fx.Freeze: sparks.burst(e.x, e.y, 8, 2.5, ICE, 0.3, 0.6, { up: 0.6 }); audio.play('freeze', 1, pan(e.x)); break;
    case Fx.Synergy: {
      const syn = SYNERGIES.find((s) => s.id === e.s);
      ui.toast(t('synergy') + ': ' + tl(syn?.name), tl(syn?.desc));
      audio.play('chest');
      break;
    }
    case Fx.Slam: rings.spawn(e.x, e.y, 1.6 + e.a * 0.2, AMBER, 0.3); stage.addTrauma(0.08); audio.play('hit', 1.2); break;
    case Fx.Vacuum: rings.spawn(e.x, e.y, 14, C(0x7ad8ff), 0.9); audio.play('recall'); break;
    case Fx.Revive: amber.revive(); rings.spawn(e.x, e.y, 6, GOLD, 1); audio.play('levelup'); timeScaleTarget = 1; break;
    case Fx.EnemyShoot: sparks.burst(e.x, e.y, 3, 2, C(0xff3ac8), 0.2, 0.2, { y: 0.6 }); break;
  }
}

// ------------------------------------------------------------------------------------------------- per-frame
let last = performance.now();
let fpsAvg = 60;
let lowFpsT = 0;
let menuT = 0;
let clock = 0;
const danger = new THREE.Vector2();
let dangerTick = 0;
let nearestD = 99;

function frame(dtReal: number, draw = true) {
  const dt = Math.min(0.1, dtReal);
  fpsAvg += (1 / Math.max(1e-3, dtReal) - fpsAvg) * 0.05;
  numbersThisFrame = 0;
  input.update(dt);
  // presentation clock: advances with game time (slow-mo slows it, hit-stop nearly freezes it) so every shader,
  // gait and wobble stays in lock-step with the simulation — and deterministic in frame-by-frame captures
  clock += state === 'playing' ? dt * Math.max(0.25, timeScale) * (hitStop > 0 ? 0.12 : 1) : state === 'results' ? dt * 0.5 : dt;
  const time = clock;

  if (state === 'menu') {
    menuT += dt;
    const biome = save.selected.biome;
    ensureEnv(biome, menuLayout(biome), 'menu:' + biome + ':' + quality.name);
    amber.update(dt, { x: 0, z: 0, vx: 0, vz: 0, radius: 0.85, speedNorm: 0, dangerDir: null, dangerDist: 99, hp01: 1 });
    if (Math.random() < dt * 0.25) amber.setEmotion((['happy', 'satisfied', 'hungry', 'surprise'] as const)[Math.floor(Math.random() * 4)], 1);
    // slow orbiting portrait camera, the creature sits right of centre so the menu can breathe
    const a = menuT * 0.12;
    const portrait = window.innerWidth < window.innerHeight;
    if (portrait) {
      // creature framed in the upper half, buttons live in the lower half
      stage.camera.position.set(Math.sin(a) * 6.2, 2.4, Math.cos(a) * 6.2);
      stage.camera.lookAt(0, -1.1, 0);
    } else {
      stage.camera.position.set(Math.sin(a) * 5.2, 2.6, Math.cos(a) * 5.2);
      stage.camera.lookAt(-1.6 * Math.cos(a), 0.9, 1.6 * Math.sin(a));
    }
    stage.focus.set(0, 0, 0);
    stage.tiltAmount = 0;
    env!.update(dt, time, stage.focus);
    gameGroup.visible = false;
    if (draw) stage.render(dt);
    return;
  }
  gameGroup.visible = true;
  stage.tiltAmount += (1 - stage.tiltAmount) * Math.min(1, dt * 2);
  const w = world!;
  if (!w) return;

  if (state === 'playing') {
    if (input.consumePause()) { pause(); }
    else {
      if (bot) bot.act(w, dt);
      else { w.input.x = input.move.x; w.input.y = input.move.y; }
      if (input.consumeAction()) w.input.action = true;
      timeScale += (timeScaleTarget - timeScale) * Math.min(1, dt * 2.5);
      if (hitStop > 0) hitStop -= dt;
      else acc += dt * timeScale;
      let steps = 0;
      const step = 1 / RUN.tickRate;
      while (acc >= step && steps < 5) {
        w.view.w = viewExt.w; w.view.h = viewExt.h;
        w.step(step);
        w.fx.forEach(handleFx);
        w.fx.clear();
        acc -= step;
        steps++;
        if (w.choices || w.chestRewards || w.over) break;
      }
      if (steps >= 5) acc = 0;
      if (bot && (w.choices || w.chestRewards)) w.autoResolve((c) => bot!.pick(w, c));
      else if (w.choices) { state = 'levelup'; ui.showTutorial(null); tutorialT = 0; ui.showLevelUp(w, w.choices); amber.setEmotion('happy', 2); input.clear(); }
      else if (w.chestRewards) { state = 'chest'; ui.showChest(w, w.chestRewards); input.clear(); }
      if (w.over && state === 'playing') { overT += dt; if (overT > (w.won ? 0.6 : 1.9)) endRun(); } // let the death/victory beat land first
      if (tutorialT > 0) { tutorialT -= dt; if (tutorialT <= 0 || w.time > 12) { ui.showTutorial(null); tutorialT = 0; } }
      // auto quality: sustained low frame rate steps the preset down (never up during a run)
      if (save.settings.quality === 'auto' && !params.get('q')) {
        if (fpsAvg < 40) lowFpsT += dt; else lowFpsT = Math.max(0, lowFpsT - dt);
        if (lowFpsT > 4) {
          lowFpsT = 0;
          const order: QualityName[] = ['ultra', 'high', 'medium', 'low', 'battery'];
          const i = order.indexOf(quality.name);
          if (i < order.length - 2) { quality = QUALITY[order[i + 1]]; stage.setQuality(quality); }
        }
      }
    }
  } else if (state === 'results' || state === 'paused') {
    // keep the world breathing behind the overlay
  }

  // ---------------- render
  const alpha = Math.min(1, acc * RUN.tickRate);
  const p = w.player;
  const px = p.px + (p.x - p.px) * alpha, pz = p.py + (p.y - p.py) * alpha;
  if (++dangerTick % 4 === 0) {
    nearestD = 99;
    const E = w.enemies;
    for (let i = 0; i < E.count; i++) {
      const d = Math.abs(E.x[i] - p.x) + Math.abs(E.y[i] - p.y);
      if (d < nearestD) { nearestD = d; danger.set(E.x[i], E.y[i]); }
    }
  }
  const visualDt = state === 'playing' ? dt * Math.max(0.25, timeScale) : state === 'results' ? dt * 0.5 : dt;
  amber.update(visualDt, {
    x: px, z: pz, vx: p.vx, vz: p.vy, radius: p.radius, speedNorm: Math.min(1, Math.hypot(p.vx, p.vy) / Math.max(1, p.speed)),
    dangerDir: nearestD < 8 ? danger : null, dangerDist: nearestD, hp01: Math.max(0, p.hp / p.maxHp),
  });
  if (p.alive && p.hp / p.maxHp < 0.3 && Math.random() < dt * 0.5) amber.setEmotion('fear', 0.8);
  stage.updateCamera(dt, px, pz, p.vx, p.vy, p.radius);
  const ext = stage.viewHalfExtents();
  viewExt.w = ext.w; viewExt.h = ext.h;
  const cullR = Math.max(ext.w, ext.h) + 3;
  creatures.update(w, alpha, time, stage.focus.x, stage.focus.z, cullR);
  entities.update(w, alpha, visualDt, time, stage.focus.x, stage.focus.z, cullR);
  bossView.update(w, alpha, visualDt, time);
  sparks.update(visualDt); goo.update(visualDt); gibs.update(visualDt);
  rings.update(visualDt, time);
  decals.update(dt);
  prints.update(dt);
  flashes.update(dt);
  const scale = stage.renderer.domElement.height / (2 * Math.tan(THREE.MathUtils.degToRad(stage.camera.fov / 2)));
  sparks.uniforms.uScale.value = scale; goo.uniforms.uScale.value = scale;
  env!.update(dt, time, stage.focus);
  if (amber.sdf && env) amber.sdf.setKeyFromCamera(stage.camera, heroSky.set(env.biome.ambient).multiplyScalar(0.9), heroGround.set(env.biome.hemiGround).multiplyScalar(0.8));
  if (gel && env) {
    env.gel.uGelColA.value.copy(amber.gelColor);
    entities.setFragSkin(amber.gelColor);
    // the body drags a thin film that bridges footprints into one merged trail; fragments smear their own
    if (Number.isNaN(lastTrail.x) || Math.abs(lastTrail.x - px) + Math.abs(lastTrail.y - pz) > 4) lastTrail.set(px, pz);
    if (p.alive && !amber.sdf && Math.hypot(lastTrail.x - px, lastTrail.y - pz) > 0.12) { gel.smear(lastTrail.x, lastTrail.y, px, pz, p.radius * 0.42, 0.15, 0); lastTrail.set(px, pz); }
    const F = w.frags;
    for (let i = 0; i < F.count; i++) gel.splat(F.x[i], F.y[i], 0.22 + Math.sqrt(F.mass[i]) * 0.09, visualDt * 3.2, 0);
    gel.update(stage.renderer, visualDt, stage.focus.x, stage.focus.z);
  }
  if (state === 'playing') flushDamageNumbers(visualDt);
  ui.updateFloating(dt);
  ui.updateHud(w, fpsAvg, save.settings.showFps);
  // grade: hurt / flash / death desaturation
  hurtPulse = Math.max(0, hurtPulse - dt * 2.5);
  flashPulse = Math.max(0, flashPulse - dt);
  if (stage.grade) {
    stage.grade.uniforms.uHurt.value = Math.max(hurtPulse * 0.6, p.hp / p.maxHp < 0.25 ? 0.25 : 0);
    stage.grade.uniforms.uFlash.value = flashPulse;
    stage.grade.uniforms.uDesat.value += ((p.alive ? 0 : 0.7) - stage.grade.uniforms.uDesat.value) * Math.min(1, dt * 2);
  }
  // music intensity follows the crowd
  audio.intensity = Math.min(1, w.enemies.count / 260 + (w.activeBoss ? 0.4 : 0));
  if (draw) stage.render(dt);
}

const viewExt = { w: 13, h: 9 };
const menuLayouts = new Map<string, WorldLayout>();
function menuLayout(biome: string) {
  let l = menuLayouts.get(biome);
  if (!l) { l = new WorldLayout(hashString('menu:' + biome), BIOME_BY_ID[biome] ?? BIOME_BY_ID.mossgrave); menuLayouts.set(biome, l); }
  return l;
}

function resize() { stage.resize(window.innerWidth, window.innerHeight); }
window.addEventListener('resize', resize);
resize();

document.addEventListener('visibilitychange', () => {
  if (document.hidden) { if (state === 'playing' && save.settings.autoPauseOnBlur && !params.has('manual')) pause(); audio.suspend(); }
  else if (state !== 'paused') audio.resume();
});

// ------------------------------------------------------------------------------------------------- boot
amber.setSkin(SKIN_BY_ID[params.get('skin') ?? save.selected.skin] ?? SKIN_BY_ID.amber, save.selected.accessory);
amber.setSdf(params.get('hero') !== 'legacy');
if (amber.sdf) amber.sdf.onDissolved = () => onPillDissolved();
ui.showTitle();
if (params.has('autoplay') || params.has('play')) {
  const mode = (params.get('mode') as RunMode) ?? 'normal';
  startRun(mode, params.get('seed') ?? 'demo');
}

const hooks = window as unknown as { __step: (n: number, dt: number) => void; __ready: boolean; __state: () => unknown; __perf: () => unknown };
hooks.__step = (n: number, dt: number) => { for (let i = 0; i < n; i++) frame(dt, i === n - 1); };
// QA: what one rendered frame costs on the CPU side of the renderer (draw calls, triangles, live programs)
hooks.__perf = () => {
  const info = stage.renderer.info;
  info.autoReset = false; info.reset();
  frame(1 / 60, true);
  const r = { calls: info.render.calls, triangles: info.render.triangles, points: info.render.points, lines: info.render.lines,
    programs: info.programs?.length ?? 0, geometries: info.memory.geometries, textures: info.memory.textures, enemies: world?.enemies.count ?? 0 };
  info.autoReset = true;
  return r;
};
hooks.__state = () => ({ state, time: world?.time ?? 0, level: world?.player.level ?? 0, kills: world?.run.kills ?? 0, enemies: world?.enemies.count ?? 0, hp: world?.player.hp ?? 0, quality: quality.name });
frame(1 / 60);
hooks.__ready = true;
if (!params.has('manual')) {
  const loop = () => {
    const now = performance.now();
    frame((now - last) / 1000);
    last = now;
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
void srcKey; void runStartedAt;
