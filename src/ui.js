// Menus and overlays: title, intro, pause, map, inventory/upgrades, controls, shrine, travel, shop, smith, dialog, ending.
import { PAL, ZONES, VIEW_W, VIEW_H, BEADS, PRAYERS, RELICS, SWORD_TREE, ABILITIES, STORY, VERSION, NPCS, FEATURES } from './data.js';
import { ACTIONS } from './game.js';
import { readSave, clearSave, newSave } from './save.js';
import { text, wrap } from './font.js';
import { R, L, C, ring, poly } from './sprites.js';

const TABS = ['Beads', 'Prayers', 'Relics', 'Sword', 'Collection'];

export class UI {
  constructor(game, input, audio, storage) {
    this.g = game; this.input = input; this.audio = audio; this.storage = storage;
    this.idx = 0; this.tab = 0; this.waiting = null; this.prevMode = 'play'; this.t = 0; this.introI = 0; this.msg = '';
    this.shake = input.settings.shake !== false; game.reduceShake = !this.shake;
    this.vol = input.settings.vol ?? 0.7; this.mvol = input.settings.mvol ?? 0.5;
  }
  open(mode) { const g = this.g; if (g.mode !== mode) { this.prevMode = g.mode; } g.mode = mode; this.idx = 0; this.audio.sfx('menu'); }
  saveSettings() { this.input.settings.shake = this.shake; this.input.settings.vol = this.vol; this.input.settings.mvol = this.mvol; this.input.saveSettings(); this.audio.setVolume(this.vol, this.mvol); this.g.reduceShake = !this.shake; }
  nav(inp, n) {
    if (inp.pressed.down) { this.idx = (this.idx + 1) % n; this.audio.sfx('menu'); }
    if (inp.pressed.up) { this.idx = (this.idx + n - 1) % n; this.audio.sfx('menu'); }
  }
  titleItems() { const has = !!readSave(this.storage); return [...(has ? ['Continue'] : []), 'New Game', 'Controls']; }
  pauseItems() { return ['Resume', 'Inventory', 'Map', 'Controls', 'Volume ' + Math.round(this.vol * 10), 'Music ' + Math.round(this.mvol * 10), 'Screen shake ' + (this.shake ? 'On' : 'Off'), 'Save and quit']; }

