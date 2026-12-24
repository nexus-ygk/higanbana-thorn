// Node test suite: physics/collision, combat, save/load, map connectivity, boss state machines.
// Run: node tests/run.js
import { Game, emptyInput } from '../src/game.js';
import { Player } from '../src/player.js';
import { Enemy, Boss } from '../src/enemies.js';
import { moveBody, updateMovers } from '../src/physics.js';
import { parseWorld, buildRoom, roomReach, progression, reachableRooms, startRoomId, canTraverse } from '../src/world.js';
import { newSave, validate, serialize, deserialize, writeSave, readSave, memoryStorage } from '../src/save.js';
import { bossPilot } from '../src/autopilot.js';
import { ZONES, ENEMIES, BOSSES, BOSS_ATTACKS, T, TILE, FLOOR_Y, GATE_NEEDS } from '../src/data.js';

let pass = 0, fail = 0; const failures = [];
function test(name, fn) {
  try { fn(); pass++; console.log('  ok  ' + name); }
  catch (e) { fail++; failures.push(name); console.log('  FAIL ' + name + '\n       ' + (e && e.stack ? e.stack.split('\n').slice(0, 3).join('\n       ') : e)); }
}
function assert(c, msg) { if (!c) throw new Error(msg || 'assertion failed'); }
function eq(a, b, msg) { if (a !== b) throw new Error((msg || 'expected equal') + ': ' + JSON.stringify(a) + ' !== ' + JSON.stringify(b)); }
const input = (o = {}, pressed = {}) => { const i = emptyInput(); Object.assign(i, o); Object.assign(i.pressed, pressed); return i; };
function flatRoom(w = 20, h = 12) {
  const tiles = new Uint8Array(w * h);
  for (let x = 0; x < w; x++) tiles[(h - 2) * w + x] = tiles[(h - 1) * w + x] = T.SOLID;
  for (let y = 0; y < h; y++) tiles[y * w] = tiles[y * w + w - 1] = T.SOLID;
  return { w, h, tiles, movers: [] };
}
function freshGame(debug = { nofx: true }) { const g = new Game({ debug, storage: memoryStorage() }); g.mode = 'play'; return g; }
function arena(g, roomId) { g.enterRoom(roomId, { x: 200, y: FLOOR_Y * TILE - 28 }); g.enemies = []; g.projs = []; g.hazards = []; return g; }

console.log('physics / collision');
test('body falls and lands on the floor', () => {
  const r = flatRoom(); const b = { x: 40, y: 20, w: 12, h: 28, vx: 0, vy: 0 };
  for (let i = 0; i < 120; i++) { b.vy = Math.min(b.vy + 0.38, 8); moveBody(b, r); }
  eq(b.y + b.h, (r.h - 2) * TILE, 'feet on floor'); assert(b.onGround, 'grounded');
});
test('walls stop horizontal motion', () => {
  const r = flatRoom(); const b = { x: 40, y: (r.h - 2) * TILE - 28, w: 12, h: 28, vx: -5, vy: 0 };
  for (let i = 0; i < 40; i++) { b.vx = -5; moveBody(b, r); }
  eq(b.x, TILE, 'pressed against left wall'); eq(b.hitWall, -1);
});
test('one-way platform: land from above, pass from below, drop through', () => {
  const r = flatRoom(); for (let x = 3; x < 8; x++) r.tiles[7 * r.w + x] = T.PLAT;
  const b = { x: 60, y: 20, w: 12, h: 28, vx: 0, vy: 0 };
  for (let i = 0; i < 80; i++) { b.vy = Math.min(b.vy + 0.38, 8); moveBody(b, r); }
  eq(b.y + b.h, 7 * TILE, 'stands on platform');
  for (let i = 0; i < 40; i++) { b.vy = Math.min(b.vy + 0.38, 8); moveBody(b, r, { dropThrough: true }); }
  eq(b.y + b.h, (r.h - 2) * TILE, 'dropped to floor');
  b.vy = -7; for (let i = 0; i < 18; i++) { b.vy += 0.38; moveBody(b, r); }
  assert(b.y + b.h < 7 * TILE, 'jumped up through the platform');
});
test('moving platform carries a rider', () => {
  const r = flatRoom(); r.movers = [{ x0: 32, x1: 200, y0: 100, y1: 100, w: 32, h: 8, period: 200 }]; updateMovers(r, 0);
  const b = { x: r.movers[0].x + 8, y: 100 - 28, w: 12, h: 28, vx: 0, vy: 0 };
  moveBody(b, r); assert(b.onGround && b.mover, 'on mover');
  const x0 = b.x; for (let f = 1; f < 40; f++) { updateMovers(r, f); b.vy = Math.min(b.vy + 0.38, 8); moveBody(b, r); }
  assert(Math.abs(b.x - x0) > 10, 'rider moved with platform'); assert(b.onGround, 'still riding');
});
test('player jump height: single < 6 tiles, double >= 6 tiles', () => {
  for (const dj of [false, true]) {
    const g = freshGame(); g.room = { ...flatRoom(20, 30), def: { exits: {} }, built: { pits: [], doors: [] } };
    g.abilities = dj ? { djump: true } : {};
    const p = g.player; p.x = 100; p.y = (30 - 2) * TILE - 28; p.onGround = true; const floor = p.y;
    let best = 0;
    for (let i = 0; i < 90; i++) { const pr = i === 0 || (dj && i === 20); p.update(g, input({ jump: true }, { jump: pr })); best = Math.max(best, floor - p.y); }
    if (dj) assert(best >= 6 * TILE, 'double jump reaches ' + best); else assert(best < 6 * TILE && best > 3.5 * TILE, 'single jump ' + best);
  }
});
test('ladder climb takes the player up', () => {
  const g = freshGame(); g.enterRoom('5,3', { shrine: true }); const p = g.player;
  p.x = 20 * TILE + 2; p.y = FLOOR_Y * TILE - p.h; p.onGround = true;
  for (let i = 0; i < 60; i++) p.update(g, input({ up: true }, { up: i === 0 }));
  eq(p.state, 'ladder'); assert(p.y < FLOOR_Y * TILE - p.h - 40, 'climbed');
});

