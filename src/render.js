// Draws the world at 480x270. Browser only.
import { PAL, ZONES, TILE, FLOOR_Y, NPCS, ITEMS, BOSSES, PRAYERS, T, VIEW_W, VIEW_H } from './data.js';
import { R, L, C, ring, poly, makeCanvas, buildPlayerSheet, buildHumanoidSheet, buildTileset, renderRoomTiles, buildParallax, OX, OY } from './sprites.js';
import { COMBO } from './player.js';
import { text, wrap } from './font.js';

const HUMANOID = ['acolyte', 'bellcarrier', 'monk', 'nun', 'archer', 'flagellant', 'guard', 'choir'];

export class Renderer {
  constructor(canvas) {
    this.cv = canvas; this.ctx = canvas.getContext('2d'); this.ctx.imageSmoothingEnabled = false;
    this.player = buildPlayerSheet();
    this.hum = {}; for (const id of [...HUMANOID, 'calloway', 'marrow', 'ume', 'ashkettle', 'choirboy', 'pilgrim', 'bride']) this.hum[id] = buildHumanoidSheet(id);
    this.tilesets = {}; this.parallax = {};
    this.roomCache = { key: null, cv: null };
    this.light = makeCanvas(VIEW_W, VIEW_H);
    this.roomNameT = 0; this.lastRoom = null;
  }
  tileset(z) { return this.tilesets[z] || (this.tilesets[z] = buildTileset(z)); }
  layers(z) { return this.parallax[z] || (this.parallax[z] = buildParallax(z)); }
  roomCanvas(g) {
    const key = g.room.id + ':' + g.room.tiles.join('').length + ':' + hashTiles(g.room.tiles) + ':' + !!g.relics.lantern;
    if (this.roomCache.key !== key) this.roomCache = { key, cv: renderRoomTiles(g.room, this.tileset(g.room.zone), !!g.relics.lantern) };
    return this.roomCache.cv;
  }

  draw(g) {
    const x = this.ctx; const z = ZONES[g.room.zone];
    if (this.lastRoom !== g.room.id) { this.lastRoom = g.room.id; this.roomNameT = 150; }
    let sx = 0, sy = 0;
    if (g.shakeT > 0 && !g.reduceShake) { sx = (Math.random() - 0.5) * g.shakeA; sy = (Math.random() - 0.5) * g.shakeA; }
    const cx = Math.round(g.camX + sx), cy = Math.round(g.camY + sy);
    // parallax
    for (const l of this.layers(g.room.zone)) {
      const w = l.cv.width; let ox = -Math.round(cx * l.f) % w; if (ox > 0) ox -= w;
      for (let px = ox; px < VIEW_W; px += w) x.drawImage(l.cv, px, -Math.round(cy * l.f * 0.3));
    }
    // background wall details behind tiles (columns/candles)
    this.drawBackdrop(x, g, cx, cy);
    x.drawImage(this.roomCanvas(g), -cx, -cy);
    // movers
    for (const m of g.room.movers) { R(x, m.x - cx, m.y - cy, m.w, 6, z.tileC); R(x, m.x - cx, m.y - cy + 6, m.w, 2, 'k'); R(x, m.x - cx + 3, m.y - cy + 1, m.w - 6, 1, 'gb'); L(x, m.x - cx + m.w / 2, m.y - cy, m.x - cx + m.w / 2, Math.max(0, m.y - cy - 200), 'od'); }
    const b = g.room.built;
    if (b.shrine) this.drawShrine(x, b.shrine.x - cx, b.shrine.y - cy, g);
    if (b.npc) this.drawNpc(x, b.npc, g, cx, cy);
    for (const it of g.items) this.drawItem(x, it, g, cx, cy);
    if (g.guilt && g.guilt.room === g.room.id) this.drawGuilt(x, g.guilt.x - cx, g.guilt.y - cy, g.frame);
    // hazards (warnings under entities)
    for (const h of g.hazards) this.drawHazard(x, h, g, cx, cy, true);
    if (g.boss && (g.bossArmed || !g.boss.dead)) this.drawBoss(x, g.boss, g, cx, cy);
    for (const e of g.enemies) this.drawEnemy(x, e, g, cx, cy);
    this.drawPlayer(x, g, cx, cy);
    for (const h of g.hazards) this.drawHazard(x, h, g, cx, cy, false);
    for (const p of g.projs) this.drawProj(x, p, g, cx, cy);
    // particles
    for (const q of g.particles) {
      const a = q.life / q.max; if (a < 0.25 && (g.frame + q.x) % 2) continue;
      x.fillStyle = PAL[q.c] || q.c;
      const s = q.kind === 'petal' ? 2 : q.kind === 'smoke' ? 3 : 1;
      x.fillRect(Math.round(q.x - cx), Math.round(q.y - cy), s, q.kind === 'petal' ? 1 : s);
    }
    this.drawLighting(x, g, cx, cy, z);
    this.drawHud(x, g);
  }

