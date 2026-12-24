// Enemies and bosses. Each exposes update(g), attacks(), and a body box. Headless.
import { ENEMIES, BOSSES, BOSS_ATTACKS, ZONES, FLOOR_Y, TILE, T } from './data.js';
import { GRAV, MAX_FALL, moveBody, tileAt, isSolid } from './physics.js';
import { approach, clamp } from './util.js';

const FLOOR_PX = FLOOR_Y * TILE;

export class Enemy {
  constructor(type, x, y, rnd) {
    const d = ENEMIES[type];
    this.type = type; this.d = d; this.w = d.w; this.h = d.h;
    this.x = x - d.w / 2; this.y = y - d.h; this.vx = 0; this.vy = 0; this.face = -1;
    this.hp = d.hp; this.maxHp = d.hp; this.state = d.ambush ? 'hidden' : 'idle'; this.t = Math.floor((rnd || Math.random)() * 40);
    this.stagger = 0; this.flash = 0; this.lastHit = -1; this.dead = false; this.deathT = 0; this.combo = 0;
    this.homeY = this.y - (d.fly ? 40 : 0); if (d.fly) this.y = this.homeY;
    this.rnd = rnd || Math.random; this.blockT = 0; this.swoop = null;
  }
  get cx() { return this.x + this.w / 2; }
  get cy() { return this.y + this.h / 2; }
  body() { return { x: this.x, y: this.y, w: this.w, h: this.h }; }
  set(s) { this.state = s; this.t = 0; }
  isHittable() { return !this.dead && this.state !== 'hidden'; }

  attacks() {
    const d = this.d, out = [];
    if (this.dead || this.stagger > 0) return out;
    if (this.state === 'attack') {
      if (d.ai === 'melee' || d.ai === 'heavy' || d.ai === 'shield') {
        if (this.t < d.active) {
          const r = d.reach + 4; const bx = this.face > 0 ? this.x + this.w - 4 : this.x + 4 - r;
          out.push({ x: bx, y: this.y - 2, w: r, h: this.h + 2, dmg: d.dmg, parry: true, src: this });
        }
      } else if (d.ai === 'flyer' || d.ai === 'hopper') {
        out.push({ x: this.x, y: this.y, w: this.w, h: this.h, dmg: d.dmg, parry: true, src: this });
      }
    }
    return out;
  }

  // Returns 'blocked' | 'hit' | 'dead'
  takeHit(g, dmg, kind, fromX, kb) {
    const front = (fromX > this.cx) === (this.face > 0);
    if (this.d.shield && front && this.stagger <= 0 && (kind === 'light' || kind === 'plunge') && this.state !== 'attack') {
      this.blockT = 12; g.fx('spark', this.cx + this.face * 8, this.y + 12, 6); g.sfx('block');
      if (this.state !== 'windup') { this.set('windup'); }
      return 'blocked';
    }
    this.hp -= dmg; this.flash = 6;
    const push = (fromX < this.cx ? 1 : -1) * kb / (this.d.weight || 1);
    this.vx = push; if (!this.d.fly) this.vy = -Math.min(2, kb * 0.3);
    if (this.state === 'hidden') this.set('idle');
    if (kind === 'heavy' || kind === 'riposte') { this.stagger = Math.max(this.stagger, 30); }
    else if (this.state !== 'attack' && this.d.ai !== 'heavy') { this.set('hurt'); }
    if (this.hp <= 0) { this.dead = true; this.deathT = 0; this.vx = push * 1.5; return 'dead'; }
    return 'hit';
  }

  onParried(g) { this.stagger = 70; this.set('stagger'); this.vx = -this.face * 2; }

  groundAhead(g, dir) {
    const tx = Math.floor((dir > 0 ? this.x + this.w + 2 : this.x - 2) / TILE);
    const below = Math.floor((this.y + this.h + 2) / TILE);
    const v = tileAt(g.room, tx, below);
    const wall = isSolid(tileAt(g.room, tx, Math.floor((this.y + this.h - 4) / TILE)));
    const floorOk = isSolid(v) || v === T.PLAT;
    return floorOk && !wall;
  }