test('ledge grab then mantle onto the ledge', () => {
  const g = freshGame(); const r = flatRoom(20, 14); for (let y = 6; y < 12; y++) r.tiles[y * r.w + 8] = r.tiles[y * r.w + 9] = T.SOLID;
  g.room = { ...r, def: { exits: {} }, built: { pits: [], doors: [] } }; g.abilities = {};
  const p = g.player; p.x = 8 * TILE - p.w - 0.5; p.y = 6 * TILE - 6; p.vy = 1; p.onGround = false; p.set('fall');
  let grabbed = false; for (let i = 0; i < 20 && !grabbed; i++) { p.update(g, input({ right: true })); grabbed = p.state === 'ledge'; }
  assert(grabbed, 'grabbed ledge, state=' + p.state);
  for (let i = 0; i < 30; i++) p.update(g, input({ up: true }));
  eq(p.y + p.h, 6 * TILE, 'standing on top'); assert(p.x >= 8 * TILE - 1, 'moved onto the ledge');
});
test('Thorn Grip: cling to and climb a thorned wall', () => {
  const g = freshGame(); const r = flatRoom(20, 20); for (let y = 2; y < 18; y++) r.tiles[y * r.w + 8] = T.CLIMB;
  g.room = { ...r, def: { exits: {} }, built: { pits: [], doors: [] } }; g.abilities = { climb: true };
  const p = g.player; p.x = 8 * TILE - p.w - 0.5; p.y = 10 * TILE; p.vy = 0; p.onGround = false; p.set('fall');
  p.update(g, input({ right: true })); eq(p.state, 'wall');
  const y0 = p.y; for (let i = 0; i < 40; i++) p.update(g, input({ up: true, right: true })); assert(p.y < y0 - 30, 'climbed');
  g.abilities = {}; p.x = 8 * TILE - p.w - 0.5; p.y = 10 * TILE; p.set('fall'); p.update(g, input({ right: true })); assert(p.state !== 'wall', 'no grip without ability');
});