  update(inp) {
    const g = this.g; this.t++;
    if (this.waiting) return; // capturing a key
    switch (g.mode) {
      case 'title': {
        const it = this.titleItems(); this.nav(inp, it.length);
        if (inp.pressed.confirm || inp.pressed.pause) {
          const c = it[this.idx]; this.audio.init();
          if (c === 'Continue') { g.load(readSave(this.storage)); g.mode = 'play'; }
          else if (c === 'New Game') { clearSave(this.storage); g.load(newSave()); g.mode = 'intro'; this.introI = 0; this.t = 0; }
          else if (c === 'Controls') { this.prevMode = 'title'; g.mode = 'controls'; this.idx = 0; }
        }
        break;
      }
      case 'intro':
        if (inp.pressed.confirm || inp.pressed.pause) { this.introI++; this.t = 0; if (this.introI >= STORY.intro.length) { g.mode = 'play'; g.save(); } }
        break;
      case 'pause': {
        const it = this.pauseItems(); this.nav(inp, it.length);
        const c = it[this.idx];
        if (c.startsWith('Volume') && (inp.pressed.left || inp.pressed.right)) { this.vol = Math.max(0, Math.min(1, this.vol + (inp.pressed.right ? 0.1 : -0.1))); this.saveSettings(); }
        if (c.startsWith('Music') && (inp.pressed.left || inp.pressed.right)) { this.mvol = Math.max(0, Math.min(1, this.mvol + (inp.pressed.right ? 0.1 : -0.1))); this.saveSettings(); }
        if (inp.pressed.back) { g.mode = 'play'; break; }
        if (inp.pressed.confirm) {
          if (c === 'Resume') g.mode = 'play';
          else if (c === 'Inventory') { this.prevMode = 'pause'; g.mode = 'inventory'; this.idx = 0; }
          else if (c === 'Map') { this.prevMode = 'pause'; g.mode = 'map'; }
          else if (c === 'Controls') { this.prevMode = 'pause'; g.mode = 'controls'; this.idx = 0; }
          else if (c.startsWith('Screen')) { this.shake = !this.shake; this.saveSettings(); }
          else if (c === 'Save and quit') { g.save(); g.mode = 'title'; this.idx = 0; }
        }
        break;
      }
      case 'map':
        if (inp.pressed.back || inp.pressed.map || inp.pressed.confirm) g.mode = this.prevMode === 'pause' ? 'pause' : 'play', this.prevMode = 'play';
        break;
      case 'inventory': {
        if (inp.pressed.left) { this.tab = (this.tab + TABS.length - 1) % TABS.length; this.idx = 0; this.audio.sfx('menu'); }
        if (inp.pressed.right) { this.tab = (this.tab + 1) % TABS.length; this.idx = 0; this.audio.sfx('menu'); }
        const list = this.invList(); if (list.length) this.nav(inp, list.length);
        if (inp.pressed.confirm && list[this.idx]) {
          const e = list[this.idx];
          if (TABS[this.tab] === 'Beads' && e.owned) g.toggleBead(e.id);
          if (TABS[this.tab] === 'Prayers' && e.owned) g.selectPrayer(e.id);
        }
        if (inp.pressed.back) { g.mode = this.prevMode || 'play'; this.prevMode = 'play'; this.idx = 0; }
        break;
      }
      case 'controls': {
        const n = ACTIONS.length + 1; this.nav(inp, n);
        if (inp.pressed.confirm && !inp.pressed.pause) {
          if (this.idx === ACTIONS.length) { this.input.resetKeys(); this.audio.sfx('equip'); }
          else { const a = ACTIONS[this.idx]; this.waiting = a; this.input.capture = (code) => { this.input.remap(a, code); this.waiting = null; this.audio.sfx('equip'); this.input.prev = { jump: true, attack: true, interact: true, pause: true }; }; }
        } else if (inp.pressed.pause || (inp.pressed.dodge && !this.waiting)) { g.mode = this.prevMode || 'title'; this.idx = 0; }
        break;
      }
      case 'shrine': {
        const it = ['Fast travel', 'Inventory', 'Leave']; this.nav(inp, it.length);
        if (inp.pressed.back) g.mode = 'play';
        else if (inp.pressed.confirm) {
          if (it[this.idx] === 'Fast travel') { g.mode = 'travel'; this.idx = Math.max(0, this.shrines().indexOf(g.room.id)); }
          else if (it[this.idx] === 'Inventory') { this.prevMode = 'shrine'; g.mode = 'inventory'; this.idx = 0; }
          else g.mode = 'play';
        }
        break;
      }
      case 'travel': {
        const list = this.shrines(); this.nav(inp, list.length);
        if (inp.pressed.back) { g.mode = 'shrine'; this.idx = 0; }
        else if (inp.pressed.confirm) g.travelTo(list[this.idx]);
        break;
      }
      case 'shop': case 'smith': {
        const list = g.mode === 'shop' ? g.shopList() : Object.keys(SWORD_TREE);
        this.nav(inp, list.length + 1);
        if (inp.pressed.back || (inp.pressed.confirm && this.idx === list.length)) { g.mode = 'play'; break; }
        if (inp.pressed.confirm) { if (g.mode === 'shop') g.buy(list[this.idx].id); else g.upgradeSword(list[this.idx]); }
        break;
      }
      case 'dialog':
        if (inp.pressed.confirm || inp.pressed.back || inp.pressed.up) { g.dialog.i++; if (g.dialog.i >= g.dialog.lines.length) { g.dialog = null; g.mode = 'play'; } else this.audio.sfx('talk'); }
        break;
      case 'ending':
        g.ending.t++;
        if (g.ending.t > 120 && (inp.pressed.confirm || inp.pressed.pause)) { g.ending.page = (g.ending.page || 0) + 1; g.ending.t = 0; if (g.ending.page >= STORY.ending.length) { g.save(); g.mode = 'title'; this.idx = 0; } }
        break;
    }
  }
  shrines() { return Object.keys(this.g.s.shrines).filter((id) => this.g.rooms.has(id)); }
  invList() {
    const g = this.g, s = g.s;
    switch (TABS[this.tab]) {
      case 'Beads': return Object.keys(BEADS).map((id) => ({ id, name: BEADS[id].name, desc: BEADS[id].desc, owned: !!s.beads[id], on: s.equipped.includes(id) }));
      case 'Prayers': return Object.keys(PRAYERS).map((id) => ({ id, name: PRAYERS[id].name + '  (' + g.prayerCost(id) + ')', desc: PRAYERS[id].desc, owned: s.prayers.includes(id), on: s.prayer === id }));
      case 'Relics': return Object.keys(RELICS).map((id) => ({ id, name: RELICS[id].name, desc: RELICS[id].desc, owned: !!g.relics[id], on: !!g.relics[id] }));
      case 'Sword': return Object.keys(SWORD_TREE).map((id) => ({ id, name: SWORD_TREE[id].name, desc: SWORD_TREE[id].desc + (SWORD_TREE[id].req ? ' Needs ' + SWORD_TREE[SWORD_TREE[id].req].name + '.' : '') + ' Forged by Smith Ashkettle.', owned: !!g.sword[id], on: !!g.sword[id] }));
      default: return [
        ...Object.keys(ABILITIES).map((id) => ({ id, name: ABILITIES[id].name, desc: ABILITIES[id].desc, owned: !!g.abilities[id], on: !!g.abilities[id] })),
        { id: 'bones', name: 'Votive Bones ' + s.bones + '/8', desc: 'Brother Calloway counts them.', owned: true },
        { id: 'hearts', name: 'Lily Hearts ' + s.hearts + '/4', desc: 'Each one: max health +20.', owned: true },
        { id: 'flasks', name: 'Flasks ' + s.maxFlasks, desc: 'Refilled at shrines.', owned: true },
        { id: 'seals', name: 'Seals ' + Object.keys(s.bosses).filter((b) => b !== 'vowmother').length + '/5', desc: 'Dead saints. They open the throne.', owned: true },
        { id: 'stats', name: 'Deaths ' + s.deaths + '   Time ' + Math.floor(s.playTime / 3600) + 'm', desc: 'Obols are earned in the world only.', owned: true },
      ];
    }
  }