  drawBackdrop(x, g, cx, cy) {
    const z = g.room.zone;
    for (let i = 0; i < 5; i++) {
      const wx = 60 + i * 130 - cx * 0.85, wy = 40 - cy * 0.85;
      x.fillStyle = 'rgba(0,0,0,0.25)'; x.fillRect(Math.round(wx), Math.round(wy), 22, 270);
      if (z === 0 || z === 5) { // hanging candles
        const fl = (g.frame + i * 7) % 20 < 10 ? 'gb' : 'e';
        R(x, wx + 8, wy + 130, 6, 10, 'ob'); R(x, wx + 10, wy + 126, 2, 3, fl);
      } else if (z === 2) { for (let k = 0; k < 4; k++) R(x, wx + 4 + k * 4, wy + 20 + ((g.frame / 3 + k * 40 + i * 20) % 220), 1, 3, 't2'); }
      else if (z === 3) { R(x, wx + 4, wy + 150, 14, 8, 'gd'); R(x, wx + 6, wy + 148, 10, 2, (g.frame + i) % 16 < 8 ? 'e' : 'gb'); }
    }
  }

  drawPlayer(x, g, cx, cy) {
    const p = g.player;
    if (p.invuln > 0 && p.state !== 'dead' && p.state !== 'parryOk' && (g.frame >> 2) % 2) return;
    const [anim, idx] = playerFrame(p, g);
    const fr = this.player[anim][Math.min(idx, this.player[anim].length - 1)];
    let dy = 0; if (p.state === 'mantle') dy = -Math.min(1, p.t / 12) * 18; if (p.state === 'ledge') dy = 4;
    const px = Math.round(p.cx - cx), py = Math.round(p.bottom - cy + dy);
    const img = p.flashT > 0 || (p.state === 'charge' && p.t >= (g.sword.charged ? 26 : 40) && (g.frame >> 2) % 2) ? fr.white : fr.cv;
    x.save(); x.translate(px, py); if (p.face < 0) x.scale(-1, 1);
    x.drawImage(img, -OX, -OY);
    x.restore();
    if (p.veil > 0) { ring(x, px, py - 14, 16 + (g.frame >> 3) % 2, 'ob'); }
    // sword smear
    const box = p.attackBox();
    if (box && box.kind !== 'plunge' && box.kind !== 'quake') {
      const r = box.w - 4, ox = px + (p.face > 0 ? 4 : -4), oy = py - 16;
      for (let a = -1.2; a <= 1.0; a += 0.08) {
        const ang = p.face > 0 ? a : Math.PI - a;
        R(x, ox + Math.cos(ang) * r, oy + Math.sin(ang) * r * 0.8, 2, 2, a > 0.6 ? 'c' : 'ol');
        R(x, ox + Math.cos(ang) * (r - 3), oy + Math.sin(ang) * (r - 3) * 0.8, 1, 1, 'r');
      }
    }
    if (box && box.kind === 'quake') { for (let i = 0; i < 12; i++) R(x, px - box.w / 2 + i * box.w / 12, py - 2 - (i % 3) * 2, 3, 2, 'ob'); }
    if (p.state === 'parryOk' && p.t < 8) { ring(x, px + p.face * 10, py - 18, 4 + p.t, 'gb'); ring(x, px + p.face * 10, py - 18, 2 + p.t, 'w'); }
    if (p.riposteTarget && p.riposteTarget.stagger > 0 && (g.frame >> 3) % 2) text(x, 'RIPOSTE!', Math.round(p.riposteTarget.cx - cx), Math.round(p.riposteTarget.y - cy - 12), 'gb', 1, 'center');
  }

  drawEnemy(x, e, g, cx, cy) {
    const px = Math.round(e.cx - cx), py = Math.round(e.y + e.h - cy);
    if (px < -60 || px > VIEW_W + 60) return;
    const telegraph = e.state === 'windup';
    if (e.state === 'hidden') { R(x, px - 6, py - 2, 12, 2, 't2'); if ((g.frame >> 4) % 2) R(x, px - 2, py - 3, 4, 1, 'ob'); return; }
    const flash = e.flash > 0 || (telegraph && e.t > (e.d.windup || 20) - 10 && (g.frame >> 1) % 2);
    if (HUMANOID.includes(e.type)) {
      const sh = this.hum[e.type];
      let fr;
      if (e.dead) fr = sh.dead[Math.min(2, Math.floor(e.deathT / 8))];
      else if (e.stagger > 0 || e.state === 'hurt') fr = sh.hurt[0];
      else if (e.state === 'windup' || e.state === 'rise') fr = sh.windup[Math.min(1, Math.floor(e.t / 12))];
      else if (e.state === 'attack') fr = sh.attack[Math.min(1, Math.floor(e.t / 4))];
      else if (Math.abs(e.vx) > 0.1) fr = sh.walk[Math.floor(g.frame / 8) % 4];
      else fr = sh.idle[Math.floor(g.frame / 30) % 2];
      if (e.dead && e.deathT > 30 && (g.frame >> 1) % 2) return;
      x.save(); x.translate(px, py + (e.type === 'choir' ? Math.sin(g.frame / 15) * 2 : 0)); if (e.face < 0) x.scale(-1, 1);
      if (e.type === 'choir') x.globalAlpha = 0.85;
      x.drawImage(flash ? fr.white : fr.cv, -OX, -OY);
      x.restore();
      if (e.type === 'bellcarrier' && e.state === 'attack' && e.t < 4) ring(x, px + e.face * 24, py - 4, 6 + e.t * 3, 'ob');
    } else this.drawCreature(x, e, px, py, g, flash);
    if (telegraph && !e.dead) { // readable telegraph: a glint above the head
      const c = (g.frame >> 2) % 2 ? 'gb' : 'r';
      R(x, px - 1, py - e.h - 10, 2, 5, c); R(x, px - 1, py - e.h - 4, 2, 2, c);
    }
    if (e.blockT > 0) ring(x, px + e.face * 9, py - e.h / 2, 5, 'gb');
    if (!e.dead && e.hp < e.maxHp) { R(x, px - 8, py - e.h - 4, 16, 2, 'k'); R(x, px - 8, py - e.h - 4, Math.max(0, (e.hp / e.maxHp) * 16), 2, 'c'); }
  }

