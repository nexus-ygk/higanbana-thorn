// Procedural pixel art: a tiny painter, the humanoid rig (player, NPCs, humanoid enemies),
// tile textures and parallax layers. Everything is drawn into small canvases with a fixed palette.
import { PAL, ZONES, T } from './data.js';
import { rng } from './util.js';

export function makeCanvas(w, h) {
  if (typeof OffscreenCanvas !== 'undefined' && typeof document === 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas'); c.width = w; c.height = h; return c;
}
const col = (c) => PAL[c] || c;

// Pixel primitives on any 2D context (integer coordinates only, so nothing gets anti-aliased).
export function R(ctx, x, y, w, h, c) { ctx.fillStyle = col(c); ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); }
export function L(ctx, x0, y0, x1, y1, c, t = 1) {
  x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
  ctx.fillStyle = col(c);
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx + dy, o = Math.floor(t / 2);
  for (let i = 0; i < 400; i++) {
    ctx.fillRect(x0 - o, y0 - o, t, t);
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x0 += sx; }
    if (e2 <= dx) { err += dx; y0 += sy; }
  }
}
export function C(ctx, cx, cy, r, c) {
  ctx.fillStyle = col(c); cx = Math.round(cx); cy = Math.round(cy);
  for (let y = -r; y <= r; y++) { const w = Math.round(Math.sqrt(r * r - y * y)); ctx.fillRect(cx - w, cy + y, w * 2 + 1, 1); }
}
export function ring(ctx, cx, cy, r, c) {
  ctx.fillStyle = col(c);
  for (let a = 0; a < 64; a++) { const t = (a / 64) * Math.PI * 2; ctx.fillRect(Math.round(cx + Math.cos(t) * r), Math.round(cy + Math.sin(t) * r), 1, 1); }
}
export function poly(ctx, pts, c) { // filled polygon by scanline
  ctx.fillStyle = col(c);
  let y0 = Infinity, y1 = -Infinity; for (const p of pts) { y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
  for (let y = Math.ceil(y0); y <= Math.floor(y1); y++) {
    const xs = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      if ((a[1] <= y && b[1] > y) || (b[1] <= y && a[1] > y)) xs.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
    }
    xs.sort((p, q) => p - q);
    for (let i = 0; i + 1 < xs.length; i += 2) ctx.fillRect(Math.round(xs[i]), y, Math.max(1, Math.round(xs[i + 1] - xs[i])), 1);
  }
}

