import { t, tl, getLang, type Key } from './i18n.ts';
import { iconSvg } from './icons.ts';
import { ABILITY_BY_ID, ABILITIES, maxLevelFor, type AbilityDef, type AbilityStats } from '../data/abilities.ts';
import { MUTATION_BY_ID, SYNERGIES } from '../data/mutations.ts';
import { CHARACTERS, SKINS, ACCESSORIES } from '../data/characters.ts';
import { BIOMES } from '../data/biomes.ts';
import { META_UPGRADES } from '../data/balance.ts';
import { QUESTS, QUEST_BY_ID, type QuestReward } from '../data/quests.ts';
import { BOSS_BY_ID } from '../data/enemies.ts';
import type { Choice, RunMode } from '../sim/types.ts';
import type { World } from '../sim/world.ts';
import type { SaveData } from '../persist/save.ts';
import { isUnlocked } from '../persist/save.ts';
import type { RunSummary } from '../data/quests.ts';

/**
 * DOM interface layer. Pure presentation + intent callbacks: it never mutates the simulation directly.
 * Everything is built from data tables, so new abilities/skins/quests appear without UI code changes.
 */

export interface UiApi {
  save: () => SaveData;
  persist: () => void;
  startRun: (opts: { mode: RunMode; seed: string }) => void;
  choose: (i: number) => void;
  reroll: () => void;
  banish: (i: number) => void;
  skip: () => void;
  ackChest: () => void;
  resume: () => void;
  pause: () => void;
  giveUp: () => void;
  toMenu: () => void;
  action: () => void;
  applySettings: () => void;
  previewSkin: (skin: string, acc: string) => void;
  buy: (id: string) => boolean;
  refund: () => void;
  resetSave: () => void;
  sfx: (n: 'ui' | 'uiBack') => void;
  setLang: (l: 'tr' | 'en') => void;
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
};
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const fmtTime = (s: number) => { s = Math.max(0, Math.floor(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const hex = (c: number) => '#' + c.toString(16).padStart(6, '0');

const STAT_KEYS: (keyof AbilityStats)[] = ['damage', 'amount', 'cooldown', 'area', 'speed', 'pierce', 'duration', 'knockback', 'bounce', 'tick', 'range'];

export function deltaText(d: Partial<AbilityStats>): string {
  const parts: string[] = [];
  for (const k of STAT_KEYS) {
    const v = d[k];
    if (v === undefined || v === 0) continue;
    const label = t(('stat_' + k) as Key);
    const pct = k === 'area' || k === 'knockback' || k === 'speed';
    const sign = v > 0 ? '+' : '−';
    const val = Math.abs(v);
    parts.push(pct && val < 5 ? `${sign}${Math.round(val * 100)}% ${label}` : `${sign}${+val.toFixed(2)} ${label}`);
  }
  return parts.join(' · ');
}

export function rewardText(r: QuestReward): string {
  const out: string[] = [];
  if (r.character) out.push('👤 ' + tl(CHARACTERS.find((c) => c.id === r.character)?.name));
  if (r.skin) out.push('🎨 ' + tl(SKINS.find((c) => c.id === r.skin)?.name));
  if (r.accessory) out.push('🎩 ' + tl(ACCESSORIES.find((c) => c.id === r.accessory)?.name));
  if (r.ability) out.push('✨ ' + tl(ABILITY_BY_ID[r.ability]?.name));
  if (r.biome) out.push('🗺 ' + tl(BIOMES.find((c) => c.id === r.biome)?.name));
  if (r.attune) out.push('⬆ ' + tl(ABILITY_BY_ID[r.attune]?.name) + ' ' + t('attuned'));
  if (r.fossils) out.push('🦴 ' + r.fossils);
  return out.join('  ');
}

function questHint(id: string | null): string {
  if (!id) return '';
  const q = QUEST_BY_ID[id];
  return q ? `${t('unlock_by')}: ${tl(q.desc)}` : '';
}

export function choiceInfo(c: Choice, w: World | null): { icon: string; name: string; desc: string; tag: string; tagCls: string; delta: string; pips: string; evo: boolean } {
  const attune = (id: string) => w?.cfg.attune[id] ?? 0;
  if (c.kind === 'ability' || c.kind === 'evolve') {
    let def: AbilityDef = ABILITY_BY_ID[c.id];
    const evo = c.kind === 'evolve';
    if (evo && def.evolvesInto) def = ABILITY_BY_ID[def.evolvesInto];
    const max = maxLevelFor(def, attune(def.id));
    let pips = '';
    if (!evo) for (let k = 1; k <= max; k++) pips += `<i class="${k < c.level ? 'on' : k === c.level ? 'next' : ''} ${k > 6 ? 'att' : ''}"></i>`;
    const delta = !evo && c.level > 1 ? deltaText(def.levels[c.level - 2] ?? {}) : '';
    const tag = evo ? t('evolve') : c.level === 1 ? t('new') : c.level > 6 ? `${t('attuned')} ${t('level')} ${c.level}` : `${t('level')} ${c.level}`;
    let desc = tl(def.desc);
    if (c.level === 1 && def.evolvesWith && !evo) desc += `<br><span class="muted">${t('evolves_with')}: ${esc(tl(MUTATION_BY_ID[def.evolvesWith]?.name))}</span>`;
    return { icon: iconSvg(def.icon, def.color, 72), name: tl(def.name), desc, tag, tagCls: evo ? 'evo' : '', delta, pips, evo };
  }
  if (c.kind === 'mutation') {
    const m = MUTATION_BY_ID[c.id];
    let pips = '';
    for (let k = 1; k <= m.maxLevel; k++) pips += `<i class="${k < c.level ? 'on' : k === c.level ? 'next' : ''}"></i>`;
    const tag = m.rare ? t('rare') : c.level === 1 ? t('new') : `${t('level')} ${c.level}`;
    const desc = esc(tl(m.desc)) + (m.fact ? `<div class="fact">${esc(tl(m.fact))}</div>` : '');
    return { icon: iconSvg(m.icon, m.color, 72), name: tl(m.name), desc, tag, tagCls: m.rare ? 'rare' : '', delta: '', pips, evo: false };
  }
  if (c.kind === 'heal') return { icon: iconSvg('heart', 0xff4a6a, 72), name: t('heal_choice'), desc: t('heal_choice_d'), tag: '', tagCls: '', delta: '', pips: '', evo: false };
  return { icon: iconSvg('skull', 0xf0e6d0, 72), name: t('fossil_choice'), desc: t('fossil_choice_d'), tag: '', tagCls: '', delta: '', pips: '', evo: false };
}

// =====================================================================================================================
export class UI {
  readonly root: HTMLElement;
  private screens: HTMLElement;
  private hud: HTMLElement;
  private overlay: HTMLElement;
  private dmgLayer: HTMLElement;
  private toasts: HTMLElement;
  private api: UiApi;
  private focusables: HTMLElement[] = [];
  private focusIdx = 0;
  // hud refs
  private h: Record<string, HTMLElement> = {};
  private lastAbilKey = '';
  private lastMutKey = '';
  private dmgPool: { e: HTMLElement; x: number; y: number; vy: number; t: number; life: number; on: boolean }[] = [];
  private keyHandler: ((e: KeyboardEvent) => void) | null = null;
  overlayOpen = false;

  constructor(root: HTMLElement, api: UiApi) {
    this.root = root;
    this.api = api;
    this.screens = el('div', 'layer');
    this.hud = el('div', 'layer hidden');
    this.hud.id = 'hud';
    this.dmgLayer = el('div', 'dmg-layer');
    this.toasts = el('div', 'layer');
    this.overlay = el('div', 'layer');
    this.hud.appendChild(this.dmgLayer);
    root.append(this.hud, this.toasts, this.screens, this.overlay);
    for (let i = 0; i < 80; i++) {
      const e = el('div', 'dmg'); e.style.display = 'none'; this.dmgLayer.appendChild(e);
      this.dmgPool.push({ e, x: 0, y: 0, vy: 0, t: 0, life: 0, on: false });
    }
    this.buildHud();
    window.addEventListener('keydown', (e) => this.keyHandler?.(e));
  }

  // ------------------------------------------------------------------------------------------------ focus (gamepad / keys)
  nav(dx: number, dy: number, confirm: boolean, back: boolean) {
    if (!this.focusables.length) return;
    if (confirm) { this.focusables[this.focusIdx]?.click(); return; }
    if (back) { (this.root.querySelector('[data-back]') as HTMLElement | null)?.click(); return; }
    const d = dx + dy;
    this.focusIdx = (this.focusIdx + (d > 0 ? 1 : -1) + this.focusables.length) % this.focusables.length;
    this.focusables.forEach((f, i) => f.classList.toggle('focus', i === this.focusIdx));
    this.focusables[this.focusIdx]?.scrollIntoView({ block: 'nearest' });
  }
  private collectFocus(container: HTMLElement) {
    this.focusables = Array.from(container.querySelectorAll<HTMLElement>('.btn:not([disabled]), .card:not(.locked), .lu-card'));
    this.focusIdx = 0;
  }

  private btn(label: string, cls: string, fn: () => void, back = false): HTMLButtonElement {
    const b = el('button', 'btn ' + cls, label);
    if (back) b.dataset.back = '1';
    b.addEventListener('click', (e) => { e.stopPropagation(); this.api.sfx(back ? 'uiBack' : 'ui'); fn(); });
    return b;
  }

  private setScreen(node: HTMLElement | null) {
    this.screens.innerHTML = '';
    this.keyHandler = null;
    if (node) { this.screens.appendChild(node); this.collectFocus(node); }
    else this.focusables = [];
  }

  // ------------------------------------------------------------------------------------------------ title
  showTitle() {
    this.hud.classList.add('hidden');
    const s = this.api.save();
    const wrap = el('div', 'screen interactive');
    wrap.style.justifyContent = 'flex-start';
    const tw = el('div', 'title-wrap');
    tw.append(el('h1', 'logo', 'A<span class="drip">L</span>YU'), el('p', 'tagline', esc(t('tagline'))));
    tw.append(
      this.btn('▶  ' + t('play'), 'primary', () => this.showSetup()),
      this.btn('🎨  ' + t('collection'), '', () => this.showCollection()),
      this.btn('🦴  ' + t('upgrades'), '', () => this.showUpgrades()),
      this.btn('📜  ' + t('quests'), '', () => this.showQuests()),
      this.btn('⚙  ' + t('settings'), '', () => this.showSettings()),
    );
    const fossils = el('div', 'glass fossil-chip', String(s.fossils));
    tw.appendChild(fossils);
    const lang = this.btn(getLang() === 'tr' ? 'EN' : 'TR', 'small lang-toggle', () => { this.api.setLang(getLang() === 'tr' ? 'en' : 'tr'); this.showTitle(); });
    wrap.append(tw, lang, el('div', 'corner', esc(t('wip_note'))));
    this.setScreen(wrap);
  }

  // ------------------------------------------------------------------------------------------------ run setup
  showSetup() {
    const s = this.api.save();
    const wrap = el('div', 'screen interactive');
    const p = el('div', 'glass panel');
    p.appendChild(el('h2', '', esc(t('character'))));
    const chars = el('div', 'grid');
    for (const c of CHARACTERS) {
      const ok = isUnlocked(s, 'character', c.id);
      const skin = SKINS.find((k) => k.id === c.defaultSkin)!;
      const card = el('div', `card glass ${ok ? '' : 'locked'} ${s.selected.character === c.id ? 'sel' : ''}`,
        `<div class="name"><span class="swatch" style="background:${hex(skin.body)}"></span>${esc(tl(c.name))}</div>
         <div class="desc">${ok ? esc(tl(c.desc)) : '🔒 ' + esc(questHint(c.unlock))}</div>
         <div class="desc">${ok ? iconSvg(ABILITY_BY_ID[c.startAbility].icon, ABILITY_BY_ID[c.startAbility].color, 26) + ' ' + esc(tl(ABILITY_BY_ID[c.startAbility].name)) : ''}</div>`);
      if (ok) card.addEventListener('click', () => {
        this.api.sfx('ui');
        s.selected.character = c.id;
        if (isUnlocked(s, 'skin', c.defaultSkin)) s.selected.skin = c.defaultSkin;
        this.api.persist(); this.api.previewSkin(s.selected.skin, s.selected.accessory); this.showSetup();
      });
      chars.appendChild(card);
    }
    p.appendChild(chars);
    p.appendChild(el('h2', '', esc(t('biome'))));
    const biomes = el('div', 'grid');
    for (const b of BIOMES) {
      const ok = isUnlocked(s, 'biome', b.id);
      const card = el('div', `card glass ${ok ? '' : 'locked'} ${s.selected.biome === b.id ? 'sel' : ''}`,
        `<div class="name"><span class="swatch" style="background:linear-gradient(135deg, ${hex(b.stoneA)}, ${hex(b.crack)})"></span>${esc(tl(b.name))}</div>
         <div class="desc">${ok ? esc(tl(b.desc)) : '🔒 ' + esc(questHint(b.unlock))}</div>`);
      if (ok) card.addEventListener('click', () => { this.api.sfx('ui'); s.selected.biome = b.id; this.api.persist(); this.showSetup(); });
      biomes.appendChild(card);
    }
    p.appendChild(biomes);
    p.appendChild(el('h2', '', esc(t('mode'))));
    const modes = el('div', 'grid');
    const today = new Date().toISOString().slice(0, 10);
    const seedInput = el('input', 'seed') as HTMLInputElement;
    seedInput.placeholder = t('seed');
    seedInput.maxLength = 24;
    seedInput.value = Math.random().toString(36).slice(2, 8);
    const go = (mode: RunMode, seed: string) => this.api.startRun({ mode, seed });
    const mk = (id: 'normal' | 'endless' | 'daily' | 'seeded', fn: () => void) => {
      const card = el('div', 'card glass', `<div class="name">${esc(t(('mode_' + id) as Key))}</div><div class="desc">${esc(t(('mode_' + id + '_d') as Key))}${id === 'daily' ? `<br>${t('daily_seed')}: <b>${today}</b>` : ''}</div>`);
      card.addEventListener('click', () => { this.api.sfx('ui'); fn(); });
      modes.appendChild(card);
    };
    mk('normal', () => go('normal', Math.random().toString(36).slice(2, 10)));
    mk('endless', () => go('endless', Math.random().toString(36).slice(2, 10)));
    mk('daily', () => go('daily', 'daily-' + today));
    mk('seeded', () => go('challenge', (seedInput.value || 'amber').trim().slice(0, 24)));
    p.appendChild(modes);
    const row = el('div', 'row');
    row.style.marginTop = '14px';
    row.append(this.btn('← ' + t('back'), 'ghost', () => this.showTitle(), true), seedInput);
    p.appendChild(row);
    wrap.appendChild(p);
    this.setScreen(wrap);
  }

  // ------------------------------------------------------------------------------------------------ collection
  showCollection(tab: 'skins' | 'accessories' = 'skins') {
    const s = this.api.save();
    const wrap = el('div', 'screen interactive');
    wrap.style.justifyContent = 'flex-end';
    const p = el('div', 'glass panel');
    p.style.width = 'min(480px, 96vw)';
    const tabs = el('div', 'tabs');
    tabs.append(this.btn(t('skins'), 'small ' + (tab === 'skins' ? 'on' : ''), () => this.showCollection('skins')), this.btn(t('accessories'), 'small ' + (tab === 'accessories' ? 'on' : ''), () => this.showCollection('accessories')));
    p.appendChild(tabs);
    const grid = el('div', 'grid');
    if (tab === 'skins') {
      for (const k of SKINS) {
        const ok = isUnlocked(s, 'skin', k.id);
        const card = el('div', `card glass ${ok ? '' : 'locked'} ${s.selected.skin === k.id ? 'sel' : ''}`,
          `<div class="name"><span class="swatch" style="background:radial-gradient(circle at 35% 30%, ${hex(k.rim)}, ${hex(k.body)} 55%, ${hex(k.core)})"></span>${esc(tl(k.name))}</div>${k.creepy ? '<div class="desc">👁 ???</div>' : ''}<div class="desc">${ok ? '' : '🔒 ' + esc(questHint(k.unlock))}</div>`);
        card.addEventListener('mouseenter', () => this.api.previewSkin(k.id, s.selected.accessory));
        card.addEventListener('mouseleave', () => this.api.previewSkin(s.selected.skin, s.selected.accessory));
        if (ok) card.addEventListener('click', () => { this.api.sfx('ui'); s.selected.skin = k.id; this.api.persist(); this.api.previewSkin(k.id, s.selected.accessory); this.showCollection('skins'); });
        else card.addEventListener('click', () => this.api.previewSkin(k.id, s.selected.accessory));
        grid.appendChild(card);
      }
    } else {
      for (const a of ACCESSORIES) {
        const ok = isUnlocked(s, 'accessory', a.id);
        const card = el('div', `card glass ${ok ? '' : 'locked'} ${s.selected.accessory === a.id ? 'sel' : ''}`, `<div class="name">${esc(tl(a.name))}</div><div class="desc">${ok ? '' : '🔒 ' + esc(questHint(a.unlock))}</div>`);
        card.addEventListener('click', () => {
          this.api.previewSkin(s.selected.skin, a.id);
          if (!ok) return;
          this.api.sfx('ui'); s.selected.accessory = a.id; this.api.persist(); this.showCollection('accessories');
        });
        grid.appendChild(card);
      }
    }
    p.appendChild(grid);
    const row = el('div', 'row'); row.style.marginTop = '14px';
    row.append(this.btn('← ' + t('back'), 'ghost', () => { this.api.previewSkin(s.selected.skin, s.selected.accessory); this.showTitle(); }, true));
    p.appendChild(row);
    wrap.appendChild(p);
    this.setScreen(wrap);
  }

  // ------------------------------------------------------------------------------------------------ meta upgrades
  showUpgrades() {
    const s = this.api.save();
    const wrap = el('div', 'screen interactive');
    const p = el('div', 'glass panel');
    p.append(el('h2', '', `${esc(t('upgrades'))} <span class="glass fossil-chip" style="font-size:16px;vertical-align:middle">${s.fossils}</span>`), el('p', 'muted', esc(t('upgrades_d'))));
    const grid = el('div', 'grid');
    for (const m of META_UPGRADES) {
      const rank = s.meta[m.id] ?? 0;
      const maxed = rank >= m.ranks;
      const cost = m.cost[rank];
      let pips = '';
      for (let k = 0; k < m.ranks; k++) pips += `<i class="${k < rank ? 'on' : ''}"></i>`;
      const card = el('div', 'card glass', `<div class="name">${esc(tl(m.name))}</div><div class="pips" style="justify-content:flex-start;margin:6px 0">${pips}</div><div class="desc">${maxed ? t('maxed') : `${t('buy')}: 🦴 ${cost}`}</div>`);
      if (!maxed && s.fossils >= cost) card.addEventListener('click', () => { if (this.api.buy(m.id)) this.showUpgrades(); });
      else card.classList.add('locked');
      grid.appendChild(card);
    }
    p.appendChild(grid);
    const row = el('div', 'row'); row.style.marginTop = '14px';
    row.append(this.btn('← ' + t('back'), 'ghost', () => this.showTitle(), true), this.btn(t('refund'), 'small', () => { this.api.refund(); this.showUpgrades(); }));
    p.appendChild(row);
    wrap.appendChild(p);
    this.setScreen(wrap);
  }

  // ------------------------------------------------------------------------------------------------ quests
  showQuests() {
    const s = this.api.save();
    const wrap = el('div', 'screen interactive');
    const p = el('div', 'glass panel');
    const doneN = QUESTS.filter((q) => s.quests.includes(q.id)).length;
    p.appendChild(el('h2', '', `${esc(t('quests'))} <span class="muted" style="font-size:16px">${doneN}/${QUESTS.length}</span>`));
    const list = el('div');
    const sorted = [...QUESTS].sort((a, b) => Number(s.quests.includes(a.id)) - Number(s.quests.includes(b.id)));
    for (const q of sorted) {
      const done = s.quests.includes(q.id);
      const [cur, target] = q.progress(s.lifetime);
      const pct = done ? 100 : Math.min(100, (cur / target) * 100);
      const row = el('div', 'quest' + (done ? ' done' : ''),
        `<div><b>${done ? '✅ ' : ''}${esc(tl(q.name))}</b><div class="muted" style="font-size:13px">${esc(tl(q.desc))}</div></div>
         <div class="reward">${esc(rewardText(q.reward))}</div>
         <div class="bar"><i style="width:${pct}%"></i></div>`);
      list.appendChild(row);
    }
    p.appendChild(list);
    const row = el('div', 'row'); row.style.marginTop = '14px';
    row.append(this.btn('← ' + t('back'), 'ghost', () => this.showTitle(), true));
    p.appendChild(row);
    wrap.appendChild(p);
    this.setScreen(wrap);
  }

  // ------------------------------------------------------------------------------------------------ settings
  showSettings(onBack: () => void = () => this.showTitle(), inGame = false) {
    const s = this.api.save();
    const st = s.settings;
    const target = inGame ? this.overlay : null;
    const wrap = el('div', 'screen interactive');
    const p = el('div', 'glass panel');
    p.appendChild(el('h2', '', esc(t('settings'))));
    const add = (label: string, ctrl: HTMLElement) => { const r = el('div', 'setting'); r.append(el('span', '', esc(label)), ctrl); p.appendChild(r); };
    const toggle = (k: 'damageNumbers' | 'reducedFlashes' | 'showFps' | 'autoPauseOnBlur') => {
      const b = this.btn(st[k] ? t('on') : t('off'), 'small', () => { st[k] = !st[k]; b.textContent = st[k] ? t('on') : t('off'); this.api.persist(); this.api.applySettings(); });
      return b;
    };
    const slider = (k: 'master' | 'sfx' | 'music' | 'shake') => {
      const i = el('input') as HTMLInputElement;
      i.type = 'range'; i.min = '0'; i.max = '1'; i.step = '0.05'; i.value = String(st[k]);
      i.addEventListener('input', () => { st[k] = Number(i.value); this.api.applySettings(); });
      i.addEventListener('change', () => this.api.persist());
      return i;
    };
    if (!inGame) {
      const lang = el('div', 'row');
      lang.append(this.btn('Türkçe', 'small ' + (st.lang === 'tr' ? 'on' : ''), () => { this.api.setLang('tr'); this.showSettings(onBack, inGame); }), this.btn('English', 'small ' + (st.lang === 'en' ? 'on' : ''), () => { this.api.setLang('en'); this.showSettings(onBack, inGame); }));
      add(t('language'), lang);
    }
    const q = el('select') as HTMLSelectElement;
    q.style.pointerEvents = 'auto';
    q.className = 'btn small';
    for (const name of ['auto', 'ultra', 'high', 'medium', 'low', 'battery']) { const o = el('option', '', name === 'auto' ? t('auto') : name); o.value = name; q.appendChild(o); }
    q.value = st.quality;
    q.addEventListener('change', () => { st.quality = q.value as typeof st.quality; this.api.persist(); this.api.applySettings(); });
    add(t('quality'), q);
    add(t('master_vol'), slider('master'));
    add(t('sfx_vol'), slider('sfx'));
    add(t('music_vol'), slider('music'));
    add(t('shake'), slider('shake'));
    add(t('dmg_numbers'), toggle('damageNumbers'));
    add(t('reduced_flash'), toggle('reducedFlashes'));
    add(t('show_fps'), toggle('showFps'));
    add(t('pause_blur'), toggle('autoPauseOnBlur'));
    const row = el('div', 'row'); row.style.marginTop = '14px';
    row.append(this.btn('← ' + t('back'), 'ghost', onBack, true));
    if (!inGame) row.append(this.btn(t('reset_save'), 'small', () => { if (window.confirm(t('reset_confirm'))) { this.api.resetSave(); this.showTitle(); } }));
    p.appendChild(row);
    wrap.appendChild(p);
    if (target) { target.innerHTML = ''; target.appendChild(wrap); this.collectFocus(wrap); } else this.setScreen(wrap);
  }

  // ================================================================================================ HUD
  private buildHud() {
    const H = this.hud;
    const mk = (cls: string, html = '') => { const e = el('div', cls, html); H.appendChild(e); return e; };
    this.h.xp = mk('xpbar', '<i></i>');
    this.h.lvl = mk('lvl glass', '1');
    this.h.hpwrap = mk('hpwrap', '<div class="hpbar"><b></b><i></i><span></span></div><div class="masstxt"></div>');
    this.h.timer = mk('timer', '0:00');
    this.h.kills = mk('killtxt', '💀 0');
    this.h.abil = mk('abil-list');
    this.h.muts = el('div', 'mut-list');
    this.h.boss = mk('bossbar hidden', '<div class="name"></div><div class="bar2"><i></i></div>');
    const tr = mk('topright');
    this.h.fossil = el('div', 'glass fossil-chip', '0');
    const pause = this.btn('❚❚', 'icon-btn', () => this.api.pause());
    tr.append(this.h.fossil, pause);
    const act = el('button', 'btn action-btn', '<div class="ring"></div><span></span>');
    act.addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); this.api.action(); }, { passive: false });
    act.addEventListener('click', (e) => { e.stopPropagation(); this.api.action(); });
    H.appendChild(act);
    this.h.action = act;
    this.h.fps = mk('fps hidden');
    this.h.hurt = mk('vignette-hurt');
    this.h.tutorial = mk('tutorial glass hidden');
  }

  showHud(show: boolean, touch: boolean) {
    this.hud.classList.toggle('hidden', !show);
    this.h.action.classList.toggle('hidden', !touch);
    if (show) this.setScreen(null);
  }

  showTutorial(lines: string[] | null) {
    const e = this.h.tutorial;
    if (!lines) { e.classList.add('hidden'); return; }
    e.innerHTML = lines.map((l) => `<div>${esc(l)}</div>`).join('');
    e.classList.remove('hidden');
  }

  updateHud(w: World, fps: number, showFps: boolean) {
    const p = w.player;
    (this.h.xp.firstChild as HTMLElement).style.width = `${Math.min(100, (p.xp / p.xpNext) * 100)}%`;
    this.h.lvl.textContent = `${t('level')} ${p.level}`;
    const hp01 = Math.max(0, p.hp / p.maxHp);
    const bar = this.h.hpwrap.firstChild as HTMLElement;
    (bar.children[1] as HTMLElement).style.width = `${hp01 * 100}%`;
    (bar.children[0] as HTMLElement).style.width = `${hp01 * 100}%`;
    (bar.children[2] as HTMLElement).textContent = `${Math.ceil(Math.max(0, p.hp))} / ${Math.round(p.maxHp)}`;
    (this.h.hpwrap.lastChild as HTMLElement).textContent = `${t('mass')}: ${p.mass.toFixed(0)}`;
    this.h.timer.textContent = fmtTime(w.time);
    this.h.kills.textContent = `💀 ${w.run.kills}`;
    this.h.fossil.textContent = String(w.run.fossils + Math.floor(w.run.kills / 40) + Math.floor(w.time / 30));
    // abilities (rebuild only when the build changes)
    const ak = w.abilities.map((a) => a.def.id + a.level).join(',');
    if (ak !== this.lastAbilKey) {
      this.lastAbilKey = ak;
      this.h.abil.innerHTML = '';
      for (const a of w.abilities) this.h.abil.appendChild(el('div', 'abil', iconSvg(a.def.icon, a.def.color, 40) + `<div class="cd"></div><div class="lv">${a.level}</div>`));
      this.h.abil.appendChild(this.h.muts);
      this.lastMutKey = '';
    }
    const mk = Object.entries(w.mutations).map(([k, v]) => k + v).join(',');
    if (mk !== this.lastMutKey) {
      this.lastMutKey = mk;
      this.h.muts.innerHTML = Object.entries(w.mutations).map(([id]) => { const m = MUTATION_BY_ID[id]; return m ? iconSvg(m.icon, m.color, 22) : ''; }).join('');
    }
    const cds = this.h.abil.querySelectorAll<HTMLElement>('.cd');
    w.abilities.forEach((a, i) => { const c = cds[i]; if (c) c.style.setProperty('--p', `${Math.max(0, Math.min(1, a.cd / Math.max(0.05, a.st.cooldown * w.cdMul()))) * 100}%`); });
    // boss bar
    const b = w.activeBoss;
    if (b && b.alive && b.introT <= 0) {
      this.h.boss.classList.remove('hidden');
      (this.h.boss.firstChild as HTMLElement).textContent = tl(BOSS_BY_ID[b.def.id]?.name);
      ((this.h.boss.lastChild as HTMLElement).firstChild as HTMLElement).style.width = `${Math.max(0, b.hp / b.maxHp) * 100}%`;
    } else this.h.boss.classList.add('hidden');
    // action button
    const span = this.h.action.lastChild as HTMLElement;
    span.textContent = w.frags.count > 0 ? t('recall') : t('split');
    (this.h.action.firstChild as HTMLElement).style.setProperty('--p', `${(1 - Math.min(1, p.splitCd / 2)) * 100}%`);
    this.h.hurt.style.boxShadow = `inset 0 0 ${80 + (1 - hp01) * 80}px rgba(255,0,0,${hp01 < 0.35 ? (0.35 - hp01) * 1.4 * (0.75 + 0.25 * Math.sin(performance.now() / 160)) : 0})`;
    this.h.fps.classList.toggle('hidden', !showFps);
    if (showFps) this.h.fps.textContent = `${fps.toFixed(0)} ${t('fps')} · ${w.enemies.count}e · ${w.proj.count}p`;
  }

  // ------------------------------------------------------------------------------------------------ floating text
  damageNumber(sx: number, sy: number, text: string, cls: string) {
    const d = this.dmgPool.find((x) => !x.on) ?? this.dmgPool.reduce((a, b) => (a.t > b.t ? a : b));
    d.on = true; d.x = sx + (Math.random() - 0.5) * 16; d.y = sy - 10; d.vy = cls === 'crit' ? -110 : -70; d.t = 0; d.life = cls === 'crit' || cls === 'hurt' ? 0.9 : 0.6;
    d.e.className = 'dmg ' + cls;
    d.e.textContent = text;
    d.e.style.display = 'block';
  }

  updateFloating(dt: number) {
    for (const d of this.dmgPool) {
      if (!d.on) continue;
      d.t += dt;
      if (d.t >= d.life) { d.on = false; d.e.style.display = 'none'; continue; }
      d.y += d.vy * dt; d.vy += 160 * dt;
      const k = d.t / d.life;
      const s = k < 0.15 ? 0.6 + k / 0.15 * 0.7 : 1.3 - Math.min(0.3, (k - 0.15) * 2);
      d.e.style.transform = `translate(${d.x}px, ${d.y}px) translate(-50%, -50%) scale(${s})`;
      d.e.style.opacity = String(k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1);
    }
  }

  clearFloating() { for (const d of this.dmgPool) { d.on = false; d.e.style.display = 'none'; } }

  toast(title: string, sub = '') {
    const e = el('div', 'toast glass', `${esc(title)}${sub ? `<small>${esc(sub)}</small>` : ''}`);
    this.toasts.appendChild(e);
    setTimeout(() => e.remove(), 2700);
  }

  bossIntro(id: string) {
    const b = BOSS_BY_ID[id];
    const e = el('div', 'bossintro', `<h1>${esc(tl(b?.name))}</h1><p>${esc(tl(b?.title))}</p>`);
    this.toasts.appendChild(e);
    setTimeout(() => e.remove(), 3100);
  }

  // ================================================================================================ overlays
  closeOverlay() { this.overlay.innerHTML = ''; this.overlayOpen = false; this.keyHandler = null; this.focusables = []; this.hud.classList.remove('overlay-open'); }
  private openOverlay() { this.overlay.innerHTML = ''; this.overlayOpen = true; this.hud.classList.add('overlay-open'); }

  showLevelUp(w: World, choices: Choice[]) {
    this.openOverlay();
    const lu = el('div', 'lu interactive');
    const isChestEvo = false;
    lu.append(el('h1', '', esc(t('levelup'))), el('div', 'sub', esc(t('levelup_sub'))));
    const cards = el('div', 'lu-cards');
    let banishMode = false;
    choices.forEach((c, i) => {
      const info = choiceInfo(c, w);
      const card = el('div', `lu-card glass ${info.evo ? 'evo-card' : ''}`,
        `<span class="key">${i + 1}</span>${info.icon}<div class="txt"><div class="name">${esc(info.name)}</div>${info.tag ? `<div><span class="tag ${info.tagCls}">${esc(info.tag)}</span></div>` : ''}
         <div class="pips">${info.pips}</div><div class="desc">${info.desc}</div>${info.delta ? `<div class="delta">${esc(info.delta)}</div>` : ''}</div>`);
      card.style.animationDelay = `${i * 0.07}s`;
      card.addEventListener('click', () => {
        if (banishMode) { this.api.banish(i); return; }
        this.api.sfx('ui'); this.api.choose(i);
      });
      cards.appendChild(card);
    });
    lu.appendChild(cards);
    // medicine cards carry a real-world safety reminder
    if (choices.some((c) => c.kind === 'mutation' && MUTATION_BY_ID[c.id]?.medicine)) lu.appendChild(el('div', 'med-note', esc(t('med_note'))));
    const row = el('div', 'row');
    if (w.rerolls > 0) row.appendChild(this.btn(`🎲 ${t('reroll')} (${w.rerolls})`, 'small', () => this.api.reroll()));
    if (w.banishes > 0) {
      const b = this.btn(`🚫 ${t('banish')} (${w.banishes})`, 'small', () => { banishMode = !banishMode; b.classList.toggle('on', banishMode); lu.classList.toggle('banishing', banishMode); });
      row.appendChild(b);
    }
    row.appendChild(this.btn(`⏭ ${t('skip')}`, 'small ghost', () => this.api.skip()));
    lu.appendChild(row);
    void isChestEvo;
    this.overlay.appendChild(lu);
    this.collectFocus(lu);
    this.keyHandler = (e) => {
      const n = Number(e.key);
      if (n >= 1 && n <= choices.length) { this.api.sfx('ui'); this.api.choose(n - 1); }
      else if (e.code === 'KeyR' && w.rerolls > 0) this.api.reroll();
    };
  }

  showChest(w: World, rewards: Choice[]) {
    this.openOverlay();
    const c = el('div', 'chest interactive');
    c.appendChild(el('div', 'cocoon'));
    const title = el('h1', '', esc(t('chest')));
    title.style.cssText = 'margin:0;font-size:clamp(24px,4vw,40px);color:var(--amber-hi);text-shadow:0 0 20px rgba(255,80,60,.8)';
    c.appendChild(title);
    const items = el('div', 'chest-items');
    rewards.forEach((r, i) => {
      const info = choiceInfo(r, w);
      const it = el('div', `chest-item glass ${info.evo ? 'evo-card' : ''}`, `${info.icon}<div class="name" style="font-weight:900">${esc(info.name)}</div>${info.tag ? `<span class="tag ${info.tagCls}" style="font-size:11px">${esc(info.tag)}</span>` : ''}`);
      it.style.animationDelay = `${1.0 + i * 0.18}s`;
      items.appendChild(it);
    });
    c.appendChild(items);
    const b = this.btn(t('take'), 'primary', () => this.api.ackChest());
    b.style.animation = `fadein .3s ${1.0 + rewards.length * 0.18}s backwards`;
    c.appendChild(b);
    this.overlay.appendChild(c);
    this.collectFocus(c);
    this.keyHandler = (e) => { if (e.code === 'Enter' || e.code === 'Space') this.api.ackChest(); };
  }

  showPause(w: World) {
    this.openOverlay();
    const wrap = el('div', 'screen interactive');
    wrap.style.background = 'rgba(0,0,0,.45)';
    const p = el('div', 'glass panel');
    p.appendChild(el('h2', '', esc(t('paused')) + ` <span class="muted" style="font-size:15px">${fmtTime(w.time)} · ${t('level')} ${w.player.level}</span>`));
    p.appendChild(this.buildSummary(w));
    const row = el('div', 'row'); row.style.marginTop = '16px';
    row.append(
      this.btn('▶ ' + t('resume'), 'primary', () => this.api.resume(), true),
      this.btn('⚙ ' + t('settings'), '', () => this.showSettings(() => this.showPause(w), true)),
      this.btn(t('giveup'), 'ghost', () => this.api.giveUp()),
    );
    p.appendChild(row);
    wrap.appendChild(p);
    this.overlay.appendChild(wrap);
    this.collectFocus(wrap);
  }

  private buildSummary(w: World): HTMLElement {
    const box = el('div');
    box.appendChild(el('h3', '', esc(t('abilities'))));
    const ab = el('div', 'row'); ab.style.justifyContent = 'flex-start';
    for (const a of w.abilities) ab.appendChild(el('div', 'abil', iconSvg(a.def.icon, a.def.color, 40) + `<div class="lv">${a.level}</div>`));
    box.appendChild(ab);
    box.appendChild(el('h3', '', esc(t('mutations'))));
    const mu = el('div', 'row'); mu.style.justifyContent = 'flex-start';
    const ms = Object.entries(w.mutations);
    if (!ms.length) mu.appendChild(el('span', 'muted', esc(t('none_yet'))));
    for (const [id, lv] of ms) { const m = MUTATION_BY_ID[id]; if (m) mu.appendChild(el('div', 'abil', iconSvg(m.icon, m.color, 40) + `<div class="lv">${lv}</div>`)); }
    box.appendChild(mu);
    box.appendChild(el('h3', '', esc(t('synergies'))));
    const sy = [...w.synergies].map((id) => SYNERGIES.find((s) => s.id === id)).filter(Boolean);
    box.appendChild(el('div', 'muted', sy.length ? sy.map((s) => `<b style="color:var(--amber-hi)">${esc(tl(s!.name))}</b> — ${esc(tl(s!.desc))}`).join('<br>') : esc(t('none_yet'))));
    return box;
  }

  showResults(w: World, s: RunSummary, freshQuests: string[], cause: string) {
    this.openOverlay();
    const wrap = el('div', 'screen interactive');
    wrap.style.background = 'rgba(0,0,0,.5)';
    const p = el('div', 'glass panel results');
    p.appendChild(el('h1', s.won ? 'win' : 'lose', esc(s.won ? t('victory') : t('defeat'))));
    if (!s.won && cause) p.appendChild(el('div', 'muted', `${esc(t('killed_by'))}: ${esc(cause)}`)).style.textAlign = 'center';
    const stats = el('div', 'stats');
    const st = (v: string, k: string) => stats.appendChild(el('div', 'stat', `<b>${esc(v)}</b><span>${esc(k)}</span>`));
    st(fmtTime(s.time), t('survived')); st(String(s.kills), t('kills')); st(String(s.level), t('level')); st(String(Math.round(s.maxMass)), t('max_mass'));
    st(String(Math.round(s.damageTaken)), t('dmg_taken')); st('🦴 ' + s.fossils, t('earned'));
    p.appendChild(stats);
    p.appendChild(el('h3', '', esc(t('damage_by'))));
    const entries = Object.entries(s.damageByAbility).sort((a, b) => b[1] - a[1]).slice(0, 8);
    const top = entries[0]?.[1] ?? 1;
    for (const [k, v] of entries) {
      const def = ABILITY_BY_ID[k];
      const icon = def ? iconSvg(def.icon, def.color, 26) : iconSvg(k === 'recall' ? 'recall' : k === 'slam' ? 'weight' : 'drop', 0xffa62b, 26);
      p.appendChild(el('div', 'dmgrow', `${icon}<div class="bar"><i style="width:${(v / top) * 100}%"></i></div><span>${Math.round(v).toLocaleString()}</span>`));
    }
    if (freshQuests.length) {
      p.appendChild(el('h3', '', esc(t('quests_done'))));
      for (const id of freshQuests) {
        const q = QUEST_BY_ID[id];
        if (q) p.appendChild(el('div', 'quest done', `<div><b>✅ ${esc(tl(q.name))}</b><div class="muted" style="font-size:13px">${esc(tl(q.desc))}</div></div><div class="reward">${esc(rewardText(q.reward))}</div>`));
      }
    }
    const row = el('div', 'row'); row.style.marginTop = '16px';
    row.append(this.btn('↻ ' + t('again'), 'primary', () => this.api.startRun({ mode: w.cfg.mode, seed: w.cfg.mode === 'daily' || w.cfg.mode === 'challenge' ? w.cfg.seed : Math.random().toString(36).slice(2, 10) })), this.btn(t('menu'), '', () => this.api.toMenu(), true));
    p.appendChild(row);
    wrap.appendChild(p);
    this.overlay.appendChild(wrap);
    this.collectFocus(wrap);
  }
}

export { fmtTime, ABILITIES };
