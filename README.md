# Higanbana Thorn

A 2D pixel-art soulslike metroidvania for the browser, in a dark religious-gothic style. You are the Thornbound,
buried with a thorn in your heart, climbing through a land where red spider lilies grow out of the dead.
All names, lore and art are original. Everything (sprites, tiles, backgrounds, music, sound) is generated
in code, so the game ships as plain files with no assets and no build step.

**Play:** serve the folder and open `index.html` (ES modules need http, not `file://`):

```
python3 -m http.server 8080    # then open http://localhost:8080
```

## Controls

| Action | Keyboard (default) | Gamepad |
| --- | --- | --- |
| Move | Arrows / WASD | D-pad / left stick |
| Jump (press again in the air once you have Ashen Wing) | Space / Z | A |
| Attack (tap x3 for the combo) | J / X | X |
| Heavy attack | hold Attack, release when charged | hold X |
| Plunge attack | Down + Attack in the air | down + X |
| Dodge-slide (i-frames) | K / C | B |
| Parry (then Attack for a riposte) | L / V | RB / RT |
| Prayer (spends fervour) | I / Q | LB |
| Drink flask | F / R | Y |
| Talk / rest at shrine / climb ladder | Up / E | D-pad up |
| Map | M / Tab | Back |
| Pause | Esc / P | Start |

Every key can be remapped in **Pause > Controls** (saved in localStorage). Ledges are grabbed automatically when
you fall against them holding toward the wall; press Up or Jump to climb over.

## What is in it

- **Pixel art** at 480x270, scaled up by whole numbers with nearest-neighbour. Limited palette of deep reds,
  golds, bone and black. The Thornbound has animated frames for idle, run, jump, fall, a 3-hit combo, charged
  heavy, dodge-slide, parry, riposte, hurt, death, plunge, ledge grab/mantle, ladder/wall climb, flask and prayer.
  Parallax skies per zone, back-wall stained windows, stepped-circle lighting with zone tints, blood sparks,
  embers, dust, petals and screen shake (can be turned off).
- **Combat:** stamina-free. Hitstop and knockback on every hit, parry window with riposte, dodge-slide with
  i-frames, heavy charge, plunge with a shockwave, flasks refilled at shrines, fervour for four prayers
  (Thorn Lance, Ash Veil, Bell of Judgement, Red Rain). Dying leaves a **guilt fragment** where you fell; until you
  touch it again your fervour is capped at 70%.
- **World:** 51 rooms in 6 zones (Bellmire Ossuary, Orchard of Red Lilies, Drowned Cloister, Censer Kilns,
  Ossified Spire, Throne of the Red Root) on one connected map, with an in-game map, fast travel between shrines
  you have lit, ability gates (Ashen Wing double jump, Thorn Grip wall-climb, Petal Veil dash through thorn
  hedges, a five-seal door), breakable walls with secret rooms and votive-bone alcoves, instant-death spike pits
  and moving platforms. Shrines heal you, refill flasks, save, and bring enemies back.
- **Enemies:** 12 types with readable windups (a flashing glint over the head and a white flash just before the
  hit): Hollow Acolyte, Bell Carrier, Lily Wraith, Thorn Crawler, Censer Monk, Drowned Nun, Bone Archer,
  Flagellant, Reliquary Guard (blocks frontal light hits), Weeping Head, Ember Imp, Choir Shade.
- **Bosses:** The Tolling Warden, Mother of Thorns, Abbess Undertow, The Gilded Censer, Saint of the Hollow
  Choir, and the final boss, The Vow-Mother. Each has 2 or 3 phases, telegraphed area attacks (marked columns and
  floor spikes) and parryable melee.
- **Progression:** relics (Lantern of the Unburied, Choir Bone, Saint's Knuckle, Pilgrim's Sandal), a 3-slot rosary
  of beads (7 beads), a sword upgrade tree at Smith Ashkettle's forge (7 nodes), Lily Hearts, Empty Vials and
  8 Votive Bones to bring to Brother Calloway. Obols are earned in the world only; there is nothing to buy with
  real money.
- **NPCs and story:** seven NPCs with short, plain, grim lines, and an ending after the Vow-Mother.
- **Systems:** localStorage save (at shrines, on boss kills, on quit), pause menu, key remapping, gamepad,
  volume/music/shake settings, WebAudio-synthesized music per zone plus a boss track, and all sound effects.
- Stylized pixel blood only; no dismemberment.

## Tests

```
node tests/run.js                                  # unit tests (no dependencies)
pip install playwright && python3 -m playwright install chromium
python3 tests/smoke.py --shots shots/thorn-v1      # headless browser smoke test + screenshots
```

- `tests/run.js` (36 tests): physics and collision (landing, walls, one-way platforms, moving platforms, jump
  heights, ladders, ledge grab, wall-climb), combat (combo + hitstop, parry + riposte, dodge i-frames, shield
  block, spike death + guilt, flasks, prayers, breakable walls), save/load (round trip, repair of bad data,
  storage failures), map connectivity (every room reachable in boss order, no soft-locks at any stage, every
  exit of every room reachable inside the room with a tile-level movement model, gated exits closed without
  their ability), and boss state machines (each boss runs intro, idle, windup, active, recover, uses every
  attack of every phase, phase transitions, parry stagger, rewards and the ending).
- `tests/smoke.py` opens `index.html?debug`, starts a new game through the menu, measures real-time FPS, walks
  through rooms in every zone with scripted input, parries a telegraphed attack, beats all six bosses with a
  scripted fighter, opens the map, inventory and forge, remaps a key, reloads and continues from the save, and
  fails on any console error. Game time is fast-forwarded through the `?debug` hooks.

The `?debug` URL flag exposes `window.__ht` (warp, give, run N steps, scripted pilots). Without the flag none of it
exists.

## Layout

```
index.html          page + canvas
src/data.js         palette, world map, zones, enemies, bosses, items, dialogue
src/world.js        world graph, procedural room geometry, reachability checks
src/physics.js      tile collision, moving platforms
src/player.js       player state machine
src/enemies.js      enemy AI and boss state machines
src/game.js         simulation: rooms, combat, shrines, guilt, progression
src/save.js         save validation and localStorage
src/sprites.js      pixel painter, humanoid rig, tiles, parallax
src/render.js       world, entities, bosses, lighting, HUD
src/ui.js           title, pause, map, inventory, controls, shops, dialogue, ending
src/audio.js        WebAudio music and sound
src/input.js        keyboard, gamepad, remapping
src/autopilot.js    scripted input for tests
```

## License

MIT
