// Core simulation: rooms, combat resolution, progression, shrines, guilt. Headless (no DOM).
import { TILE, T, ROOM_W, ROOM_H, FLOOR_Y, ZONES, ITEMS, BEADS, PRAYERS, SWORD_TREE, BOSSES, NPCS, STORY, ABILITIES } from './data.js';
import { parseWorld, buildRoom } from './world.js';
import { Player } from './player.js';
import { Enemy, Boss } from './enemies.js';
import { updateMovers, rectTouchesTile, tileAt } from './physics.js';
import { newSave, validate, writeSave } from './save.js';
import { overlap, rng, clamp } from './util.js';

export const ACTIONS = ['left', 'right', 'up', 'down', 'jump', 'attack', 'dodge', 'parry', 'prayer', 'flask', 'map', 'pause', 'interact'];
export function emptyInput() {
  const o = { pressed: {} };
  for (const a of ACTIONS) { o[a] = false; o.pressed[a] = false; }
  return o;
}
const PRICES = { iron: 300, marrow: 400, glass: 350, vial: 600 };

export class Game {
  constructor(opts = {}) {
    this.storage = opts.storage || null;
    this.debug = opts.debug || {};
    this.rooms = parseWorld();
    this.builtCache = new Map();
    this.rand = rng(opts.seed || 1234);
    this.mode = 'title';
    this.events = []; this.particles = []; this.toasts = [];
    this.frame = 0; this.hitstopT = 0; this.shakeT = 0; this.shakeA = 0;
    this.dialog = null; this.ending = null;
    this.load(newSave());
  }

  // ------------------------------------------------------------ save state
  load(save) {
    const s = validate(save);
    this.s = s;
    this.abilities = s.abilities; this.relics = s.relics; this.sword = s.sword;
    this.shrine = s.shrine; this.guilt = s.guilt; this.killed = {};
    this.player = new Player(0, 0);
    this.recalc();
    this.player.hp = Math.min(s.hp, this.player.maxHp);
    this.enterRoom(s.room, { shrine: true });
  }
  get flasks() { return this.s.flasks; }
  set flasks(v) { this.s.flasks = v; }
  toSave() {
    const s = this.s;
    s.hp = Math.max(1, Math.round(this.player.hp)); s.maxHp = this.player.maxHp; s.room = this.room.id; s.shrine = this.shrine; s.guilt = this.guilt;
    return JSON.parse(JSON.stringify(s));
  }
  save() { if (this.storage) writeSave(this.storage, this.toSave()); }
  equippedHas(id) { return this.s.equipped.includes(id); }
  recalc() {
    const s = this.s;
    this.player.maxHp = 100 + 20 * s.hearts + (this.equippedHas('marrow') ? 25 : 0);
    this.player.hp = Math.min(this.player.hp, this.player.maxHp);
    this.maxFervour = this.guilt ? 70 : 100;
    this.player.fervour = Math.min(this.player.fervour, this.maxFervour);
  }
  swordMult() {
    const w = this.sword; let m = 1 + (w.edge1 ? 0.2 : 0) + (w.edge2 ? 0.2 : 0) + (w.edge3 ? 0.25 : 0);
    if (this.equippedHas('embers')) m += 0.15;
    if (this.relics.knuckle && this.player.hp >= this.player.maxHp) m += 0.3;
    return m;
  }

