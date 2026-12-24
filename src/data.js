// Game data: world layout, zones, enemies, bosses, items, dialogue. Pure data, no DOM.
export const VERSION = '1.0.0';
export const VIEW_W = 480, VIEW_H = 270, TILE = 16;
export const ROOM_W = 40, ROOM_H = 22; // tiles per map cell (640x352 px)
export const FLOOR_Y = 19; // top row of the standard floor

// Limited palette: deep reds, golds, bone, black (+ a few zone accents).
export const PAL = {
  k: '#0b0708', d: '#1a0d10', d2: '#2a1418', bd: '#3d0a12', b: '#7a1020', c: '#b3192b', r: '#e0383e',
  gd: '#6b4a14', g: '#b98a2e', gb: '#f0c95a', od: '#4a4238', o: '#6e6458', ob: '#b8ab94', ol: '#e8dfc8',
  s: '#2a2630', s2: '#3e3844', t: '#24343a', t2: '#3c5a5e', e: '#e8742a', w: '#fff4e0',
};

// Tiles
export const T = { EMPTY: 0, SOLID: 1, PLAT: 2, SPIKE: 3, LADDER: 4, BREAK: 5, THORN: 6, CLIMB: 7, SEAL: 8, SHUT: 9 };

export const ZONES = [
  { id: 0, name: 'Bellmire Ossuary', tint: '#3d0a12', fog: 'rgba(40,10,16,', sky: ['#120809', '#1f0d10', '#2c1216'], music: 0,
    roster: ['acolyte', 'bellcarrier', 'weeper', 'archer'], tileA: PAL.od, tileB: PAL.o, tileC: PAL.ob },
  { id: 1, name: 'Orchard of Red Lilies', tint: '#7a1020', fog: 'rgba(90,14,24,', sky: ['#1a0607', '#3a0b10', '#5a121a'], music: 1,
    roster: ['crawler', 'wraith', 'acolyte', 'flagellant'], tileA: PAL.d2, tileB: PAL.bd, tileC: PAL.b },
  { id: 2, name: 'Drowned Cloister', tint: '#24343a', fog: 'rgba(20,34,40,', sky: ['#070b0d', '#0e171a', '#18262a'], music: 2,
    roster: ['nun', 'weeper', 'guard', 'wraith'], tileA: PAL.t, tileB: PAL.t2, tileC: PAL.ob },
  { id: 3, name: 'Censer Kilns', tint: '#6b4a14', fog: 'rgba(70,36,10,', sky: ['#140904', '#2a1206', '#4a1f08'], music: 3,
    roster: ['monk', 'imp', 'bellcarrier', 'flagellant'], tileA: PAL.d2, tileB: PAL.gd, tileC: PAL.g },
  { id: 4, name: 'Ossified Spire', tint: '#b8ab94', fog: 'rgba(60,54,48,', sky: ['#0c0a0a', '#1c1817', '#2e2826'], music: 4,
    roster: ['choir', 'guard', 'archer', 'wraith'], tileA: PAL.o, tileB: PAL.ob, tileC: PAL.ol },
  { id: 5, name: 'Throne of the Red Root', tint: '#b3192b', fog: 'rgba(110,10,20,', sky: ['#0a0203', '#250407', '#45060c'], music: 5,
    roster: ['flagellant', 'choir', 'guard'], tileA: PAL.bd, tileB: PAL.b, tileC: PAL.gd },
];

// World map. Cells at even (col,row); links between them at odd positions.
// Cell char = zone id. Links: '-' '|' open (ladders on vertical), 'c' wall-climb up, 'd' double jump,
// 'x' dash through thorns, 'b' breakable wall (secret), 'S' seal door (needs all 5 boss seals).
export const WORLD_ASCII = [
  '3 3 3-3   5-5',
  '| | | |   |',
  '3-3-3-3   5 0     4-4',
  '    c     S c     c',
  '    1-1-0-0-0 0   4-4',
  '    |   | |   |   | d',
  '1-1-1-1-0-0-0-0x4-4 4',
  '| |   b   |     | |',
  '1 1-1 1   0d2   4-4',
  '            |   |',
  '      2-2-2-2-2x4',
  '        | | |',
  '        2 2-2b2',
];

export const GATE_NEEDS = { '-': null, '|': null, c: 'climb', d: 'djump', x: 'dash', b: null, S: 'seals' };

