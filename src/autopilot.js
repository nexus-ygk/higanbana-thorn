// Scripted input for tests and the ?debug demo: a boss fighter and a room walker. Headless.
import { emptyInput } from './game.js';
import { BOSS_ATTACKS, TILE, T } from './data.js';
import { tileAt, isSolid } from './physics.js';

export function bossPilot(g, st = {}) {
  const inp = emptyInput(), p = g.player, b = g.boss;
  st.f = (st.f || 0) + 1;
  if (!b || p.state === 'dead') return inp;
  const W = g.room.w * TILE;
  const dx = b.cx - p.cx, adx = Math.abs(dx), dir = dx > 0 ? 1 : -1;
  const press = (k) => { inp[k] = true; inp.pressed[k] = true; };
  // heal
  if (p.hp < p.maxHp * 0.35 && g.flasks > 0 && p.onGround && p.canAct()) { press('flask'); return inp; }
  // telegraphed area attacks: step out of the marked column
  for (const h of g.hazards) {
    if (h.owner !== 'enemy') continue;
    const left = h.warn - h.t;
    if (left > 0 && left < 34 && p.cx > h.x - 12 && p.cx < h.x + h.w + 12) {
      const away = (p.cx < h.x + h.w / 2 ? -1 : 1) * (p.cx < 80 ? -1 : p.cx > W - 80 ? -1 : 1);
      inp[away > 0 ? 'right' : 'left'] = true;
      if (left < 10 && p.onGround && p.canAct()) { p.face = away; press('dodge'); }
      return inp;
    }
  }
  // projectiles
  for (const pr of g.projs) {
    if (pr.owner !== 'enemy') continue;
    const pdx = pr.x + pr.w / 2 - p.cx, pdy = pr.y + pr.h / 2 - (p.y + p.h / 2);
    if (Math.abs(pdx) < 34 && Math.abs(pdy) < 30 && Math.sign(pr.vx || 1) !== Math.sign(pdx || 1)) {
      if (pr.parry && st.f % 2 === 0) { press('parry'); return inp; }
      if (p.onGround && p.canAct()) { p.face = -Math.sign(pdx) || 1; press('dodge'); return inp; }
    }
  }
  // parry telegraphed melee
  if (b.state === 'windup' && BOSS_ATTACKS[b.atk].parry && adx < 120) {
    const left = b.dur('windup') - b.t;
    if (left <= 4 && left >= 2) { if (p.face !== dir) inp[dir > 0 ? 'right' : 'left'] = true; press('parry'); st.parries = (st.parries || 0) + 1; return inp; }
    return inp; // hold still and wait for it
  }
  if ((b.state === 'windup' || b.state === 'active') && (b.atk === 'charge' || b.atk === 'leap' || b.atk === 'dive') && adx < 140) {
    if (p.onGround && p.canAct() && (b.state === 'active' || b.dur('windup') - b.t < 6)) { p.face = -dir; press('dodge'); }
    return inp;
  }
  // close in and attack; jump-attack floaters that hover high
  if (adx > 30) inp[dir > 0 ? 'right' : 'left'] = true;
  else if (p.face !== dir) inp[dir > 0 ? 'right' : 'left'] = true;
  if (adx < 56 && b.isHittable()) {
    if (b.y + b.h < p.y + 6 && p.onGround && st.f % 30 === 0) press('jump');
    if (st.f % 5 === 0) press('attack');
  }
  if (p.fervour >= 60 && g.s.prayer && st.f % 60 === 0 && p.canAct()) press('prayer');
  return inp;
}

// Walks toward `dir` (-1/1), hopping walls and pits, swinging at anything close.
export function walkPilot(g, dir, st = {}) {
  const inp = emptyInput(), p = g.player;
  st.f = (st.f || 0) + 1;
  const press = (k) => { inp[k] = true; inp.pressed[k] = true; };
  inp[dir > 0 ? 'right' : 'left'] = true;
  if (p.state === 'ledge') { inp.up = true; return inp; }
  const near = g.enemies.find((e) => !e.dead && e.isHittable() && Math.abs(e.cx - p.cx) < 40 && Math.abs(e.cy - (p.y + p.h / 2)) < 40);
  if (near && st.f % 6 === 0) { p.face = near.cx > p.cx ? 1 : -1; press('attack'); }
  if (p.onGround) {
    const aheadX = p.cx + dir * 18, feetRow = Math.floor((p.y + p.h + 2) / TILE);
    const tx = Math.floor(aheadX / TILE);
    const gap = !isSolid(tileAt(g.room, tx, feetRow)) && tileAt(g.room, tx, feetRow) !== T.PLAT && !p.mover;
    if (p.hitWall || gap || (st.lastX !== undefined && Math.abs(p.x - st.lastX) < 0.05)) { if (st.f % 3 === 0) press('jump'); }
  } else {
    inp.jump = true;
    if (p.vy > 1 && g.abilities.djump && st.f % 4 === 0) press('jump');
  }
  st.lastX = p.x;
  return inp;
}
