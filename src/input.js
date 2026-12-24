// Keyboard + gamepad input with remappable keys (stored in localStorage).
import { ACTIONS, emptyInput } from './game.js';
import { SETTINGS_KEY } from './save.js';

export const DEFAULT_KEYS = {
  left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'], up: ['ArrowUp', 'KeyW'], down: ['ArrowDown', 'KeyS'],
  jump: ['Space', 'KeyZ'], attack: ['KeyJ', 'KeyX'], dodge: ['KeyK', 'KeyC'], parry: ['KeyL', 'KeyV'],
  prayer: ['KeyI', 'KeyQ'], flask: ['KeyF', 'KeyR'], interact: ['KeyE', 'Enter'], map: ['KeyM', 'Tab'], pause: ['Escape', 'KeyP'],
};
// standard gamepad mapping
const PAD = { jump: [0], dodge: [1], attack: [2], flask: [3], prayer: [4], parry: [5, 7], map: [8], pause: [9], up: [12], down: [13], left: [14], right: [15], interact: [] };

export class Input {
  constructor(target, storage) {
    this.storage = storage; this.down = new Set(); this.prev = {}; this.capture = null; this.anyPressed = false;
    this.keys = JSON.parse(JSON.stringify(DEFAULT_KEYS));
    try { const s = JSON.parse(storage.getItem(SETTINGS_KEY) || '{}'); if (s.keys) for (const a of ACTIONS) if (Array.isArray(s.keys[a])) this.keys[a] = s.keys[a]; this.settings = s; } catch (e) { this.settings = {}; }
    this.settings = this.settings || {};
    this.virtual = new Set(); // for test hooks
    target.addEventListener('keydown', (e) => {
      if (this.capture) { e.preventDefault(); const cb = this.capture; this.capture = null; cb(e.code); return; }
      this.down.add(e.code); this.anyPressed = true;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
    });
    target.addEventListener('keyup', (e) => this.down.delete(e.code));
    target.addEventListener('blur', () => this.down.clear());
  }
  saveSettings() { this.settings.keys = this.keys; try { this.storage.setItem(SETTINGS_KEY, JSON.stringify(this.settings)); } catch (e) { /* ignore */ } }
  remap(action, code) {
    // a key belongs to one action: drop it elsewhere
    for (const a of ACTIONS) this.keys[a] = this.keys[a].filter((k) => k !== code);
    this.keys[action] = [code, ...this.keys[action].filter((k) => k !== code)].slice(0, 2);
    this.saveSettings();
  }
  resetKeys() { this.keys = JSON.parse(JSON.stringify(DEFAULT_KEYS)); this.saveSettings(); }
  keyName(action) { const k = this.keys[action][0] || '-'; return k.replace(/^Key/, '').replace(/^Digit/, '').replace('Arrow', '').replace('Escape', 'Esc'); }
  poll() {
    const cur = {};
    for (const a of ACTIONS) cur[a] = this.keys[a].some((k) => this.down.has(k)) || this.virtual.has(a);
    const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
    for (const gp of pads || []) {
      if (!gp) continue;
      for (const a in PAD) for (const bi of PAD[a]) if (gp.buttons[bi] && gp.buttons[bi].pressed) { cur[a] = true; this.anyPressed = true; }
      const ax = gp.axes[0] || 0, ay = gp.axes[1] || 0;
      if (ax < -0.45) cur.left = true; if (ax > 0.45) cur.right = true; if (ay < -0.6) cur.up = true; if (ay > 0.6) cur.down = true;
    }
    const inp = emptyInput();
    for (const a of ACTIONS) { inp[a] = cur[a]; inp.pressed[a] = cur[a] && !this.prev[a]; }
    inp.pressed.confirm = inp.pressed.jump || inp.pressed.attack || inp.pressed.interact;
    inp.pressed.back = inp.pressed.dodge || inp.pressed.pause;
    this.prev = cur;
    return inp;
  }
}
