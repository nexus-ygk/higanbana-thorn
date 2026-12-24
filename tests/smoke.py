"""Headless Playwright smoke test for Higanbana Thorn.

Loads index.html?debug, starts a new game through the title menu, walks through rooms in every zone with
scripted input, parries an enemy, beats every boss with the scripted boss fighter (game time fast-forwarded
through the ?debug hooks), opens the map / upgrade menus, reaches the ending, and fails on any console error.

Usage: python3 tests/smoke.py [--shots DIR]
Needs: pip install playwright && python3 -m playwright install chromium
"""
import sys, os, time, json, threading, functools, http.server, socketserver
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ARGS = sys.argv[1:]
SHOTS = ARGS[ARGS.index('--shots') + 1] if '--shots' in ARGS else None


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def serve():
    socketserver.TCPServer.allow_reuse_address = True
    s = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=ROOT))
    s.daemon_threads = True
    threading.Thread(target=s.serve_forever, daemon=True).start()
    return s.server_address[1]


# zone -> (start room, direction, start x) for the scripted walk; it keeps walking through up to 3 rooms
WALKS = {0: ('4,3', 1, 40), 1: ('1,3', 1, 40), 2: ('6,5', -1, 588), 3: ('1,1', 1, 40), 4: ('8,4', 1, 40), 5: ('5,0', 1, 380)}
BOSSES = ['warden', 'mother', 'abbess', 'censer', 'saint', 'vowmother']