  update(g) {
    const d = this.d, pl = g.player; this.t++;
    if (this.flash > 0) this.flash--;
    if (this.blockT > 0) this.blockT--;
    if (this.dead) {
      this.deathT++; this.vx *= 0.9;
      if (!d.fly) { this.vy = Math.min(this.vy + GRAV, MAX_FALL); moveBody(this, g.room); } else this.vy += 0.2, this.y += this.vy;
      return;
    }
    const dx = pl.cx - this.cx, dy = (pl.y + pl.h / 2) - this.cy, adx = Math.abs(dx);
    const sees = adx < d.sight && Math.abs(dy) < (d.fly ? 140 : 90) && pl.state !== 'dead';
    if (this.stagger > 0) {
      this.stagger--; this.vx = approach(this.vx, 0, 0.15);
      if (this.stagger === 0) this.set('recover');
    } else switch (this.state) {
      case 'hidden': this.vx = 0; if (adx < 70 && Math.abs(dy) < 50) { this.set('rise'); g.fx('splash', this.cx, this.y + this.h, 8); } break;
      case 'rise': if (this.t > 30) this.set('idle'); break;
      case 'hurt': this.vx = approach(this.vx, 0, 0.2); if (this.t > 14) this.set('idle'); break;
      case 'idle': case 'chase': {
        if (!sees) { this.vx = approach(this.vx, 0, 0.1); this.patrol(g); break; }
        this.face = dx > 0 ? 1 : -1;
        if (d.ai === 'melee' || d.ai === 'heavy' || d.ai === 'shield') {
          if (adx < d.reach + 6 && Math.abs(dy) < 40) { this.set('windup'); this.vx = 0; }
          else { const v = this.groundAhead(g, this.face) ? this.face * d.speed : 0; this.vx = approach(this.vx, v, 0.1); this.state = 'chase'; }
        } else if (d.ai === 'ranged') {
          if (adx < 70 && this.groundAhead(g, -this.face)) this.vx = approach(this.vx, -this.face * d.speed, 0.1);
          else { this.vx = approach(this.vx, 0, 0.15); if (this.t > 30) this.set('windup'); }
        } else if (d.ai === 'flyer') {
          const tx = pl.cx - this.w / 2 - this.face * 40, ty = pl.y - 50 + Math.sin(this.t / 15) * 8;
          this.x += clamp(tx - this.x, -d.speed, d.speed); this.y += clamp(ty - this.y, -d.speed, d.speed);
          if (this.t > 70 && adx < d.reach) this.set('windup');
        } else if (d.ai === 'caster') {
          this.y = this.homeY + Math.sin(this.t / 20) * 6;
          if (this.t > 50) this.set('windup');
        } else if (d.ai === 'hopper') {
          if (this.t > 24) this.set('windup');
        }
        break;
      }
      case 'windup': {
        this.vx = approach(this.vx, 0, 0.3);
        if (d.ai === 'flyer') this.y -= 0.3;
        const wu = this.blockT > 0 ? 14 : (this.combo > 0 ? 10 : d.windup);
        if (this.t >= wu) { this.set('attack'); this.fire(g, dx, dy); }
        break;
      }
      case 'attack': {
        if (d.ai === 'flyer') {
          this.x += this.swoop.vx; this.y += this.swoop.vy;
          if (this.t >= d.active) this.set('recover');
        } else if (d.ai === 'hopper') {
          if (this.onGround && this.t > 4) this.set('recover');
        } else {
          this.vx = approach(this.vx, 0, 0.25);
          if (this.t >= d.active) {
            if (d.combo && this.combo < d.combo - 1) { this.combo++; this.set('windup'); }
            else { this.combo = 0; this.set('recover'); }
          }
        }
        break;
      }
      case 'recover': case 'stagger':
        this.vx = approach(this.vx, 0, 0.2);
        if (d.ai === 'flyer') this.y = approach(this.y, pl.y - 60, 0.6);
        if (this.t >= d.recover) {
          if (d.teleport) this.teleport(g);
          this.set('idle');
        }
        break;
    }
    if (d.fly) { this.x += this.vx; this.vx *= 0.9; this.clampToRoom(g); }
    else {
      this.vy = Math.min(this.vy + GRAV, MAX_FALL);
      if (this.state !== 'attack' && this.state !== 'hurt' && this.stagger <= 0 && this.vx && !this.groundAhead(g, Math.sign(this.vx))) this.vx = 0;
      moveBody(this, g.room);
      if (this.y > g.room.h * TILE) { this.hp = 0; this.dead = true; }
    }
  }