  // ------------------------------------------------------------ drawing
  panel(x, px, py, w, h) { R(x, px - 2, py - 2, w + 4, h + 4, 'k'); R(x, px - 1, py - 1, w + 2, h + 2, 'gd'); R(x, px, py, w, h, 'd'); R(x, px, py, w, 1, 'bd'); }
  list(x, items, px, py, sel, w = 160, gap = 10) {
    items.forEach((s, i) => {
      if (i === sel) { R(x, px - 4, py + i * gap - 2, w, 9, 'bd'); text(x, '>', px - 2, py + i * gap, 'gb'); }
      text(x, s, px + 6, py + i * gap, i === sel ? 'gb' : 'ob');
    });
  }
  draw(x) {
    const g = this.g;
    switch (g.mode) {
      case 'title': return this.drawTitle(x);
      case 'intro': return this.drawIntro(x);
      case 'pause': { this.dim(x); this.panel(x, 170, 60, 140, 100); text(x, 'PAUSED', 240, 66, 'gb', 1, 'center'); this.list(x, this.pauseItems(), 182, 80, this.idx, 120); return; }
      case 'map': return this.drawMap(x, null);
      case 'travel': return this.drawMap(x, this.shrines());
      case 'inventory': return this.drawInventory(x);
      case 'controls': return this.drawControls(x);
      case 'shrine': { this.panel(x, 170, 70, 140, 64); text(x, 'SHRINE', 240, 76, 'gb', 1, 'center'); text(x, 'You rest. The dead get up again.', 240, 86, 'ob', 1, 'center'); this.list(x, ['Fast travel', 'Inventory', 'Leave'], 190, 100, this.idx, 110); return; }
      case 'shop': case 'smith': return this.drawShop(x);
      case 'dialog': return this.drawDialog(x);
      case 'ending': return this.drawEnding(x);
    }
  }
  dim(x, a = 0.55) { x.fillStyle = 'rgba(8,2,4,' + a + ')'; x.fillRect(0, 0, VIEW_W, VIEW_H); }
  lily(x, cx, cy, s, t) {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.sin(t / 60) * 0.05;
      for (let k = 0; k < 18 * s; k++) { const r = k, cu = Math.sin(k / (6 * s)) * 4 * s; R(x, cx + Math.cos(a) * r - Math.sin(a) * cu, cy + Math.sin(a) * r + Math.cos(a) * cu, 2, 2, k < 6 ? 'b' : 'c'); }
      for (let k = 0; k < 28 * s; k += 1) R(x, cx + Math.cos(a + 0.25) * k, cy + Math.sin(a + 0.25) * k - (k * k) / (90 * s), 1, 1, 'r');
      R(x, cx + Math.cos(a + 0.25) * 28 * s - 1, cy + Math.sin(a + 0.25) * 28 * s - (28 * 28 * s) / 90 - 1, 2, 2, 'gb');
    }
    L(x, cx, cy, cx + 2, cy + 120, 'bd', 2);
  }
  drawTitle(x) {
    const t = this.t;
    R(x, 0, 0, VIEW_W, VIEW_H, 'k');
    for (let i = 0; i < VIEW_H; i += 2) { x.fillStyle = i < 140 ? PAL.d : PAL.bd; x.globalAlpha = i / VIEW_H * 0.8; x.fillRect(0, i, VIEW_W, 2); }
    x.globalAlpha = 1;
    // cathedral silhouette
    poly(x, [[150, 270], [150, 150], [190, 110], [210, 60], [230, 110], [250, 60], [270, 110], [290, 150], [330, 150], [330, 270]], 'k');
    R(x, 228, 160, 24, 40, 'bd'); C(x, 240, 160, 12, 'bd'); R(x, 238, 150, 4, 20, 'gd'); R(x, 232, 156, 16, 4, 'gd');
    this.lily(x, 90, 190, 1.4, t); this.lily(x, 400, 200, 1.1, t + 40); this.lily(x, 40, 240, 0.8, t + 80); this.lily(x, 445, 245, 0.9, t + 20);
    for (let i = 0; i < 40; i++) { const px = (i * 53 + t * (0.3 + (i % 3) * 0.2)) % VIEW_W, py = (i * 97 + t * 0.5) % VIEW_H; R(x, px, py, 2, 1, i % 2 ? 'c' : 'r'); }
    text(x, 'HIGANBANA', 240, 30, 'c', 4, 'center'); text(x, 'THORN', 240, 56, 'gb', 4, 'center');
    text(x, 'A PENANCE IN RED', 240, 82, 'ob', 1, 'center');
    const items = this.titleItems(); this.panel(x, 190, 196, 100, items.length * 10 + 6); this.list(x, items, 200, 200, this.idx, 90);
    text(x, 'V' + VERSION + '   ARROWS/WASD MOVE  SPACE JUMP  J ATTACK  K DODGE  L PARRY', 240, 258, 'o', 1, 'center');
  }
  drawIntro(x) {
    R(x, 0, 0, VIEW_W, VIEW_H, 'k');
    const ln = STORY.intro[Math.min(this.introI, STORY.intro.length - 1)];
    const a = Math.min(1, this.t / 40); x.globalAlpha = a;
    wrap(ln, 360, 1).forEach((l, i) => text(x, l, 240, 120 + i * 9, 'ob', 1, 'center'));
    x.globalAlpha = 1; this.lily(x, 240, 70, 0.8, this.t);
    if (this.t > 30) text(x, 'PRESS JUMP', 240, 240, 'gd', 1, 'center');
  }
  drawMap(x, travel) {
    const g = this.g; this.dim(x, 0.97);
    const cw = 34, ch = 22, ox = 240 - (11 * cw) / 2, oy = 52;
    text(x, travel ? 'FAST TRAVEL' : 'MAP', 240, 14, 'gb', 2, 'center');
    const known = (id) => g.s.visited[id];
    for (const r of g.rooms.values()) {
      const px = ox + r.cx * cw, py = oy + r.cy * ch;
      const vis = known(r.id), secretShown = r.feat.secret && g.relics.lantern;
      const adj = Object.values(r.exits).some((e) => known(e.to)) && !r.feat.secret;
      if (!vis && !adj && !secretShown) continue;
      for (const [side, e] of Object.entries(r.exits)) {
        if (!vis) continue;
        if (side === 'R') R(x, px + cw - 6, py + ch / 2 - 1, 8, 2, e.gate === '-' ? 'o' : 'c');
        if (side === 'D') R(x, px + cw / 2 - 4, py + ch - 6, 2, 8, e.gate === '|' ? 'o' : 'c');
      }
      const z = ZONES[r.zone];
      if (vis) { R(x, px, py, cw - 6, ch - 6, 'k'); R(x, px + 1, py + 1, cw - 8, ch - 8, z.tint); }
      else { R(x, px, py, cw - 6, 1, 'od'); R(x, px, py + ch - 7, cw - 6, 1, 'od'); R(x, px, py, 1, ch - 6, 'od'); R(x, px + cw - 7, py, 1, ch - 6, 'od'); if (secretShown) text(x, '?', px + 12, py + 6, 'gb'); }
      if (vis && r.feat.shrine) { R(x, px + 4, py + 5, 4, 6, g.s.shrines[r.id] ? 'gb' : 'gd'); }
      if (vis && r.feat.boss) { const dead = g.s.bosses[r.feat.boss]; C(x, px + 14, py + 8, 3, dead ? 'o' : 'ol'); R(x, px + 12, py + 7, 1, 1, 'k'); R(x, px + 15, py + 7, 1, 1, 'k'); }
      if (vis && r.feat.npc) R(x, px + 20, py + 6, 3, 6, 'ob');
      if (g.guilt && g.guilt.room === r.id) R(x, px + 21, py + 10, 3, 3, 'r');
      if (r.id === g.room.id && (this.t >> 4) % 2) { R(x, px + 10, py + 6, 6, 4, 'w'); }
      if (travel && travel[this.idx] === r.id) { ring(x, px + 14, py + 8, 13, 'gb'); }
    }
    const legend = travel ? (FEATURES[travel[this.idx]] || {}).name + '  -  JUMP to travel, DODGE back' : (g.room.def.feat.name || ZONES[g.room.zone].name) + ' - ' + ZONES[g.room.zone].name;
    text(x, legend, 240, 222, 'ob', 1, 'center');
    text(x, 'GOLD: SHRINE   SKULL: BOSS   RED LINK: NEEDS AN ABILITY   RED DOT: YOUR GUILT', 240, 236, 'o', 1, 'center');
    if (!travel) text(x, 'Explored ' + Object.keys(g.s.visited).length + '/' + g.rooms.size + ' rooms', 240, 246, 'gd', 1, 'center');
  }
  drawInventory(x) {
    const g = this.g; this.dim(x, 0.97);
    text(x, 'INVENTORY', 240, 12, 'gb', 2, 'center');
    TABS.forEach((t, i) => text(x, t, 60 + i * 90, 32, i === this.tab ? 'gb' : 'o', 1, 'center'));
    R(x, 60 + this.tab * 90 - 20, 39, 40, 1, 'gb');
    const list = this.invList();
    this.panel(x, 30, 48, 200, 180); this.panel(x, 250, 48, 200, 180);
    list.forEach((e, i) => {
      const y = 54 + i * 11, sel = i === this.idx;
      if (sel) R(x, 32, y - 2, 196, 9, 'bd');
      text(x, e.owned ? e.name : '???', 40, y, e.on ? 'gb' : e.owned ? 'ob' : 'od');
      if (e.on && TABS[this.tab] !== 'Collection') R(x, 34, y + 1, 3, 3, 'r');
    });
    const e = list[this.idx];
    if (e) {
      text(x, e.owned ? e.name : 'Not found yet', 260, 56, 'gb');
      wrap(e.owned ? e.desc : 'Somewhere in the world.', 180).forEach((l, i) => text(x, l, 260, 70 + i * 8, 'ob'));
      if (TABS[this.tab] === 'Beads') text(x, 'Rosary: ' + g.s.equipped.length + '/3 beads strung', 260, 200, 'g');
      if (TABS[this.tab] === 'Beads' || TABS[this.tab] === 'Prayers') text(x, 'JUMP to ' + (TABS[this.tab] === 'Beads' ? 'string or remove' : 'choose'), 260, 210, 'o');
    }
    // stats strip
    const p = g.player;
    text(x, 'HP ' + Math.round(p.hp) + '/' + p.maxHp + '   FERVOUR ' + Math.round(p.fervour) + '/' + g.maxFervour + '   OBOLS ' + g.s.obols + '   SWORD x' + g.swordMult().toFixed(2), 240, 238, 'ob', 1, 'center');
    text(x, 'LEFT/RIGHT tabs   DODGE back', 240, 250, 'o', 1, 'center');
  }
  drawControls(x) {
    this.dim(x, 0.97);
    text(x, 'CONTROLS', 240, 10, 'gb', 2, 'center');
    ACTIONS.forEach((a, i) => {
      const y = 30 + i * 13, sel = i === this.idx;
      if (sel) R(x, 120, y - 2, 240, 10, 'bd');
      text(x, a, 130, y, sel ? 'gb' : 'ob');
      const keys = this.input.keys[a].map((k) => k.replace(/^Key/, '').replace('Arrow', '')).join(' / ');
      text(x, this.waiting === a ? 'PRESS A KEY...' : keys, 350, y, this.waiting === a ? 'r' : 'ol', 1, 'right');
    });
    const ry = 30 + ACTIONS.length * 13;
    if (this.idx === ACTIONS.length) R(x, 120, ry - 2, 240, 10, 'bd');
    text(x, 'Reset to defaults', 130, ry, this.idx === ACTIONS.length ? 'gb' : 'ob');
    text(x, 'GAMEPAD: A jump  X attack  B dodge  RB parry  LB prayer  Y flask  START pause  BACK map', 240, 222, 'o', 1, 'center');
    text(x, 'Hold attack to charge. Down + attack in the air to plunge. Up to talk, rest, climb.', 240, 232, 'o', 1, 'center');
    text(x, 'JUMP to remap   ESC back', 240, 246, 'gd', 1, 'center');
  }
  drawShop(x) {
    const g = this.g; this.dim(x, 0.6);
    const smith = g.mode === 'smith';
    const rows = smith ? Object.keys(SWORD_TREE).map((id) => { const u = SWORD_TREE[id]; const locked = u.req && !g.sword[u.req]; return { name: u.name, desc: u.desc + (u.req ? ' Needs ' + SWORD_TREE[u.req].name + '.' : ''), price: u.cost, owned: !!g.sword[id], locked }; }) : g.shopList();
    this.panel(x, 60, 40, 360, 180);
    text(x, smith ? 'ASHKETTLE FORGE - SWORD' : 'OLD MARROW - WARES', 240, 46, 'gb', 1, 'center');
    if (g.dialog) wrap(g.dialog.lines[0], 340).forEach((l, i) => text(x, l, 240, 58 + i * 8, 'ob', 1, 'center'));
    // tree lines for the smith
    rows.forEach((r, i) => {
      const y = 82 + i * 14, sel = i === this.idx;
      if (sel) R(x, 70, y - 3, 340, 11, 'bd');
      text(x, (smith && SWORD_TREE[Object.keys(SWORD_TREE)[i]].req ? '  - ' : '') + r.name, 80, y, r.owned ? 'g' : r.locked ? 'od' : 'ob');
      text(x, r.owned ? 'OWNED' : r.price + ' OB', 400, y, r.owned ? 'g' : g.s.obols >= r.price ? 'gb' : 'c', 1, 'right');
    });
    const ly = 82 + rows.length * 14;
    if (this.idx === rows.length) R(x, 70, ly - 3, 340, 11, 'bd');
    text(x, 'Leave', 80, ly, 'ob');
    const r = rows[this.idx]; if (r) wrap(r.desc, 340).forEach((l, i) => text(x, l, 240, 200 + i * 8, 'ol', 1, 'center'));
    text(x, 'OBOLS ' + g.s.obols, 410, 46, 'gb', 1, 'right');
  }
  drawDialog(x) {
    const d = this.g.dialog; if (!d) return;
    this.panel(x, 40, 196, 400, 52);
    text(x, d.name, 50, 202, 'gb');
    wrap(d.lines[d.i], 380).forEach((l, i) => text(x, l, 50, 214 + i * 9, 'ol'));
    if ((this.t >> 4) % 2) text(x, '>', 430, 240, 'gb');
  }
  drawEnding(x) {
    const e = this.g.ending; const page = e.page || 0;
    R(x, 0, 0, VIEW_W, VIEW_H, 'k');
    x.globalAlpha = Math.min(1, e.t / 60);
    for (let i = 0; i < 30; i++) R(x, (i * 71 + e.t * 0.3) % VIEW_W, (i * 37 + e.t * (0.4 + (i % 3) * 0.1)) % VIEW_H, 2, 1, 'o');
    const ln = STORY.ending[Math.min(page, STORY.ending.length - 1)];
    wrap(ln, 380, page === STORY.ending.length - 1 ? 2 : 1).forEach((l, i) => text(x, l, 240, 120 + i * 12, page === STORY.ending.length - 1 ? 'gb' : 'ob', page === STORY.ending.length - 1 ? 2 : 1, 'center'));
    x.globalAlpha = 1;
    if (e.t > 120) text(x, 'PRESS JUMP', 240, 240, 'gd', 1, 'center');
  }
}
