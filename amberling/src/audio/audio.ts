/**
 * Procedural audio — no samples, no network. Every sound is synthesized with the Web Audio API.
 *  - SFX: squelchy, wet, glassy; voice-limited and rate-limited per sound so a 900-enemy wave never clips.
 *  - Music: an adaptive, slightly broken music-box lullaby over a low drone. Layers (pulse, bass, percussion,
 *    tension) fade in with intensity; bosses switch to a darker mode. Deterministic pattern, scheduled ahead.
 */

type Sfx =
  | 'shoot' | 'hit' | 'crit' | 'kill' | 'gulp' | 'xp' | 'levelup' | 'hurt' | 'explode' | 'zap' | 'freeze' | 'split'
  | 'recall' | 'impact' | 'chest' | 'evolve' | 'boss' | 'death' | 'victory' | 'ui' | 'uiBack' | 'heal' | 'pop' | 'lash' | 'beam' | 'thorns';

export class AudioEngine {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfxBus!: GainNode;
  private musicBus!: GainNode;
  private comp!: DynamicsCompressorNode;
  private noise!: AudioBuffer;
  private last: Record<string, number> = {};
  private voices = 0;
  private xpCombo = 0;
  private xpComboT = 0;
  volume = { master: 0.8, sfx: 0.8, music: 0.55 };
  // music state
  private musicOn = false;
  private nextNote = 0;
  private step = 0;
  intensity = 0; // 0..1 set by the game
  boss = false;
  private layers: Record<string, GainNode> = {};
  private schedTimer: number | null = null;

