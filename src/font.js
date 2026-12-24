// 3x5 bitmap font, drawn with fillRect so text stays pixel-crisp at any integer scale.
import { PAL } from './data.js';
const G = {
  A: [2, 5, 7, 5, 5], B: [6, 5, 6, 5, 6], C: [3, 4, 4, 4, 3], D: [6, 5, 5, 5, 6], E: [7, 4, 6, 4, 7], F: [7, 4, 6, 4, 4],
  G: [3, 4, 5, 5, 3], H: [5, 5, 7, 5, 5], I: [7, 2, 2, 2, 7], J: [1, 1, 1, 5, 2], K: [5, 5, 6, 5, 5], L: [4, 4, 4, 4, 7],
  M: [5, 7, 7, 5, 5], N: [6, 5, 5, 5, 5], O: [2, 5, 5, 5, 2], P: [6, 5, 6, 4, 4], Q: [2, 5, 5, 6, 3], R: [6, 5, 6, 5, 5],
  S: [3, 4, 2, 1, 6], T: [7, 2, 2, 2, 2], U: [5, 5, 5, 5, 7], V: [5, 5, 5, 5, 2], W: [5, 5, 7, 7, 5], X: [5, 5, 2, 5, 5],
  Y: [5, 5, 2, 2, 2], Z: [7, 1, 2, 4, 7], 0: [7, 5, 5, 5, 7], 1: [2, 6, 2, 2, 7], 2: [6, 1, 2, 4, 7], 3: [6, 1, 2, 1, 6],
  4: [5, 5, 7, 1, 1], 5: [7, 4, 6, 1, 6], 6: [3, 4, 6, 5, 2], 7: [7, 1, 2, 2, 2], 8: [2, 5, 2, 5, 2], 9: [2, 5, 3, 1, 6],
  '.': [0, 0, 0, 0, 2], ',': [0, 0, 0, 2, 4], '!': [2, 2, 2, 0, 2], '?': [6, 1, 2, 0, 2], "'": [2, 2, 0, 0, 0], '-': [0, 0, 7, 0, 0],
  '+': [0, 2, 7, 2, 0], ':': [0, 2, 0, 2, 0], '/': [1, 1, 2, 4, 4], '(': [1, 2, 2, 2, 1], ')': [4, 2, 2, 2, 4], '%': [5, 1, 2, 4, 5],
  '>': [4, 2, 1, 2, 4], '<': [1, 2, 4, 2, 1], '=': [0, 7, 0, 7, 0], '[': [3, 2, 2, 2, 3], ']': [6, 2, 2, 2, 6], '"': [5, 5, 0, 0, 0],
  '*': [5, 2, 7, 2, 5], '#': [5, 7, 5, 7, 5], ' ': [0, 0, 0, 0, 0],
};
export function textWidth(s, scale = 1) { return s.length * 4 * scale - scale; }
export function text(ctx, s, x, y, color = 'ol', scale = 1, align = 'left', shadow = true) {
  s = String(s).toUpperCase();
  let x0 = Math.round(align === 'center' ? x - textWidth(s, scale) / 2 : align === 'right' ? x - textWidth(s, scale) : x);
  y = Math.round(y);
  const draw = (c, ox, oy) => {
    ctx.fillStyle = PAL[c] || c;
    for (let i = 0; i < s.length; i++) {
      const g = G[s[i]] || G['?'];
      for (let r = 0; r < 5; r++) for (let b = 0; b < 3; b++) if (g[r] & (4 >> b)) ctx.fillRect(x0 + i * 4 * scale + b * scale + ox, y + r * scale + oy, scale, scale);
    }
  };
  if (shadow) draw('k', scale, scale);
  draw(color, 0, 0);
}
// word-wrap to a pixel width
export function wrap(s, width, scale = 1) {
  const words = String(s).split(' '), lines = []; let cur = '';
  for (const w of words) { const t = cur ? cur + ' ' + w : w; if (textWidth(t, scale) > width && cur) { lines.push(cur); cur = w; } else cur = t; }
  if (cur) lines.push(cur);
  return lines;
}