// Per-room features keyed "cx,cy".
export const FEATURES = {
  // Ossuary
  '5,3': { name: 'Nave of the Cracked Bell', shrine: true, start: true },
  '4,2': { name: 'Gravedigger\'s Cut', npc: 'calloway' },
  '6,2': { name: 'Charnel Gallery', item: 'vial1' },
  '7,2': { name: 'Belfry of the Warden', boss: 'warden' },
  '6,1': { name: 'Hidden Reliquary', secret: true, item: 'lantern' },
  '4,3': { name: 'Bone Stair', item: 'bone1' },
  '6,3': { name: 'Rope Hall', item: 'lance' },
  '5,4': { name: 'Marrow\'s Stall', npc: 'marrow' },
  '5,2': { name: 'Sealed Ascent' },
  '7,3': { name: 'Toll Road' },
  // Orchard
  '2,3': { name: 'Lily Shrine', shrine: true },
  '1,3': { name: 'Picker\'s Rest', npc: 'ume' },
  '0,4': { name: 'Root Hollow', boss: 'mother' },
  '3,4': { name: 'Buried Orchard', secret: true, item: 'heart1', item2: 'bone3' },
  '3,2': { name: 'Red Terrace', item: 'embers' },
  '2,4': { name: 'Weeping Rows', item: 'veil' },
  '0,3': { name: 'Gallows Tree', item: 'bone2' },
  // Kilns
  '2,1': { name: 'Kiln Shrine', shrine: true },
  '3,1': { name: 'Ashkettle Forge', npc: 'ashkettle' },
  '0,0': { name: 'Censer Pit', boss: 'censer' },
  '1,0': { name: 'Slag Chapel', item: 'heart2' },
  '3,0': { name: 'Chimney Loft', item: 'bone4' },
  '2,0': { name: 'Bellows Walk', item: 'bone5' },
  '0,1': { name: 'Cinder Ward', item: 'ash' },
  // Cloister
  '6,5': { name: 'Drowned Shrine', shrine: true },
  '5,5': { name: 'Flooded Choir', npc: 'choirboy' },
  '4,6': { name: 'Undertow Basin', boss: 'abbess' },
  '7,6': { name: 'Sunken Ossuary', secret: true, item: 'choirbone', item2: 'bone6' },
  '3,5': { name: 'Bell Cistern', item: 'bell' },
  '5,6': { name: 'Kelp Crypt', item: 'vial2' },
  '6,4': { name: 'Cloister Gate', item: 'patience' },
  '4,5': { name: 'Nave of Salt', item: 'bone7' },
  // Spire
  '8,4': { name: 'Spire Shrine', shrine: true },
  '9,4': { name: 'Pilgrim\'s Ledge', npc: 'pilgrim', item: 'thirst' },
  '10,1': { name: 'Hollow Choir Loft', boss: 'saint' },
  '10,3': { name: 'Marrow Vault', secret: true, item: 'bone8', item2: 'vial3' },
  '9,2': { name: 'Rib Bridge', item: 'rain' },
  '8,5': { name: 'Spire Foot', item: 'heart3' },
  '9,3': { name: 'Knuckle Ossuary', item: 'knuckle' },
  // Final
  '5,1': { name: 'Root Antechamber', shrine: true },
  '5,0': { name: 'Stair of Vows', npc: 'bride' },
  '6,0': { name: 'Throne of the Red Root', boss: 'vowmother' },
};

// Items in the world. kind: relic | bead | prayer | bone | heart | vial
export const ITEMS = {
  vial1: { kind: 'vial', name: 'Empty Vial', desc: 'One more flask to carry.' },
  vial2: { kind: 'vial', name: 'Empty Vial', desc: 'One more flask to carry.' },
  vial3: { kind: 'vial', name: 'Empty Vial', desc: 'One more flask to carry.' },
  heart1: { kind: 'heart', name: 'Lily Heart', desc: 'Max health +20.' },
  heart2: { kind: 'heart', name: 'Lily Heart', desc: 'Max health +20.' },
  heart3: { kind: 'heart', name: 'Lily Heart', desc: 'Max health +20.' },
  lantern: { kind: 'relic', id: 'lantern', name: 'Lantern of the Unburied', desc: 'Breakable walls glow. Secrets show on the map.' },
  choirbone: { kind: 'relic', id: 'choirbone', name: 'Choir Bone', desc: 'Fervour slowly returns on its own.' },
  knuckle: { kind: 'relic', id: 'knuckle', name: 'Saint\'s Knuckle', desc: '+30% damage while at full health.' },
  embers: { kind: 'bead', id: 'embers', name: 'Bead of Embers' },
  ash: { kind: 'bead', id: 'ash', name: 'Bead of Ash' },
  patience: { kind: 'bead', id: 'patience', name: 'Bead of Patience' },
  thirst: { kind: 'bead', id: 'thirst', name: 'Bead of Thirst' },
  lance: { kind: 'prayer', id: 'lance', name: 'Thorn Lance' },
  veil: { kind: 'prayer', id: 'veil', name: 'Ash Veil' },
  bell: { kind: 'prayer', id: 'bell', name: 'Bell of Judgement' },
  rain: { kind: 'prayer', id: 'rain', name: 'Red Rain' },
};
for (let i = 1; i <= 8; i++) ITEMS['bone' + i] = { kind: 'bone', name: 'Votive Bone', desc: 'A finger bone tied with red thread.' };

