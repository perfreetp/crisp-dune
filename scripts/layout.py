# -*- coding: utf-8 -*-
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b = p.chromium.launch(headless=True)
    pg = b.new_context(viewport={"width": 1600, "height": 900}, device_scale_factor=1).new_page()
    pg.goto("http://127.0.0.1:4174/", wait_until="networkidle", timeout=60000)
    pg.wait_for_function("() => window.__PS__", timeout=30000)
    pg.wait_for_timeout(2500)
    info = pg.evaluate(
        """() => {
          const r = el => { if(!el) return null; const b = el.getBoundingClientRect(); const cs = getComputedStyle(el);
            return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height),
                     display: cs.display, gridCols: cs.gridTemplateColumns, width: cs.width, height: cs.height,
                     pad: cs.padding, overflow: cs.overflow }; };
          return {
            vw: document.documentElement.clientWidth, vh: document.documentElement.clientHeight,
            app: r(document.querySelector('ps-app')),
            topbar: r(document.querySelector('ps-topbar')),
            work: r(document.querySelector('.ps-work')),
            left: r(document.querySelector('ps-left-panel')),
            centerCol: r(document.querySelector('.ps-center-col')),
            stage: r(document.querySelector('ps-canvas-stage')),
            area: r(document.querySelector('.ps-stage-area')),
            host: r(document.querySelector('.ps-canvas-host')),
            right: r(document.querySelector('ps-layers-panel')),
            timeline: r(document.querySelector('ps-timeline')),
            hostStyle: document.querySelector('.ps-canvas-host').getAttribute('style'),
          };
        }""")
    import json
    print(json.dumps(info, ensure_ascii=False, indent=1))
    b.close()
