// The Thornbound: movement + combat state machine. Headless (uses game `g` for room, events, abilities).
import { T, TILE } from './data.js';
import { GRAV, MAX_FALL, moveBody, tileAt, isSolid, rectHitsSolid } from './physics.js';
import { approach } from './util.js';

export const P = {
  RUN: 2.25, ACC: 0.45, AIR_ACC: 0.32, JUMP: 7.1, DJUMP: 6.4, COYOTE: 6, BUFFER: 7,
  DODGE_T: 24, DODGE_V: 4.6, IFRAMES_DODGE: 16, PARRY_WIN: 11, PARRY_T: 30, HURT_T: 18, INVULN: 60,
};
export const COMBO = [
  { wind: 5, act: 5, rec: 13, dmg: 10, reach: 30, kb: 2.5, hs: 4 },
  { wind: 4, act: 5, rec: 13, dmg: 11, reach: 32, kb: 2.5, hs: 4 },
  { wind: 8, act: 6, rec: 22, dmg: 18, reach: 38, kb: 5.5, hs: 6 },
];

export class Player {
  constructor(x, y) {
    this.w = 12; this.h = 28; this.x = x; this.y = y; this.vx = 0; this.vy = 0; this.face = 1;
    this.onGround = false; this.state = 'idle'; this.t = 0; this.combo = 0; this.buffer = 0; this.jumpBuf = 0;
    this.coyote = 0; this.canDouble = false; this.invuln = 0; this.hold = 0; this.swing = 0; this.riposteTarget = null;
    this.hp = 100; this.maxHp = 100; this.fervour = 0; this.flashT = 0; this.anim = 'idle'; this.animT = 0; this.mover = null;
    this.hangX = 0; this.hangY = 0; this.veil = 0; this.dropT = 0; this.landT = 0;
  }
  get cx() { return this.x + this.w / 2; }
  get bottom() { return this.y + this.h; }
  set(state) { if (this.state !== state) { this.state = state; this.t = 0; } }
  canAct() { return ['idle', 'run', 'jump', 'fall'].includes(this.state); }
  hurtbox() {
    if (this.state === 'dodge') return { x: this.x, y: this.y + this.h - 14, w: this.w, h: 14 };
    return { x: this.x, y: this.y, w: this.w, h: this.h };
  }
  isInvulnerable(g) {
    if (this.invuln > 0 || this.state === 'dead' || this.state === 'riposte' || this.state === 'parryOk') return true;
    if (this.state === 'dodge' && this.t < (g && g.relics && g.relics.sandal ? P.IFRAMES_DODGE + 6 : P.IFRAMES_DODGE)) return true;
    return !!(g && g.debug && g.debug.ghost);
  }
  parryActive(g) {
    const win = P.PARRY_WIN + (g && g.equippedHas && g.equippedHas('patience') ? 6 : 0);
    return this.state === 'parry' && this.t < win;
  }

  // Active melee hitbox this frame, or null.
  attackBox() {
    const f = this.face;
    if (this.state.startsWith('atk')) {
      const a = COMBO[this.combo];
      if (this.t >= a.wind && this.t < a.wind + a.act) {
        const bx = f > 0 ? this.x + this.w - 2 : this.x + 2 - a.reach;
        return { x: bx, y: this.y - 4, w: a.reach, h: this.h + 2, dmg: a.dmg, kb: a.kb, hs: a.hs, kind: 'light', id: this.swing };
      }
    } else if (this.state === 'heavy') {
      if (this.t >= 6 && this.t < 14) {
        const r = 46; const bx = f > 0 ? this.x + this.w - 2 : this.x + 2 - r;
        return { x: bx, y: this.y - 10, w: r, h: this.h + 10, dmg: 32, kb: 7, hs: 8, kind: 'heavy', id: this.swing };
      }
    } else if (this.state === 'plunge') {
      return { x: this.x - 4, y: this.y + this.h - 8, w: this.w + 8, h: 14, dmg: 14, kb: 2, hs: 4, kind: 'plunge', id: this.swing };
    } else if (this.state === 'plungeLand' && this.t < 4) {
      const r = this.quake ? 56 : 36;
      return { x: this.cx - r, y: this.y + 6, w: r * 2, h: this.h - 4, dmg: 22, kb: 6, hs: 6, kind: 'quake', id: this.swing };
    } else if (this.state === 'riposte' && this.t >= 10 && this.t < 14) {
      const r = 40; const bx = f > 0 ? this.x + this.w - 2 : this.x + 2 - r;
      return { x: bx, y: this.y - 6, w: r, h: this.h + 6, dmg: 30, kb: 6, hs: 14, kind: 'riposte', id: this.swing };
    }
    return null;
  }