def main():
    port = serve()
    fails, logs = [], []
    with sync_playwright() as p:
        b = p.chromium.launch(args=['--autoplay-policy=no-user-gesture-required'])
        pg = b.new_page(viewport={'width': 960, 'height': 540})
        pg.on('console', lambda m: logs.append((m.type, m.text)))
        pg.on('pageerror', lambda e: logs.append(('pageerror', str(e))))
        pg.goto('http://127.0.0.1:%d/index.html?debug' % port)
        pg.wait_for_function('window.__ht !== undefined', timeout=60000)
        pg.evaluate('localStorage.clear()')
        time.sleep(1.0)

        def shot(name):
            if SHOTS:
                os.makedirs(SHOTS, exist_ok=True)
                pg.evaluate('__ht.draw()')
                pg.screenshot(path=os.path.join(SHOTS, name))

        def ev(js, *a):
            return pg.evaluate(js, *a)

        shot('01_title.png')
        # new game through the real menu
        ev('__ht.press("jump")')
        for _ in range(4):
            ev('__ht.press("jump")')
        st = ev('__ht.state()')
        if st['mode'] != 'play':
            fails.append('new game did not reach play mode: %s' % st['mode'])
        # real-time play for a moment (render loop + input), measure fps
        pg.keyboard.down('ArrowRight'); time.sleep(1.2); pg.keyboard.up('ArrowRight')
        pg.keyboard.press('Space'); time.sleep(1.5)
        fps = ev('__ht.fps')
        print('fps (headless, real time):', round(fps, 1))
        if fps < 30:
            fails.append('fps too low: %.1f' % fps)

        ev('__ht.debug({god:true}); __ht.give({abilities:{djump:true,climb:true,dash:true}, prayers:["lance","veil","bell","rain"], obols:3000, beads:["iron","embers"]})')

        # ---- play every zone with scripted walking input
        for z, (room, d, x0) in WALKS.items():
            ev('([r,x])=>__ht.warp(r,x,19*16-28)', [room, x0])
            ev('d=>__ht.pilot("walk", d)', d)
            seen = [room]
            for _ in range(60):
                s = ev('__ht.run(120)')
                if s['room'] != seen[-1]:
                    seen.append(s['room'])
                if len(seen) >= 3 or (z == 5 and len(seen) >= 2):
                    break
            ev('__ht.pilot(null)')
            print('zone %d walked: %s' % (z, ' -> '.join(seen)))
            if len(seen) < 2:
                fails.append('zone %d: scripted walk never left %s' % (z, room))

        # ---- staged gameplay shots: stand near a zone's enemies and fight for a moment
        for z in (0, 1, 2, 3):
            ok = ev('''z => {
              const g = __ht.game; let pick = null;
              for (const r of g.rooms.values()) { if (r.zone !== z || r.feat.boss || r.feat.shrine) continue; const b = g.getBuilt(r.id); if (b.enemies.length >= 2) { pick = [r.id, b.enemies[0].x]; break; } }
              if (!pick) return false;
              __ht.warp(pick[0], Math.max(40, pick[1] - 70), 19*16-28); g.player.hp = g.player.maxHp; g.player.fervour = 60;
              __ht.run(70, false);
              for (let i = 0; i < 24; i++) { if (i % 8 === 0) __ht.press('attack'); else __ht.run(1, false); }
              return pick[0]; }''', z)
            if not ok:
                fails.append('no enemy room for zone %d' % z)
            shot('%02d_zone%d.png' % (2 + z, z))

        # ---- parry: a Hollow Acolyte telegraphs, we parry at the end of its windup
        ev('__ht.warp("6,3", 200, 19*16-28)')
        got = ev('''() => {
          const g = __ht.game; g.enemies = []; g.player.face = 1;
          const e = g.spawnEnemy('acolyte', 232, 19*16); e.face = -1; e.hp = e.maxHp = 500; e.set('windup');
          for (let i = 0; i < 80; i++) {
            const pr = e.state === 'windup' && e.t === e.d.windup - 2;
            if (pr) __ht.press('parry'); else __ht.run(1, false);
            if (g.player.state === 'parryOk') return true;
          }
          return false; }''')
        if not got:
            fails.append('parry did not land')
        shot('06_parry.png')
        ev('__ht.press("attack")'); ev('__ht.run(30,false)')

        # ---- bosses
        for i, bid in enumerate(BOSSES):
            room = ev('id=>__ht.bossRoom(id)', bid)
            ev('r=>__ht.warp(r, 200, 19*16-28)', room)
            ev('__ht.pilot("boss")')
            took = False
            beaten = False
            for k in range(1000):
                s = ev('__ht.run(30)')
                if s['bosses'].get(bid):
                    beaten = True
                    break
                if not took and k >= 8 and ev('(__ht.game.boss && __ht.game.boss.flash === 0 && (__ht.game.boss.state === "active" || (__ht.game.boss.state === "windup" && __ht.game.boss.t < __ht.game.boss.dur("windup") - 14))) || false'):
                    took = True
                    ev('__ht.pilot(null)')
                    shot('%02d_boss_%s.png' % (7 + i, bid))
                    ev('__ht.pilot("boss")')
            ev('__ht.pilot(null)')
            s = ev('__ht.state()')
            print('boss %-10s beaten=%s parries=%s hp=%s mode=%s' % (bid, beaten, s['parries'], round(s['hp']), s['mode']))
            if not beaten:
                fails.append('boss %s not beaten (%s)' % (bid, json.dumps(s['boss'])))
            if bid != 'vowmother':
                ev('__ht.run(200,false)')

        st = ev('__ht.state()')
        if st['mode'] != 'ending':
            fails.append('final boss did not lead to the ending (mode=%s)' % st['mode'])
        else:
            ev('__ht.run(150,false)')
            shot('13_ending.png')

        # ---- map + upgrade menus
        ev('__ht.game.mode = "play"; __ht.warp("5,3"); __ht.game.player.hp = __ht.game.player.maxHp')
        ev('__ht.press("map")')
        if ev('__ht.state().mode') != 'map':
            fails.append('map did not open')
        shot('14_map.png')
        ev('__ht.press("map")')
        ev('__ht.press("pause")'); ev('__ht.press("down")'); ev('__ht.press("jump")')
        if ev('__ht.state().mode') != 'inventory':
            fails.append('inventory did not open from pause')
        ev('__ht.press("jump")')  # string the first bead
        shot('15_upgrades.png')
        ev('__ht.ui.tab = 3; __ht.game.s.obols += 2000; __ht.game.sword.edge1 = true; __ht.game.sword.riposte = true')
        shot('16_sword_tree.png')
        ev('__ht.press("dodge")'); ev('__ht.press("dodge")')
        # smith and shop via NPC talk
        ev('__ht.warp("3,1"); __ht.game.talk("ashkettle")')
        ev('__ht.press("jump")')
        shot('17_smith.png')
        ev('__ht.press("dodge")')
        # controls remap through the UI
        ev('__ht.game.mode = "pause"; __ht.ui.idx = 3; __ht.press("jump")')
        if ev('__ht.state().mode') != 'controls':
            fails.append('controls screen did not open')
        ev('__ht.press("jump")')
        pg.keyboard.press('KeyG')
        time.sleep(0.2)
        if 'KeyG' not in ev('__ht.input.keys.left'):
            fails.append('remap did not take')
        ev('__ht.input.resetKeys()')
        # save exists and reloads
        if not ev('__ht.hasSave()'):
            fails.append('no save in localStorage')
        pg.reload()
        pg.wait_for_function('window.__ht !== undefined', timeout=60000)
        time.sleep(0.5)
        ev('__ht.press("jump")')
        s = ev('__ht.state()')
        if s['mode'] != 'play' or not s['bosses'].get('warden'):
            fails.append('continue from save failed: %s' % json.dumps(s)[:200])
        b.close()
    errs = [l for l in logs if l[0] in ('error', 'pageerror')]
    for l in errs:
        print('console', l)
    if errs:
        fails.append('%d console errors' % len(errs))
    print('console errors:', len(errs))
    if fails:
        print('SMOKE FAIL:\n  ' + '\n  '.join(fails))
        sys.exit(1)
    print('SMOKE OK')


if __name__ == '__main__':
    main()
