# Changelog

## v1.0.0 - 2026-12-23

First release.

### Added
- 480x270 pixel-art renderer with nearest-neighbour scaling, procedural sprites and a limited red/gold/bone/black
  palette; player animations for idle, run, jump, fall, 3-hit combo, charged heavy, dodge-slide, parry, riposte,
  hurt, death, plunge, ledge grab, ladder/wall climb, flask and prayer.
- Parallax backgrounds, stained-window back walls, lighting with zone tints, particles (blood, sparks, embers,
  dust, petals) and screen shake.
- Stamina-free combat: hitstop, knockback, parry and riposte, dodge i-frames, charged heavy, plunge shockwave,
  flasks refilled at shrines, fervour and four prayers, guilt fragment on death.
- 51-room interconnected world in 6 zones with map screen, shrine fast travel, double jump / wall-climb /
  thorn-dash / seal gates, secrets behind breakable walls, spike pits and moving platforms.
- 12 enemy types with telegraphs; 5 bosses plus a final boss, each with 2-3 phases.
- Relics, 3-slot bead rosary, sword upgrade tree, Lily Hearts, Empty Vials, Votive Bones; obols earned in-game only.
- NPCs, a short story and an ending.
- localStorage saves, pause menu, key remapping, gamepad support, WebAudio music and sound effects.
- Node test suite and headless Playwright smoke test with screenshots in `shots/thorn-v1/`.

### Controls
Arrows/WASD move, Space jump, J attack (hold to charge, Down+J in the air to plunge), K dodge, L parry, I prayer,
F flask, Up/E interact, M map, Esc pause. Gamepad: A jump, X attack, B dodge, RB parry, LB prayer, Y flask,
Start pause, Back map. All keys remappable in Pause > Controls.