  /** Must be called from a user gesture (autoplay policy). Safe to call repeatedly. */
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') void this.ctx.resume(); return; }
    const AC = (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext);
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -16; this.comp.ratio.value = 6; this.comp.attack.value = 0.004; this.comp.release.value = 0.2;
    this.master = ctx.createGain();
    this.sfxBus = ctx.createGain();
    this.musicBus = ctx.createGain();
    this.sfxBus.connect(this.comp); this.musicBus.connect(this.comp);
    this.comp.connect(this.master); this.master.connect(ctx.destination);
    const len = ctx.sampleRate;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    for (const name of ['drone', 'box', 'pulse', 'bass', 'perc', 'tension']) {
      const g = ctx.createGain(); g.gain.value = 0; g.connect(this.musicBus); this.layers[name] = g;
    }
    this.applyVolume();
  }

  applyVolume() {
    if (!this.ctx) return;
    this.master.gain.value = this.volume.master;
    this.sfxBus.gain.value = this.volume.sfx * 0.9;
    this.musicBus.gain.value = this.volume.music * 0.5;
  }

  suspend() { void this.ctx?.suspend(); }
  resume() { void this.ctx?.resume(); }

  // ----------------------------------------------------------------------------------------- primitives
  private env(g: GainNode, t: number, a: number, peak: number, d: number) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }

  private tone(type: OscillatorType, f0: number, f1: number, dur: number, vol: number, out: AudioNode, t = this.ctx!.currentTime, attack = 0.004) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    this.env(g, t, attack, vol, dur);
    o.connect(g); g.connect(out);
    o.start(t); o.stop(t + attack + dur + 0.02);
    this.voices++; o.onended = () => { this.voices--; };
  }

  private noiseHit(dur: number, vol: number, freq: number, q: number, type: BiquadFilterType, out: AudioNode, t = this.ctx!.currentTime, sweepTo = freq) {
    const ctx = this.ctx!;
    const s = ctx.createBufferSource(); s.buffer = this.noise; s.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (sweepTo !== freq) f.frequency.exponentialRampToValueAtTime(Math.max(30, sweepTo), t + dur);
    const g = ctx.createGain(); this.env(g, t, 0.003, vol, dur);
    s.connect(f); f.connect(g); g.connect(out);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
    this.voices++; s.onended = () => { this.voices--; };
  }

  // ----------------------------------------------------------------------------------------- sfx
  play(name: Sfx, strength = 1, pan = 0) {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const minGap: Partial<Record<Sfx, number>> = { shoot: 0.05, hit: 0.03, crit: 0.05, kill: 0.025, xp: 0.03, gulp: 0.06, zap: 0.05, freeze: 0.08, pop: 0.05, lash: 0.08, beam: 0.25, thorns: 0.1 };
    const gap = minGap[name] ?? 0;
    if (gap && now - (this.last[name] ?? -1) < gap) return;
    if (this.voices > 48 && gap) return;
    this.last[name] = now;
    let out: AudioNode = this.sfxBus;
    if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); p.connect(this.sfxBus); out = p; }
    const r = () => 0.92 + Math.random() * 0.16;
    switch (name) {
      case 'shoot': // wet "plip"
        this.tone('sine', 620 * r(), 240, 0.07, 0.12, out);
        this.noiseHit(0.04, 0.05, 2500, 2, 'bandpass', out);
        break;
      case 'lash': this.noiseHit(0.16, 0.14, 900, 1.2, 'bandpass', out, now, 3800); this.tone('triangle', 300, 120, 0.12, 0.06, out); break;
      case 'beam': this.tone('sawtooth', 90, 110, 0.35, 0.05, out); this.noiseHit(0.3, 0.04, 3000, 6, 'bandpass', out); break;
      case 'hit': this.noiseHit(0.05, 0.08 * strength, 700 * r(), 1.5, 'lowpass', out); break;
      case 'crit': this.tone('square', 1400 * r(), 900, 0.05, 0.05, out); this.noiseHit(0.07, 0.12, 1500, 1, 'bandpass', out); break;
      case 'kill': // squelch: falling resonant noise + tiny pop
        this.noiseHit(0.12, 0.12, 1800 * r(), 6, 'bandpass', out, now, 300);
        this.tone('sine', 220 * r(), 70, 0.09, 0.1, out);
        break;
      case 'gulp': // swallow: low bubble glide up
        this.tone('sine', 110 * r(), 260, 0.16, 0.22, out, now, 0.01);
        this.tone('sine', 300 * r(), 520, 0.07, 0.08, out, now + 0.07);
        break;
      case 'xp': { // rising chime, combo raises pitch on a pentatonic ladder
        if (now - this.xpComboT > 0.6) this.xpCombo = 0;
        this.xpComboT = now;
        const scale = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
        const semi = scale[Math.min(scale.length - 1, this.xpCombo++ >> 1)];
        const f = 880 * Math.pow(2, semi / 12);
        this.tone('sine', f, f, 0.09, 0.05, out);
        this.tone('triangle', f * 2, f * 2, 0.05, 0.015, out);
        break;
      }
      case 'heal': for (let k = 0; k < 3; k++) this.tone('sine', 660 * Math.pow(1.25, k), 660 * Math.pow(1.25, k), 0.18, 0.07, out, now + k * 0.06); break;
      case 'levelup': {
        const notes = [523, 659, 784, 1047, 1319];
        notes.forEach((f, k) => { this.tone('triangle', f, f, 0.25, 0.1, out, now + k * 0.055); this.tone('sine', f * 2, f * 2, 0.15, 0.03, out, now + k * 0.055); });
        this.noiseHit(0.5, 0.04, 6000, 1, 'highpass', out, now + 0.1);
        break;
      }
      case 'hurt': // crunchy glass + low thump
        this.noiseHit(0.18, 0.28, 2400, 3, 'bandpass', out, now, 500);
        this.tone('sine', 140, 50, 0.2, 0.35, out);
        break;
      case 'explode':
        this.noiseHit(0.5 * strength + 0.15, 0.35 * Math.min(1.5, strength), 1200, 0.8, 'lowpass', out, now, 80);
        this.tone('sine', 90, 30, 0.4, 0.35 * Math.min(1.5, strength), out);
        break;
      case 'zap': this.noiseHit(0.08, 0.1, 5000, 4, 'bandpass', out, now, 2000); this.tone('square', 1800 * r(), 600, 0.06, 0.03, out); break;
      case 'freeze': for (let k = 0; k < 3; k++) this.tone('sine', 2400 * r() + k * 600, 2600, 0.12, 0.03, out, now + k * 0.03); break;
      case 'split':
        for (let k = 0; k < 4; k++) this.tone('sine', 400 + Math.random() * 400, 150, 0.12, 0.1, out, now + k * 0.03);
        this.noiseHit(0.2, 0.15, 1200, 2, 'bandpass', out);
        break;
      case 'recall': this.tone('sine', 120, 600, 0.45, 0.15, out, now, 0.05); this.noiseHit(0.45, 0.08, 400, 2, 'bandpass', out, now, 3000); break;
      case 'impact':
        this.tone('sine', 70, 28, 0.6, 0.5, out);
        this.noiseHit(0.7, 0.35, 900, 0.7, 'lowpass', out, now, 60);
        this.tone('triangle', 220, 110, 0.3, 0.1, out);
        break;
      case 'chest': [392, 523, 659, 784, 1047, 1319, 1568].forEach((f, k) => this.tone('triangle', f, f, 0.4, 0.07, out, now + k * 0.08)); break;
      case 'evolve':
        [262, 330, 392, 523, 659, 784, 1047].forEach((f, k) => { this.tone('sawtooth', f, f, 0.5, 0.04, out, now + k * 0.07); this.tone('sine', f / 2, f / 2, 0.6, 0.06, out, now + k * 0.07); });
        this.noiseHit(1.2, 0.08, 8000, 1, 'highpass', out, now + 0.4, 1500);
        break;
      case 'boss': // horn of the forest: detuned low saws + noise swell
        for (const d of [0, 7, -5]) this.tone('sawtooth', 55 * Math.pow(2, d / 1200 * 10), 52, 2.2, 0.09, out, now, 0.6);
        this.noiseHit(2, 0.1, 300, 1, 'lowpass', out, now, 1200);
        break;
      case 'death': [392, 370, 349, 330, 262].forEach((f, k) => this.tone('triangle', f, f * 0.97, 0.5, 0.1, out, now + k * 0.22)); break;
      case 'victory': [523, 659, 784, 1047, 784, 1047, 1319, 1568].forEach((f, k) => this.tone('triangle', f, f, 0.4, 0.09, out, now + k * 0.11)); break;
      case 'ui': this.tone('sine', 880, 1100, 0.05, 0.06, out); break;
      case 'uiBack': this.tone('sine', 700, 500, 0.06, 0.05, out); break;
      case 'pop': this.tone('sine', 300 * r(), 900, 0.05, 0.1, out); this.noiseHit(0.05, 0.06, 3000, 2, 'bandpass', out); break;
      case 'thorns': this.noiseHit(0.06, 0.07, 4000, 5, 'bandpass', out); break;
    }
  }

  // ----------------------------------------------------------------------------------------- music
  startMusic() {
    if (!this.ctx || this.musicOn) return;
    this.musicOn = true;
    this.nextNote = this.ctx.currentTime + 0.1;
    this.startDrone();
    const tick = () => { this.schedule(); this.schedTimer = window.setTimeout(tick, 50); };
    tick();
  }

  stopMusic() {
    this.musicOn = false;
    if (this.schedTimer !== null) clearTimeout(this.schedTimer);
    this.schedTimer = null;
    if (this.ctx) for (const g of Object.values(this.layers)) g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.3);
  }

  private droneNodes: OscillatorNode[] = [];
  private startDrone() {
    const ctx = this.ctx!;
    if (this.droneNodes.length) return;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 380; f.connect(this.layers.drone);
    for (const [freq, type] of [[55, 'sawtooth'], [55.4, 'sawtooth'], [82.4, 'triangle']] as [number, OscillatorType][]) {
      const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq;
      const g = ctx.createGain(); g.gain.value = 0.18; o.connect(g); g.connect(f); o.start();
      this.droneNodes.push(o);
    }
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07;
    const lg = ctx.createGain(); lg.gain.value = 160; lfo.connect(lg); lg.connect(f.frequency); lfo.start();
  }

  private schedule() {
    const ctx = this.ctx!;
    const bpm = this.boss ? 104 : 92;
    const sixteenth = 60 / bpm / 4;
    // layer mix follows intensity
    const I = this.intensity;
    const set = (k: string, v: number) => this.layers[k].gain.setTargetAtTime(v, ctx.currentTime, 0.8);
    set('drone', 0.5);
    set('box', 0.55);
    set('pulse', I > 0.15 ? 0.35 : 0);
    set('bass', I > 0.3 || this.boss ? 0.5 : 0);
    set('perc', I > 0.5 || this.boss ? 0.45 : 0);
    set('tension', this.boss ? 0.4 : I > 0.8 ? 0.25 : 0);
    while (this.nextNote < ctx.currentTime + 0.25) {
      this.note(this.step, this.nextNote, sixteenth);
      this.nextNote += sixteenth;
      this.step = (this.step + 1) % 128;
    }
  }

  /** The lullaby: A minor pentatonic with a flat-2 "wrong" note on the boss pattern. */
  private note(step: number, t: number, len: number) {
    const A = 220;
    const minor = [0, 3, 5, 7, 10, 12, 15, 17];
    const melody = [0, -1, 4, -1, 3, -1, 2, 1, 0, -1, 4, -1, 5, 4, 3, -1, 2, -1, 3, -1, 1, -1, 0, -1, 2, 3, 4, -1, 3, 2, 1, -1];
    const bar = Math.floor(step / 32);
    const idx = melody[step % 32];
    const semis = this.boss ? [0, 1, 5, 7, 8, 12, 13, 17] : minor;
    // music box (detuned sine + triangle, short decay) with occasional "broken" pitch wobble
    if (idx >= 0 && step % 2 === 0) {
      const transpose = [0, -2, -4, -5][bar % 4] + 12;
      const f = A * Math.pow(2, (semis[idx] + transpose) / 12) * (Math.random() < 0.06 ? 0.985 : 1);
      this.tone('sine', f, f, len * 5, 0.12, this.layers.box, t, 0.002);
      this.tone('triangle', f * 2.01, f * 2.01, len * 2, 0.03, this.layers.box, t, 0.002);
    }
    // pulse: muted plucks on 8ths
    if (step % 2 === 0) {
      const root = [0, -2, -4, -5][bar % 4];
      const f = A / 2 * Math.pow(2, (root + (step % 8 === 4 ? 7 : 0)) / 12);
      this.tone('triangle', f, f * 0.99, len * 1.2, 0.08, this.layers.pulse, t);
    }
    // bass on beats 1 and 3
    if (step % 8 === 0) {
      const root = [0, -2, -4, -5][bar % 4];
      const f = 55 * Math.pow(2, root / 12);
      this.tone('sine', f, f, len * 6, 0.35, this.layers.bass, t, 0.01);
    }
    // percussion: wet clicks + heartbeat kick
    if (step % 4 === 0) this.tone('sine', 110, 40, 0.18, step % 16 === 0 ? 0.6 : 0.35, this.layers.perc, t);
    if (step % 4 === 2) this.noiseHit(0.05, 0.12, 6000, 1, 'highpass', this.layers.perc, t);
    if (step % 16 === 12) this.noiseHit(0.12, 0.18, 1800, 3, 'bandpass', this.layers.perc, t, 500);
    // tension: high trembling string
    if (step % 16 === 0) this.tone('sawtooth', A * 4 * Math.pow(2, (this.boss ? 1 : 0) / 12), A * 4, len * 16, 0.02, this.layers.tension, t, 0.4);
  }
}

export const audio = new AudioEngine();
