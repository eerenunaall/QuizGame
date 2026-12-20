/**
 * Unified input: keyboard (WASD / arrows, Space/Shift = split/recall, Esc/P = pause), touch (floating joystick on the
 * left/main area + an action button), and gamepad (left stick / d-pad, A/RB = action, Start = pause).
 * Produces a normalized move vector in sim space (x right, y down-screen = +z world).
 */
export class Input {
  move = { x: 0, y: 0 };
  private keys = new Set<string>();
  private actionQueued = false;
  private pauseQueued = false;
  touchActive = false;
  private touchId: number | null = null;
  private origin = { x: 0, y: 0 };
  private cur = { x: 0, y: 0 };
  private stickEl: HTMLElement;
  private knobEl: HTMLElement;
  private padPrev: boolean[] = [];
  lastDevice: 'keyboard' | 'touch' | 'gamepad' = 'keyboard';
  enabled = true;
  /** called for menu navigation from the gamepad (dx, dy, confirm, back) */
  onNav: ((dx: number, dy: number, confirm: boolean, back: boolean) => void) | null = null;
  private navCooldown = 0;

  constructor(surface: HTMLElement) {
    this.stickEl = document.createElement('div');
    this.stickEl.className = 'stick';
    this.knobEl = document.createElement('div');
    this.knobEl.className = 'knob';
    this.stickEl.appendChild(this.knobEl);
    document.body.appendChild(this.stickEl);

    window.addEventListener('keydown', (e) => {
      if (e.repeat) { if (this.isMoveKey(e.code)) e.preventDefault(); return; }
      this.lastDevice = 'keyboard';
      this.keys.add(e.code);
      if (e.code === 'Space' || e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyE') this.actionQueued = true;
      if (e.code === 'Escape' || e.code === 'KeyP') this.pauseQueued = true;
      if (this.isMoveKey(e.code) || e.code === 'Space') e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => { this.keys.clear(); this.pauseQueued = true; });

    const opts = { passive: false } as AddEventListenerOptions;
    surface.addEventListener('touchstart', (e) => {
      if (!this.enabled) return;
      this.lastDevice = 'touch';
      for (const t of Array.from(e.changedTouches)) {
        if (this.touchId === null) {
          this.touchId = t.identifier;
          this.origin.x = this.cur.x = t.clientX; this.origin.y = this.cur.y = t.clientY;
          this.touchActive = true;
          this.stickEl.style.display = 'block';
          this.stickEl.style.transform = `translate(${t.clientX - 60}px, ${t.clientY - 60}px)`;
          this.knobEl.style.transform = 'translate(0px, 0px)';
        }
      }
      e.preventDefault();
    }, opts);
    surface.addEventListener('touchmove', (e) => {
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier !== this.touchId) continue;
        this.cur.x = t.clientX; this.cur.y = t.clientY;
        let dx = this.cur.x - this.origin.x, dy = this.cur.y - this.origin.y;
        const R = 56, L = Math.hypot(dx, dy);
        // the base follows the finger if it drifts too far (floating stick)
        if (L > R * 1.4) { this.origin.x += dx * (1 - (R * 1.4) / L); this.origin.y += dy * (1 - (R * 1.4) / L); dx = this.cur.x - this.origin.x; dy = this.cur.y - this.origin.y; this.stickEl.style.transform = `translate(${this.origin.x - 60}px, ${this.origin.y - 60}px)`; }
        const k = Math.min(1, Math.hypot(dx, dy) / R);
        const a = Math.atan2(dy, dx);
        this.knobEl.style.transform = `translate(${Math.cos(a) * k * R}px, ${Math.sin(a) * k * R}px)`;
      }
      e.preventDefault();
    }, opts);
    const end = (e: TouchEvent) => {
      for (const t of Array.from(e.changedTouches)) if (t.identifier === this.touchId) { this.touchId = null; this.touchActive = false; this.stickEl.style.display = 'none'; }
    };
    surface.addEventListener('touchend', end);
    surface.addEventListener('touchcancel', end);
  }

  private isMoveKey(c: string) { return ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(c); }

  queueAction() { this.actionQueued = true; }

  consumeAction() { const a = this.actionQueued; this.actionQueued = false; return a; }
  consumePause() { const p = this.pauseQueued; this.pauseQueued = false; return p; }

  update(dt: number) {
    let x = 0, y = 0;
    const k = this.keys;
    if (k.has('KeyA') || k.has('ArrowLeft')) x -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) x += 1;
    if (k.has('KeyW') || k.has('ArrowUp')) y -= 1;
    if (k.has('KeyS') || k.has('ArrowDown')) y += 1;
    if (this.touchActive) {
      const dx = this.cur.x - this.origin.x, dy = this.cur.y - this.origin.y;
      const L = Math.hypot(dx, dy);
      if (L > 6) { const m = Math.min(1, (L - 6) / 50); x = (dx / L) * m; y = (dy / L) * m; }
    }
    // gamepad
    this.navCooldown -= dt;
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const gp of pads) {
      if (!gp) continue;
      const ax = gp.axes[0] ?? 0, ay = gp.axes[1] ?? 0;
      const dz = 0.18, L = Math.hypot(ax, ay);
      let gx = 0, gy = 0;
      if (L > dz) { const m = Math.min(1, (L - dz) / (1 - dz)); gx = (ax / L) * m; gy = (ay / L) * m; }
      const b = (i: number) => !!gp.buttons[i]?.pressed;
      if (b(14)) gx = -1; if (b(15)) gx = 1; if (b(12)) gy = -1; if (b(13)) gy = 1;
      if (Math.abs(gx) + Math.abs(gy) > 0.01) { x = gx; y = gy; this.lastDevice = 'gamepad'; }
      const pressed = (i: number) => b(i) && !this.padPrev[i];
      if (pressed(0) || pressed(5) || pressed(7)) { this.actionQueued = true; this.lastDevice = 'gamepad'; }
      if (pressed(9)) this.pauseQueued = true;
      if (this.onNav) {
        const ndx = Math.abs(gx) > 0.6 ? Math.sign(gx) : 0, ndy = Math.abs(gy) > 0.6 ? Math.sign(gy) : 0;
        if ((ndx || ndy) && this.navCooldown <= 0) { this.onNav(ndx, ndy, false, false); this.navCooldown = 0.22; }
        if (pressed(0)) this.onNav(0, 0, true, false);
        if (pressed(1)) this.onNav(0, 0, false, true);
      }
      for (let i = 0; i < gp.buttons.length; i++) this.padPrev[i] = b(i);
      break;
    }
    const L = Math.hypot(x, y);
    if (L > 1) { x /= L; y /= L; }
    this.move.x = x; this.move.y = y;
  }

  clear() { this.keys.clear(); this.touchId = null; this.touchActive = false; this.stickEl.style.display = 'none'; this.actionQueued = false; }
}