export const BEADS = {
  embers: { name: 'Bead of Embers', desc: 'Sword damage +15%.' },
  ash: { name: 'Bead of Ash', desc: 'Fervour gain on hit doubled.' },
  patience: { name: 'Bead of Patience', desc: 'Parry window is wider.' },
  thirst: { name: 'Bead of Thirst', desc: 'Kills restore 6 health.' },
  iron: { name: 'Bead of Iron', desc: 'Damage taken -20%.', price: 300 },
  marrow: { name: 'Bead of Marrow', desc: 'Max health +25.', price: 400 },
  glass: { name: 'Bead of Glass', desc: 'Prayers cost 25% less.', price: 350 },
};
export const BEAD_SLOTS = 3;

export const RELICS = {
  lantern: ITEMS.lantern, choirbone: ITEMS.choirbone, knuckle: ITEMS.knuckle,
  sandal: { kind: 'relic', id: 'sandal', name: 'Pilgrim\'s Sandal', desc: 'Dodge-slide keeps you untouchable longer.' },
};

export const PRAYERS = {
  lance: { name: 'Thorn Lance', cost: 20, desc: 'Throw a spear of thorn.' },
  veil: { name: 'Ash Veil', cost: 35, desc: 'Ash guards you. Damage halved for 8s.' },
  bell: { name: 'Bell of Judgement', cost: 45, desc: 'A toll that strikes everything near.' },
  rain: { name: 'Red Rain', cost: 50, desc: 'Petals like knives fall around you.' },
};

export const SWORD_TREE = {
  edge1: { name: 'Edge I', cost: 120, desc: 'Sword damage +20%.' },
  edge2: { name: 'Edge II', cost: 260, req: 'edge1', desc: 'Sword damage +20%.' },
  edge3: { name: 'Edge III', cost: 520, req: 'edge2', desc: 'Sword damage +25%.' },
  riposte: { name: 'Riposte Mastery', cost: 200, desc: 'Ripostes deal x4 instead of x3.' },
  charged: { name: 'Charged Edge', cost: 220, desc: 'Heavy attack charges faster, hits harder.' },
  quake: { name: 'Quake Plunge', cost: 300, req: 'edge1', desc: 'Plunge attack shockwave is wider.' },
  bloodlet: { name: 'Bloodletting', cost: 420, req: 'edge2', desc: 'Each hit restores 1 health.' },
};

export const ABILITIES = {
  djump: { name: 'Ashen Wing', desc: 'Jump again in the air.' },
  climb: { name: 'Thorn Grip', desc: 'Cling to and climb thorned walls.' },
  dash: { name: 'Petal Veil', desc: 'Dodge-slide through red thorn hedges.' },
};