// 1px dark outline around opaque pixels.
export function outline(cv, color = PAL.k) {
  const ctx = cv.getContext('2d'); const { width: w, height: h } = cv;
  const img = ctx.getImageData(0, 0, w, h), d = img.data, out = new Uint8ClampedArray(d);
  const [r, g, b] = [parseInt(color.slice(1, 3), 16), parseInt(color.slice(3, 5), 16), parseInt(color.slice(5, 7), 16)];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4; if (d[i + 3]) continue;
    const n = (x > 0 && d[i - 1]) || (x < w - 1 && d[i + 7]) || (y > 0 && d[i - w * 4 + 3]) || (y < h - 1 && d[i + w * 4 + 3]);
    if (n) { out[i] = r; out[i + 1] = g; out[i + 2] = b; out[i + 3] = 255; }
  }
  img.data.set(out); ctx.putImageData(img, 0, 0);
  return cv;
}
export function whiteCopy(cv) {
  const c = makeCanvas(cv.width, cv.height), x = c.getContext('2d');
  x.drawImage(cv, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = '#fff4e0'; x.fillRect(0, 0, c.width, c.height);
  return c;
}

// ---------------------------------------------------------------- humanoid rig
export const FW = 48, FH = 44, OX = 24, OY = 42; // frame size and feet origin
const STYLES = {
  player: { robe: 'bd', robe2: 'b', skin: 'ol', cape: 'c', cape2: 'b', head: 'crown', weapon: 'sword', metal: 'ob', trim: 'g' },
  acolyte: { robe: 'od', robe2: 'o', skin: 'ob', cape: null, head: 'hood', weapon: 'knife', metal: 'ob', trim: 'bd' },
  bellcarrier: { robe: 's', robe2: 's2', skin: 'ob', cape: null, head: 'bell', weapon: 'none', metal: 'g', trim: 'gd', bulk: 3 },
  monk: { robe: 'gd', robe2: 'g', skin: 'ob', cape: null, head: 'hood', weapon: 'censer', metal: 'g', trim: 'bd' },
  nun: { robe: 't', robe2: 't2', skin: 'ob', cape: null, head: 'veil', weapon: 'claw', metal: 'ob', trim: 'ol' },
  archer: { robe: 'o', robe2: 'ob', skin: 'ol', cape: null, head: 'skull', weapon: 'bow', metal: 'gd', trim: 'bd' },
  flagellant: { robe: 'b', robe2: 'c', skin: 'ob', cape: null, head: 'bare', weapon: 'flail', metal: 'ob', trim: 'k' },
  guard: { robe: 'gd', robe2: 'g', skin: 'ob', cape: 'bd', head: 'helm', weapon: 'shield', metal: 'g', trim: 'gb', bulk: 2 },
  choir: { robe: 'ol', robe2: 'ob', skin: 'ol', cape: null, head: 'veil', weapon: 'none', metal: 'g', trim: 'gb' },
  calloway: { robe: 'od', robe2: 'o', skin: 'ob', cape: null, head: 'hood', weapon: 'shovel', metal: 'o', trim: 'k' },
  marrow: { robe: 'gd', robe2: 'bd', skin: 'ob', cape: null, head: 'hood', weapon: 'none', metal: 'g', trim: 'g', bulk: 2 },
  ume: { robe: 'b', robe2: 'c', skin: 'ol', cape: null, head: 'veil', weapon: 'none', metal: 'r', trim: 'r' },
  ashkettle: { robe: 'd2', robe2: 'gd', skin: 'ob', cape: null, head: 'bare', weapon: 'hammer', metal: 'o', trim: 'e', bulk: 2 },
  choirboy: { robe: 't', robe2: 't2', skin: 'ob', cape: null, head: 'bare', weapon: 'none', metal: 'ob', trim: 'ol' },
  pilgrim: { robe: 'o', robe2: 'ob', skin: 'ob', cape: 'od', head: 'hood', weapon: 'staff', metal: 'gd', trim: 'g' },
  bride: { robe: 'ol', robe2: 'ob', skin: 'ol', cape: null, head: 'veil', weapon: 'none', metal: 'r', trim: 'c' },
};

// pose: { hip:[x,y], lean, legs:[[dx,dy],[dx,dy]], arms:[a,a] (radians, 0=forward), sword: angle|null, cape, crouch, tilt }
export function drawHumanoid(ctx, pose, styleId) {
  const s = STYLES[styleId] || STYLES.acolyte; const bulk = s.bulk || 0;
  const hx = OX + (pose.hip ? pose.hip[0] : 0), hy = OY - 14 + (pose.crouch || 0) + (pose.hip ? pose.hip[1] : 0);
  const lean = pose.lean || 0;
  const sx = hx + lean, sy = hy - 11 + Math.max(0, (pose.crouch || 0) * 0.3); // shoulder
  const legs = pose.legs || [[-3, 14], [3, 14]];
  const arms = pose.arms || [1.4, 1.6];
  // cape
  if (s.cape) {
    const fl = pose.cape || 0;
    poly(ctx, [[sx - 2, sy], [sx + 1, sy], [hx - 4 - fl * 0.6, hy + 11 - Math.abs(fl) * 0.3], [hx - 9 - fl, hy + 9 - Math.abs(fl) * 0.4]], s.cape);
    L(ctx, sx - 1, sy + 1, hx - 8 - fl, hy + 9, s.cape2 || s.cape);
  }
  const limb = (x0, y0, dx, dy, c, t) => { const kx = x0 + dx * 0.5 + (dy > 0 ? 2 : 0) * Math.sign(dx || 1) * 0, ky = y0 + dy * 0.5; L(ctx, x0, y0, kx + (pose.knee || 1), ky, c, t); L(ctx, kx + (pose.knee || 1), ky, x0 + dx, y0 + dy, c, t); };
  // back leg + back arm
  limb(hx - 1, hy, legs[0][0], legs[0][1], 'd2', 3);
  R(ctx, hx - 1 + legs[0][0] - 1, hy + legs[0][1] - 1, 4, 2, 'k');
  const armLen = 9;
  const ax = (a) => Math.cos(a) * armLen, ay = (a) => Math.sin(a) * armLen;
  L(ctx, sx - 1, sy + 1, sx - 1 + ax(arms[0]), sy + 1 + ay(arms[0]), s.robe, 2);
  // torso (robe)
  poly(ctx, [[sx - 4 - bulk, sy - 1], [sx + 3 + bulk, sy - 1], [hx + 5 + bulk, hy + 6], [hx - 6 - bulk, hy + 6]], s.robe);
  L(ctx, sx + 2 + bulk, sy, hx + 4 + bulk, hy + 5, s.robe2);
  R(ctx, hx - 5 - bulk, hy, 10 + bulk * 2, 1, s.trim);
  // skirt
  poly(ctx, [[hx - 6 - bulk, hy + 5], [hx + 5 + bulk, hy + 5], [hx + 6 + bulk + legs[1][0] * 0.3, hy + 10], [hx - 7 - bulk + legs[0][0] * 0.3, hy + 10]], s.robe);
  // head
  const hdx = sx + 1 + (pose.tilt || 0), hdy = sy - 6;
  drawHead(ctx, hdx, hdy, s);
  // front leg
  limb(hx + 1, hy, legs[1][0], legs[1][1], s.robe === 'ol' ? 'ob' : 'd', 3);
  R(ctx, hx + 1 + legs[1][0] - 1, hy + legs[1][1] - 1, 4, 2, 'k');
  // front arm + weapon
  const fa = arms[1];
  const handX = sx + 1 + ax(fa), handY = sy + 1 + ay(fa);
  L(ctx, sx + 1, sy + 1, handX, handY, s.robe2, 2);
  R(ctx, handX - 1, handY - 1, 2, 2, s.skin);
  drawWeapon(ctx, s, handX, handY, pose.sword != null ? pose.sword : fa + 0.2, pose);
}

function drawHead(ctx, x, y, s) {
  const h = s.head;
  if (h === 'bell') { poly(ctx, [[x - 6, y + 5], [x + 6, y + 5], [x + 4, y - 5], [x - 4, y - 5]], s.metal); R(ctx, x - 7, y + 4, 14, 2, s.trim); R(ctx, x - 1, y - 7, 2, 2, s.trim); R(ctx, x + 1, y + 1, 2, 1, 'k'); return; }
  C(ctx, x, y, 3, s.skin);
  if (h === 'crown') {
    // pale mask + hood + crown of thorns
    poly(ctx, [[x - 5, y + 4], [x - 4, y - 4], [x + 2, y - 5], [x + 4, y - 2], [x + 3, y + 3]], 'bd');
    R(ctx, x, y - 2, 4, 5, 'ol'); R(ctx, x + 2, y - 1, 1, 1, 'k'); R(ctx, x + 1, y + 2, 2, 1, 'ob');
    R(ctx, x - 4, y - 5, 8, 1, 'gd');
    for (const dx of [-4, -1, 2, 4]) { R(ctx, x + dx, y - 7, 1, 2, 'g'); }
    R(ctx, x - 3, y - 6, 1, 1, 'r'); R(ctx, x + 3, y - 6, 1, 1, 'r');
  } else if (h === 'hood') {
    poly(ctx, [[x - 5, y + 4], [x - 4, y - 4], [x + 1, y - 6], [x + 4, y - 2], [x + 4, y + 3]], s.robe);
    R(ctx, x + 1, y - 2, 3, 5, 'k'); R(ctx, x + 2, y - 1, 1, 1, s.trim === 'bd' ? 'r' : 'gb');
  } else if (h === 'veil') {
    poly(ctx, [[x - 5, y + 6], [x - 4, y - 4], [x + 1, y - 5], [x + 4, y - 2], [x + 5, y + 6]], s.robe2);
    R(ctx, x + 1, y - 2, 3, 3, s.skin); R(ctx, x + 2, y - 1, 1, 1, 'k'); R(ctx, x - 3, y - 5, 7, 1, s.trim);
  } else if (h === 'helm') {
    R(ctx, x - 4, y - 4, 8, 8, s.metal); R(ctx, x + 1, y - 1, 3, 1, 'k'); R(ctx, x - 4, y - 5, 8, 1, s.trim); R(ctx, x - 1, y - 8, 2, 3, 'c');
  } else if (h === 'skull') {
    R(ctx, x - 3, y - 3, 7, 6, 'ol'); R(ctx, x + 1, y - 1, 2, 2, 'k'); R(ctx, x - 1, y - 1, 1, 2, 'k'); R(ctx, x, y + 2, 3, 1, 'od');
  } else {
    R(ctx, x - 3, y - 4, 7, 2, 'k'); R(ctx, x + 2, y - 1, 1, 1, 'k');
  }
}

function drawWeapon(ctx, s, x, y, a, pose) {
  const w = s.weapon;
  if (w === 'sword') {
    const len = 19, ex = x + Math.cos(a) * len, ey = y + Math.sin(a) * len;
    L(ctx, x, y, ex, ey, 'ob', 2); L(ctx, x + Math.cos(a) * 3, y + Math.sin(a) * 3, ex, ey, 'ol', 1);
    L(ctx, x + Math.cos(a) * 8, y + Math.sin(a) * 8, ex, ey, 'r', 1);
    const px = Math.cos(a + Math.PI / 2) * 3, py = Math.sin(a + Math.PI / 2) * 3;
    L(ctx, x - px + Math.cos(a) * 2, y - py + Math.sin(a) * 2, x + px + Math.cos(a) * 2, y + py + Math.sin(a) * 2, 'g', 1);
    R(ctx, x - 1 - Math.cos(a) * 2, y - 1 - Math.sin(a) * 2, 2, 2, 'gb');
  } else if (w === 'knife') { L(ctx, x, y, x + Math.cos(a) * 8, y + Math.sin(a) * 8, 'ob', 1); }
  else if (w === 'censer') { L(ctx, x, y, x + 2, y + 8, 'gd'); C(ctx, x + 2, y + 10, 2, 'g'); R(ctx, x + 1, y + 9, 2, 1, 'e'); }
  else if (w === 'claw') { for (let i = -1; i <= 1; i++) L(ctx, x, y, x + Math.cos(a + i * 0.3) * 6, y + Math.sin(a + i * 0.3) * 6, 'ol'); }
  else if (w === 'bow') { L(ctx, x + 1, y - 8, x + 4, y, 'gd', 1); L(ctx, x + 4, y, x + 1, y + 8, 'gd', 1); L(ctx, x + 1, y - 8, x + 1, y + 8, 'ob', 1); }
  else if (w === 'flail') { const ex = x + Math.cos(a) * 10, ey = y + Math.sin(a) * 10; L(ctx, x, y, ex, ey, 'od'); C(ctx, ex, ey, 2, 'ob'); R(ctx, ex - 3, ey, 1, 1, 'r'); }
  else if (w === 'shield') { R(ctx, x - 1, y - 9, 7, 16, s.metal); R(ctx, x, y - 8, 5, 14, 'gd'); R(ctx, x + 2, y - 6, 1, 9, s.trim); R(ctx, x, y - 2, 5, 1, s.trim); }
  else if (w === 'shovel') { L(ctx, x, y - 6, x, y + 14, 'od'); R(ctx, x - 2, y + 12, 5, 5, 'o'); }
  else if (w === 'hammer') { L(ctx, x, y, x + Math.cos(a) * 10, y + Math.sin(a) * 10, 'od', 2); R(ctx, x + Math.cos(a) * 10 - 3, y + Math.sin(a) * 10 - 3, 6, 6, 'o'); }
  else if (w === 'staff') { L(ctx, x, y - 14, x, y + 14, 'gd'); C(ctx, x, y - 15, 2, 'g'); }
}

// Player animations: frame count + pose function.
const PI = Math.PI;
export const PLAYER_ANIMS = {
  idle: [4, (i) => ({ crouch: [0, 1, 1, 0][i], arms: [1.5, 1.2], sword: 0.9, cape: [0, 1, 2, 1][i], legs: [[-3, 14], [3, 14]] })],
  run: [8, (i) => { const p = (i / 8) * PI * 2, s = Math.sin(p); return { lean: 2, crouch: Math.abs(Math.cos(p)) * 1.5, legs: [[-s * 6, 13 - Math.max(0, Math.cos(p)) * 3], [s * 6, 13 - Math.max(0, -Math.cos(p)) * 3]], arms: [1.4 - s * 0.6, 1.0 + s * 0.6], sword: 0.5, cape: 4 + s * 2 }; }],
  jump: [2, (i) => ({ crouch: -1, legs: [[-4, 10], [4, 12 - i * 2]], arms: [-0.8, -0.4], sword: -0.8, cape: -3 })],
  fall: [2, (i) => ({ crouch: 0, legs: [[-3, 13], [4, 12]], arms: [-1.8, -1.2 + i * 0.2], sword: -1.3, cape: -5 + i })],
  atk1: [4, (i) => ({ lean: [-1, 2, 4, 3][i], arms: [1.6, [-1.9, -1.2, 0.3, 0.9][i]], sword: [-2.3, -1.4, 0.2, 1.0][i], legs: [[-5, 14], [5, 14]], crouch: 1, cape: 2 })],
  atk2: [4, (i) => ({ lean: [3, 2, 1, 1][i], arms: [1.4, [0.9, 0.2, -0.9, -1.3][i]], sword: [1.4, 0.3, -1.0, -1.6][i], legs: [[-6, 14], [4, 14]], crouch: 2, cape: 3 })],
  atk3: [4, (i) => ({ lean: [-2, 0, 5, 5][i], crouch: [2, 0, 3, 3][i], arms: [1.8, [-2.6, -2.0, 0.6, 1.2][i]], sword: [-2.9, -2.0, 0.6, 1.5][i], legs: [[-6, 14], [7, 13]], cape: 4 })],
  charge: [2, (i) => ({ lean: -3, crouch: 3, arms: [2.4, 2.6], sword: 2.9 + i * 0.05, legs: [[-6, 13], [5, 14]], cape: 1 + i })],
  heavy: [4, (i) => ({ lean: [-3, 3, 6, 5][i], crouch: [3, 1, 4, 4][i], arms: [1.6, [-2.8, -1.6, 0.6, 1.3][i]], sword: [-3.0, -1.6, 0.7, 1.6][i], legs: [[-7, 13], [8, 13]], cape: 6 })],
  dodge: [3, (i) => ({ lean: 6, crouch: 10, legs: [[-9, 4], [6, 4]], arms: [2.6, 2.2], sword: 3.0, cape: 8, tilt: 2 })],
  parry: [3, (i) => ({ lean: -1, crouch: 2, arms: [1.0, [-1.3, -1.5, -1.4][i]], sword: [-1.5, -1.62, -1.55][i], legs: [[-5, 14], [4, 14]], cape: 1 })],
  hurt: [2, (i) => ({ lean: -4, crouch: 1, arms: [2.8, 2.2], sword: 2.4, legs: [[-5, 13], [2, 14]], cape: -2, tilt: -2 })],
  death: [6, (i) => ({ lean: -2 - i * 1.5, crouch: Math.min(14, i * 3), arms: [2.6, 2.0 + i * 0.1], sword: 2.6, legs: [[-5 - i, 14 - i * 1.5], [3 + i, 14 - i * 1.6]], cape: -1 })],
  plunge: [2, (i) => ({ crouch: 2 + i * 3, arms: [1.8, 1.6], sword: 1.57, legs: [[-3, 10], [3, 10]], cape: -6 })],
  ledge: [2, (i) => ({ hip: [0, 4 - i * 6], arms: [-1.7, -1.5], sword: 1.9, legs: [[-2, 12], [1, 13]], cape: -2 })],
  ladder: [4, (i) => ({ arms: [[-1.6, -1.1, -1.6, -2.0][i], [-1.1, -1.6, -2.0, -1.6][i]], sword: 1.7, legs: [[-2, [11, 13, 14, 13][i]], [2, [14, 13, 11, 13][i]]], cape: 0 })],
  flask: [3, (i) => ({ arms: [1.5, [-0.4, -1.8, -2.2][i]], sword: 1.2, legs: [[-3, 14], [3, 14]], tilt: [-0, -2, -2][i] })],
  prayer: [3, (i) => ({ crouch: [1, 3, 5][i], arms: [-1.2, -1.4], sword: -1.57, legs: [[-4, 14], [3, 12]], cape: [0, 2, 4][i] })],
  riposte: [4, (i) => ({ lean: [-2, 2, 7, 6][i], crouch: [3, 2, 5, 5][i], arms: [1.6, [-2.7, -1.0, 0.0, 0.3][i]], sword: [-2.9, -0.8, 0.0, 0.2][i], legs: [[-7, 13], [9, 13]], cape: 6 })],
};

export function buildPlayerSheet() {
  const sheet = {};
  for (const name in PLAYER_ANIMS) {
    const [n, fn] = PLAYER_ANIMS[name]; sheet[name] = [];
    for (let i = 0; i < n; i++) {
      const cv = makeCanvas(FW, FH); const ctx = cv.getContext('2d');
      drawHumanoid(ctx, fn(i), 'player'); outline(cv); sheet[name].push({ cv, white: whiteCopy(cv) });
    }
  }
  return sheet;
}

// generic humanoid frames for enemies/NPCs: idle(2), walk(4), windup(2), attack(2), hurt(1), dead(3)
export function buildHumanoidSheet(styleId) {
  const S = STYLES[styleId];
  const mk = (pose) => { const cv = makeCanvas(FW, FH); drawHumanoid(cv.getContext('2d'), pose, styleId); outline(cv); return { cv, white: whiteCopy(cv) }; };
  const wpn = S.weapon;
  const atkUp = wpn === 'bow' ? 0 : -2.2, atkDown = wpn === 'bow' ? 0 : 0.9;
  return {
    idle: [0, 1].map((i) => mk({ crouch: i, arms: [1.5, wpn === 'shield' ? 0 : 1.2], sword: 1.0, legs: [[-3, 14], [3, 14]] })),
    walk: [0, 1, 2, 3].map((i) => { const s = Math.sin((i / 4) * PI * 2); return mk({ lean: 1, legs: [[-s * 4, 14 - Math.max(0, Math.cos(i * PI / 2)) * 2], [s * 4, 14 - Math.max(0, -Math.cos(i * PI / 2)) * 2]], arms: [1.4 - s * 0.4, wpn === 'shield' ? 0 : 1.1 + s * 0.4], sword: 1.0 }); }),
    windup: [0, 1].map((i) => mk({ lean: -2 - i, crouch: 2, arms: [1.8, atkUp - i * 0.3], sword: atkUp - 0.4, legs: [[-5, 14], [4, 14]] })),
    attack: [0, 1].map((i) => mk({ lean: 4, crouch: 3, arms: [1.6, atkDown + i * 0.2], sword: atkDown + 0.3, legs: [[-6, 14], [7, 13]] })),
    hurt: [mk({ lean: -4, arms: [2.6, 2.4], sword: 2.4, legs: [[-5, 13], [2, 14]], tilt: -2 })],
    dead: [0, 1, 2].map((i) => mk({ lean: -3 - i * 2, crouch: 4 + i * 5, arms: [2.6, 2.3], sword: 2.6, legs: [[-6 - i, 13 - i * 2], [4 + i, 13 - i * 2]] })),
  };
}

// ---------------------------------------------------------------- tiles
export function buildTileset(zoneId) {
  const z = ZONES[zoneId]; const r = rng(77 + zoneId * 13);
  const T16 = (fn) => { const c = makeCanvas(16, 16); fn(c.getContext('2d')); return c; };
  const solid = [0, 1, 2, 3].map((v) => T16((x) => {
    R(x, 0, 0, 16, 16, z.tileA);
    if (zoneId === 4 || zoneId === 0) { // bone masonry
      for (let i = 0; i < 3; i++) { const yy = 2 + i * 5 + (v % 2); R(x, 1 + r() * 4, yy, 6 + r() * 6, 2, z.tileB); C(x, 2 + r() * 12, yy + 1, 1, z.tileC); }
    } else if (zoneId === 1 || zoneId === 5) { // red earth with roots
      for (let i = 0; i < 6; i++) R(x, r() * 15, r() * 15, 2, 1, z.tileB);
      L(x, r() * 16, 0, r() * 16, 16, z.tileC);
    } else { // bricks
      for (let row = 0; row < 4; row++) { const off = (row % 2) * 4 + v; for (let k = -1; k < 3; k++) R(x, off + k * 8, row * 4, 7, 3, z.tileB); }
    }
    R(x, 0, 15, 16, 1, 'k');
  }));
  const top = T16((x) => { R(x, 0, 0, 16, 2, z.tileC); R(x, 0, 2, 16, 1, z.tileB); for (let i = 0; i < 4; i++) R(x, r() * 14, 2, 2, 1 + r() * 2, z.tileC); });
  const plat = T16((x) => { R(x, 0, 0, 16, 4, z.tileB); R(x, 0, 0, 16, 1, z.tileC); R(x, 0, 4, 16, 1, 'k'); R(x, 2, 4, 2, 4, z.tileB); R(x, 12, 4, 2, 4, z.tileB); });
  const spike = T16((x) => { R(x, 0, 12, 16, 4, 'k'); for (let i = 0; i < 4; i++) { poly(x, [[i * 4, 13], [i * 4 + 2, 3], [i * 4 + 4, 13]], 'ob'); R(x, i * 4 + 2, 3, 1, 3, 'r'); } });
  const ladder = T16((x) => { R(x, 3, 0, 2, 16, 'gd'); R(x, 11, 0, 2, 16, 'gd'); for (let i = 0; i < 4; i++) R(x, 3, 1 + i * 4, 10, 2, 'g'); });
  const brk = T16((x) => { R(x, 0, 0, 16, 16, z.tileA); for (let i = 0; i < 2; i++) R(x, 1 + i * 8, 1, 6, 6, z.tileB); R(x, 5, 9, 7, 6, z.tileB); L(x, 2, 2, 13, 14, 'k'); L(x, 13, 3, 4, 13, 'k'); });
  const thorn = T16((x) => { for (let i = 0; i < 9; i++) { const a = r() * 16, b = r() * 16; L(x, a, b, a + (r() - 0.5) * 10, b + (r() - 0.5) * 10, r() < 0.5 ? 'c' : 'b', 1); } for (let i = 0; i < 5; i++) R(x, r() * 15, r() * 15, 1, 1, 'r'); });
  const climb = T16((x) => { R(x, 0, 0, 16, 16, z.tileA); L(x, 8, 0, 6, 16, 'bd', 2); for (let i = 0; i < 5; i++) { const yy = i * 3 + 1; L(x, 7, yy, 3, yy - 2, 'c'); L(x, 8, yy, 12, yy - 2, 'c'); } });
  const seal = T16((x) => { R(x, 0, 0, 16, 16, 'bd'); R(x, 1, 1, 14, 14, 'gd'); ring(x, 8, 8, 5, 'gb'); L(x, 8, 2, 8, 14, 'g'); L(x, 2, 8, 14, 8, 'g'); });
  const shut = T16((x) => { R(x, 0, 0, 16, 16, 'k'); for (let i = 0; i < 4; i++) R(x, 1 + i * 4, 0, 2, 16, 'o'); R(x, 0, 6, 16, 2, 'od'); });
  return { solid, top, plat, spike, ladder, brk, thorn, climb, seal, shut };
}

export function renderRoomTiles(room, ts, lantern) {
  const W = room.w, H = room.h, cv = makeCanvas(W * 16, H * 16), x = cv.getContext('2d');
  const at = (tx, ty) => (tx < 0 || ty < 0 || tx >= W || ty >= H ? T.SOLID : room.tiles[ty * W + tx]);
  const solidish = (v) => v === T.SOLID || v === T.CLIMB || v === T.BREAK;
  const zone = room.zone || 0, rr = rng(9000 + (room.id ? room.id.charCodeAt(0) * 31 + room.id.charCodeAt(2) * 7 : 0));
  // back wall: gothic arches and stained windows that scroll with the room
  for (let i = 0; i < 4; i++) {
    const ax = 40 + i * 160 + Math.floor(rr() * 30), ay = 70 + Math.floor(rr() * 30), aw = 44, ah = 150;
    x.fillStyle = 'rgba(0,0,0,0.28)'; x.fillRect(ax - 6, ay, aw + 12, ah + 40);
    poly(x, [[ax - 6, ay], [ax + aw / 2, ay - 40], [ax + aw + 6, ay]], 'rgba(0,0,0,0.28)');
    const glass = zone === 2 ? 'rgba(60,90,94,0.35)' : zone === 3 ? 'rgba(232,116,42,0.22)' : zone === 4 ? 'rgba(232,223,200,0.16)' : 'rgba(179,25,43,0.28)';
    x.fillStyle = glass; x.fillRect(ax + 8, ay + 4, aw - 16, ah - 30); poly(x, [[ax + 8, ay + 4], [ax + aw / 2, ay - 22], [ax + aw - 8, ay + 4]], glass);
    x.fillStyle = 'rgba(0,0,0,0.5)'; x.fillRect(ax + aw / 2 - 1, ay - 20, 2, ah - 6); x.fillRect(ax + 8, ay + 40, aw - 16, 2); x.fillRect(ax + 8, ay + 80, aw - 16, 2);
    ring(x, ax + aw / 2, ay + 18, 6, 'rgba(0,0,0,0.5)');
  }
  for (let ty = 0; ty < H; ty++) for (let tx = 0; tx < W; tx++) {
    const v = at(tx, ty), px = tx * 16, py = ty * 16;
    if (v === T.SOLID) {
      const exposed = !solidish(at(tx, ty - 1)) || !solidish(at(tx - 1, ty)) || !solidish(at(tx + 1, ty)) || !solidish(at(tx, ty + 1));
      if (exposed) { x.drawImage(ts.solid[(tx * 7 + ty * 3) % 4], px, py); if (!solidish(at(tx, ty - 1)) && at(tx, ty - 1) !== T.SHUT) x.drawImage(ts.top, px, py); }
      else { R(x, px, py, 16, 16, 'k'); if ((tx + ty) % 5 === 0) R(x, px + 6, py + 6, 2, 2, 'd'); }
      if (!solidish(at(tx - 1, ty))) R(x, px, py, 1, 16, 'k');
      if (!solidish(at(tx + 1, ty))) R(x, px + 15, py, 1, 16, 'k');
    } else if (v === T.PLAT) x.drawImage(ts.plat, px, py);
    else if (v === T.SPIKE) x.drawImage(ts.spike, px, py);
    else if (v === T.LADDER) x.drawImage(ts.ladder, px, py);
    else if (v === T.BREAK) { x.drawImage(ts.brk, px, py); if (lantern) { x.globalAlpha = 0.35; R(x, px, py, 16, 16, 'gb'); x.globalAlpha = 1; } }
    else if (v === T.THORN) x.drawImage(ts.thorn, px, py);
    else if (v === T.CLIMB) x.drawImage(ts.climb, px, py);
    else if (v === T.SEAL) x.drawImage(ts.seal, px, py);
    else if (v === T.SHUT) x.drawImage(ts.shut, px, py);
  }
  // props on floors and under ceilings
  for (let ty = 1; ty < H - 1; ty++) for (let tx = 2; tx < W - 2; tx++) {
    const v = at(tx, ty), px = tx * 16, py = ty * 16;
    if (v !== T.SOLID) continue;
    if (at(tx, ty - 1) === T.EMPTY && at(tx, ty - 2) === T.EMPTY && rr() < 0.22) {
      const k = rr(), by = py;
      if (zone === 1 || zone === 5) { for (let j = 0; j < 3; j++) { const lx = px + 3 + j * 5; L(x, lx, by, lx + 1, by - 6 - j, 'bd'); for (let a = 0; a < 5; a++) { const an = -Math.PI + a * 0.78; R(x, lx + 1 + Math.cos(an) * 3, by - 7 - j + Math.sin(an) * 2, 1, 1, a % 2 ? 'r' : 'c'); } } }
      else if (zone === 2) { if (k < 0.5) { for (let j = 0; j < 3; j++) L(x, px + 4 + j * 4, by, px + 3 + j * 4 + Math.sin(j) * 2, by - 8 - j * 3, 't2'); } else R(x, px, by - 1, 16, 1, 't2'); }
      else if (zone === 3) { if (k < 0.4) { R(x, px + 4, by - 8, 8, 8, 'gd'); R(x, px + 5, by - 10, 6, 2, 'e'); R(x, px + 7, by - 12, 2, 2, 'gb'); } else { R(x, px + 2, by - 3, 12, 3, 'od'); R(x, px + 4, by - 5, 6, 2, 'o'); } }
      else { if (k < 0.5) { C(x, px + 6, by - 3, 3, 'ob'); R(x, px + 4, by - 4, 1, 1, 'k'); R(x, px + 7, by - 4, 1, 1, 'k'); R(x, px + 9, by - 2, 5, 2, 'ob'); } else { R(x, px + 6, by - 7, 3, 7, 'ol'); R(x, px + 7, by - 9, 1, 2, 'gb'); } }
    }
    if (at(tx, ty + 1) === T.EMPTY && at(tx, ty + 2) === T.EMPTY && rr() < 0.12) {
      const len = 10 + Math.floor(rr() * 50);
      if (zone === 2) { L(x, px + 8, py + 16, px + 8, py + 16 + len, 't'); }
      else { for (let j = 0; j < len; j += 4) R(x, px + 7, py + 16 + j, 2, 3, 'od'); if (rr() < 0.4) { R(x, px + 2, py + 16 + len, 12, 14, 'od'); for (let b = 0; b < 4; b++) R(x, px + 3 + b * 3, py + 17 + len, 1, 12, 'k'); R(x, px + 2, py + 29 + len, 12, 1, 'o'); } }
    }
  }
  return cv;
}

// ---------------------------------------------------------------- parallax backgrounds
export function buildParallax(zoneId) {
  const z = ZONES[zoneId], r = rng(500 + zoneId);
  const layers = [];
  // sky: stepped bands with dither
  const sky = makeCanvas(480, 270), s = sky.getContext('2d');
  for (let i = 0; i < 270; i++) { const t = i / 270; s.fillStyle = t < 0.45 ? z.sky[0] : t < 0.75 ? z.sky[1] : z.sky[2]; s.fillRect(0, i, 480, 1); }
  for (let y = 0; y < 270; y += 2) for (let xx = (y / 2) % 2; xx < 480; xx += 2) if (Math.abs(y - 121) < 6 || Math.abs(y - 202) < 6) { s.fillStyle = y < 160 ? z.sky[1] : z.sky[2]; s.fillRect(xx, y, 1, 1); }
  // a moon / sun disc
  C(s, 360, 60, 22, zoneId === 3 ? 'e' : zoneId === 2 ? 't2' : 'bd'); C(s, 360, 60, 18, zoneId === 3 ? 'gb' : zoneId === 2 ? 'ob' : 'b');
  if (zoneId !== 3) C(s, 366, 56, 15, zoneId === 2 ? 't2' : 'bd');
  layers.push({ cv: sky, f: 0 });
  const far = makeCanvas(960, 270), f = far.getContext('2d');
  const farC = z.sky[1] === '#0e171a' ? '#121e22' : '#00000055';
  for (let i = 0; i < 14; i++) {
    const x0 = i * 72 + r() * 30, h = 70 + r() * 90, w = 24 + r() * 30;
    f.fillStyle = 'rgba(0,0,0,0.35)';
    if (zoneId === 1) { // trees with lilies
      f.fillRect(x0 + w / 2 - 2, 270 - h, 4, h); C(f, x0 + w / 2, 270 - h, 18 + r() * 10, '#3d0a1288');
    } else if (zoneId === 3) { // chimneys
      f.fillRect(x0, 270 - h, w * 0.6, h); f.fillRect(x0 - 3, 270 - h, w * 0.6 + 6, 6);
    } else if (zoneId === 2) { // drowned arches
      f.fillRect(x0, 270 - h, w, h); f.clearRect(x0 + 5, 270 - h + 12, w - 10, h - 12);
    } else { // spires
      poly(f, [[x0, 270], [x0 + w / 2, 270 - h - 40], [x0 + w, 270]], 'rgba(0,0,0,0.35)');
      f.fillRect(x0 + w / 2 - 1, 270 - h - 52, 2, 14); f.fillRect(x0 + w / 2 - 5, 270 - h - 47, 10, 2);
    }
  }
  layers.push({ cv: far, f: 0.15 });
  const mid = makeCanvas(960, 270), m = mid.getContext('2d');
  for (let i = 0; i < 8; i++) {
    const x0 = i * 120 + r() * 40;
    m.fillStyle = 'rgba(5,2,3,0.55)';
    m.fillRect(x0, 0, 18, 270); m.fillRect(x0 - 4, 30 + r() * 20, 26, 6); m.fillRect(x0 - 4, 200, 26, 8);
    if (zoneId === 0 || zoneId === 4) for (let k = 0; k < 6; k++) C(m, x0 + 9, 60 + k * 22, 4, 'rgba(184,171,148,0.12)');
    // hanging chains
    const cx = x0 + 60; for (let y = 0; y < 60 + r() * 80; y += 4) m.fillRect(cx, y, 2, 3);
  }
  layers.push({ cv: mid, f: 0.45 });
  return layers;
}