  // ------------------------------------------------------------ rooms
  getBuilt(id) {
    if (!this.builtCache.has(id)) this.builtCache.set(id, buildRoom(this.rooms.get(id)));
    return this.builtCache.get(id);
  }
  enterRoom(id, entry = {}) {
    const def = this.rooms.get(id); const b = this.getBuilt(id);
    const room = { id, def, built: b, zone: def.zone, w: b.w, h: b.h, tiles: b.tiles.slice(), movers: b.movers.map((m) => ({ ...m })) };
    const broken = this.s.broken[id] || {};
    for (const k in broken) { const i = +k; room.tiles[i] = b.breakTo.get(i) ?? T.EMPTY; }
    if (this.abilities.seals) for (let i = 0; i < room.tiles.length; i++) if (room.tiles[i] === T.SEAL) room.tiles[i] = b.breakTo.get(i) ?? T.EMPTY;
    this.room = room; this.s.visited[id] = true;
    updateMovers(room, this.frame); for (const m of room.movers) { m.dx = 0; m.dy = 0; }
    const killed = this.killed[id] || new Set();
    const r = rng((this.frame + 7) * 31 + id.length);
    this.enemies = b.enemies.map((e, i) => (killed.has(i) ? null : Object.assign(new Enemy(e.type, e.x, e.y, r), { spawnIdx: i }))).filter(Boolean);
    this.items = b.items.filter((it) => !this.s.items[it.id]).map((it) => ({ ...it }));
    this.projs = []; this.hazards = [];
    this.boss = b.boss && !this.s.bosses[b.boss.id] ? new Boss(b.boss.id, b.boss.x, b.boss.y, r) : null;
    this.bossArmed = false;
    const p = this.player;
    if (entry.shrine) {
      const sh = b.shrine || { x: 20 * TILE, y: FLOOR_Y * TILE };
      p.x = sh.x - p.w / 2 + 18; p.y = sh.y - p.h; p.vx = 0; p.vy = 0; p.set('idle');
    } else if (entry.side === 'L') { p.x = 2; }
    else if (entry.side === 'R') { p.x = room.w * TILE - p.w - 2; }
    else if (entry.side === 'U') { p.y = 2; }
    else if (entry.side === 'D') {
      p.y = room.h * TILE - p.h - 2;
      if (p.state !== 'ladder' && p.state !== 'wall') { p.vy = Math.min(p.vy, -5.2); }
    }
    if (entry.x !== undefined) { p.x = entry.x; p.y = entry.y; }
    p.mover = null;
    this.lastSafe = { x: p.x, y: p.y };
    this.camX = clamp(p.cx - 240, 0, room.w * TILE - 480); this.camY = clamp(p.y - 150, 0, room.h * TILE - 270);
    this.events.push('room:' + id);
  }
  zone() { return ZONES[this.room.zone]; }

  // ------------------------------------------------------------ helpers for entities
  sfx(name) { this.events.push(name); }
  shake(a) { this.shakeA = Math.max(this.shakeA, a); this.shakeT = 12; }
  hitstop(n) { this.hitstopT = Math.max(this.hitstopT, n); }
  toast(text, t = 180) { this.toasts.push({ text, t }); if (this.toasts.length > 3) this.toasts.shift(); }
  fx(kind, x, y, n = 4) {
    if (this.debug.nofx) return;
    const R = this.rand;
    for (let i = 0; i < n && this.particles.length < 500; i++) {
      const p = { kind, x, y, vx: 0, vy: 0, life: 30, max: 30, grav: 0, c: 'r' };
      if (kind === 'blood') { p.vx = (R() - 0.5) * 4; p.vy = -R() * 3.5; p.grav = 0.22; p.c = R() < 0.5 ? 'c' : 'b'; p.life = p.max = 30 + R() * 20; }
      else if (kind === 'spark') { p.vx = (R() - 0.5) * 5; p.vy = (R() - 0.5) * 5; p.c = R() < 0.5 ? 'gb' : 'w'; p.life = p.max = 12 + R() * 8; }
      else if (kind === 'ember') { p.vx = (R() - 0.5) * 1.2; p.vy = -0.5 - R() * 1.2; p.c = R() < 0.5 ? 'e' : 'gb'; p.life = p.max = 40 + R() * 30; }
      else if (kind === 'dust') { p.vx = (R() - 0.5) * 2; p.vy = -R() * 0.8; p.c = 'ob'; p.life = p.max = 18 + R() * 10; }
      else if (kind === 'smoke') { p.vx = (R() - 0.5) * 1.5; p.vy = -R(); p.c = 's2'; p.life = p.max = 30 + R() * 20; }
      else if (kind === 'splash') { p.vx = (R() - 0.5) * 3; p.vy = -1 - R() * 3; p.grav = 0.2; p.c = 't2'; p.life = p.max = 30; }
      else if (kind === 'petal') { p.vx = (R() - 0.5) * 1.5; p.vy = R() * 0.6; p.c = R() < 0.5 ? 'r' : 'c'; p.life = p.max = 80; }
      else if (kind === 'bone') { p.vx = (R() - 0.5) * 3; p.vy = -R() * 3; p.grav = 0.2; p.c = 'ob'; p.life = p.max = 40; }
      this.particles.push(p);
    }
  }
  spawnProj(p) { p.owner = p.owner || 'enemy'; p.t = 0; this.projs.push(p); }
  spawnHazard(h) { h.owner = h.owner || 'enemy'; h.t = 0; this.hazards.push(h); }
  clearHazards() { this.hazards = this.hazards.filter((h) => h.owner === 'player'); this.projs = this.projs.filter((p) => p.owner === 'player'); }
  spawnEnemy(type, x, y, owner) { const e = new Enemy(type, x, y, this.rand); e.owner = owner; e.state = 'idle'; this.enemies.push(e); return e; }

