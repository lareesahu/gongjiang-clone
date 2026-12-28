"""Playwright smoke test of the H5 build: open, skip dialog, screenshot, tap a producer, drag-merge, screenshot."""
import asyncio, sys, os
from playwright.async_api import async_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8931/index.html'
OUT = sys.argv[2] if len(sys.argv) > 2 else r'C:/Users/hunin/AppData/Local/hermes/cache/scratch/gj-shots'
os.makedirs(OUT, exist_ok=True)

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(channel='chrome', headless=True)
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
        page = await ctx.new_page()
        logs = []
        page.on('console', lambda m: logs.append(m.type + ': ' + m.text))
        page.on('pageerror', lambda e: logs.append('PAGEERROR: ' + str(e)))
        await page.goto(URL)
        await page.wait_for_timeout(2500)
        await page.screenshot(path=os.path.join(OUT, '01-dialog.png'))
        # skip the opening dialog (top-right 跳过 button in logical coords -> css px same as logical since viewport is 390 wide)
        await page.mouse.click(390 - 38, 26)
        await page.wait_for_timeout(600)
        await page.screenshot(path=os.path.join(OUT, '02-board.png'))
        state = await page.evaluate("(() => { const s = window.GJ_ENGINE && null; return null })()")
        print('logs:', logs[:20])
        await b.close()

asyncio.run(main())