  patrol(g) {
    if (this.d.fly || this.d.ai === 'ranged') return;
    if (this.t % 160 < 60) { const v = this.groundAhead(g, this.face) ? this.face * this.d.speed * 0.5 : 0; this.vx = v; if (!v) this.face = -this.face; }
  }
  clampToRoom(g) { this.x = clamp(this.x, 34, g.room.w * TILE - 34 - this.w); this.y = clamp(this.y, 34, FLOOR_PX - this.h - 6); }
  teleport(g) {
    const pl = g.player; const side = this.rnd() < 0.5 ? -1 : 1;
    let nx = pl.cx + side * (90 + this.rnd() * 50);
    if (nx < 50 || nx > g.room.w * TILE - 50) nx = pl.cx - side * 110;
    g.fx('smoke', this.cx, this.cy, 8);
    this.x = nx - this.w / 2; this.homeY = clamp(pl.y - 40 - this.rnd() * 30, 40, FLOOR_PX - 80); this.y = this.homeY;
    this.clampToRoom(g);
  }
  fire(g, dx, dy) {
    const d = this.d;
    if (d.ai === 'melee' || d.ai === 'shield') { this.vx = this.face * (d.lunge || 1.5); g.sfx('eswing'); }
    else if (d.ai === 'heavy') {
      g.sfx('slam'); g.shake(4); g.fx('dust', this.cx + this.face * 24, this.y + this.h, 10);
      for (const s of [-1, 1]) g.spawnProj({ x: this.cx + this.face * 20, y: this.y + this.h - 12, w: 12, h: 12, vx: s * 3, vy: 0, dmg: Math.round(d.dmg * 0.6), type: 'shock', life: 50, parry: false });
    } else if (d.ai === 'ranged') {
      const t = d.proj; g.sfx(t === 'arrow' ? 'bow' : 'spit');
      if (t === 'arrow') g.spawnProj({ x: this.cx, y: this.y + 10, w: 10, h: 3, vx: this.face * 4.5, vy: 0, dmg: d.dmg, type: 'arrow', life: 120, parry: true });
      else {
        const time = 50, vx = clamp(dx / time, -4, 4), vy = (dy - 0.5 * 0.16 * time * time) / time;
        g.spawnProj({ x: this.cx, y: this.y + 4, w: 8, h: 8, vx, vy: clamp(vy, -6, 2), grav: 0.16, dmg: d.dmg, type: t, life: 150, parry: true });
      }
    } else if (d.ai === 'flyer') {
      const L = Math.hypot(dx, dy) || 1; this.swoop = { vx: (dx / L) * 3.4, vy: (dy / L) * 3.4 }; g.sfx('swoop');
    } else if (d.ai === 'caster') {
      const L = Math.hypot(dx, dy) || 1, a = Math.atan2(dy, dx);
      if (d.proj === 'orb') g.spawnProj({ x: this.cx - 5, y: this.cy - 5, w: 10, h: 10, vx: (dx / L) * 1.4, vy: (dy / L) * 1.4, dmg: d.dmg, type: 'orb', life: 260, homing: 0.04, parry: true });
      else for (let i = 0; i < (d.spread || 1); i++) {
        const aa = a + (i - (d.spread - 1) / 2) * 0.28;
        g.spawnProj({ x: this.cx - 3, y: this.cy, w: 6, h: 6, vx: Math.cos(aa) * 2.4, vy: Math.sin(aa) * 2.4, dmg: d.dmg, type: 'tear', life: 160, parry: true });
      }
      g.sfx('cast');
    } else if (d.ai === 'hopper') {
      this.vy = -5.2; this.vx = clamp(dx / 30, -this.d.speed * 2, this.d.speed * 2); this.onGround = false; g.sfx('hop');
    }
  }
}

