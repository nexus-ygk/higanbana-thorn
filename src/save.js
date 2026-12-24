// Save/load to localStorage (or any storage with getItem/setItem). Headless-safe.
export const SAVE_KEY = 'higanbana-thorn-save-v1';
export const SETTINGS_KEY = 'higanbana-thorn-settings-v1';
export const SAVE_VERSION = 1;

export function newSave() {
  return {
    v: SAVE_VERSION, shrine: '5,3', room: '5,3', hp: 100, maxHp: 100, flasks: 2, maxFlasks: 2, obols: 0,
    abilities: {}, relics: {}, beads: {}, equipped: [], prayers: [], prayer: null, sword: {}, bones: 0, bonesGiven: 0,
    hearts: 0, items: {}, bosses: {}, shrines: { '5,3': true }, visited: { '5,3': true }, broken: {}, npc: {},
    guilt: null, playTime: 0, ended: false, deaths: 0,
  };
}

const ARR = ['equipped', 'prayers'];
const OBJ = ['abilities', 'relics', 'beads', 'sword', 'items', 'bosses', 'shrines', 'visited', 'broken', 'npc'];

// Fill missing fields and reject garbage so an old or hand-edited save never crashes the game.
export function validate(data) {
  const base = newSave();
  if (!data || typeof data !== 'object') return base;
  const out = { ...base };
  for (const k of Object.keys(base)) {
    if (!(k in data)) continue;
    const v = data[k];
    if (ARR.includes(k)) out[k] = Array.isArray(v) ? v.filter((x) => typeof x === 'string') : base[k];
    else if (OBJ.includes(k)) out[k] = v && typeof v === 'object' && !Array.isArray(v) ? { ...v } : base[k];
    else if (typeof base[k] === 'number') out[k] = Number.isFinite(v) ? v : base[k];
    else if (typeof base[k] === 'boolean') out[k] = !!v;
    else if (k === 'guilt') out[k] = v && typeof v.room === 'string' && Number.isFinite(v.x) && Number.isFinite(v.y) ? { room: v.room, x: v.x, y: v.y } : null;
    else if (typeof base[k] === 'string') out[k] = typeof v === 'string' ? v : base[k];
    else out[k] = v ?? base[k];
  }
  out.v = SAVE_VERSION;
  out.maxHp = Math.max(1, out.maxHp); out.hp = Math.min(Math.max(1, out.hp), out.maxHp);
  out.flasks = Math.min(Math.max(0, out.flasks), out.maxFlasks);
  out.equipped = out.equipped.slice(0, 3);
  return out;
}

export function serialize(save) { return JSON.stringify(save); }
export function deserialize(str) {
  try { return validate(JSON.parse(str)); } catch (e) { return null; }
}

export function writeSave(storage, save) {
  try { storage.setItem(SAVE_KEY, serialize(save)); return true; } catch (e) { return false; }
}
export function readSave(storage) {
  try { const s = storage.getItem(SAVE_KEY); return s ? deserialize(s) : null; } catch (e) { return null; }
}
export function clearSave(storage) { try { storage.removeItem(SAVE_KEY); } catch (e) { /* ignore */ } }

export function memoryStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}
