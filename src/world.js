// World graph + procedural room geometry (deterministic per room). No DOM.
import { WORLD_ASCII, FEATURES, ZONES, GATE_NEEDS, ROOM_W, ROOM_H, FLOOR_Y, T, BOSSES } from './data.js';
import { rng, hashStr } from './util.js';

const OPP = { L: 'R', R: 'L', U: 'D', D: 'U' };
export const HOLE = [19, 20, 21]; // columns of vertical openings
export const LADDER_X = 20;

export function parseWorld(ascii = WORLD_ASCII) {
  const rooms = new Map();
  for (let r = 0; r < ascii.length; r += 2) {
    const line = ascii[r];
    for (let c = 0; c < line.length; c += 2) {
      const ch = line[c];
      if (ch >= '0' && ch <= '9') {
        const cx = c / 2, cy = r / 2, id = cx + ',' + cy;
        rooms.set(id, { id, cx, cy, zone: +ch, exits: {}, feat: FEATURES[id] || {} });
      }
    }
  }
  const link = (a, side, b, gate) => {
    const A = rooms.get(a), B = rooms.get(b);
    if (!A || !B) throw new Error('bad link ' + a + ' ' + b);
    A.exits[side] = { to: b, gate };
    B.exits[OPP[side]] = { to: a, gate };
  };
  for (let r = 0; r < ascii.length; r++) {
    const line = ascii[r];
    for (let c = 0; c < line.length; c++) {
      const ch = line[c];
      if (ch === ' ' || (r % 2 === 0 && c % 2 === 0)) continue;
      if (r % 2 === 0 && c % 2 === 1) link((c - 1) / 2 + ',' + r / 2, 'R', (c + 1) / 2 + ',' + r / 2, ch);
      else if (r % 2 === 1 && c % 2 === 0) link(c / 2 + ',' + (r - 1) / 2, 'D', c / 2 + ',' + (r + 1) / 2, ch);
    }
  }
  return rooms;
}

// Can the player cross this exit (leaving `room` through `side`) with ability set `ab`?
export function canTraverse(side, gate, ab) {
  const need = GATE_NEEDS[gate];
  if (!need) return true;
  if ((gate === 'c' || gate === 'd') && (side === 'U' || side === 'D')) {
    if (side === 'D') return true; // falling down is always possible
    return !!ab[need];
  }
  return !!ab[need];
}

export function reachableRooms(rooms, startId, ab) {
  const seen = new Set([startId]), q = [startId];
  while (q.length) {
    const r = rooms.get(q.shift());
    for (const side in r.exits) {
      const e = r.exits[side];
      if (!seen.has(e.to) && canTraverse(side, e.gate, ab)) { seen.add(e.to); q.push(e.to); }
    }
  }
  return seen;
}

export function startRoomId(rooms) {
  for (const r of rooms.values()) if (r.feat.start) return r.id;
  return rooms.keys().next().value;
}

// Simulates a player who beats every boss they can reach. Returns the stages for tests/inspection.
export function progression(rooms) {
  const start = startRoomId(rooms);
  const ab = {}; const beaten = new Set(); const stages = [];
  for (let guard = 0; guard < 20; guard++) {
    const reach = reachableRooms(rooms, start, ab);
    stages.push({ ab: { ...ab }, reach });
    let progressed = false;
    for (const id of reach) {
      const b = rooms.get(id).feat.boss;
      if (b && !beaten.has(b)) {
        beaten.add(b); progressed = true;
        const rw = BOSSES[b].reward;
        if (rw === 'djump' || rw === 'climb' || rw === 'dash') ab[rw] = true;
        const normal = Object.keys(BOSSES).filter((k) => !BOSSES[k].final);
        if (normal.every((k) => beaten.has(k))) ab.seals = true;
      }
    }
    if (!progressed) break;
  }
  return { stages, beaten, ab };
}