console.log('combat');
test('3-hit combo damages, knocks back and triggers hitstop', () => {
  const g = arena(freshGame(), '7,3'); const p = g.player; p.x = 200; p.y = FLOOR_Y * TILE - 28; p.face = 1; p.onGround = true;
  const e = g.spawnEnemy('acolyte', 232, FLOOR_Y * TILE); e.state = 'idle'; e.t = -999;
  let maxStop = 0, hits = 0, lastHp = e.hp;
  for (let i = 0; i < 80; i++) { g.update(input({ attack: i % 8 === 0 }, { attack: i % 8 === 0 })); maxStop = Math.max(maxStop, g.hitstopT); if (e.hp < lastHp) { hits++; lastHp = e.hp; } }
  assert(hits >= 2, 'combo landed ' + hits + ' hits'); assert(maxStop >= 4, 'hitstop'); assert(e.hp < e.maxHp);
});
test('parry a telegraphed attack, then riposte for heavy damage', () => {
  const g = arena(freshGame(), '7,3'); const p = g.player; p.x = 200; p.y = FLOOR_Y * TILE - 28; p.face = 1;
  const e = g.spawnEnemy('acolyte', 226, FLOOR_Y * TILE); e.face = -1; e.set('windup'); e.hp = 999; e.maxHp = 999;
  let parried = false;
  for (let i = 0; i < 60 && !parried; i++) { const pr = e.state === 'windup' && e.t === e.d.windup - 2; g.update(input({ parry: pr }, { parry: pr })); if (e.stagger > 0) parried = true; }
  assert(parried, 'enemy staggered'); eq(p.riposteTarget, e);
  const before = e.hp; for (let i = 0; i < 40; i++) g.update(input({ attack: i === 0 }, { attack: i === 0 }));
  assert(before - e.hp >= 30, 'riposte dealt ' + (before - e.hp));
});
test('dodge-slide i-frames ignore damage', () => {
  const g = arena(freshGame(), '7,3'); const p = g.player; p.onGround = true;
  g.update(input({ dodge: true }, { dodge: true })); eq(p.state, 'dodge');
  const hp = p.hp; g.hurtPlayer(30, p.cx + 10); eq(p.hp, hp, 'no damage during dodge');
  for (let i = 0; i < 30; i++) g.update(input());
  g.hurtPlayer(30, p.cx + 10); assert(p.hp < hp, 'damage after dodge');
});
test('shield guard blocks a frontal light hit but not a heavy', () => {
  const g = arena(freshGame(), '7,3');
  const e = new Enemy('guard', 300, FLOOR_Y * TILE); e.face = -1;
  eq(e.takeHit(g, 10, 'light', 250, 2), 'blocked'); eq(e.hp, e.maxHp);
  eq(e.takeHit(g, 30, 'heavy', 250, 5), 'hit'); assert(e.hp < e.maxHp);
});
test('spikes kill instantly and leave a guilt fragment that caps fervour', () => {
  const g = arena(freshGame(), '7,3'); g.spikeDeath();
  eq(g.player.state, 'dead'); assert(g.guilt && g.guilt.room === '7,3', 'guilt dropped');
  for (let i = 0; i < 130; i++) g.update(input());
  eq(g.room.id, g.shrine, 'respawned at shrine'); eq(g.maxFervour, 70, 'fervour capped');
  g.enterRoom('7,3', { x: g.guilt.x - 6, y: g.guilt.y - 12 }); g.update(input());
  eq(g.guilt, null, 'guilt recovered'); eq(g.maxFervour, 100);
});
test('flasks heal and refill at shrines; shrines respawn enemies', () => {
  const g = freshGame(); const p = g.player; p.hp = 30; p.onGround = true; const f = g.s.flasks;
  g.update(input({ flask: true }, { flask: true })); for (let i = 0; i < 40; i++) g.update(input());
  assert(p.hp > 30, 'healed'); eq(g.s.flasks, f - 1);
  g.killed['7,3'] = new Set([0, 1]); g.rest(); eq(g.s.flasks, g.s.maxFlasks); eq(Object.keys(g.killed).length, 0);
});
test('prayers spend fervour', () => {
  const g = arena(freshGame(), '7,3'); g.s.prayers = ['lance']; g.s.prayer = 'lance'; g.player.fervour = 50;
  assert(g.castPrayer(false)); eq(g.player.fervour, 30); assert(g.projs.some((p) => p.type === 'lance'));
});
test('breakable walls break and stay broken', () => {
  const g = freshGame(); g.enterRoom('3,3', { x: 300, y: FLOOR_Y * TILE - 28 });
  const i = g.room.tiles.indexOf(T.BREAK); assert(i >= 0, 'room has breakable tiles');
  g.breakTile(i % g.room.w, Math.floor(i / g.room.w)); assert(!g.room.tiles.includes(T.BREAK), 'all broken');
  g.enterRoom('3,3', { x: 300, y: FLOOR_Y * TILE - 28 }); assert(!g.room.tiles.includes(T.BREAK), 'persisted');
});