// Enemy types. ai: melee | heavy | flyer | ranged | hopper | caster | shield
export const ENEMIES = {
  acolyte: { name: 'Hollow Acolyte', ai: 'melee', hp: 34, dmg: 12, speed: 0.75, w: 14, h: 28, windup: 26, active: 8, recover: 30, reach: 30, lunge: 3.2, obols: 8, sight: 170 },
  bellcarrier: { name: 'Bell Carrier', ai: 'heavy', hp: 80, dmg: 22, speed: 0.45, w: 20, h: 32, windup: 44, active: 10, recover: 48, reach: 38, obols: 20, sight: 160, weight: 3 },
  wraith: { name: 'Lily Wraith', ai: 'flyer', hp: 24, dmg: 11, speed: 0.9, w: 14, h: 18, windup: 30, active: 30, recover: 40, reach: 110, obols: 10, sight: 190, fly: true },
  crawler: { name: 'Thorn Crawler', ai: 'ranged', hp: 26, dmg: 10, speed: 0.5, w: 18, h: 12, windup: 34, active: 4, recover: 60, reach: 170, obols: 9, sight: 180, proj: 'thorn' },
  monk: { name: 'Censer Monk', ai: 'ranged', hp: 40, dmg: 14, speed: 0.55, w: 14, h: 28, windup: 38, active: 4, recover: 70, reach: 180, obols: 14, sight: 200, proj: 'fire' },
  nun: { name: 'Drowned Nun', ai: 'melee', hp: 42, dmg: 15, speed: 0.6, w: 14, h: 28, windup: 32, active: 12, recover: 36, reach: 40, lunge: 1.5, obols: 13, sight: 120, ambush: true },
  archer: { name: 'Bone Archer', ai: 'ranged', hp: 28, dmg: 12, speed: 0.6, w: 14, h: 28, windup: 40, active: 4, recover: 50, reach: 220, obols: 11, sight: 230, proj: 'arrow' },
  flagellant: { name: 'Flagellant', ai: 'melee', hp: 46, dmg: 9, speed: 1.15, w: 14, h: 28, windup: 18, active: 6, recover: 70, reach: 28, lunge: 2.2, combo: 3, obols: 15, sight: 170 },
  guard: { name: 'Reliquary Guard', ai: 'shield', hp: 60, dmg: 16, speed: 0.5, w: 16, h: 30, windup: 34, active: 8, recover: 40, reach: 32, lunge: 2, obols: 18, sight: 150, shield: true },
  weeper: { name: 'Weeping Head', ai: 'caster', hp: 22, dmg: 10, speed: 0.6, w: 16, h: 16, windup: 36, active: 4, recover: 80, reach: 200, obols: 10, sight: 210, fly: true, proj: 'tear', spread: 3 },
  imp: { name: 'Ember Imp', ai: 'hopper', hp: 20, dmg: 10, speed: 1.4, w: 12, h: 12, windup: 20, active: 30, recover: 30, reach: 120, obols: 8, sight: 180 },
  choir: { name: 'Choir Shade', ai: 'caster', hp: 36, dmg: 13, speed: 0, w: 14, h: 26, windup: 40, active: 4, recover: 90, reach: 240, obols: 16, sight: 240, fly: true, proj: 'orb', teleport: true },
};

// Bosses. Each phase starts below hpBelow (fraction). Attacks pick from the phase list.
export const BOSSES = {
  warden: {
    name: 'The Tolling Warden', zone: 0, hp: 420, w: 44, h: 64, dmg: 22, reward: 'djump', obols: 400,
    phases: [
      { hpBelow: 1.0, speed: 1.0, attacks: ['slam', 'sweep', 'charge'] },
      { hpBelow: 0.5, speed: 1.25, attacks: ['slam', 'sweep', 'charge', 'rain'] },
    ],
  },
  mother: {
    name: 'Mother of Thorns', zone: 1, hp: 480, w: 48, h: 72, dmg: 20, reward: 'climb', obols: 500, rooted: true,
    phases: [
      { hpBelow: 1.0, speed: 1.0, attacks: ['spikes', 'volley', 'sweep'] },
      { hpBelow: 0.55, speed: 1.2, attacks: ['spikes', 'volley', 'wave', 'summon'] },
    ],
  },
  abbess: {
    name: 'Abbess Undertow', zone: 2, hp: 520, w: 36, h: 60, dmg: 22, reward: 'dash', obols: 600, floats: true,
    phases: [
      { hpBelow: 1.0, speed: 1.0, attacks: ['wave', 'dive', 'rain'] },
      { hpBelow: 0.5, speed: 1.3, attacks: ['wave', 'dive', 'rain', 'volley'] },
    ],
  },
  censer: {
    name: 'The Gilded Censer', zone: 3, hp: 600, w: 56, h: 70, dmg: 24, reward: 'seal', obols: 700, floats: true,
    phases: [
      { hpBelow: 1.0, speed: 1.0, attacks: ['volley', 'sweep', 'rain'] },
      { hpBelow: 0.6, speed: 1.15, attacks: ['volley', 'sweep', 'beams', 'charge'] },
      { hpBelow: 0.3, speed: 1.35, attacks: ['volley', 'beams', 'charge', 'rain'] },
    ],
  },
  saint: {
    name: 'Saint of the Hollow Choir', zone: 4, hp: 620, w: 36, h: 64, dmg: 24, reward: 'seal', obols: 800, floats: true,
    phases: [
      { hpBelow: 1.0, speed: 1.0, attacks: ['beams', 'orbs', 'teleport'] },
      { hpBelow: 0.5, speed: 1.3, attacks: ['beams', 'orbs', 'teleport', 'volley'] },
    ],
  },
  vowmother: {
    name: 'The Vow-Mother, Root of the Bloom', zone: 5, hp: 900, w: 52, h: 80, dmg: 26, reward: 'ending', obols: 0, final: true,
    phases: [
      { hpBelow: 1.0, speed: 1.0, attacks: ['sweep', 'leap', 'wave'] },
      { hpBelow: 0.66, speed: 1.15, attacks: ['beams', 'volley', 'spikes', 'leap'] },
      { hpBelow: 0.3, speed: 1.4, attacks: ['sweep', 'beams', 'rain', 'spikes', 'charge'] },
    ],
  },
};