// ---------------------------------------------------------------- room geometry
export function buildRoom(room) {
  const W = ROOM_W, H = ROOM_H;
  const tiles = new Uint8Array(W * H);
  const breakTo = new Map();
  const R = rng(hashStr('room:' + room.id));
  const set = (x, y, v) => { if (x >= 0 && y >= 0 && x < W && y < H) tiles[y * W + x] = v; };
  const get = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? T.SOLID : tiles[y * W + x]);
  const fill = (x0, y0, x1, y1, v) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) set(x, y, v); };
  const feat = room.feat, ex = room.exits;
  const isBoss = !!feat.boss;
  // shell
  fill(0, 0, W - 1, 1, T.SOLID);
  fill(0, FLOOR_Y, W - 1, H - 1, T.SOLID);
  fill(0, 0, 1, H - 1, T.SOLID);
  fill(W - 2, 0, W - 1, H - 1, T.SOLID);
  const reserved = new Set(); // columns kept free of random geometry
  const reserve = (a, b) => { for (let x = a; x <= b; x++) reserve1(x); };
  const reserve1 = (x) => reserved.add(x);
  const doors = []; // tiles closed during boss fights
  const movers = [];
  const vertBand = !!(ex.U || ex.D);
  if (vertBand) reserve(16, 24);

  for (const side of ['L', 'R']) {
    const e = ex[side]; if (!e) continue;
    const wx0 = side === 'L' ? 0 : W - 2, wx1 = wx0 + 1;
    const inner = side === 'L' ? [2, 9] : [W - 10, W - 3];
    reserve(inner[0], inner[1]);
    if (e.gate === 'd') {
      fill(wx0, 9, wx1, 12, T.EMPTY);
      const lx0 = side === 'L' ? 2 : W - 5, lx1 = lx0 + 2;
      fill(lx0, 13, lx1, FLOOR_Y - 1, T.SOLID);
      for (let y = 9; y <= 12; y++) { doors.push([wx0, y], [wx1, y]); }
    } else {
      fill(wx0, FLOOR_Y - 4, wx1, FLOOR_Y - 1, T.EMPTY);
      for (let y = FLOOR_Y - 4; y < FLOOR_Y; y++) doors.push([wx0, y], [wx1, y]);
      if (e.gate === 'x') {
        const tx = side === 'L' ? 4 : W - 6;
        fill(tx, FLOOR_Y - 4, tx + 1, FLOOR_Y - 1, T.THORN);
        fill(tx, 2, tx + 1, FLOOR_Y - 5, T.SOLID); // hedge wall up to the ceiling
      }
      if (e.gate === 'b' && !feat.secret) {
        fill(wx0, FLOOR_Y - 4, wx1, FLOOR_Y - 1, T.BREAK);
        for (let y = FLOOR_Y - 4; y < FLOOR_Y; y++) { breakTo.set(y * W + wx0, T.EMPTY); breakTo.set(y * W + wx1, T.EMPTY); }
      }
    }
  }
  // up exit: this room is the lower one
  if (ex.U) {
    const g = ex.U.gate;
    for (const x of HOLE) set(x, 0, T.EMPTY), set(x, 1, T.EMPTY);
    if (g === 'c') {
      fill(18, 0, 18, 14, T.CLIMB); fill(22, 0, 22, 14, T.CLIMB);
    } else if (g === 'd') {
      fill(17, 15, 23, 15, T.PLAT); fill(18, 9, 22, 9, T.PLAT); fill(19, 3, 21, 3, T.PLAT);
    } else {
      for (let y = 0; y < FLOOR_Y; y++) set(LADDER_X, y, T.LADDER);
      if (g === 'S') {
        for (const x of HOLE) for (let y = 0; y <= 1; y++) { set(x, y, T.SEAL); breakTo.set(y * W + x, x === LADDER_X ? T.LADDER : T.EMPTY); }
      }
    }
    for (const x of HOLE) doors.push([x, 0], [x, 1]);
  }
  if (ex.D) {
    const g = ex.D.gate;
    for (const x of HOLE) for (let y = FLOOR_Y; y < H; y++) set(x, y, T.EMPTY);
    if (g === 'c') {
      fill(18, FLOOR_Y, 18, H - 1, T.CLIMB); fill(22, FLOOR_Y, 22, H - 1, T.CLIMB);
    } else if (g === 'd') {
      // open drop
    } else {
      for (let y = FLOOR_Y; y < H; y++) set(LADDER_X, y, T.LADDER);
      if (g === 'b' && !feat.secret) {
        for (const x of HOLE) for (let y = FLOOR_Y; y < H; y++) { set(x, y, T.BREAK); breakTo.set(y * W + x, x === LADDER_X ? T.LADDER : T.EMPTY); }
      }
    }
    for (const x of HOLE) doors.push([x, H - 1], [x, H - 2], [x, H - 3]);
  }

  const free = (x) => !reserved.has(x) && x >= 3 && x <= W - 4;
  const pits = [];
  // spike pit
  if (!isBoss && !feat.shrine && !feat.npc && R() < 0.62) {
    const cands = [];
    for (let x0 = 8; x0 <= W - 16; x0++) {
      const wdt = 5 + Math.floor(R() * 4);
      let ok = true; for (let x = x0 - 1; x <= x0 + wdt; x++) if (!free(x)) ok = false;
      if (ok) cands.push([x0, wdt]);
    }
    if (cands.length) {
      const [x0, wdt] = cands[Math.floor(R() * cands.length)];
      fill(x0, FLOOR_Y, x0 + wdt - 1, H - 2, T.EMPTY);
      fill(x0, H - 1, x0 + wdt - 1, H - 1, T.SPIKE);
      fill(x0, H - 2, x0 + wdt - 1, H - 2, T.SPIKE);
      pits.push([x0, x0 + wdt - 1]);
      reserve(x0 - 1, x0 + wdt);
      if (R() < 0.5) {
        movers.push({ x0: (x0 - 1) * 16, x1: (x0 + wdt - 2) * 16, y0: (FLOOR_Y - 1) * 16 + 8, y1: (FLOOR_Y - 1) * 16 + 8, w: 32, h: 8, period: 200 + Math.floor(R() * 80) });
      } else {
        const mx = x0 + Math.floor(wdt / 2) - 1;
        fill(mx, FLOOR_Y - 2, mx + 2, FLOOR_Y - 2, T.PLAT);
      }
    }
  }
  // plinths (stone steps) and floating platforms
  if (!isBoss) {
    const n = 1 + Math.floor(R() * 2);
    for (let i = 0; i < n; i++) {
      const wdt = 3 + Math.floor(R() * 4), hgt = 1 + Math.floor(R() * 2);
      const x0 = 3 + Math.floor(R() * (W - 10));
      let ok = true; for (let x = x0 - 1; x <= x0 + wdt; x++) if (!free(x)) ok = false;
      if (!ok) continue;
      fill(x0, FLOOR_Y - hgt, x0 + wdt - 1, FLOOR_Y - 1, T.SOLID);
      reserve(x0, x0 + wdt - 1);
    }
  }
  const nPlat = isBoss ? 2 : 2 + Math.floor(R() * 3);
  for (let i = 0; i < nPlat; i++) {
    const wdt = 3 + Math.floor(R() * 3), y = isBoss ? 13 : 11 + Math.floor(R() * 4);
    const x0 = isBoss ? (i === 0 ? 8 : W - 12) : 3 + Math.floor(R() * (W - 10));
    let ok = true; for (let x = x0 - 1; x <= x0 + wdt; x++) if (!isBoss && reserved.has(x)) ok = false;
    if (!ok) continue;
    let clear = true; for (let x = x0; x < x0 + wdt; x++) for (let yy = y - 3; yy <= y + 3; yy++) if (get(x, yy) !== T.EMPTY) clear = false;
    if (clear) fill(x0, y, x0 + wdt - 1, y, T.PLAT);
  }
  // vertical moving platform in some tall rooms
  if (!isBoss && !vertBand && R() < 0.3) {
    let x0 = -1;
    for (let k = 0; k < 20 && x0 < 0; k++) { const c = 4 + Math.floor(R() * (W - 12)); if (free(c) && free(c + 1)) x0 = c; }
    if (x0 > 0) movers.push({ x0: x0 * 16, x1: x0 * 16, y0: 6 * 16, y1: (FLOOR_Y - 2) * 16, w: 32, h: 8, period: 260 });
  }

  // stand spots
  const standable = (x) => {
    const s = get(x, FLOOR_Y);
    return (s === T.SOLID) && get(x, FLOOR_Y - 1) === T.EMPTY && get(x, FLOOR_Y - 2) === T.EMPTY;
  };
  const spots = [];
  for (let x = 3; x < W - 3; x++) if (standable(x) && !(vertBand && x >= 17 && x <= 23)) spots.push(x);
  const takeSpot = (pref) => {
    if (!spots.length) return 12;
    let best = 0;
    for (let i = 1; i < spots.length; i++) if (Math.abs(spots[i] - pref) < Math.abs(spots[best] - pref)) best = i;
    const x = spots[best]; spots.splice(Math.max(0, best - 1), 3); return x;
  };
  const out = { id: room.id, w: W, h: H, tiles, breakTo, doors, movers, pits, items: [], enemies: [], npc: null, shrine: null, boss: null, alcove: null };

  if (feat.shrine) out.shrine = { x: takeSpot(14) * 16 + 8, y: FLOOR_Y * 16 };
  if (feat.npc) out.npc = { id: feat.npc, x: takeSpot(26) * 16 + 8, y: FLOOR_Y * 16 };
  if (feat.boss) out.boss = { id: feat.boss, x: 28 * 16, y: FLOOR_Y * 16 };
  const itemIds = [feat.item, feat.item2].filter(Boolean);
  for (const it of itemIds) {
    // votive bones outside secret rooms hide in a breakable alcove when a side wall is free
    if (it.startsWith('bone') && !feat.secret && !out.alcove && (!ex.L || !ex.R)) {
      const left = !ex.L;
      const ax0 = left ? 2 : W - 7;
      fill(ax0, 13, ax0 + 4, FLOOR_Y - 1, T.SOLID);
      const cx0 = left ? 2 : W - 5;
      fill(cx0, 16, cx0 + 2, FLOOR_Y - 1, T.EMPTY);
      const bx0 = left ? 5 : W - 7;
      fill(bx0, 16, bx0 + 1, FLOOR_Y - 1, T.BREAK);
      for (let y = 16; y < FLOOR_Y; y++) { breakTo.set(y * W + bx0, T.EMPTY); breakTo.set(y * W + bx0 + 1, T.EMPTY); }
      out.alcove = { x0: ax0, x1: ax0 + 4 };
      out.items.push({ id: it, x: (cx0 + 1) * 16 + 8, y: FLOOR_Y * 16 - 2 });
      for (let i = spots.length - 1; i >= 0; i--) if (spots[i] >= ax0 - 1 && spots[i] <= ax0 + 5) spots.splice(i, 1);
      continue;
    }
    out.items.push({ id: it, x: takeSpot(feat.secret ? 20 : 33 - out.items.length * 6) * 16 + 8, y: FLOOR_Y * 16 - 2 });
  }
  // enemies
  if (!isBoss && !feat.shrine) {
    const roster = ZONES[room.zone].roster;
    const n = feat.secret ? 1 : feat.npc ? 1 : 2 + Math.floor(R() * 2);
    for (let i = 0; i < n; i++) {
      const type = roster[Math.floor(R() * roster.length)];
      // keep spawns away from doors
      const cands = spots.filter((x) => x > 9 && x < W - 10);
      if (!cands.length) break;
      const x = cands[Math.floor(R() * cands.length)];
      spots.splice(spots.indexOf(x), 1);
      out.enemies.push({ type, x: x * 16 + 8, y: FLOOR_Y * 16 });
    }
  }
  return out;
}