  drawCreature(x, e, px, py, g, flash) {
    const f = g.frame, t = e.type, c = (k) => (flash ? 'w' : k);
    if (e.dead && e.deathT > 30 && (f >> 1) % 2) return;
    const dy = e.dead ? Math.min(10, e.deathT / 3) : 0;
    if (t === 'wraith') {
      const bob = Math.sin(f / 10) * 2; const yy = py - 18 + bob + dy;
      poly(x, [[px - 7, yy], [px + 7, yy], [px + 9, yy + 16], [px + 4, yy + 12], [px, yy + 18], [px - 4, yy + 12], [px - 9, yy + 16]], c('ob'));
      C(x, px, yy + 2, 5, c('ol')); R(x, px - 3 + e.face, yy + 1, 2, 2, 'k'); R(x, px + 1 + e.face, yy + 1, 2, 2, 'k');
      for (let i = 0; i < 3; i++) C(x, px - 6 + i * 6, yy - 3, 2, c(i % 2 ? 'r' : 'c'));
    } else if (t === 'crawler') {
      const yy = py - 10 + dy, leg = (f >> 3) % 2;
      for (let i = 0; i < 3; i++) { L(x, px - 6 + i * 6, yy + 6, px - 8 + i * 6 + leg * 2, py, 'k'); }
      poly(x, [[px - 10, yy + 8], [px - 7, yy], [px + 7, yy], [px + 10, yy + 8]], c('bd'));
      for (let i = 0; i < 5; i++) L(x, px - 8 + i * 4, yy + 1, px - 9 + i * 4, yy - 4, c('c'));
      R(x, px + e.face * 6, yy + 3, 2, 2, 'gb');
    } else if (t === 'weeper') {
      const yy = py - 16 + Math.sin(f / 14) * 3 + dy;
      C(x, px, yy + 6, 8, c('ob')); R(x, px - 8, yy - 2, 16, 4, c('bd'));
      R(x, px - 4, yy + 4, 3, 2, 'k'); R(x, px + 2, yy + 4, 3, 2, 'k'); R(x, px - 2, yy + 10, 4, 1, 'k');
      R(x, px - 3, yy + 6 + (f >> 2) % 6, 1, 2, 't2'); R(x, px + 3, yy + 6 + ((f >> 2) + 3) % 6, 1, 2, 't2');
      for (let i = -1; i <= 1; i++) R(x, px + i * 5, yy - 5, 1, 3, 'g');
    } else if (t === 'imp') {
      const yy = py - 12 + dy;
      C(x, px, yy + 6, 6, c('e')); C(x, px, yy + 7, 4, c('gb')); R(x, px - 3 + e.face, yy + 5, 2, 2, 'k'); R(x, px + 1 + e.face, yy + 5, 2, 2, 'k');
      L(x, px - 5, yy + 1, px - 7, yy - 3, c('c')); L(x, px + 5, yy + 1, px + 7, yy - 3, c('c'));
    }
  }

