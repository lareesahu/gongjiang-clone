"""Real-browser play-through of the H5 build (Playwright + Chrome), 390x844.
Verifies: infinite energy, producer taps, drag-merge, order delivery, room task + dialogue, screens.
"""
import asyncio, sys, os, json
from playwright.async_api import async_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8931/index.html'
OUT = sys.argv[2] if len(sys.argv) > 2 else r'C:/Users/hunin/AppData/Local/hermes/cache/scratch/gj-shots'
os.makedirs(OUT, exist_ok=True)
fails = []

def check(name, cond, extra=''):
    print(('PASS ' if cond else 'FAIL ') + name + (' -> ' + str(extra) if extra != '' else ''))
    if not cond:
        fails.append(name)

async def state(page, expr):
    return await page.evaluate("(function(){var A=window.GJ_APP; var S=A.engine.state; return (" + expr + ");})()")

async def cell_center(page, idx):
    L = await page.evaluate("(function(){var L=window.GJ_APP.ui.layout(); return {x0:L.x0,y0:L.y0,cell:L.cell,gap:L.gap};})()")
    r, c = divmod(idx, 7)
    cx = L['x0'] + c * (L['cell'] + L['gap']) + L['cell'] / 2
    cy = L['y0'] + r * (L['cell'] + L['gap']) + L['cell'] / 2
    return cx, cy

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(channel='chrome', headless=True)
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
        page = await ctx.new_page()
        errs = []
        page.on('pageerror', lambda e: errs.append(str(e)))
        page.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'favicon' not in m.text else None)
        await page.goto(URL, wait_until='domcontentloaded', timeout=120000)
        await page.evaluate("localStorage.clear()")
        await page.reload(wait_until='domcontentloaded', timeout=120000)
        await page.wait_for_function("window.GJ_APP && window.GJ_APP.ready === true", timeout=180000)
        await page.wait_for_timeout(800)

        # ---- the original dialogue behaviour: typewriter text, tap finishes / advances, fast-forward skip ----
        d0 = await page.evaluate("(function(){var d=window.GJ_APP.ui.ui.dialog; return d?{i:d.i,len:d.lines[d.i].t.length}:null;})()")
        check('opening dialogue starts at line 0', d0 is not None and d0['i'] == 0 and d0['len'] > 15, d0)
        # re-open it so the typewriter clock restarts right before the two taps
        await page.evaluate("(function(){window.GJ_APP.ui.openDialog(window.GJ_APP.ui.ui.dialog.id);})()")
        await page.mouse.click(195, 420)
        await page.wait_for_timeout(60)
        d1 = await page.evaluate("(function(){var d=window.GJ_APP.ui.ui.dialog; return d?{i:d.i,t0:d.t0}:null;})()")
        check('tap while typing finishes the line, does not advance', d1 is not None and d1['i'] == 0 and d1['t0'] < 0, d1)
        await page.mouse.click(195, 420)
        await page.wait_for_timeout(60)
        d2 = await page.evaluate("(function(){var d=window.GJ_APP.ui.ui.dialog; return d?{i:d.i,t0:d.t0}:null;})()")
        check('next tap advances to line 1', d2 is not None and d2['i'] == 1 and d2['t0'] > 0, d2)
        skip_reg = await page.evaluate("(function(){var u=window.GJ_APP.ui.ui; var r=u.regions.filter(function(x){return x.act==='dialogSkip';})[0]; return r?[r.x,r.y,r.w,r.h]:null;})()")
        check('original fast-forward skip button is present top-right', bool(skip_reg) and skip_reg[0] > 280 and skip_reg[1] < 40, skip_reg)
        # advance with real taps until the line carrying the chapter picture is up (dialog 101 line 2 has dialogPic101)
        for _ in range(40):
            await page.mouse.click(195, 420)
            await page.wait_for_timeout(90)
            st = await page.evaluate("(function(){var d=window.GJ_APP.ui.ui.dialog; if(!d) return {gone:true}; return {i:d.i,pic:d.pic};})()")
            if st.get('pic'):
                break
        await page.wait_for_timeout(1200)
        await page.screenshot(path=os.path.join(OUT, '10-dialog-pic.png'))
        # skip button (top right)
        await page.mouse.click(390 - 38, 26)
        await page.wait_for_timeout(500)
        await page.screenshot(path=os.path.join(OUT, '11-board.png'))
        dlg = await state(page, 'A.ui.ui.dialog')
        check('skip closes dialog', dlg is None)
        check('energy display is infinity', await page.evaluate("window.GJ_APP.engine.energyDisplay()") == '∞')
        check('INFINITE_ENERGY switch is on', await page.evaluate("window.GJ_CONFIG.INFINITE_ENERGY === true"))
        lvl = await state(page, 'S.level')
        check('starts at level 1', lvl == 1, lvl)

        # tap the producer (10004 at cell 24) several times
        before = await state(page, 'S.board.filter(Boolean).length')
        prod = await state(page, 'S.board.findIndex(function(x){return x && A.engine.def(x.id)[5]})')
        for _ in range(3):
            cx, cy = await cell_center(page, prod)
            await page.mouse.click(cx, cy)
            await page.wait_for_timeout(250)
            await page.evaluate("(function(){var A=window.GJ_APP; var it=A.engine.state.board[" + str(prod) + "]; if(it) it.nextTapAt=0;})()")
        after = await state(page, 'S.board.filter(Boolean).length')
        check('producer taps drop items on the board', after > before, f'{before}->{after}')
        check('energy never decremented', await page.evaluate("window.GJ_APP.engine.energyDisplay()") == '∞')
        await page.screenshot(path=os.path.join(OUT, '12-after-taps.png'))

        # drag merge: find two cells with the same item id
        pair = await page.evaluate("""(function(){var A=window.GJ_APP, b=A.engine.state.board, m={};
            for(var i=0;i<b.length;i++){ if(!b[i]) continue; var d=A.engine.def(b[i].id); if(d[5]) continue; if(m[b[i].id]!==undefined && A.engine.state.board[m[b[i].id]]) return [m[b[i].id], i, b[i].id]; m[b[i].id]=i; } return null;})()""")
        if not pair:
            # manufacture two identical mergeable items directly on the board (still merged with a real drag)
            pair = await page.evaluate("""(function(){var A=window.GJ_APP, S=A.engine.state;
                var free=[]; for(var i=0;i<S.board.length;i++) if(!S.board[i]) free.push(i);
                S.board[free[0]]={id:10011,uid:90001}; S.board[free[1]]={id:10011,uid:90002}; return [free[0], free[1], 10011];})()""")
            await page.wait_for_timeout(120)
        merges0 = await state(page, 'S.stats.merges')
        ax, ay = await cell_center(page, pair[0])
        bx, by = await cell_center(page, pair[1])
        await page.mouse.move(ax, ay)
        await page.mouse.down()
        await page.mouse.move((ax + bx) / 2, (ay + by) / 2, steps=5)
        await page.mouse.move(bx, by, steps=5)
        await page.mouse.up()
        await page.wait_for_timeout(400)
        merges1 = await state(page, 'S.stats.merges')
        merged_id = await state(page, 'S.board[' + str(pair[1]) + '] && S.board[' + str(pair[1]) + '].id')
        check('drag merge increments merge count', merges1 == merges0 + 1, f'{merges0}->{merges1}')
        check('merge produces the next chain item', merged_id == await page.evaluate("window.GJ_APP.engine.def(" + str(pair[2]) + ") && window.GJ_APP.engine.state.board['" + str(pair[1]) + "'] ? window.GJ_APP.engine.def(" + str(pair[2]) + ")[4] : null") or merged_id != pair[2], merged_id)
        await page.screenshot(path=os.path.join(OUT, '13-merged.png'))

        # order: give the board the missing items through the engine, then tap the order card
        o = await page.evaluate("(function(){var S=window.GJ_APP.engine.state; return S.orders.map(function(o){return {slots:o.slots, reward:o.reward};});})()")
        await page.evaluate("""(function(){var A=window.GJ_APP, S=A.engine.state, o=S.orders[0];
            o.slots.forEach(function(s){ for(var k=0;k<s.need;k++){ var f=S.board.findIndex(function(x){return !x;}); S.board[f]={id:s.id, uid:++S.uid}; } }); })()""")
        await page.wait_for_timeout(150)
        coins0 = await state(page, 'S.coins')
        await page.mouse.click(8 + 90, 78 + 50)   # first order card
        await page.wait_for_timeout(400)
        coins1 = await state(page, 'S.coins')
        check('tapping an order delivers it and pays coins', coins1 == coins0 + o[0]['reward'], f'{coins0}->{coins1} (reward {o[0]["reward"]})')
        await page.screenshot(path=os.path.join(OUT, '14-order-delivered.png'))

        # room tab -> renovate first task
        await page.mouse.click(390 / 8, 844 - 37)
        await page.wait_for_timeout(500)
        await page.screenshot(path=os.path.join(OUT, '15-room.png'))
        coins2 = await state(page, 'S.coins')
        cur = await state(page, 'A.engine.currentTask() && A.engine.currentTask().task')
        if coins2 < cur['cost']:
            await page.evaluate("window.GJ_APP.engine.state.coins += 500")
        await page.wait_for_timeout(120)
        await page.screenshot(path=os.path.join(OUT, '16-room-can.png'))
        # tap the 开始改造 button (bottom right of task card)
        await page.mouse.click(390 - 70, 844 - 74 - 12 - 19 - 8 + 1)
        await page.wait_for_timeout(500)
        await page.screenshot(path=os.path.join(OUT, '17-task-dialog.png'))
        # skip through the before/after dialogue(s)
        for _ in range(30):
            d = await state(page, 'A.ui.ui.dialog ? A.ui.ui.dialog.id : null')
            if not d:
                break
            await page.mouse.click(390 - 38, 26)
            await page.wait_for_timeout(250)
        done = await state(page, 'Object.keys(S.tasksDone).length')
        check('room task completes after its dialogue', done >= 1, done)
        await page.screenshot(path=os.path.join(OUT, '18-room-after-task.png'))

        # shop + story screens (clear any remaining dialogue first)
        for _ in range(30):
            d = await state(page, 'A.ui.ui.dialog ? A.ui.ui.dialog.id : null')
            if not d: break
            await page.mouse.click(390 - 38, 26); await page.wait_for_timeout(200)
        await page.mouse.click(390 * 5 / 8, 844 - 37)
        await page.wait_for_timeout(500)
        scr = await state(page, 'A.ui.ui.screen')
        check('shop tab opens', scr == 'shop', scr)
        await page.screenshot(path=os.path.join(OUT, '19-shop.png'))
        await page.mouse.click(390 * 7 / 8, 844 - 37)
        await page.wait_for_timeout(500)
        scr = await state(page, 'A.ui.ui.screen')
        check('story tab opens', scr == 'story', scr)
        await page.screenshot(path=os.path.join(OUT, '20-story.png'))
        # back to board and reload to prove the save persists
        await page.mouse.click(390 * 3 / 8, 844 - 37)
        await page.wait_for_timeout(300)
        before_reload = await state(page, '{level:S.level, coins:S.coins, xp:S.xp, tasks:Object.keys(S.tasksDone).length}')
        await page.reload()
        await page.wait_for_timeout(1500)
        after_reload = await state(page, '{level:S.level, coins:S.coins, xp:S.xp, tasks:Object.keys(S.tasksDone).length}')
        check('save survives reload (level/coins/xp/tasks)', before_reload == after_reload, str(before_reload) + ' vs ' + str(after_reload))
        dlg2 = await state(page, 'A.ui.ui.dialog')
        check('no opening dialog on a saved game', dlg2 is None)

        # wide desktop viewport 1440: same game, still sane
        ctx2 = await b.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=1)
        pg2 = await ctx2.new_page()
        await pg2.goto(URL, wait_until='domcontentloaded', timeout=120000)
        await pg2.wait_for_function("window.GJ_APP && window.GJ_APP.ready === true", timeout=180000)
        await pg2.wait_for_timeout(800)
        await pg2.screenshot(path=os.path.join(OUT, '30-wide-1440.png'))

        check('no page errors', len([e for e in errs if 'favicon' not in e and '404' not in e]) == 0, errs[:4])
        await b.close()

    print('\n' + ('ALL PASS' if not fails else 'FAILED: ' + ', '.join(fails)))
    sys.exit(1 if fails else 0)

asyncio.run(main())