// ---------------------------------------------------------------- tile-level reachability (tests)
// A conservative model of the player's movement used to prove each room can be crossed.
export function roomReach(room, built, ab, fromSide) {
  const W = built.w, H = built.h, t = built.tiles;
  const raw = (x, y) => {
    if (x < 0 || x >= W || y < 0 || y >= H) return T.EMPTY;
    const v = t[y * W + x];
    if (v === T.BREAK || (v === T.SEAL && ab.seals)) return built.breakTo.get(y * W + x) ?? T.EMPTY; // walls can be broken
    return v;
  };
  const passable = (x, y, horiz) => {
    const v = raw(x, y);
    if (v === T.EMPTY || v === T.LADDER || v === T.BREAK || v === T.PLAT) return true;
    if (v === T.SEAL) return !!ab.seals;
    if (v === T.THORN) return !!(ab.dash && horiz);
    return false;
  };
  const support = (x, y) => { // tile under feet at row y+1
    const v = raw(x, y + 1);
    if (y + 1 >= H) return false;
    return v === T.SOLID || v === T.PLAT || v === T.CLIMB || (v === T.LADDER && raw(x, y) !== T.LADDER) || v === T.SHUT;
  };
  // movers -> virtual platform rows
  const mov = new Set();
  for (const m of built.movers) {
    const ty = Math.floor(m.y0 / 16), ty1 = Math.floor(m.y1 / 16);
    for (let x = Math.floor(m.x0 / 16); x <= Math.floor((m.x1 + m.w) / 16); x++) for (let y = Math.min(ty, ty1); y <= Math.max(ty, ty1); y++) mov.add(x + ',' + y);
  }
  const sup = (x, y) => support(x, y) || mov.has(x + ',' + (y + 1));
  const body = (x, y, horiz) => passable(x, y, horiz) && passable(x, y - 1, horiz);
  const climbAt = (x, y) => ab.climb && (raw(x - 1, y) === T.CLIMB || raw(x + 1, y) === T.CLIMB);
  const exits = new Set();
  const seen = new Set(); const q = [];
  const push = (x, y) => { const k = x + ',' + y; if (!seen.has(k)) { seen.add(k); q.push([x, y]); } };
  // falls from (x,y) until support; returns landing or null (spikes) / exit
  const fall = (x, y) => {
    for (let yy = y; yy < H + 2; yy++) {
      if (yy >= H) { if (room.exits.D) exits.add('D'); return; }
      if (raw(x, yy) === T.SPIKE) return;
      if (!passable(x, yy, false)) return;
      if (raw(x, yy) === T.LADDER || climbAt(x, yy)) { push(x, yy); }
      if (sup(x, yy)) { push(x, yy); return; }
    }
  };
  const jumpH = ab.djump ? 7 : 4, jumpD = ab.djump ? 8 : 5;
  // entry
  const entry = () => {
    if (fromSide === 'L' || fromSide === 'R') {
      const e = room.exits[fromSide];
      const x = fromSide === 'L' ? 1 : W - 2;
      const y = e.gate === 'd' ? 12 : FLOOR_Y - 1;
      push(x, y);
    } else if (fromSide === 'U') fall(LADDER_X, 1);
    else if (fromSide === 'D') {
      const g = room.exits.D.gate;
      if (g === 'd') { fall(17, FLOOR_Y - 2); fall(23, FLOOR_Y - 2); }
      else push(g === 'c' ? 19 : LADDER_X, H - 1);
    }
  };
  entry();
  while (q.length) {
    const [x, y] = q.shift();
    if (x <= 0 && room.exits.L) exits.add('L');
    if (x >= W - 1 && room.exits.R) exits.add('R');
    const onLadder = raw(x, y) === T.LADDER, cling = climbAt(x, y), stand = sup(x, y);
    if (y <= 1 && room.exits.U && HOLE.includes(x) && (onLadder || cling)) exits.add('U');
    if (y >= H - 1 && room.exits.D && (onLadder || cling)) exits.add('D');
    // walking / stepping off
    for (const dx of [-1, 1]) {
      const nx = x + dx;
      if (nx < 0 || nx >= W) continue;
      if (body(nx, y, true)) { if (sup(nx, y) || raw(nx, y) === T.LADDER || climbAt(nx, y)) push(nx, y); else fall(nx, y); }
    }
    if (onLadder || cling) {
      if (y - 1 >= 0 && passable(x, y - 1, false) && (raw(x, y - 1) === T.LADDER || climbAt(x, y - 1))) push(x, y - 1);
      else if (y - 1 >= 0 && passable(x, y - 1, false) && passable(x, y - 2, false)) push(x, y - 1); // climb off the top
      if (y + 1 < H) { if (raw(x, y + 1) === T.LADDER || climbAt(x, y + 1)) push(x, y + 1); else fall(x, y + 1); }
      if (y - 1 < 0 && room.exits.U) exits.add('U');
    }
    if (stand && raw(x, y + 1) === T.PLAT) fall(x, y + 1);
    if (stand && raw(x, y + 1) === T.LADDER) push(x, y + 1);
    if (stand || cling || onLadder) {
      // jumps: rise straight up to dy, then across up to dx, then fall
      const hgt = cling ? 4 : jumpH;
      for (let dy = 1; dy <= hgt; dy++) {
        const yy = y - dy;
        if (yy - 1 < -1 || !passable(x, yy - 1, false) && yy - 1 >= 0) break;
        if (yy < 1 && room.exits.U && HOLE.includes(x) && yy - 1 < 0) { exits.add('U'); break; }
        if (sup(x, yy) || climbAt(x, yy) || raw(x, yy) === T.LADDER) push(x, yy);
        for (const dx of [-1, 1]) {
          for (let k = 1; k <= jumpD; k++) {
            const nx = x + dx * k;
            if (nx < 0 || nx >= W || !body(nx, yy, false)) break;
            if (nx <= 0 && room.exits.L) exits.add('L');
            if (nx >= W - 1 && room.exits.R) exits.add('R');
            fall(nx, yy);
          }
        }
      }
    }
  }
  return exits;
}
