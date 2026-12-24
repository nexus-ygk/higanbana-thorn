// Tile collision and movement. Bodies are axis-aligned boxes in pixels (x,y = top-left).
import { T, TILE } from './data.js';

export const GRAV = 0.38, MAX_FALL = 8;

export function tileAt(room, tx, ty) {
  if (tx < 0 || tx >= room.w) return ty >= 0 && ty < room.h ? T.EMPTY : T.EMPTY;
  if (ty < 0 || ty >= room.h) return T.EMPTY;
  return room.tiles[ty * room.w + tx];
}

export function isSolid(v, opts) {
  if (v === T.SOLID || v === T.BREAK || v === T.CLIMB || v === T.SEAL || v === T.SHUT) return true;
  if (v === T.THORN) return !(opts && opts.passThorns);
  return false;
}

// One-way surface on the given tile row (platforms, ladder tops).
function oneWay(room, tx, ty) {
  const v = tileAt(room, tx, ty);
  if (v === T.PLAT) return true;
  if (v === T.LADDER && tileAt(room, tx, ty - 1) !== T.LADDER) return true;
  return false;
}

export function rectHitsSolid(room, x, y, w, h, opts) {
  const x0 = Math.floor(x / TILE), x1 = Math.floor((x + w - 0.001) / TILE);
  const y0 = Math.floor(y / TILE), y1 = Math.floor((y + h - 0.001) / TILE);
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) if (isSolid(tileAt(room, tx, ty), opts)) return true;
  return false;
}

export function rectTouchesTile(room, x, y, w, h, kind) {
  const x0 = Math.floor(x / TILE), x1 = Math.floor((x + w - 0.001) / TILE);
  const y0 = Math.floor(y / TILE), y1 = Math.floor((y + h - 0.001) / TILE);
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) if (tileAt(room, tx, ty) === kind) return { tx, ty };
  return null;
}

// Moves body b by its velocity, resolving collisions. Sets b.onGround, b.hitWall, b.hitCeil, b.mover.
export function moveBody(b, room, opts = {}) {
  // ride movers
  if (b.mover && b.onGround) { b.x += b.mover.dx; b.y += b.mover.dy; }
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(b.vx), Math.abs(b.vy)) / 6));
  const sx = b.vx / steps, sy = b.vy / steps;
  b.hitWall = 0; b.hitCeil = false;
  const wasGround = b.onGround;
  b.onGround = false; b.mover = null;
  for (let i = 0; i < steps; i++) {
    // horizontal
    if (sx) {
      const nx = b.x + sx;
      if (rectHitsSolid(room, nx, b.y, b.w, b.h, opts)) {
        // try a 1px step-up for smooth slopes of debris (no stairs in tiles, keeps feel tight)
        if (sx > 0) b.x = Math.floor((nx + b.w) / TILE) * TILE - b.w; else b.x = (Math.floor(nx / TILE) + 1) * TILE;
        if (rectHitsSolid(room, b.x, b.y, b.w, b.h, opts)) b.x = nx - sx; // safety
        b.hitWall = sx > 0 ? 1 : -1; b.vx = 0;
      } else b.x = nx;
    }
    // vertical
    if (sy) {
      const ny = b.y + sy;
      if (sy > 0) {
        const feetOld = b.y + b.h, feetNew = ny + b.h;
        let landY = null;
        if (rectHitsSolid(room, b.x, ny, b.w, b.h, opts)) landY = Math.floor(feetNew / TILE) * TILE;
        if (landY === null && !opts.dropThrough) {
          const row = Math.floor(feetNew / TILE);
          if (Math.floor((feetOld - 0.01) / TILE) < row || feetOld <= row * TILE) {
            const x0 = Math.floor(b.x / TILE), x1 = Math.floor((b.x + b.w - 0.001) / TILE);
            for (let tx = x0; tx <= x1; tx++) if (oneWay(room, tx, row) && feetOld <= row * TILE + 0.01 && !opts.onLadder) { landY = row * TILE; break; }
          }
        }
        if (landY === null && room.movers && !opts.dropThrough) {
          for (const m of room.movers) {
            if (b.x + b.w > m.x && b.x < m.x + m.w && feetOld <= m.y + 0.5 + Math.max(0, m.dy) && feetNew >= m.y) { landY = m.y; b.mover = m; break; }
          }
        }
        if (landY !== null) { b.y = landY - b.h; b.vy = 0; b.onGround = true; break; }
        b.y = ny;
      } else {
        if (rectHitsSolid(room, b.x, ny, b.w, b.h, opts)) {
          b.y = (Math.floor(ny / TILE) + 1) * TILE; b.vy = 0; b.hitCeil = true;
        } else b.y = ny;
      }
    }
  }
  // ground probe when not moving vertically (standing still)
  if (!b.onGround && b.vy >= 0) {
    const feet = b.y + b.h;
    if (Math.abs(feet - Math.round(feet / TILE) * TILE) < 0.6) {
      const row = Math.round(feet / TILE);
      const x0 = Math.floor(b.x / TILE), x1 = Math.floor((b.x + b.w - 0.001) / TILE);
      for (let tx = x0; tx <= x1; tx++) {
        const v = tileAt(room, tx, row);
        if (isSolid(v, opts) || (!opts.dropThrough && !opts.onLadder && oneWay(room, tx, row))) { b.onGround = true; b.y = row * TILE - b.h; break; }
      }
    }
    if (!b.onGround && room.movers && !opts.dropThrough) {
      for (const m of room.movers) if (b.x + b.w > m.x && b.x < m.x + m.w && Math.abs(feet - m.y) < 2.5) { b.onGround = true; b.y = m.y - b.h; b.mover = m; break; }
    }
  }
  b.justLanded = b.onGround && !wasGround;
  return b;
}

export function updateMovers(room, frame) {
  if (!room.movers) return;
  for (const m of room.movers) {
    const ph = (Math.sin((frame / m.period) * Math.PI * 2) + 1) / 2;
    const nx = m.x0 + (m.x1 - m.x0) * ph, ny = m.y0 + (m.y1 - m.y0) * ph;
    m.dx = m.x === undefined ? 0 : nx - m.x; m.dy = m.y === undefined ? 0 : ny - m.y;
    m.x = nx; m.y = ny;
  }
}
