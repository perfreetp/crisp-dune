# -*- coding: utf-8 -*-
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b = p.chromium.launch(headless=True)
    pg = b.new_context(viewport={"width": 1600, "height": 900}).new_page()
    msgs = []
    pg.on("console", lambda m: msgs.append(f"[{m.type}] {m.text[:200]}"))
    pg.on("pageerror", lambda e: msgs.append(f"[pageerror] {e}"))
    pg.goto("http://127.0.0.1:4174/", wait_until="networkidle", timeout=60000)
    pg.wait_for_function("() => window.__PS__", timeout=30000)
    pg.wait_for_timeout(2500)
    out = pg.evaluate(
        """() => {
          const stage = document.querySelector('ps-canvas-stage');
          const scripts = [...document.scripts].map(s => s.src);
          const res = performance.getEntriesByType('resource').map(r => r.name).filter(n => n.includes('index-'));
          return {
            stageTag: stage ? stage.tagName : null,
            stageClass: stage ? stage.className : null,
            stageInnerHead: stage ? stage.innerHTML.slice(0, 1200) : null,
            scripts, res,
            fxHostByRole: !!document.querySelector('[data-role=fx-host]'),
            hostByRole: !!document.querySelector('[data-role=host]'),
            canvasCount: document.querySelectorAll('canvas').length,
          };
        }""")
    import json
    print(json.dumps(out, ensure_ascii=False, indent=1))
    print("MESSAGES:", msgs[:10])
    b.close()