  hurt(g, dmg, fromX) {
    if (this.isInvulnerable(g)) return false;
    this.hp -= dmg;
    if (g.debug && g.debug.god && this.hp < 1) this.hp = 1;
    this.face = fromX > this.cx ? 1 : -1;
    this.vx = -this.face * 3.2; this.vy = -3; this.invuln = P.INVULN;
    g.fx('blood', this.cx, this.y + 10, 10); g.shake(5); g.sfx('hurt'); g.hitstop(5);
    if (this.hp <= 0) { this.hp = 0; this.set('dead'); this.vx = 0; g.onPlayerDeath(); }
    else this.set('hurt');
    return true;
  }

  update(g, inp) {
    const room = g.room, ab = g.abilities;
    this.t++; this.animT++;
    if (this.invuln > 0) this.invuln--;
    if (this.veil > 0) this.veil--;
    if (this.dropT > 0) this.dropT--;
    if (inp.pressed.jump) this.jumpBuf = P.BUFFER; else if (this.jumpBuf > 0) this.jumpBuf--;
    if (inp.pressed.attack) this.buffer = 8; else if (this.buffer > 0) this.buffer--;
    this.hold = inp.attack ? this.hold + 1 : 0;
    const dir = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
    const opts = { passThorns: this.state === 'dodge' && ab.dash, dropThrough: this.dropT > 0, onLadder: this.state === 'ladder' };
    let gravity = true, control = 0;

    switch (this.state) {
      case 'idle': case 'run': case 'jump': case 'fall': {
        control = this.onGround ? P.ACC : P.AIR_ACC;
        if (dir) this.face = dir;
        // actions
        if (inp.pressed.attack && !this.onGround && inp.down) { this.swing++; this.set('plunge'); this.vx = 0; this.vy = 9; g.sfx('swing'); break; }
        if (this.buffer && this.riposteTarget && this.riposteTarget.stagger > 0 && Math.abs(this.riposteTarget.cx - this.cx) < 56) {
          this.buffer = 0; this.swing++; this.face = this.riposteTarget.cx > this.cx ? 1 : -1; this.set('riposte'); this.vx = 0; g.sfx('riposte'); break;
        }
        if (this.buffer) { this.buffer = 0; this.combo = 0; this.swing++; this.set('atk'); g.sfx('swing'); break; }
        if (this.hold > 18 && this.onGround) { this.set('charge'); break; }
        if (inp.pressed.dodge && this.onGround) { this.set('dodge'); this.vx = this.face * P.DODGE_V; g.sfx('dodge'); g.fx('dust', this.cx, this.bottom, 6); break; }
        if (inp.pressed.parry) { this.set('parry'); this.vx *= 0.3; g.sfx('parryTry'); break; }
        if (inp.pressed.flask && this.onGround && g.flasks > 0 && this.hp < this.maxHp) { this.set('flask'); this.vx = 0; break; }
        if (inp.pressed.prayer && g.castPrayer(true)) { this.set('prayer'); this.vx = 0; break; }
        // ladders
        const lad = this.ladderUnder(room, inp);
        if (lad !== null) { this.set('ladder'); this.x = lad * TILE + 8 - this.w / 2; this.vx = 0; this.vy = 0; break; }
        // jumping
        if (this.onGround) { this.coyote = P.COYOTE; this.canDouble = true; } else if (this.coyote > 0) this.coyote--;
        if (this.jumpBuf && inp.down && this.onGround && this.onOneWay(room)) { this.jumpBuf = 0; this.dropT = 10; this.y += 1; }
        else if (this.jumpBuf && this.coyote > 0) { this.jumpBuf = 0; this.coyote = 0; this.vy = -P.JUMP; this.onGround = false; g.sfx('jump'); g.fx('dust', this.cx, this.bottom, 4); }
        else if (this.jumpBuf && !this.onGround && ab.djump && this.canDouble) { this.jumpBuf = 0; this.canDouble = false; this.vy = -P.DJUMP; g.sfx('djump'); g.fx('ember', this.cx, this.bottom, 8); }
        if (!inp.jump && this.vy < -2.5) this.vy += 0.5; // variable jump height
        // wall cling (Thorn Grip)
        if (!this.onGround && ab.climb && dir && this.wallClimbable(room, dir)) { this.face = dir; this.set('wall'); this.vx = 0; this.vy = 0; break; }
        // ledge grab
        if (!this.onGround && this.vy > 0 && dir && this.tryLedge(room, dir)) break;
        this.vx = approach(this.vx, dir * P.RUN, control);
        if (this.onGround) this.set(dir ? 'run' : 'idle'); else this.set(this.vy < 0 ? 'jump' : 'fall');
        break;
      }
      case 'atk': {
        const a = COMBO[this.combo];
        this.vx = approach(this.vx, 0, 0.35);
        if (this.t === a.wind) this.vx = this.face * (this.onGround ? 1.6 : 0.6);
        if (!this.onGround) gravity = true;
        if (this.t >= a.wind + a.act && this.buffer && this.combo < 2) { this.buffer = 0; this.combo++; this.swing++; this.t = 0; if (dir) this.face = dir; g.sfx('swing'); }
        else if (this.t >= a.wind + a.act + a.rec) this.set(this.onGround ? 'idle' : 'fall');
        else if (this.t >= a.wind + a.act + 4 && inp.pressed.dodge && this.onGround) { this.set('dodge'); this.vx = this.face * P.DODGE_V; }
        break;
      }
      case 'charge': {
        this.vx = approach(this.vx, 0, 0.5);
        const need = g.sword.charged ? 26 : 40;
        if (this.t % 6 === 0) g.fx('ember', this.cx + this.face * 10, this.y + 8, 1);
        if (!inp.attack) { if (this.t >= need) { this.swing++; this.set('heavy'); g.sfx('heavy'); } else this.set('idle'); }
        if (this.t === need) g.sfx('charged');
        break;
      }
      case 'heavy':
        if (this.t === 5) this.vx = this.face * 2.6;
        this.vx = approach(this.vx, 0, 0.25);
        if (this.t > 34) this.set('idle');
        break;
      case 'plunge':
        this.vx = 0; this.vy = 9; gravity = false;
        if (this.onGround) { this.swing++; this.quake = !!g.sword.quake; this.set('plungeLand'); g.shake(6); g.fx('dust', this.cx, this.bottom, 14); g.sfx('quake'); }
        break;
      case 'plungeLand': this.vx = 0; if (this.t > 18) this.set('idle'); break;
      case 'dodge': {
        this.vx = approach(this.vx, this.face * 1.2, 0.12);
        if (this.t % 4 === 0) g.fx('dust', this.cx, this.bottom, 1);
        if (this.t >= P.DODGE_T) {
          // stay low if a ceiling would crush the full-height box
          if (rectHitsSolid(room, this.x, this.y, this.w, this.h, opts)) { this.t = P.DODGE_T - 2; this.vx = this.face * 1.5; }
          else this.set('idle');
        }
        break;
      }
      case 'parry': this.vx = approach(this.vx, 0, 0.4); if (this.t >= P.PARRY_T) this.set('idle'); break;
      case 'parryOk':
        this.vx = approach(this.vx, 0, 0.3);
        if (this.buffer && this.t > 3 && this.riposteTarget && this.riposteTarget.stagger > 0 && Math.abs(this.riposteTarget.cx - this.cx) < 56) {
          this.buffer = 0; this.swing++; this.face = this.riposteTarget.cx > this.cx ? 1 : -1; this.set('riposte'); g.sfx('riposte'); break;
        }
        if (this.t >= 14) this.set('idle');
        break;
      case 'riposte':
        this.vx = 0;
        if (this.t >= 30) { this.set('idle'); this.riposteTarget = null; }
        break;
      case 'hurt': this.vx = approach(this.vx, 0, 0.15); if (this.t >= P.HURT_T) this.set('idle'); break;
      case 'dead': this.vx = approach(this.vx, 0, 0.2); break;
      case 'flask':
        if (this.t === 24) { g.drinkFlask(); }
        if (this.t >= 38) this.set('idle');
        break;
      case 'prayer':
        if (this.t === 12) g.castPrayer(false);
        if (this.t >= 30) this.set('idle');
        break;
      case 'ladder': {
        gravity = false; this.vx = 0;
        const v = (inp.down ? 1 : 0) - (inp.up ? 1 : 0);
        this.vy = v * 1.5;
        const tx = Math.floor(this.cx / TILE);
        if (this.jumpBuf) { this.jumpBuf = 0; this.vy = -4.5; this.vx = dir * 1.5; this.set('jump'); break; }
        if (dir && !v) { this.set('fall'); this.vx = dir * 1.2; break; }
        // reached the top
        const headRow = Math.floor((this.y + this.h - 1 + this.vy) / TILE);
        if (v < 0 && tileAt(room, tx, headRow) !== T.LADDER && tileAt(room, tx, headRow + 1) === T.LADDER && this.bottom + this.vy <= (headRow + 1) * TILE) {
          this.y = (headRow + 1) * TILE - this.h; this.vy = 0; this.set('idle'); break;
        }
        const feetRow = Math.floor((this.bottom + 1) / TILE);
        if (v > 0 && tileAt(room, tx, feetRow) !== T.LADDER && tileAt(room, tx, Math.floor((this.y + 4) / TILE)) !== T.LADDER) { this.set('fall'); break; }
        if (v > 0 && this.onGround && !isOneWayTile(room, tx, feetRow) && isSolid(tileAt(room, tx, feetRow))) { this.set('idle'); break; }
        break;
      }
      case 'wall': {
        gravity = false; this.vx = 0;
        const v = (inp.down ? 1 : 0) - (inp.up ? 1 : 0);
        this.vy = v * 1.3;
        if (this.jumpBuf) { this.jumpBuf = 0; this.vy = -P.JUMP * 0.9; this.vx = -this.face * 2.6; this.face = -this.face; this.canDouble = true; this.set('jump'); g.sfx('jump'); break; }
        if (!this.wallClimbable(room, this.face)) {
          // ran out of wall above: mantle onto it
          if (v < 0 && this.tryMantleTop(room)) break;
          this.set('fall'); break;
        }
        if (dir === -this.face) { this.set('fall'); this.vx = dir; break; }
        break;
      }
      case 'ledge':
        gravity = false; this.vx = 0; this.vy = 0; this.x = this.hangX; this.y = this.hangY;
        if (this.t > 6 && (inp.up || this.jumpBuf)) { this.jumpBuf = 0; this.set('mantle'); g.sfx('step'); }
        else if (this.t > 6 && inp.down) { this.set('fall'); this.y += 4; }
        break;
      case 'mantle':
        gravity = false; this.vx = 0; this.vy = 0;
        if (this.t >= 12) {
          const tx = this.face > 0 ? Math.floor((this.x + this.w + 2) / TILE) : Math.floor((this.x - 2) / TILE);
          this.x = this.face > 0 ? tx * TILE + 1 : tx * TILE + TILE - this.w - 1;
          this.y = this.ledgeTop - this.h; this.set('idle'); this.onGround = true;
        }
        break;
    }
    if (gravity && this.state !== 'ledge' && this.state !== 'mantle') this.vy = Math.min(this.vy + GRAV, MAX_FALL);
    if (this.state === 'dead' && this.onGround) this.vy = 0;
    const h0 = this.h;
    if (this.state !== 'ledge' && this.state !== 'mantle') {
      opts.onLadder = this.state === 'ladder';
      const wasAir = !this.onGround;
      moveBody(this, room, opts);
      if (wasAir && this.onGround && this.vyPrev > 5) { g.fx('dust', this.cx, this.bottom, 6); g.sfx('land'); this.landT = 6; }
    }
    this.h = h0;
    this.vyPrev = this.vy || this.vyPrev * 0.5;
    if (this.landT > 0) this.landT--;
    this.anim = this.animName();
  }