  // ------------------------------------------------------------ player-facing actions
  drinkFlask() {
    if (this.s.flasks <= 0) return;
    this.s.flasks--; this.player.hp = Math.min(this.player.maxHp, this.player.hp + Math.round(this.player.maxHp * 0.4));
    this.fx('blood', this.player.cx, this.player.y + 6, 6); this.sfx('flask');
  }
  prayerCost(id) { return Math.round(PRAYERS[id].cost * (this.equippedHas('glass') ? 0.75 : 1)); }
  castPrayer(checkOnly) {
    const id = this.s.prayer; if (!id) return false;
    const cost = this.prayerCost(id);
    if (this.player.fervour < cost) { if (checkOnly) this.sfx('deny'); return false; }
    if (checkOnly) return true;
    const p = this.player; p.fervour -= cost; this.sfx('prayer:' + id);
    if (id === 'lance') this.spawnProj({ owner: 'player', x: p.cx + p.face * 8, y: p.y + 10, w: 22, h: 5, vx: p.face * 6.5, vy: 0, dmg: 40, type: 'lance', life: 90, pierce: true, hit: new Set() });
    else if (id === 'veil') { p.veil = 480; this.fx('smoke', p.cx, p.y + 14, 14); }
    else if (id === 'bell') { this.spawnHazard({ owner: 'player', x: p.cx - 96, y: p.y - 70, w: 192, h: 110, warn: 0, active: 6, dmg: 45, kind: 'bell', hit: new Set() }); this.shake(8); this.fx('spark', p.cx, p.y, 20); }
    else if (id === 'rain') {
      for (let i = 0; i < 12; i++) this.spawnHazard({ owner: 'player', x: p.cx - 110 + i * 19 + (this.rand() - 0.5) * 8, y: this.camY, w: 12, h: FLOOR_Y * TILE - this.camY, warn: 6 + i * 4, active: 8, dmg: 24, kind: 'redrain', hit: new Set() });
    }
    return true;
  }
  interact() {
    const p = this.player, b = this.room.built;
    if (b.shrine && Math.abs(p.cx - b.shrine.x) < 26 && p.onGround) { this.rest(); this.mode = 'shrine'; this.menuIdx = 0; return 'shrine'; }
    if (b.npc && Math.abs(p.cx - b.npc.x) < 28) { this.talk(b.npc.id); return 'npc'; }
    return null;
  }
  nearInteractable() {
    const p = this.player, b = this.room.built;
    if (b.shrine && Math.abs(p.cx - b.shrine.x) < 26) return 'Rest at shrine';
    if (b.npc && Math.abs(p.cx - b.npc.x) < 28) return 'Talk to ' + NPCS[b.npc.id].name;
    return null;
  }
  rest() {
    const p = this.player, s = this.s;
    p.hp = p.maxHp; s.flasks = s.maxFlasks; this.killed = {}; s.shrines[this.room.id] = true; this.shrine = this.room.id;
    const keep = { x: p.x, y: p.y };
    this.enterRoom(this.room.id, { x: keep.x, y: keep.y });
    this.sfx('shrine'); this.fx('ember', p.cx, p.y + 10, 16);
    this.save();
  }
  travelTo(id) {
    if (!this.s.shrines[id]) return false;
    this.shrine = id; this.enterRoom(id, { shrine: true }); this.mode = 'play'; this.sfx('travel'); this.save(); return true;
  }
  talk(id) {
    const n = NPCS[id]; const s = this.s;
    s.npc[id] = (s.npc[id] || 0) + 1;
    let lines = n.lines.slice();
    if (id === 'calloway' && s.bones > s.bonesGiven) {
      const give = s.bones - s.bonesGiven; const before = s.bonesGiven; s.bonesGiven = s.bones;
      lines = ['You brought ' + give + ' more. I will put them with the others.'];
      if (before < 4 && s.bonesGiven >= 4) { this.relics.sandal = true; lines.push('Take these sandals. The pilgrim who wore them will not need them.'); this.toast('Relic: Pilgrim\'s Sandal'); }
      if (before < 8 && s.bonesGiven >= 8) { s.hearts++; s.obols += 500; this.recalc(); lines.push('That is all eight. Here. Something of mine, and coin.'); this.toast('Lily Heart  +500 obols'); }
    }
    this.dialog = { name: n.name, lines, i: 0, npc: id };
    this.mode = n.shop ? 'shop' : n.smith ? 'smith' : 'dialog';
    this.menuIdx = 0;
    this.sfx('talk');
  }
  shopList() {
    return [
      ...['iron', 'marrow', 'glass'].map((id) => ({ id, name: BEADS[id].name, desc: BEADS[id].desc, price: PRICES[id], owned: !!this.s.beads[id] })),
      { id: 'vial', name: 'Empty Vial', desc: 'One more flask.', price: PRICES.vial, owned: !!this.s.npc.boughtVial },
    ];
  }
  buy(id) {
    const s = this.s; const it = this.shopList().find((x) => x.id === id);
    if (!it || it.owned || s.obols < it.price) { this.sfx('deny'); return false; }
    s.obols -= it.price;
    if (id === 'vial') { s.npc.boughtVial = true; s.maxFlasks++; s.flasks++; } else s.beads[id] = true;
    this.sfx('buy'); this.save(); return true;
  }
  upgradeSword(id) {
    const s = this.s, u = SWORD_TREE[id];
    if (!u || this.sword[id] || (u.req && !this.sword[u.req]) || s.obols < u.cost) { this.sfx('deny'); return false; }
    s.obols -= u.cost; this.sword[id] = true; this.sfx('forge'); this.save(); return true;
  }
  toggleBead(id) {
    const s = this.s; if (!s.beads[id]) return false;
    const i = s.equipped.indexOf(id);
    if (i >= 0) s.equipped.splice(i, 1); else if (s.equipped.length < 3) s.equipped.push(id); else { this.sfx('deny'); return false; }
    this.recalc(); this.sfx('equip'); return true;
  }
  selectPrayer(id) { if (this.s.prayers.includes(id)) { this.s.prayer = id; this.sfx('equip'); return true; } return false; }
  pickup(it) {
    const d = ITEMS[it.id], s = this.s; s.items[it.id] = true;
    if (d.kind === 'vial') { s.maxFlasks++; s.flasks++; }
    else if (d.kind === 'heart') { s.hearts++; this.recalc(); this.player.hp = this.player.maxHp; }
    else if (d.kind === 'relic') this.relics[d.id] = true;
    else if (d.kind === 'bead') s.beads[d.id] = true;
    else if (d.kind === 'prayer') { s.prayers.push(d.id); if (!s.prayer) s.prayer = d.id; }
    else if (d.kind === 'bone') s.bones++;
    this.toast(d.name + (d.desc ? ' - ' + d.desc : d.kind === 'bead' ? ' - ' + BEADS[d.id].desc : d.kind === 'prayer' ? ' - ' + PRAYERS[d.id].desc : ''), 240);
    this.sfx('pickup'); this.fx('spark', it.x, it.y - 6, 12);
  }