console.log('save / load');
test('save round-trips through storage', () => {
  const st = memoryStorage(); const g = new Game({ storage: st, debug: { nofx: true } }); g.mode = 'play';
  g.abilities.djump = true; g.s.obols = 321; g.s.beads.embers = true; g.s.equipped = ['embers']; g.s.prayers = ['lance']; g.s.prayer = 'lance';
  g.enterRoom('2,3', { shrine: true }); g.rest(); assert(readSave(st), 'written');
  const h = new Game({ storage: st, debug: { nofx: true } }); h.load(readSave(st));
  eq(h.room.id, '2,3'); eq(h.s.obols, 321); assert(h.abilities.djump); assert(h.equippedHas('embers')); eq(h.s.prayer, 'lance'); eq(h.shrine, '2,3');
});
test('validate repairs garbage and keeps types', () => {
  const s = validate({ hp: 'lots', obols: 50, equipped: 'x', abilities: [1], guilt: { room: 5 }, maxFlasks: 3, flasks: 99 });
  eq(s.hp, 100); eq(s.obols, 50); assert(Array.isArray(s.equipped)); assert(!Array.isArray(s.abilities)); eq(s.guilt, null); eq(s.flasks, 3);
  eq(deserialize('{nope'), null); eq(deserialize(serialize(newSave())).room, '5,3');
});
test('writeSave survives a throwing storage', () => {
  const bad = { setItem() { throw new Error('quota'); }, getItem() { throw new Error('x'); } };
  eq(writeSave(bad, newSave()), false); eq(readSave(bad), null);
});

console.log('map connectivity');
const rooms = parseWorld();
test('world has >= 5 zones and >= 40 rooms', () => {
  const zones = new Set([...rooms.values()].map((r) => r.zone)); assert(zones.size >= 5, 'zones ' + zones.size); assert(rooms.size >= 40, 'rooms ' + rooms.size);
});
test('every room is reachable once its abilities are earned, in boss order', () => {
  const p = progression(rooms); const last = p.stages[p.stages.length - 1];
  eq(last.reach.size, rooms.size, 'all rooms reachable'); eq(p.beaten.size, Object.keys(BOSSES).length, 'all bosses beatable');
  assert(p.stages[0].reach.size < rooms.size, 'gates really gate');
});
test('no soft-locks: from every reachable room you can get back to the start', () => {
  const start = startRoomId(rooms);
  for (const st of progression(rooms).stages) for (const id of st.reach) assert(reachableRooms(rooms, id, st.ab).has(start), 'stuck in ' + id + ' with ' + JSON.stringify(st.ab));
});
test('each ability gate type is used and needs its ability', () => {
  const gates = new Set(); for (const r of rooms.values()) for (const e of Object.values(r.exits)) gates.add(e.gate);
  for (const gt of ['d', 'c', 'x', 'b', 'S']) assert(gates.has(gt), 'gate ' + gt);
  assert(!canTraverse('R', 'x', {}) && canTraverse('R', 'x', { dash: true }));
  assert(!canTraverse('U', 'c', {}) && canTraverse('D', 'c', {}));
});
test('room geometry: every exit reaches every other exit with all abilities', () => {
  const full = { djump: 1, climb: 1, dash: 1, seals: 1 };
  for (const r of rooms.values()) {
    const b = buildRoom(r); const sides = Object.keys(r.exits);
    for (const s of sides) { const got = roomReach(r, b, full, s); for (const s2 of sides) if (s2 !== s) assert(got.has(s2), r.id + ' ' + s + '->' + s2); }
  }
});
test('room geometry: gated exits are closed without their ability', () => {
  for (const r of rooms.values()) {
    const b = buildRoom(r);
    for (const [s, e] of Object.entries(r.exits)) {
      const need = GATE_NEEDS[e.gate]; if (!need || s === 'D') continue;
      const ab = { djump: 1, climb: 1, dash: 1, seals: 1 }; delete ab[need];
      for (const s2 of Object.keys(r.exits)) if (s2 !== s && r.exits[s2].gate !== e.gate) assert(!roomReach(r, b, ab, s2).has(s), r.id + ' leaks ' + s);
    }
  }
});
test('instant-death pits, moving platforms, breakable walls and secrets exist', () => {
  let pits = 0, movers = 0, breaks = 0, secrets = 0;
  for (const r of rooms.values()) { const b = buildRoom(r); pits += b.pits.length; movers += b.movers.length; if (b.tiles.includes(T.BREAK)) breaks++; if (r.feat.secret) secrets++; }
  assert(pits >= 10 && movers >= 6 && breaks >= 5 && secrets >= 4, JSON.stringify({ pits, movers, breaks, secrets }));
});
test('roster: >= 10 enemy types, >= 4 bosses + a final boss', () => {
  assert(Object.keys(ENEMIES).length >= 10); const b = Object.values(BOSSES);
  assert(b.filter((x) => !x.final).length >= 4 && b.some((x) => x.final));
  for (const z of ZONES) for (const t of z.roster) assert(ENEMIES[t], t);
});