  animName() {
    switch (this.state) {
      case 'atk': return 'atk' + (this.combo + 1);
      case 'plungeLand': return 'plunge';
      case 'parryOk': return 'parry';
      case 'mantle': return 'ledge';
      case 'wall': return 'ladder';
      default: return this.state;
    }
  }

  onOneWay(room) {
    const row = Math.round(this.bottom / TILE);
    const x0 = Math.floor(this.x / TILE), x1 = Math.floor((this.x + this.w - 0.01) / TILE);
    let any = false;
    for (let tx = x0; tx <= x1; tx++) { const v = tileAt(room, tx, row); if (isSolid(v)) return false; if (isOneWayTile(room, tx, row)) any = true; }
    return any;
  }
  ladderUnder(room, inp) {
    const tx = Math.floor(this.cx / TILE);
    if (inp.up) {
      const ty = Math.floor((this.y + this.h / 2) / TILE);
      if (tileAt(room, tx, ty) === T.LADDER || tileAt(room, tx, ty + 1) === T.LADDER && !this.onGround) return tx;
    }
    if (inp.down && this.onGround) {
      const ty = Math.round(this.bottom / TILE);
      if (tileAt(room, tx, ty) === T.LADDER && Math.abs(this.cx - (tx * TILE + 8)) < 7) { this.y += 2; return tx; }
    }
    return null;
  }
  wallClimbable(room, dir) {
    const tx = dir > 0 ? Math.floor((this.x + this.w + 1) / TILE) : Math.floor((this.x - 1) / TILE);
    const ty0 = Math.floor((this.y + 4) / TILE), ty1 = Math.floor((this.y + this.h - 4) / TILE);
    for (let ty = ty0; ty <= ty1; ty++) if (tileAt(room, tx, ty) === T.CLIMB) return true;
    return false;
  }
  tryMantleTop(room) {
    const tx = this.face > 0 ? Math.floor((this.x + this.w + 1) / TILE) : Math.floor((this.x - 1) / TILE);
    for (let ty = Math.floor(this.y / TILE) - 1; ty <= Math.floor(this.bottom / TILE); ty++) {
      if (isSolid(tileAt(room, tx, ty)) && !isSolid(tileAt(room, tx, ty - 1)) && !isSolid(tileAt(room, tx, ty - 2))) {
        this.ledgeTop = ty * TILE; this.hangX = this.x; this.hangY = this.y; this.set('mantle'); return true;
      }
    }
    return false;
  }
  tryLedge(room, dir) {
    const tx = dir > 0 ? Math.floor((this.x + this.w + 1) / TILE) : Math.floor((this.x - 1) / TILE);
    const handY = this.y + 2;
    const ty = Math.floor(handY / TILE);
    const top = ty * TILE;
    if (handY - top > 7) return false;
    if (ty < 2 || ty >= room.h - 1) return false; // never grab the room's own ceiling/floor edge
    const v = tileAt(room, tx, ty);
    if (!(v === T.SOLID || v === T.BREAK || v === T.CLIMB)) return false;
    if (isSolid(tileAt(room, tx, ty - 1)) || isSolid(tileAt(room, tx, ty - 2))) return false;
    if (tileAt(room, tx, ty - 1) === T.PLAT) return false;
    const ownTx = dir > 0 ? Math.floor((this.x + this.w - 1) / TILE) : Math.floor(this.x / TILE);
    if (isSolid(tileAt(room, ownTx, ty - 1))) return false;
    this.face = dir; this.ledgeTop = top; this.hangX = this.x; this.hangY = top - 2; this.set('ledge');
    return true;
  }
}

function isOneWayTile(room, tx, ty) {
  const v = tileAt(room, tx, ty);
  return v === T.PLAT || (v === T.LADDER && tileAt(room, tx, ty - 1) !== T.LADDER);
}