// Attack timing (frames at 60 Hz) before phase speed scaling.
export const BOSS_ATTACKS = {
  slam: { windup: 46, active: 10, recover: 46, parry: true },
  sweep: { windup: 40, active: 12, recover: 40, parry: true },
  charge: { windup: 50, active: 70, recover: 50, parry: false },
  leap: { windup: 36, active: 50, recover: 44, parry: false },
  spikes: { windup: 48, active: 20, recover: 40, parry: false },
  volley: { windup: 42, active: 6, recover: 50, parry: false },
  rain: { windup: 50, active: 60, recover: 40, parry: false },
  beams: { windup: 56, active: 24, recover: 40, parry: false },
  teleport: { windup: 30, active: 4, recover: 26, parry: false },
  wave: { windup: 44, active: 6, recover: 46, parry: false },
  summon: { windup: 50, active: 4, recover: 60, parry: false },
  orbs: { windup: 44, active: 4, recover: 60, parry: false },
  dive: { windup: 46, active: 40, recover: 46, parry: false },
};

export const NPCS = {
  calloway: { name: 'Brother Calloway', lines: [
    'You came up out of the ground. Most stay down.',
    'I bury what the lilies leave. It keeps my hands busy.',
    'Bring me votive bones. Dead fingers ought to be counted.'] },
  marrow: { name: 'Old Marrow', shop: true, lines: [
    'Obols for beads. Beads for living a little longer.',
    'No credit. The dead never pay it back.'] },
  ume: { name: 'Sister Ume', lines: [
    'I pick the lilies so they do not pick me.',
    'The Mother sleeps in the root hollow, west and down. Her thorns know your name.',
    'If you kill her, the trees will stop screaming. Maybe.'] },
  ashkettle: { name: 'Smith Ashkettle', smith: true, lines: [
    'That blade was made from a reliquary nail. I can make it worse for them.',
    'Bring obols. Fire does not work for prayers.'] },
  choirboy: { name: 'The Drowned Choirboy', lines: [
    'We sang until the water came in. Then we sang under it.',
    'The Abbess still counts us every night. She is always one short.'] },
  pilgrim: { name: 'The Unnamed Pilgrim', lines: [
    'I walked here to be forgiven. There was no one at the top to do it.',
    'Five seals open the throne. Each one is a dead saint. You have the hands for it.'] },
  bride: { name: 'The Hollow Bride', lines: [
    'She is behind the door. She was a mother once, then a vow, then a root.',
    'Cut it. Do not listen when she begs. She learned it from us.'] },
};

export const STORY = {
  intro: [
    'The red lilies came up through the graves first.',
    'Then through the living.',
    'Under the Throne the Vow-Mother sleeps, and the bloom is her breath.',
    'You were buried with a thorn in your heart. You woke anyway.',
  ],
  ending: [
    'You cut the root.',
    'The lilies go grey and fall like ash.',
    'Nobody comes to thank you. There is nobody left who would.',
    'Somewhere below, the cracked bell rings once. For you.',
    'HIGANBANA THORN - THE END',
  ],
  bossDown: {
    warden: 'The bell falls silent. ASHEN WING: press jump in the air.',
    mother: 'The roots let go. THORN GRIP: hold toward thorned walls to climb.',
    abbess: 'The water goes still. PETAL VEIL: dodge-slide through red thorn hedges.',
    censer: 'The censer cools. A seal breaks.',
    saint: 'The choir ends mid-note. A seal breaks.',
  },
};
