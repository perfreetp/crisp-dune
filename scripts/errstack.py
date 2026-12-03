# -*- coding: utf-8 -*-
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b = p.chromium.launch(headless=True)
    pg = b.new_context(viewport={"width": 1600, "height": 900}).new_page()
    pg.on("pageerror", lambda e: print("PAGEERROR STACK:\n", getattr(e, "stack", str(e)), "\n---"))
    pg.on("console", lambda m: print("CONSOLE", m.type, m.text[:500]) if m.type == "error" else None)
    pg.goto("http://127.0.0.1:4174/", wait_until="networkidle", timeout=60000)
    pg.wait_for_timeout(4000)
    print("host rect:", pg.evaluate("() => { const h=document.querySelector('.ps-canvas-host'); const r=h.getBoundingClientRect(); return [r.width,r.height, !!h.querySelector('canvas')]; }"))
    print("studio renderer:", pg.evaluate("() => !!(window.__STUDIO__ && window.__STUDIO__.renderer)"))
    b.close()
