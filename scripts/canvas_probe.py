# -*- coding: utf-8 -*-
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b = p.chromium.launch(headless=True)
    pg = b.new_context(viewport={"width": 1600, "height": 900}).new_page()
    pg.goto("http://127.0.0.1:4174/", wait_until="networkidle", timeout=60000)
    pg.wait_for_function("() => window.__PS__", timeout=30000)
    pg.wait_for_timeout(2500)
    info = pg.evaluate("""() => {
      const fx = document.querySelector('.ps-fx-host');
      const host = document.querySelector('.ps-canvas-host');
      const canvases = [...document.querySelectorAll('canvas')].map(c => ({
        cls: c.className, w: c.width, h: c.height,
        parentCls: c.parentElement ? c.parentElement.className : null,
        parentRole: c.parentElement ? c.parentElement.getAttribute('data-role') : null,
        inFx: !!c.closest('.ps-fx-host'), inHost: !!c.closest('.ps-canvas-host'),
      }));
      return {
        fxExists: !!fx, fxChildren: fx ? fx.children.length : -1, fxHTMLlen: fx ? fx.innerHTML.length : 0,
        fxPointerEvents: fx ? getComputedStyle(fx).pointerEvents : null,
        hostChildren: [...host.children].map(c => c.className || c.tagName),
        canvases,
        stack: !!window.__STUDIO__.renderer,
        fxChart: !!(window.__STUDIO__.renderer && window.__STUDIO__.renderer.fx && window.__STUDIO__.renderer.fx.chart),
      };
    }""")
    import json
    print(json.dumps(info, ensure_ascii=False, indent=1))
    b.close()