  // ------------------------------------------------------------ death, guilt, bosses
  onPlayerDeath() {
    this.s.deaths++;
    this.guilt = { room: this.room.id, x: this.player.cx, y: this.player.y + this.player.h - 16 };
    this.deadT = 0; this.sfx('death'); this.fx('blood', this.player.cx, this.player.y + 12, 24);
  }
  respawn() {
    const p = this.player; const s = this.s;
    this.recalc(); p.hp = p.maxHp; p.fervour = 0; p.invuln = 60; s.flasks = s.maxFlasks; this.killed = {};
    p.set('idle'); this.enterRoom(this.shrine, { shrine: true }); this.save();
  }
  onBossDefeated(boss) {
    const d = boss.d, s = this.s;
    s.bosses[boss.id] = true; s.obols += d.obols;
    this.openDoors();
    if (d.reward === 'djump' || d.reward === 'climb' || d.reward === 'dash') { this.abilities[d.reward] = true; this.toast(ABILITIES[d.reward].name + ' - ' + ABILITIES[d.reward].desc, 300); }
    const normal = Object.keys(BOSSES).filter((k) => !BOSSES[k].final);
    if (normal.every((k) => s.bosses[k])) { this.abilities.seals = true; this.toast('All five seals are broken. The throne is open.', 300); }
    if (STORY.bossDown[boss.id]) this.toast(STORY.bossDown[boss.id], 300);
    this.sfx('victory');
    this.boss = null; this.bossArmed = false;
    if (d.final) { s.ended = true; this.mode = 'ending'; this.ending = { t: 0 }; }
    this.save();
  }
  closeDoors() { for (const [x, y] of this.room.built.doors) { const i = y * this.room.w + x; if (this.room.tiles[i] === T.EMPTY || this.room.tiles[i] === T.LADDER) this.room.tiles[i] = T.SHUT; } }
  openDoors() { const b = this.room.built; for (const [x, y] of b.doors) { const i = y * this.room.w + x; if (this.room.tiles[i] === T.SHUT) this.room.tiles[i] = b.tiles[i] === T.LADDER ? T.LADDER : T.EMPTY; } }