  drawBoss(x, b, g, cx, cy) {
    if (!b.visible && b.state !== 'windup') return;
    const px = Math.round(b.cx - cx), py = Math.round(b.y + b.h - cy), f = g.frame;
    const flash = b.flash > 0 || (b.state === 'windup' && b.t > b.dur('windup') - 12 && (f >> 1) % 2);
    const k = (c) => (flash ? 'w' : c);
    const st = b.state, wu = st === 'windup', act = st === 'active', face = b.face;
    if (b.dead && b.deathT > 100 && (f >> 1) % 2) return;
    if (b.state === 'windup' && b.atk === 'teleport' && !b.visible) return;
    x.save(); x.translate(px, py); if (face < 0) x.scale(-1, 1);
    const sink = b.dead ? Math.min(30, b.deathT / 4) : 0;
    x.translate(0, sink);
    const id = b.id;
    if (id === 'warden') {
      const lift = wu && (b.atk === 'slam') ? -1 : 0;
      R(x, -14, -22, 10, 22, k('s')); R(x, 4, -22, 10, 22, k('s')); R(x, -16, -3, 13, 3, 'k'); R(x, 3, -3, 13, 3, 'k');
      poly(x, [[-22, -50], [22, -50], [16, -20], [-16, -20]], k('gd')); R(x, -20, -48, 40, 3, k('g')); R(x, -2, -46, 4, 24, k('g'));
      for (let i = 0; i < 4; i++) R(x, -16 + i * 9, -30, 6, 2, 'gb');
      R(x, -10, -64, 20, 15, k('o')); R(x, -2, -60, 12, 3, f % 30 < 25 ? 'r' : 'k'); R(x, -12, -66, 24, 3, k('gd'));
      // bell on chain
      let bx = 30, by = -10;
      if (wu && b.atk === 'slam') { bx = 4; by = -78 - Math.sin(b.t / 4) * 2; }
      else if (act && b.atk === 'slam') { bx = 38; by = 0; }
      else if (wu && b.atk === 'sweep') { bx = -36; by = -34; }
      else if (act && b.atk === 'sweep') { bx = 48 - b.t * 2; by = -30; }
      else if (b.atk === 'charge' && (wu || act)) { bx = 26; by = -40; }
      L(x, 16, -44, bx, by - 18, 'od', 2);
      poly(x, [[bx - 12, by], [bx + 12, by], [bx + 8, by - 20], [bx - 8, by - 20]], k('g')); R(x, bx - 13, by - 2, 26, 3, k('gd')); R(x, bx - 2, by - 22, 4, 3, 'gd');
      L(x, bx - 6, by - 16, bx - 2, by - 4, 'k');
      void lift;
    } else if (id === 'mother') {
      for (let i = -3; i <= 3; i++) L(x, 0, -10, i * 12, 0, k('bd'), 3);
      poly(x, [[-14, -10], [14, -10], [8, -40], [-8, -40]], k('b'));
      poly(x, [[-9, -40], [9, -40], [6, -58], [-6, -58]], k('ol'));
      C(x, 0, -63, 6, k('ol')); R(x, 1, -64, 3, 2, 'k'); R(x, -3, -64, 2, 2, 'k'); R(x, -1, -59, 3, 1, 'b');
      for (let i = 0; i < 9; i++) { const a = -Math.PI + (i / 8) * Math.PI; C(x, Math.cos(a) * 12, -66 + Math.sin(a) * 10, 3, k(i % 2 ? 'r' : 'c')); }
      const reach = act && b.atk === 'sweep' ? 90 : wu && b.atk === 'sweep' ? -20 : 22;
      L(x, 6, -50, reach, -34 + Math.sin(f / 6) * 4, k('bd'), 2); L(x, -6, -50, -22, -30, k('bd'), 2);
      for (let i = 0; i < 6; i++) R(x, 6 + (reach - 6) * (i / 6), -46 + (i % 2) * 3 + ((reach < 30) ? i : 0), 2, 2, 'c');
      if (wu) for (let i = 0; i < 3; i++) R(x, -16 + ((f + i * 13) % 32), -20 - i * 9, 2, 2, 'gb');
    } else if (id === 'abbess') {
      const y0 = b.atk === 'dive' && act ? 0 : 0;
      poly(x, [[-10, -50 + y0], [10, -50 + y0], [18, 0], [10, -6], [4, 2], [-4, -6], [-12, 2], [-18, 0]], k('t'));
      L(x, -14, -2, -8, -46, 't2'); L(x, 14, -2, 8, -46, 't2');
      poly(x, [[-10, -50], [10, -50], [8, -66], [-8, -66]], k('t2')); R(x, -5, -62, 10, 10, k('ob')); R(x, -3, -59, 2, 3, 'k'); R(x, 1, -59, 2, 3, 'k'); R(x, -2, -54, 4, 1, 'k');
      R(x, -9, -67, 18, 2, k('ol'));
      const arm = wu ? -70 : -40; L(x, 8, -44, 20, arm + 10, k('t2'), 2); L(x, -8, -44, -20, arm + 10, k('t2'), 2);
      for (let i = 0; i < 4; i++) R(x, -12 + i * 8, ((f / 2 + i * 9) % 18), 1, 2, 't2');
    } else if (id === 'censer') {
      const sw = Math.sin(f / 25) * 6;
      L(x, sw * 0.2, -400, sw, -64, 'gd', 2);
      C(x, sw, -36, 26, k('gd')); C(x, sw, -36, 23, k('g')); R(x, sw - 26, -38, 52, 4, k('gd'));
      for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2 + f / 40; R(x, sw + Math.cos(a) * 14 - 2, -36 + Math.sin(a) * 14 - 2, 4, 4, (f + i * 5) % 20 < 10 ? 'e' : 'gb'); }
      poly(x, [[sw - 10, -62], [sw + 10, -62], [sw + 6, -70], [sw - 6, -70]], k('gb'));
      R(x, sw - 4, -12, 8, 6, k('gd'));
      if (b.phase > 0) for (let i = 0; i < 3; i++) R(x, sw - 20 + ((f * 2 + i * 15) % 40), -70 - ((f + i * 20) % 30), 3, 3, 's2');
    } else if (id === 'saint') {
      x.globalAlpha = b.visible ? 1 : 0.4;
      ring(x, 0, -52, 18, 'gb'); ring(x, 0, -52, 17, 'g');
      for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2 + f / 50; R(x, Math.cos(a) * 18 - 1, -52 + Math.sin(a) * 18 - 1, 3, 3, 'ol'); }
      poly(x, [[-8, -42], [8, -42], [14, 0], [-14, 0]], k('ol')); L(x, 0, -40, 0, -2, 'ob');
      R(x, -5, -56, 10, 13, k('ob')); R(x, -3, -52, 2, 2, 'k'); R(x, 1, -52, 2, 2, 'k'); R(x, -1, -48, 3, 4, 'k');
      const up = wu ? -1 : 0.4;
      for (const s of [-1, 1]) for (let j = 0; j < 2; j++) L(x, s * 6, -38 + j * 6, s * (18 + j * 4), -38 + j * 6 + up * 14, k('ob'), 1);
      x.globalAlpha = 1;
    } else if (id === 'vowmother') {
      const ph = b.phase;
      poly(x, [[-16, -50], [16, -50], [22, 0], [-22, 0]], k('bd')); poly(x, [[-10, -50], [10, -50], [12, -10], [-12, -10]], k('b'));
      R(x, -18, -4, 36, 4, k('k'));
      R(x, -6, -64, 12, 14, k('ol')); R(x, -3, -60, 2, 2, ph > 1 ? 'r' : 'k'); R(x, 2, -60, 2, 2, ph > 1 ? 'r' : 'k'); R(x, -2, -54, 5, 1, 'b');
      const n = 6 + ph * 4, rr = 10 + ph * 6;
      for (let i = 0; i < n; i++) { const a = -Math.PI + (i / (n - 1)) * Math.PI; L(x, 0, -62, Math.cos(a) * rr, -64 + Math.sin(a) * rr, k('c'), 2); C(x, Math.cos(a) * rr, -64 + Math.sin(a) * rr, 2, k('r')); }
      // thorn scythe
      let a = 0.4; if (wu && b.atk === 'sweep') a = -2.2; else if (act && b.atk === 'sweep') a = 0.8 + b.t * 0.05;
      const hx = 12, hy = -40, ex = hx + Math.cos(a) * 40, ey = hy + Math.sin(a) * 40;
      L(x, hx, hy, ex, ey, 'od', 2); L(x, ex, ey, ex - Math.sin(a) * 18, ey + Math.cos(a) * 18, k('ob'), 2);
      for (let i = 0; i < 5; i++) R(x, hx + Math.cos(a) * i * 8, hy + Math.sin(a) * i * 8 - 2, 1, 2, 'c');
    }
    x.restore();
    if (b.stagger > 0 && (f >> 3) % 2) text(x, 'RIPOSTE!', px, py - b.h - 14, 'gb', 1, 'center');
  }

  drawHazard(x, h, g, cx, cy, under) {
    const warn = h.t < h.warn, f = g.frame;
    const hx = Math.round(h.x - cx), hy = Math.round(h.y - cy);
    if (h.owner === 'player') {
      if (under || warn) return;
      if (h.kind === 'bell') { for (let r = 10; r < 96; r += 14) ring(x, hx + h.w / 2, hy + h.h - 30, r + (h.t - h.warn) * 4, 'gb'); }
      if (h.kind === 'redrain') { R(x, hx + 4, hy + h.h - 60 + (h.t - h.warn) * 6, 3, 14, 'r'); R(x, hx + 5, hy + h.h - 64 + (h.t - h.warn) * 6, 1, 4, 'w'); }
      return;
    }
    if (under && warn) {
      const c = (f >> 2) % 2 ? 'r' : 'gb';
      if (h.kind === 'spike') { for (let i = 0; i < h.w; i += 4) R(x, hx + i, hy + h.h - 2, 2, 2, c); }
      else { R(x, hx, hy, 1, h.h, c); R(x, hx + h.w - 1, hy, 1, h.h, c); if (h.warn - h.t < 15) { x.globalAlpha = 0.25; R(x, hx, hy, h.w, h.h, 'r'); x.globalAlpha = 1; } }
    } else if (!under && !warn) {
      if (h.kind === 'spike') { for (let i = 0; i < h.w; i += 6) poly(x, [[hx + i, hy + h.h], [hx + i + 3, hy + 2 + (i % 4)], [hx + i + 6, hy + h.h]], 'ob'); }
      else if (h.kind === 'beam') { R(x, hx, hy, h.w, h.h, 'gb'); R(x, hx + 4, hy, h.w - 8, h.h, 'w'); }
      else if (h.kind === 'rain') { R(x, hx + 3, hy, h.w - 6, h.h, 'c'); R(x, hx + 5, hy, 2, h.h, 'r'); }
    }
  }

  drawProj(x, p, g, cx, cy) {
    const px = Math.round(p.x - cx), py = Math.round(p.y - cy), f = g.frame;
    switch (p.type) {
      case 'thorn': L(x, px, py + 4, px + 8, py + 4, 'c', 2); R(x, px + 6, py + 3, 2, 2, 'r'); break;
      case 'fire': C(x, px + 4, py + 4, 4, 'e'); C(x, px + 4, py + 4, 2, 'gb'); break;
      case 'arrow': L(x, px, py + 1, px + 10, py + 1, 'ob'); R(x, p.vx > 0 ? px + 9 : px, py, 2, 3, 'ol'); break;
      case 'tear': C(x, px + 3, py + 3, 3, 'ob'); R(x, px + 2, py + 1, 2, 2, 'w'); break;
      case 'orb': ring(x, px + 5, py + 5, 5, 'gb'); C(x, px + 5, py + 5, 2 + (f >> 3) % 2, 'g'); break;
      case 'petal': R(x, px, py + 2, 8, 4, 'c'); R(x, px + 2, py, 4, 8, 'r'); break;
      case 'shock': for (let i = 0; i < 3; i++) R(x, px + i * 4, py + p.h - 4 - ((f + i * 3) % 8), 3, 4, 'ob'); break;
      case 'wave': poly(x, [[px, py + p.h], [px + p.w / 2, py], [px + p.w, py + p.h]], 't2'); R(x, px + p.w / 2 - 1, py + 2, 2, 3, 'ol'); break;
      case 'lance': L(x, px, py + 2, px + p.w, py + 2, 'c', 2); R(x, p.vx > 0 ? px + p.w - 4 : px, py, 4, 5, 'r'); break;
      default: R(x, px, py, p.w, p.h, 'r');
    }
  }

  drawShrine(x, sx, sy, g) {
    const on = !!g.s.shrines[g.room.id], f = g.frame;
    R(x, sx - 14, sy - 6, 28, 6, 'gd'); R(x, sx - 10, sy - 26, 20, 20, 'od'); R(x, sx - 12, sy - 28, 24, 3, 'g');
    poly(x, [[sx - 7, sy - 28], [sx + 7, sy - 28], [sx + 5, sy - 40], [sx - 5, sy - 40]], 'g'); L(x, sx - 2, sy - 38, sx + 1, sy - 30, 'k');
    for (const dx of [-12, 12]) { R(x, sx + dx - 1, sy - 12, 3, 6, 'ol'); R(x, sx + dx, sy - 15, 1, 3, (f >> 3) % 2 ? 'gb' : 'e'); }
    if (on) { R(x, sx - 1, sy - 48 - ((f >> 3) % 2), 3, 6, 'r'); R(x, sx, sy - 46, 1, 3, 'gb'); }
  }
  drawNpc(x, n, g, cx, cy) {
    const sh = this.hum[n.id], fr = sh.idle[Math.floor(g.frame / 40) % 2];
    const px = Math.round(n.x - cx), py = Math.round(n.y - cy);
    x.save(); x.translate(px, py); if (g.player.cx < n.x) x.scale(-1, 1); x.drawImage(fr.cv, -OX, -OY); x.restore();
    if (n.id === 'marrow') { R(x, px + 10, py - 10, 22, 10, 'gd'); R(x, px + 12, py - 12, 4, 2, 'r'); R(x, px + 18, py - 12, 4, 2, 'gb'); R(x, px + 24, py - 12, 4, 2, 'ob'); }
    if (n.id === 'ashkettle') { R(x, px - 30, py - 12, 16, 12, 'od'); R(x, px - 28, py - 16, 12, 4, (g.frame >> 3) % 2 ? 'e' : 'gb'); }
    if (Math.abs(g.player.cx - n.x) < 60) text(x, NPCS[n.id].name, px, py - 40, 'ob', 1, 'center');
  }
  drawItem(x, it, g, cx, cy) {
    const px = Math.round(it.x - cx), py = Math.round(it.y - cy - 8 + Math.sin(g.frame / 15) * 2), d = ITEMS[it.id];
    const c = { relic: 'gb', bead: 'r', prayer: 'g', bone: 'ol', heart: 'c', vial: 'r' }[d.kind];
    if ((g.frame >> 4) % 2) ring(x, px, py, 7, 'gd');
    if (d.kind === 'bone') { R(x, px - 1, py - 5, 2, 10, 'ol'); R(x, px - 3, py - 6, 6, 2, 'ol'); R(x, px - 3, py + 4, 6, 2, 'ol'); R(x, px - 2, py, 4, 1, 'r'); }
    else if (d.kind === 'vial') { R(x, px - 3, py - 3, 6, 8, 'ob'); R(x, px - 1, py - 6, 2, 3, 'gd'); }
    else if (d.kind === 'heart') { C(x, px - 2, py - 1, 3, 'c'); C(x, px + 2, py - 1, 3, 'c'); poly(x, [[px - 5, py], [px + 5, py], [px, py + 6]], 'c'); }
    else { C(x, px, py, 4, c); C(x, px - 1, py - 1, 1, 'w'); }
  }
  drawGuilt(x, gx, gy, f) {
    x.globalAlpha = 0.75 + Math.sin(f / 10) * 0.2;
    poly(x, [[gx - 7, gy + 16], [gx + 7, gy + 16], [gx + 4, gy], [gx - 4, gy]], 'k'); C(x, gx, gy - 3, 4, 'k');
    R(x, gx + 1, gy - 4, 2, 1, 'r'); for (let i = 0; i < 3; i++) R(x, gx - 6 + ((f + i * 9) % 12), gy + 10 - ((f / 2 + i * 7) % 24), 1, 2, 'c');
    x.globalAlpha = 1;
  }

  drawLighting(x, g, cx, cy, z) {
    const l = this.light, lx = l.getContext('2d');
    lx.globalCompositeOperation = 'source-over'; lx.clearRect(0, 0, VIEW_W, VIEW_H);
    lx.fillStyle = 'rgba(6,2,3,0.62)'; lx.fillRect(0, 0, VIEW_W, VIEW_H);
    lx.globalCompositeOperation = 'destination-out';
    const hole = (px, py, r) => { for (const [k, a] of [[1, 0.25], [0.72, 0.45], [0.45, 0.8]]) { lx.fillStyle = 'rgba(0,0,0,' + a + ')'; C(lx, px, py, Math.round(r * k), lx.fillStyle); } };
    const p = g.player; hole(p.cx - cx, p.y + 10 - cy, 72);
    const b = g.room.built;
    if (b.shrine) hole(b.shrine.x - cx, b.shrine.y - 30 - cy, 70);
    if (b.npc) hole(b.npc.x - cx, b.npc.y - 20 - cy, 40);
    for (let i = 0; i < 5; i++) hole(60 + i * 130 - cx * 0.85 + 11, 40 - cy * 0.85 + 135, 30);
    for (const pr of g.projs) if (pr.type === 'fire' || pr.type === 'orb' || pr.type === 'lance') hole(pr.x - cx, pr.y - cy, 20);
    for (const h of g.hazards) if (h.t >= h.warn && h.kind === 'beam') hole(h.x + h.w / 2 - cx, h.y + h.h / 2 - cy, 60);
    if (g.boss && g.bossArmed) hole(g.boss.cx - cx, g.boss.cy - cy, 90);
    for (const it of g.items) hole(it.x - cx, it.y - cy, 26);
    x.drawImage(l, 0, 0);
    x.globalCompositeOperation = 'soft-light'; x.fillStyle = z.tint; x.globalAlpha = 0.5; x.fillRect(0, 0, VIEW_W, VIEW_H);
    x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
    // vignette
    x.fillStyle = 'rgba(0,0,0,0.35)'; x.fillRect(0, 0, VIEW_W, 3); x.fillRect(0, VIEW_H - 3, VIEW_W, 3); x.fillRect(0, 0, 3, VIEW_H); x.fillRect(VIEW_W - 3, 0, 3, VIEW_H);
  }

  drawHud(x, g) {
    const p = g.player;
    // health
    const hw = Math.round(p.maxHp * 0.9);
    R(x, 8, 8, hw + 4, 8, 'k'); R(x, 9, 9, hw + 2, 6, 'gd'); R(x, 10, 10, hw, 4, 'bd');
    R(x, 10, 10, Math.max(0, Math.round((p.hp / p.maxHp) * hw)), 4, 'c'); R(x, 10, 10, Math.max(0, Math.round((p.hp / p.maxHp) * hw)), 1, 'r');
    // fervour (guilt caps it)
    const fw = 90; R(x, 8, 17, fw + 4, 6, 'k'); R(x, 10, 18, fw, 4, 'd2');
    R(x, 10, 18, Math.round((p.fervour / 100) * fw), 4, 'g'); R(x, 10, 18, Math.round((p.fervour / 100) * fw), 1, 'gb');
    if (g.guilt) { R(x, 10 + Math.round(fw * g.maxFervour / 100), 18, fw - Math.round(fw * g.maxFervour / 100), 4, 'k'); text(x, 'GUILT', 106, 18, 'c'); }
    // crown icon
    C(x, 8, 12, 6, 'k'); C(x, 8, 12, 5, 'bd'); for (let i = -1; i <= 1; i++) R(x, 7 + i * 3, 6, 1, 3, 'g');
    // flasks
    for (let i = 0; i < g.s.maxFlasks; i++) { const fx = 10 + i * 8, full = i < g.s.flasks; R(x, fx, 26, 5, 7, full ? 'c' : 'd2'); R(x, fx + 1, 24, 3, 2, 'gd'); if (full) R(x, fx + 1, 27, 1, 3, 'r'); }
    // prayer
    if (g.s.prayer) { const pr = PRAYERS[g.s.prayer]; text(x, pr.name + ' ' + g.prayerCost(g.s.prayer), 10, 37, p.fervour >= g.prayerCost(g.s.prayer) ? 'gb' : 'o'); }
    // obols
    C(x, VIEW_W - 14, 14, 4, 'gd'); C(x, VIEW_W - 14, 14, 3, 'g'); R(x, VIEW_W - 15, 13, 2, 2, 'gb');
    text(x, String(g.s.obols), VIEW_W - 22, 12, 'gb', 1, 'right');
    // boss bar
    const b = g.boss;
    if (b && g.bossArmed && !b.dead) {
      const bw = 300, bx = (VIEW_W - bw) / 2, by = VIEW_H - 22;
      text(x, b.d.name, VIEW_W / 2, by - 8, 'ol', 1, 'center');
      R(x, bx - 2, by - 1, bw + 4, 7, 'k'); R(x, bx, by, bw, 5, 'bd'); R(x, bx, by, Math.round((b.hp / b.maxHp) * bw), 5, 'c'); R(x, bx, by, Math.round((b.hp / b.maxHp) * bw), 1, 'r');
      for (const ph of b.d.phases.slice(1)) R(x, bx + Math.round(ph.hpBelow * bw), by - 1, 1, 7, 'gb');
      if (b.state === 'intro') { text(x, b.d.name, VIEW_W / 2, 90, 'ol', 2, 'center'); }
    }
    // room name
    if (this.roomNameT > 0) {
      this.roomNameT--;
      const name = g.room.def.feat.name || ZONES[g.room.zone].name;
      if ((this.roomNameT > 20 || this.roomNameT % 4 < 2)) { text(x, name, VIEW_W / 2, 40, 'ob', 1, 'center'); text(x, ZONES[g.room.zone].name, VIEW_W / 2, 48, 'gd', 1, 'center'); }
    }
    // toasts
    g.toasts.forEach((t, i) => { const lines = wrap(t.text, 360); lines.forEach((ln, j) => text(x, ln, VIEW_W / 2, 60 + i * 18 + j * 7, 'gb', 1, 'center')); });
    // prompt
    const pr = g.nearInteractable();
    if (pr) text(x, '[' + (g.keyName ? g.keyName('interact') : 'UP') + '] ' + pr, Math.round(p.cx - g.camX), Math.round(p.y - g.camY - 14), 'ol', 1, 'center');
    if (p.state === 'dead') { x.fillStyle = 'rgba(30,0,4,' + Math.min(0.75, (g.deadT || 0) / 80) + ')'; x.fillRect(0, 0, VIEW_W, VIEW_H); text(x, 'YOUR PENANCE CONTINUES', VIEW_W / 2, 120, 'c', 2, 'center'); }
  }
}

