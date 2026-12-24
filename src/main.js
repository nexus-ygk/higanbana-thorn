// Browser bootstrap: fixed 60 Hz simulation, render on rAF, audio events, ?debug test hooks.
import { Game, emptyInput, ACTIONS } from './game.js';
import { Renderer } from './render.js';
import { UI } from './ui.js';
import { Input } from './input.js';
import { Audio } from './audio.js';
import { readSave } from './save.js';
import { bossPilot, walkPilot } from './autopilot.js';
import { VIEW_W, VIEW_H, BOSSES, FEATURES } from './data.js';

const params = new URLSearchParams(location.search);
const DEBUG = params.has('debug');
const storage = (() => { try { localStorage.setItem('__t', '1'); localStorage.removeItem('__t'); return localStorage; } catch (e) { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }; } })();

const canvas = document.getElementById('screen');
canvas.width = VIEW_W; canvas.height = VIEW_H;
const game = new Game({ storage, debug: {}, seed: Date.now() & 0xffff });
const input = new Input(window, storage);
const audio = new Audio();
const ui = new UI(game, input, audio, storage);
const renderer = new Renderer(canvas);
game.keyName = (a) => input.keyName(a);
audio.setVolume(ui.vol, ui.mvol);

function fit() {
  const s = Math.max(1, Math.floor(Math.min(window.innerWidth / VIEW_W, window.innerHeight / VIEW_H)));
  canvas.style.width = VIEW_W * s + 'px'; canvas.style.height = VIEW_H * s + 'px';
}
window.addEventListener('resize', fit); fit();
window.addEventListener('keydown', () => audio.init(), { once: false });
window.addEventListener('pointerdown', () => audio.init());

let speed = Math.max(1, +(params.get('speed') || 1));
let pilot = null; // { kind:'boss'|'walk', dir, st }
let acc = 0, last = performance.now(), fps = 60, fpsAcc = 0, fpsN = 0;

function step(inp) {
  if (game.mode === 'play') game.update(inp);
  else { game.frame++; ui.update(inp); }
  for (const ev of game.events) {
    if (ev.startsWith('room:')) continue;
    audio.sfx(ev);
  }
  game.events.length = 0;
}
function pilotInput() {
  if (!pilot || game.mode !== 'play') return null;
  return pilot.kind === 'boss' ? bossPilot(game, pilot.st) : walkPilot(game, pilot.dir, pilot.st);
}
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  fpsAcc += dt; fpsN++; if (fpsAcc > 0.5) { fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0; }
  acc += dt * speed;
  const human = input.poll();
  let n = 0; const maxSteps = 6 * speed;
  while (acc >= 1 / 60 && n < maxSteps) {
    const inp = pilotInput() || (n === 0 ? human : { ...human, pressed: {} });
    step(inp); acc -= 1 / 60; n++;
  }
  if (n >= maxSteps) acc = 0;
  audio.setZone(game.mode === 'title' ? 5 : game.room.zone, !!(game.boss && game.bossArmed));
  draw();
  requestAnimationFrame(frame);
}
function draw() {
  const x = renderer.ctx;
  if (game.mode === 'title' || game.mode === 'intro') { ui.draw(x); return; }
  renderer.draw(game);
  ui.draw(x);
  if (DEBUG) { x.fillStyle = '#0b0708'; x.fillRect(VIEW_W - 46, VIEW_H - 10, 46, 10); x.fillStyle = '#b98a2e'; x.font = '8px monospace'; }
}
requestAnimationFrame(frame);

// ---------------------------------------------------------------- test hooks (only with ?debug)
if (DEBUG) {
  const ROOMS = { warden: '7,2', mother: '0,4', abbess: '4,6', censer: '0,0', saint: '10,1', vowmother: '6,0' };
  window.__ht = {
    game, ui, renderer, input, audio, BOSSES, FEATURES,
    get fps() { return fps; },
    setSpeed(n) { speed = Math.max(1, n); },
    state() {
      const p = game.player, b = game.boss;
      return { mode: game.mode, room: game.room.id, zone: game.room.zone, x: p.x, y: p.y, hp: p.hp, maxHp: p.maxHp, state: p.state, fervour: p.fervour,
        boss: b ? { id: b.id, hp: b.hp, phase: b.phase, state: b.state, armed: game.bossArmed } : null, bosses: { ...game.s.bosses }, enemies: game.enemies.length,
        abilities: { ...game.abilities }, obols: game.s.obols, visited: Object.keys(game.s.visited).length, parries: (game.stats && game.stats.parries) || 0, kills: (game.stats && game.stats.kills) || 0, fps };
    },
    newGame(save) { game.load(save || game.toSave()); game.mode = 'play'; },
    give(o = {}) { Object.assign(game.abilities, o.abilities || {}); if (o.prayers) { game.s.prayers = o.prayers; game.s.prayer = o.prayers[0]; } if (o.obols) game.s.obols += o.obols; if (o.beads) for (const b of o.beads) game.s.beads[b] = true; game.recalc(); },
    debug(o) { Object.assign(game.debug, o); },
    warp(id, x, y) { game.mode = 'play'; game.enterRoom(id, x === undefined ? { shrine: true } : { x, y }); game.camX = Math.max(0, Math.min(game.room.w * 16 - VIEW_W, game.player.cx - 240)); return game.room.id; },
    bossRoom(id) { return ROOMS[id]; },
    pilot(kind, dir) { pilot = kind ? { kind, dir: dir || 1, st: {} } : null; },
    pilotStats() { return pilot ? pilot.st : null; },
    // run n simulation steps synchronously (no rendering): fast-forwards game time in tests
    run(n, withPilot = true) {
      for (let i = 0; i < n; i++) { const inp = (withPilot && pilotInput()) || emptyInput(); step(inp); if (game.mode !== 'play' && withPilot && pilot) break; }
      return this.state();
    },
    press(action, frames = 1) { const inp = emptyInput(); inp[action] = true; inp.pressed[action] = true; inp.pressed.confirm = ['jump', 'attack', 'interact'].includes(action); inp.pressed.back = ['dodge', 'pause'].includes(action); step(inp); for (let i = 1; i < frames; i++) { const h = emptyInput(); h[action] = true; step(h); } },
    hold(actions, frames) { for (let i = 0; i < frames; i++) { const inp = emptyInput(); for (const a of actions) { inp[a] = true; if (i === 0) inp.pressed[a] = true; } step(inp); } return this.state(); },
    draw() { draw(); },
    hasSave() { return !!readSave(storage); },
    ACTIONS,
  };
}