  // ------------------------------------------------------------ main tick
  update(inp) {
    this.frame++;
    if (this.mode !== 'play') return;
    this.s.playTime++;
    for (const t of this.toasts) t.t--; this.toasts = this.toasts.filter((t) => t.t > 0);
    if (this.shakeT > 0) { this.shakeT--; if (!this.shakeT) this.shakeA = 0; }
    if (this.hitstopT > 0) {
      // keep button presses made during hitstop so a riposte/combo input is never eaten
      this.pendingPress = this.pendingPress || {};
      for (const k in inp.pressed) if (inp.pressed[k]) this.pendingPress[k] = true;
      this.hitstopT--; this.updateParticles(); return;
    }
    if (this.pendingPress) { inp = { ...inp, pressed: { ...inp.pressed } }; for (const k in this.pendingPress) inp.pressed[k] = true; this.pendingPress = null; }
    const p = this.player, room = this.room;
    if (inp.pressed.pause) { this.mode = 'pause'; this.menuIdx = 0; this.sfx('menu'); return; }
    if (inp.pressed.map) { this.mode = 'map'; this.sfx('menu'); return; }
    if ((inp.pressed.interact || inp.pressed.up) && p.canAct() && p.onGround && this.interact()) return;

    updateMovers(room, this.frame);
    p.update(this, inp);
    if (p.state === 'dead') { this.deadT = (this.deadT || 0) + 1; if (this.deadT > 110) this.respawn(); this.updateParticles(); return; }
    if (this.relics.choirbone && this.frame % 90 === 0) p.fervour = Math.min(this.maxFervour, p.fervour + 2);

    // boss arming
    if (this.boss && !this.bossArmed && p.cx > 150 && p.cx < room.w * TILE - 150) { this.bossArmed = true; this.closeDoors(); this.boss.set('intro'); this.sfx('bossStart'); }
    if (this.boss && this.bossArmed) this.boss.update(this);
    for (const e of this.enemies) e.update(this);
    this.updateProjs(); this.updateHazards();
    this.resolveCombat();
    // remove dead enemies
    this.enemies = this.enemies.filter((e) => {
      if (e.dead && e.deathT > 40) return false;
      return true;
    });
    // pickups
    for (const it of this.items) if (!it.taken && Math.abs(p.cx - it.x) < 14 && Math.abs(p.bottom - it.y) < 26) { it.taken = true; this.pickup(it); }
    this.items = this.items.filter((it) => !it.taken);
    // guilt fragment
    if (this.guilt && this.guilt.room === room.id && Math.abs(p.cx - this.guilt.x) < 16 && Math.abs(p.y + p.h / 2 - this.guilt.y) < 30) {
      this.guilt = null; this.recalc(); p.fervour = this.maxFervour; this.toast('Guilt absolved. Your fervour returns.'); this.sfx('absolve'); this.fx('spark', p.cx, p.y, 16);
    }
    // hazards in tiles
    const hb = p.hurtbox();
    if (rectTouchesTile(room, hb.x + 1, hb.y + 2, hb.w - 2, hb.h - 1, T.SPIKE)) this.spikeDeath();
    else if (!(p.state === 'dodge' && this.abilities.dash) && rectTouchesTile(room, p.x - 1, p.y + 2, p.w + 2, p.h - 4, T.THORN)) {
      const before = p.hp;
      if (p.hurt(this, 15, rectTouchesTile(room, p.x + p.w, p.y + 2, 2, p.h - 4, T.THORN) ? p.x + p.w + 4 : p.x - 4) && before > 0) this.fx('petal', p.cx, p.y + 10, 6);
    }
    if (p.onGround && p.state !== 'dead' && !p.mover && !this.room.built.pits.some(([a, b]) => p.cx > (a - 2) * TILE && p.cx < (b + 3) * TILE)) this.lastSafe = { x: p.x, y: p.y };
    this.checkTransition();
    this.updateCamera();
    this.updateParticles();
  }

