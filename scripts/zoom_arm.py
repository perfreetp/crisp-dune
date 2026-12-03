# -*- coding: utf-8 -*-
"""放大第37格角色区域，对比故障态（左臂在身体下）与修复态（左臂在身体上）。"""
from pathlib import Path
from playwright.sync_api import sync_playwright

SHOTS = Path(__file__).resolve().parent.parent / "exports" / "screenshots"
SHOTS.mkdir(parents=True, exist_ok=True)

with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=["--force-color-profile=srgb"])
    pg = b.new_context(viewport={"width": 1600, "height": 900}, device_scale_factor=2).new_page()
    pg.goto("http://127.0.0.1:4174/", wait_until="networkidle", timeout=60000)
    pg.wait_for_function("() => window.__PS__", timeout=30000)
    pg.wait_for_timeout(2000)

    def clip_character():
        return pg.evaluate(
            """() => {
              const h = document.querySelector('.ps-canvas-host').getBoundingClientRect();
              // 设计坐标角色区域 x 214..268, y 200..250
              const x0 = h.left + (214/480)*h.width;
              const y0 = h.top + (200/270)*h.height;
              const w = ((268-214)/480)*h.width;
              const hh = ((250-200)/270)*h.height;
              return { x: x0, y: y0, width: w, height: hh };
            }""")

    pg.evaluate("() => window.__PS__.loadBugScenario()")
    pg.wait_for_timeout(1200)
    clip = clip_character()
    pg.screenshot(path=str(SHOTS / "zoom-bug-arm.png"), clip=clip)

    pg.evaluate("() => window.__PS__.fixArmOrder()")
    pg.wait_for_timeout(800)
    pg.screenshot(path=str(SHOTS / "zoom-fixed-arm.png"), clip=clip)

    # 关掉叠图再截一张修复态，便于看纯色像素
    pg.evaluate("() => window.__PS__.setOverlay(false)")
    pg.wait_for_timeout(600)
    pg.screenshot(path=str(SHOTS / "zoom-fixed-nooverlay.png"), clip=clip)
    print("clips saved", clip)
    b.close()