console.log('boss state machines');
for (const id of Object.keys(BOSSES)) {
  test(id + ': intro -> idle -> windup -> active -> recover cycle covers every attack', () => {
    const g = arena(freshGame({ nofx: true, god: true }), '7,3');
    const b = new Boss(id, 400, FLOOR_Y * TILE, () => 0.37); g.boss = b; g.bossArmed = true; b.set('intro');
    const seen = new Set(); const order = [];
    for (let ph = 0; ph < b.d.phases.length; ph++) {
      if (ph > 0) { b.hp = Math.floor(b.maxHp * b.d.phases[ph].hpBelow) + 2; b.takeHit(g, 3, 'light'); eq(b.state, 'transition', 'phase ' + ph + ' transition'); eq(b.phase, ph); }
      let r = 0; b.rnd = () => { r = (r + 0.137) % 1; return r; };
      for (let i = 0; i < 6000 && seen.size < b.d.phases[ph].attacks.filter((a) => !seen.has(a)).length + seen.size; i++) {
        b.update(g); g.updateProjs(); g.updateHazards(); if (b.state === 'windup' && b.t === 1) { seen.add(b.atk); order.push(b.atk); }
        g.player.hp = g.player.maxHp;
      }
      for (const a of b.d.phases[ph].attacks) assert(seen.has(a), 'phase ' + ph + ' used ' + a);
    }
    const hist = b.history.join(' ');
    assert(/intro idle windup:\w+ active recover/.test(hist), 'canonical cycle in ' + hist.slice(0, 80));
  });
}
test('parry staggers a boss on a parryable attack only', () => {
  const g = arena(freshGame({ nofx: true }), '7,3'); const b = new Boss('warden', 300, FLOOR_Y * TILE); g.boss = b; g.bossArmed = true;
  b.state = 'active'; b.atk = 'slam'; b.t = 0; const atk = b.attacks().find((a) => a.parry); assert(atk, 'slam is parryable');
  b.onParried(g); assert(b.stagger > 0); eq(b.attacks().length, 0, 'no attacks while staggered');
  b.stagger = 0; b.state = 'active'; b.atk = 'charge'; assert(!b.attacks().some((a) => a.parry), 'charge cannot be parried');
});
test('defeating bosses grants abilities, seals, then the ending', () => {
  const g = freshGame({ nofx: true, god: true });
  const room = { warden: '7,2', mother: '0,4', abbess: '4,6', censer: '0,0', saint: '10,1', vowmother: '6,0' };
  g.abilities.seals = false;
  for (const id of Object.keys(room)) {
    g.enterRoom(room[id], { x: 300, y: FLOOR_Y * TILE - 28 }); assert(g.boss && g.boss.id === id, id + ' present');
    g.update(input()); assert(g.bossArmed, 'armed'); assert(g.room.tiles.includes(T.SHUT), 'doors shut');
    g.boss.hp = 1; g.boss.state = 'idle'; g.boss.takeHit(g, 5, 'light');
    for (let i = 0; i < 160; i++) g.update(input());
    assert(g.s.bosses[id], id + ' recorded'); assert(!g.room.tiles.includes(T.SHUT), 'doors reopened');
  }
  assert(g.abilities.djump && g.abilities.climb && g.abilities.dash && g.abilities.seals); eq(g.mode, 'ending');
});
test('autopilot beats the Tolling Warden in a full fight (god mode only stops death)', () => {
  const g = freshGame({ nofx: true, god: true }); g.enterRoom('7,2', { x: 200, y: FLOOR_Y * TILE - 28 });
  const st = {}; let t = 0; for (; t < 60 * 60 * 5 && !g.s.bosses.warden; t++) g.update(bossPilot(g, st));
  assert(g.s.bosses.warden, 'beaten in ' + t + ' frames');
});

console.log('\n' + pass + ' passed, ' + fail + ' failed');
if (fail) { console.log('failed: ' + failures.join(', ')); process.exit(1); }
