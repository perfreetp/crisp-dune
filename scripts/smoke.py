# -*- coding: utf-8 -*-
"""快速冒烟：加载页面，报告关键 DOM / 控制台错误 / 截图。"""
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:4174/"
out = Path(__file__).resolve().parent.parent / "exports" / "screenshots"
out.mkdir(parents=True, exist_ok=True)

errors = []
with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=["--force-color-profile=srgb"])
    pg = b.new_context(viewport={"width": 1600, "height": 900}, device_scale_factor=1).new_page()
    pg.on("console", lambda m: errors.append(f"[{m.type}] {m.text}") if m.type in ("error", "warning") else None)
    pg.on("pageerror", lambda e: errors.append(f"[pageerror] {e}"))
    pg.goto(BASE, wait_until="networkidle", timeout=60000)
    pg.wait_for_function("() => window.__PS__", timeout=30000)
    pg.wait_for_timeout(3000)
    info = pg.evaluate(
        """() => ({
          app: !!document.querySelector('ps-app'),
          topbar: !!document.querySelector('ps-topbar'),
          left: !!document.querySelector('ps-left-panel'),
          stage: !!document.querySelector('ps-canvas-stage'),
          right: !!document.querySelector('ps-layers-panel'),
          timeline: !!document.querySelector('ps-timeline'),
          canvas: !!document.querySelector('.ps-canvas-host canvas'),
          swatches: document.querySelectorAll('[data-color]').length,
          blocks: document.querySelectorAll('[data-block]').length,
          layerRows: document.querySelectorAll('.layer-row').length,
          frameCells: document.querySelectorAll('.frame-cell').length,
          fps: window.__PS__.getFps(),
          batches: window.__PS__.getBatchCount(),
          decos: Object.keys(window.__STUDIO__.state.decorations).length,
          orderLen: window.__STUDIO__.state.order.length,
          hostSize: (() => { const r = document.querySelector('.ps-canvas-host').getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; })(),
        })""")
    print("INFO:", info)
    pg.screenshot(path=str(out / "smoke.png"))
    print("CONSOLE/WARNINGS:")
    for e in errors[:40]:
        print(" ", e[:300])
    b.close()