// ---------------------------------------------------------------- bosses
export class Boss {
  constructor(id, x, y, rnd) {
    const d = BOSSES[id];
    this.id = id; this.d = d; this.w = d.w; this.h = d.h; this.isBoss = true;
    this.x = x - d.w / 2; this.y = y - d.h; this.vx = 0; this.vy = 0; this.face = -1;
    this.hp = d.hp; this.maxHp = d.hp; this.phase = 0; this.state = 'intro'; this.t = 0; this.atk = null; this.lastAtk = null;
    this.flash = 0; this.stagger = 0; this.dead = false; this.deathT = 0; this.rnd = rnd || Math.random; this.lastHit = -1;
    this.baseY = d.floats ? FLOOR_PX - d.h - 10 : this.y; if (d.floats) this.y = this.baseY;
    this.target = 0; this.history = []; this.visible = true; this.minions = 0;
  }
  get cx() { return this.x + this.w / 2; }
  get cy() { return this.y + this.h / 2; }
  get speed() { return this.d.phases[this.phase].speed; }
  body() { return { x: this.x + 4, y: this.y + 4, w: this.w - 8, h: this.h - 4 }; }
  isHittable() { return !this.dead && this.state !== 'intro' && this.state !== 'transition' && this.visible; }
  set(s) { this.state = s; this.t = 0; this.history.push(s === 'windup' ? s + ':' + this.atk : s); if (this.history.length > 400) this.history.shift(); }
  dur(kind) { return Math.round(BOSS_ATTACKS[this.atk][kind] / this.speed); }

  attacks() {
    const out = [];
    if (this.dead || this.stagger > 0 || this.state === 'intro' || this.state === 'transition' || !this.visible) return out;
    const dmg = this.d.dmg;
    out.push({ ...this.body(), dmg: Math.round(dmg * 0.5), parry: false, src: this, contact: true });
    if (this.state === 'active') {
      const a = this.atk;
      if (a === 'slam' && this.t < 10) { const r = 70; out.push({ x: this.face > 0 ? this.cx : this.cx - r, y: this.y + this.h - 40, w: r, h: 40, dmg, parry: true, src: this }); }
      if (a === 'sweep' && this.t < 12) { const r = 96; out.push({ x: this.face > 0 ? this.cx : this.cx - r, y: this.y + this.h * 0.3, w: r, h: this.h * 0.7, dmg, parry: true, src: this }); }
      if (a === 'charge' || a === 'dive' || a === 'leap') out.push({ ...this.body(), dmg, parry: false, src: this });
    }
    return out;
  }

  takeHit(g, dmg, kind) {
    if (!this.isHittable()) return 'immune';
    this.hp -= dmg; this.flash = 6;
    if (this.hp <= 0) {
      this.hp = 0; this.dead = true; this.set('dead'); g.clearHazards(); g.sfx('bossDie'); g.shake(10);
      return 'dead';
    }
    const ph = this.d.phases[this.phase + 1];
    if (ph && this.hp / this.maxHp < ph.hpBelow) {
      this.phase++; this.set('transition'); this.stagger = 0; g.clearHazards(); g.shake(8); g.sfx('roar'); this.visible = true;
    }
    return 'hit';
  }
  onParried(g) { this.stagger = 80; this.set('stagger'); g.shake(4); }

  choose() {
    const list = this.d.phases[this.phase].attacks;
    let a = list[Math.floor(this.rnd() * list.length)];
    if (a === this.lastAtk) a = list[(list.indexOf(a) + 1) % list.length];
    if (a === 'summon' && this.minions >= 2) a = list[0];
    this.lastAtk = a; return a;
  }

  update(g) {
    const pl = g.player; this.t++;
    if (this.flash > 0) this.flash--;
    if (this.dead) {
      this.deathT++;
      if (this.deathT % 6 === 0) { g.fx('blood', this.x + this.rnd() * this.w, this.y + this.rnd() * this.h, 6); g.fx('ember', this.cx, this.cy, 4); }
      if (this.deathT === 150) g.onBossDefeated(this);
      return;
    }
    const W = g.room.w * TILE;
    if (this.stagger > 0) { this.stagger--; if (this.stagger === 0) this.set('recover'); this.settle(g); return; }
    switch (this.state) {
      case 'intro': if (this.t >= 100) this.set('idle'); break;
      case 'transition': if (this.t % 10 === 0) g.fx('ember', this.cx, this.cy, 10); if (this.t >= 90) this.set('idle'); break;
      case 'idle': {
        this.face = pl.cx > this.cx ? 1 : -1;
        if (!this.d.rooted && !this.d.floats) this.vx = approach(this.vx, Math.abs(pl.cx - this.cx) > 80 ? this.face * 0.9 * this.speed : 0, 0.1);
        if (this.d.floats) { this.x += clamp(pl.cx - this.cx, -0.8, 0.8) * this.speed; this.y = this.baseY + Math.sin(this.t / 18) * 6; }
        if (this.t >= Math.round(34 / this.speed)) { this.atk = this.choose(); this.set('windup'); this.beginWindup(g); }
        break;
      }
      case 'windup':
        this.vx = approach(this.vx, 0, 0.3);
        if (this.atk === 'dive') { this.x += clamp(pl.cx - this.cx, -3, 3); this.y = approach(this.y, 36, 3); }
        if (this.atk === 'teleport' && this.t === Math.floor(this.dur('windup') / 2)) { this.visible = false; g.fx('smoke', this.cx, this.cy, 14); }
        if (this.t >= this.dur('windup')) { this.set('active'); this.beginActive(g); }
        break;
      case 'active': this.activeTick(g, W); if (this.t >= this.dur('active') && this.atk !== 'dive' && this.atk !== 'leap') { this.endActive(g); this.set('recover'); } break;
      case 'recover':
        this.vx = approach(this.vx, 0, 0.3);
        if (this.d.floats) this.y = approach(this.y, this.baseY, 1.5);
        if (this.t >= Math.round((this.atk ? BOSS_ATTACKS[this.atk].recover : 40) / this.speed)) this.set('idle');
        break;
      case 'stagger': this.set('recover'); break;
    }
    this.settle(g);
  }