  spikeDeath() {
    const p = this.player;
    if (this.debug.god) { p.x = this.lastSafe.x; p.y = this.lastSafe.y; p.vx = p.vy = 0; p.hp = Math.max(1, p.hp - 20); p.invuln = 60; p.set('idle'); this.sfx('hurt'); return; }
    this.fx('blood', p.cx, p.bottom - 4, 20); this.sfx('spike'); p.hp = 0; p.set('dead'); this.onPlayerDeath();
  }

  checkTransition() {
    const p = this.player, room = this.room, ex = room.def.exits;
    const W = room.w * TILE, H = room.h * TILE;
    if (p.cx < 0 && ex.L) return this.enterRoom(ex.L.to, { side: 'R' });
    if (p.cx > W && ex.R) return this.enterRoom(ex.R.to, { side: 'L' });
    if (p.y + p.h / 2 < 0 && ex.U) return this.enterRoom(ex.U.to, { side: 'D' });
    if (p.y + p.h / 2 > H && ex.D) return this.enterRoom(ex.D.to, { side: 'U' });
    if (p.y > H + 20) this.spikeDeath();
  }

  resolveCombat() {
    const p = this.player, room = this.room;
    const box = p.attackBox();
    const targets = this.boss && this.bossArmed ? [...this.enemies, this.boss] : this.enemies;
    if (box) {
      for (const e of targets) {
        if (!e.isHittable() || e.lastHit === box.id || !overlap(box, e.body())) continue;
        e.lastHit = box.id;
        this.damageEnemy(e, box.dmg, box.kind, box.kb, box.hs);
      }
      // breakable walls
      const x0 = Math.floor(box.x / TILE), x1 = Math.floor((box.x + box.w) / TILE), y0 = Math.floor(box.y / TILE), y1 = Math.floor((box.y + box.h) / TILE);
      for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) if (tileAt(room, tx, ty) === T.BREAK) this.breakTile(tx, ty);
    }
    // player projectiles/hazards
    for (const pr of this.projs) if (pr.owner === 'player') for (const e of targets) {
      if (!e.isHittable() || pr.hit.has(e) || !overlap(pr, e.body())) continue;
      pr.hit.add(e); this.damageEnemy(e, pr.dmg, 'prayer', 3, 4); if (!pr.pierce) pr.life = 0;
    }
    for (const h of this.hazards) if (h.owner === 'player' && h.t >= h.warn && h.t < h.warn + h.active) for (const e of targets) {
      if (!e.isHittable() || h.hit.has(e) || !overlap(h, e.body())) continue;
      h.hit.add(e); this.damageEnemy(e, h.dmg, 'prayer', 4, 4);
    }
    // enemy attacks on player
    if (p.state === 'dead') return;
    const hb = p.hurtbox();
    const hostile = [];
    for (const e of targets) for (const a of e.attacks()) hostile.push(a);
    for (const a of hostile) {
      if (!overlap(a, hb)) continue;
      if (a.parry && !a.contact && p.parryActive(this)) { this.parrySuccess(a.src); continue; }
      if (p.state === 'parryOk') continue;
      this.hurtPlayer(a.dmg, a.src.cx);
    }
    for (const pr of this.projs) {
      if (pr.owner !== 'enemy' || pr.life <= 0 || !overlap(pr, hb)) continue;
      if (pr.parry && p.parryActive(this)) { pr.life = 0; this.parrySuccess(null); continue; }
      if (this.hurtPlayer(pr.dmg, pr.x - pr.vx * 4)) pr.life = pr.type === 'wave' || pr.type === 'shock' ? pr.life : 0;
    }
    for (const h of this.hazards) {
      if (h.owner !== 'enemy' || h.t < h.warn || h.t >= h.warn + h.active || !overlap(h, hb)) continue;
      this.hurtPlayer(h.dmg, h.x + h.w / 2);
    }
  }
  hurtPlayer(dmg, fromX) {
    const p = this.player;
    let d = dmg;
    if (this.equippedHas('iron')) d *= 0.8;
    if (p.veil > 0) d *= 0.5;
    if (this.debug.halfDamage) d *= 0.5;
    return p.hurt(this, Math.max(1, Math.round(d)), fromX);
  }
  parrySuccess(src) {
    const p = this.player;
    p.set('parryOk'); p.invuln = Math.max(p.invuln, 20);
    this.hitstop(10); this.shake(3); this.sfx('parry');
    this.fx('spark', p.cx + p.face * 10, p.y + 10, 14);
    p.fervour = Math.min(this.maxFervour, p.fervour + 10);
    this.stats = this.stats || {}; this.stats.parries = (this.stats.parries || 0) + 1;
    if (src) { src.onParried(this); p.riposteTarget = src; }
  }
  damageEnemy(e, base, kind, kb, hs) {
    const p = this.player;
    let dmg = base * this.swordMult();
    if (kind === 'heavy' && this.sword.charged) dmg *= 1.5;
    if (kind === 'riposte') dmg = 12 * (this.sword.riposte ? 4 : 3) * this.swordMult();
    if (kind === 'prayer') dmg = base;
    if (e.isBoss && e.stagger > 0 && kind !== 'riposte') dmg *= 1.3;
    if (this.debug.oneShot) dmg = 9999;
    const res = e.takeHit(this, Math.round(dmg), kind, p.cx, kb);
    if (res === 'blocked') { p.vx = -p.face * 2; this.hitstop(3); return; }
    if (res === 'immune') return;
    this.hitstop(hs); this.shake(kind === 'riposte' ? 8 : kind === 'heavy' ? 5 : 2);
    this.fx('blood', e.cx, e.y + e.h * 0.35, kind === 'riposte' ? 18 : 7); this.fx('spark', e.cx, e.y + e.h * 0.35, 3);
    this.sfx(kind === 'heavy' || kind === 'riposte' ? 'hitHeavy' : 'hit');
    if (kind !== 'prayer') p.fervour = Math.min(this.maxFervour, p.fervour + (this.equippedHas('ash') ? 8 : 4));
    if (this.sword.bloodlet) p.hp = Math.min(p.maxHp, p.hp + 1);
    if (res === 'dead' && !e.isBoss) {
      this.s.obols += e.d.obols; this.sfx('kill');
      if (this.equippedHas('thirst')) p.hp = Math.min(p.maxHp, p.hp + 6);
      if (e.spawnIdx !== undefined) { (this.killed[this.room.id] = this.killed[this.room.id] || new Set()).add(e.spawnIdx); }
      if (e.owner) e.owner.minions = Math.max(0, e.owner.minions - 1);
      this.stats = this.stats || {}; this.stats.kills = (this.stats.kills || 0) + 1;
    }
  }
  breakTile(tx, ty) {
    const room = this.room, i = ty * room.w + tx;
    room.tiles[i] = room.built.breakTo.get(i) ?? T.EMPTY;
    (this.s.broken[room.id] = this.s.broken[room.id] || {})[i] = 1;
    this.fx('bone', tx * TILE + 8, ty * TILE + 8, 5); this.sfx('break'); this.shake(2);
    // break the whole connected breakable wall
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (tileAt(room, tx + dx, ty + dy) === T.BREAK) this.breakTile(tx + dx, ty + dy);
  }

  updateProjs() {
    const p = this.player, room = this.room;
    for (const pr of this.projs) {
      pr.t++; pr.life--;
      if (pr.homing && pr.owner === 'enemy') {
        const dx = p.cx - (pr.x + pr.w / 2), dy = p.y + p.h / 2 - (pr.y + pr.h / 2), L = Math.hypot(dx, dy) || 1;
        const sp = Math.hypot(pr.vx, pr.vy) || 1.4;
        pr.vx += (dx / L) * pr.homing; pr.vy += (dy / L) * pr.homing;
        const s2 = Math.hypot(pr.vx, pr.vy); pr.vx = (pr.vx / s2) * sp; pr.vy = (pr.vy / s2) * sp;
      }
      if (pr.grav) pr.vy += pr.grav;
      pr.x += pr.vx; pr.y += pr.vy;
      const tx = Math.floor((pr.x + pr.w / 2) / TILE), ty = Math.floor((pr.y + pr.h / 2) / TILE);
      const v = tileAt(room, tx, ty);
      if ((v === T.SOLID || v === T.BREAK || v === T.SHUT || v === T.CLIMB) && pr.type !== 'orb') pr.life = 0;
      if (pr.type === 'tear' || pr.type === 'petal') { if (this.frame % 3 === 0 && !this.debug.nofx) this.particles.push({ kind: 'trail', x: pr.x + 3, y: pr.y + 3, vx: 0, vy: 0, life: 10, max: 10, grav: 0, c: pr.type === 'tear' ? 'ob' : 'c' }); }
      if (pr.x < -40 || pr.x > room.w * TILE + 40 || pr.y > room.h * TILE + 40 || pr.y < -60) pr.life = 0;
    }
    this.projs = this.projs.filter((pr) => pr.life > 0);
  }
  updateHazards() {
    for (const h of this.hazards) {
      h.t++;
      if (h.t === h.warn && h.owner === 'enemy') { this.sfx(h.kind === 'beam' ? 'beam' : 'spikeUp'); if (h.kind !== 'rain') this.shake(2); }
      if (h.kind === 'redrain' && h.t === h.warn) this.fx('petal', h.x + 6, this.player.y, 4);
    }
    this.hazards = this.hazards.filter((h) => h.t < h.warn + h.active);
  }
  updateParticles() {
    for (const q of this.particles) { q.x += q.vx; q.y += q.vy; q.vy += q.grav; q.life--; if (q.kind === 'ember') q.vx += Math.sin((q.life + q.x) / 9) * 0.03; }
    this.particles = this.particles.filter((q) => q.life > 0);
    // ambient
    if (!this.debug.nofx && this.frame % 7 === 0) {
      const z = this.room.zone, x = this.camX + this.rand() * 480;
      if (z === 1 || z === 5) this.particles.push({ kind: 'petal', x, y: this.camY - 4, vx: (this.rand() - 0.3) * 0.6, vy: 0.4 + this.rand() * 0.4, life: 400, max: 400, grav: 0, c: this.rand() < 0.5 ? 'r' : 'c' });
      else if (z === 3) this.particles.push({ kind: 'ember', x, y: this.camY + 280, vx: 0, vy: -0.6 - this.rand() * 0.6, life: 400, max: 400, grav: 0, c: this.rand() < 0.5 ? 'e' : 'gb' });
      else if (this.frame % 21 === 0) this.particles.push({ kind: 'dust', x, y: this.camY + this.rand() * 270, vx: 0.1, vy: 0.05, life: 300, max: 300, grav: 0, c: 'od' });
    }
  }
  updateCamera() {
    const p = this.player, room = this.room;
    const tx = clamp(p.cx - 240 + p.face * 30, 0, room.w * TILE - 480);
    const ty = clamp(p.y - 140, 0, room.h * TILE - 270);
    this.camX += (tx - this.camX) * 0.12; this.camY += (ty - this.camY) * 0.15;
  }
}