function hashTiles(t) { let h = 0; for (let i = 0; i < t.length; i++) h = (h * 31 + t[i]) | 0; return h; }

export function playerFrame(p, g) {
  const t = p.t, a = p.anim;
  switch (p.state) {
    case 'idle': return ['idle', Math.floor(p.animT / 14) % 4];
    case 'run': return ['run', Math.floor(p.animT / 5) % 8];
    case 'jump': return ['jump', p.vy < -3 ? 0 : 1];
    case 'fall': return ['fall', Math.floor(p.animT / 8) % 2];
    case 'atk': { const c = COMBO[p.combo]; return [a, t < c.wind / 2 ? 0 : t < c.wind ? 1 : t < c.wind + c.act ? 2 : 3]; }
    case 'charge': return ['charge', Math.floor(t / 8) % 2];
    case 'heavy': return ['heavy', t < 4 ? 0 : t < 8 ? 1 : t < 14 ? 2 : 3];
    case 'dodge': return ['dodge', t < 4 ? 0 : t < 18 ? 1 : 2];
    case 'parry': return ['parry', t < 4 ? 0 : t < 12 ? 1 : 2];
    case 'parryOk': return ['parry', 2];
    case 'hurt': return ['hurt', Math.floor(t / 6) % 2];
    case 'dead': return ['death', Math.min(5, Math.floor((g.deadT || 0) / 8))];
    case 'plunge': return ['plunge', 0];
    case 'plungeLand': return ['plunge', 1];
    case 'ledge': return ['ledge', 0];
    case 'mantle': return ['ledge', t < 6 ? 0 : 1];
    case 'ladder': case 'wall': return ['ladder', Math.floor(Math.abs(p.y) / 6) % 4];
    case 'flask': return ['flask', t < 10 ? 0 : t < 28 ? 1 : 2];
    case 'prayer': return ['prayer', Math.min(2, Math.floor(t / 6))];
    case 'riposte': return ['riposte', t < 6 ? 0 : t < 10 ? 1 : t < 16 ? 2 : 3];
    default: return ['idle', 0];
  }
}