  settle(g) {
    const W = g.room.w * TILE;
    if (!this.d.floats && !(this.state === 'active' && this.atk === 'leap')) {
      this.vy = Math.min(this.vy + GRAV, MAX_FALL);
      moveBody(this, g.room);
    } else if (this.d.floats && !(this.state === 'active' && this.atk === 'dive')) {
      this.x += this.vx;
    }
    this.x = clamp(this.x, 34, W - 34 - this.w);
  }

  beginWindup(g) {
    const pl = g.player, a = this.atk, wu = this.dur('windup');
    g.sfx('telegraph');
    if (a === 'spikes') {
      const xs = this.phase > 0 ? [pl.cx, pl.cx - 70, pl.cx + 70] : [pl.cx, pl.cx + (this.rnd() < 0.5 ? -60 : 60)];
      for (const x of xs) g.spawnHazard({ x: x - 14, y: FLOOR_PX - 30, w: 28, h: 30, warn: wu, active: 20, dmg: this.d.dmg, kind: 'spike' });
    } else if (a === 'beams') {
      const n = this.phase > 0 ? 4 : 3;
      for (let i = 0; i < n; i++) {
        const x = i === 0 ? pl.cx : 60 + this.rnd() * (g.room.w * TILE - 120);
        g.spawnHazard({ x: x - 14, y: 32, w: 28, h: FLOOR_PX - 32, warn: wu + i * 6, active: 22, dmg: this.d.dmg, kind: 'beam' });
      }
    } else if (a === 'rain') {
      const n = 7 + this.phase * 3;
      for (let i = 0; i < n; i++) {
        const x = i % 3 === 0 ? pl.cx + (this.rnd() - 0.5) * 40 : 50 + this.rnd() * (g.room.w * TILE - 100);
        g.spawnHazard({ x: x - 7, y: 32, w: 14, h: FLOOR_PX - 32, warn: wu + i * 8, active: 10, dmg: Math.round(this.d.dmg * 0.8), kind: 'rain' });
      }
    } else if (a === 'leap') {
      this.target = pl.cx;
    } else if (a === 'charge') {
      this.face = pl.cx > this.cx ? 1 : -1;
    }
  }
  beginActive(g) {
    const pl = g.player, a = this.atk, d = this.d;
    if (a === 'slam') {
      g.shake(7); g.sfx('slam'); g.fx('dust', this.cx + this.face * 30, this.y + this.h, 16);
      for (const s of [-1, 1]) g.spawnProj({ x: this.cx + s * 20, y: FLOOR_PX - 14, w: 14, h: 14, vx: s * 3.4, vy: 0, dmg: Math.round(d.dmg * 0.7), type: 'shock', life: 90, parry: false });
    } else if (a === 'sweep') { g.sfx('heavy'); }
    else if (a === 'charge') { this.vx = this.face * 5.2 * this.speed; g.sfx('charge'); }
    else if (a === 'leap') {
      const T = this.dur('active'); this.vx = (this.target - this.cx) / T; this.vy = -0.5 * GRAV * 1.4 * T; this.leapT = T;
    } else if (a === 'volley') {
      const n = 5 + this.phase * 2, base = Math.atan2(pl.y - this.cy, pl.cx - this.cx);
      for (let i = 0; i < n; i++) {
        const ang = base + (i - (n - 1) / 2) * 0.18;
        g.spawnProj({ x: this.cx - 4, y: this.cy - 4, w: 8, h: 8, vx: Math.cos(ang) * 3, vy: Math.sin(ang) * 3, dmg: Math.round(d.dmg * 0.7), type: d.zone === 3 ? 'fire' : 'petal', life: 200, parry: true });
      }
      g.sfx('cast');
    } else if (a === 'wave') {
      const dirs = this.phase > 0 ? [-1, 1] : [pl.cx > this.cx ? 1 : -1];
      for (const s of dirs) g.spawnProj({ x: this.cx, y: FLOOR_PX - 22, w: 18, h: 22, vx: s * 2.8, vy: 0, dmg: Math.round(d.dmg * 0.8), type: 'wave', life: 200, parry: false });
      g.sfx('wave');
    } else if (a === 'summon') {
      const roster = ZONES[d.zone].roster;
      for (const s of [-1, 1]) { g.spawnEnemy(roster[Math.floor(this.rnd() * roster.length)], clamp(this.cx + s * 80, 60, g.room.w * TILE - 60), FLOOR_PX, this); this.minions++; }
      g.sfx('summon');
    } else if (a === 'orbs') {
      for (let i = 0; i < 3 + this.phase; i++) {
        const ang = (i / (3 + this.phase)) * Math.PI * 2;
        g.spawnProj({ x: this.cx + Math.cos(ang) * 30, y: this.cy + Math.sin(ang) * 30, w: 10, h: 10, vx: Math.cos(ang) * 1.2, vy: Math.sin(ang) * 1.2, dmg: Math.round(d.dmg * 0.7), type: 'orb', life: 300, homing: 0.035, parry: true });
      }
      g.sfx('cast');
    } else if (a === 'teleport') {
      const side = pl.cx < g.room.w * TILE / 2 ? 1 : -1;
      this.x = clamp(pl.cx + side * 120, 40, g.room.w * TILE - 40 - this.w) - 0; this.visible = true; g.fx('smoke', this.cx, this.cy, 14);
      this.face = pl.cx > this.cx ? 1 : -1;
    } else if (a === 'dive') { this.vy = 2; g.sfx('swoop'); }
  }
  activeTick(g, W) {
    const a = this.atk;
    if (a === 'charge') {
      if (this.t % 4 === 0) g.fx('dust', this.cx, this.y + this.h, 2);
      if (this.hitWall || this.x <= 35 || this.x >= W - 35 - this.w) { this.vx = 0; if (this.t > 5) { g.shake(6); g.sfx('slam'); this.endActive(g); this.set('recover'); } }
    } else if (a === 'leap') {
      this.vy += GRAV * 1.4; this.x += this.vx; this.y += this.vy;
      const floor = FLOOR_PX - this.h;
      if (this.y >= floor && this.vy > 0) {
        this.y = floor; this.vy = 0; this.vx = 0; g.shake(8); g.sfx('slam'); g.fx('dust', this.cx, FLOOR_PX, 18);
        for (const s of [-1, 1]) g.spawnProj({ x: this.cx + s * 24, y: FLOOR_PX - 14, w: 14, h: 14, vx: s * 3.2, vy: 0, dmg: Math.round(this.d.dmg * 0.7), type: 'shock', life: 80, parry: false });
        this.set('recover');
      }
      if (this.t > 200) this.set('recover');
    } else if (a === 'dive') {
      this.vy = Math.min(this.vy + 0.6, 9); this.y += this.vy;
      if (this.y >= FLOOR_PX - this.h) {
        this.y = FLOOR_PX - this.h; g.shake(7); g.sfx('splash'); g.fx('splash', this.cx, FLOOR_PX, 20);
        for (const s of [-1, 1]) g.spawnProj({ x: this.cx + s * 16, y: FLOOR_PX - 18, w: 16, h: 18, vx: s * 3, vy: 0, dmg: Math.round(this.d.dmg * 0.7), type: 'wave', life: 120, parry: false });
        this.set('recover');
      }
      if (this.t > 200) this.set('recover');
    }
  }
  endActive() { this.vx = 0; }
}
