# -*- coding: utf-8 -*-
"""视觉 + 性能探针：curated / bug37 / fixed / stress 截图与 FPS。"""
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

SHOTS = Path(__file__).resolve().parent.parent / "exports" / "screenshots"
SHOTS.mkdir(parents=True, exist_ok=True)
BASE = "http://127.0.0.1:4174/"

with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=["--force-color-profile=srgb"])
    pg = b.new_context(viewport={"width": 1600, "height": 900}, device_scale_factor=1).new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(BASE, wait_until="networkidle", timeout=60000)
    pg.wait_for_function("() => window.__PS__", timeout=30000)
    pg.wait_for_timeout(2500)
    pg.screenshot(path=str(SHOTS / "probe-1-curated.png"))
    print("curated fps:", pg.evaluate("() => window.__PS__.getFps()"),
          "batches:", pg.evaluate("() => window.__PS__.getBatchCount()"))

    pg.evaluate("() => window.__PS__.loadBugScenario()")
    pg.wait_for_timeout(1200)
    pg.screenshot(path=str(SHOTS / "probe-2-bug37.png"))
    print("bug:", json.dumps(pg.evaluate("""() => {
      const s = window.__PS__.getState();
      return { arm: s.order.indexOf('char_xiaoou_left_arm'), body: s.order.indexOf('char_xiaoou_body'),
               fixed: window.__STUDIO__.isArmOrderFixed(), frame: s.currentFrame };
    }""")))

    pg.evaluate("() => window.__PS__.fixArmOrder()")
    pg.wait_for_timeout(800)
    pg.screenshot(path=str(SHOTS / "probe-3-fixed.png"))
    print("fixed:", pg.evaluate("() => window.__STUDIO__.isArmOrderFixed()"))

    perf = pg.evaluate("async () => await window.__PS__.loadStressScene()")
    print("stress(120):", json.dumps(perf, ensure_ascii=False))
    pg.wait_for_timeout(800)
    pg.screenshot(path=str(SHOTS / "probe-4-stress-merged.png"))

    pg.evaluate("""() => { window.__STUDIO__.particleLayers().forEach(l => window.__STUDIO__.setParticleDensity(l.id, 260)); }""")
    pg.wait_for_timeout(1500)
    samples = [pg.evaluate("() => window.__PS__.getFps()") for _ in range(8)]
    counts = pg.evaluate("""() => ({
      decos: Object.keys(window.__STUDIO__.state.decorations).length,
      fx: window.__STUDIO__.particleLayers().length,
      particles: window.__STUDIO__.particleSys.totalParticles(window.__STUDIO__.particleLayers()),
      batches: window.__PS__.getBatchCount() })""")
    pg.screenshot(path=str(SHOTS / "probe-5-stress-max.png"))
    print("max-density fps samples:", samples)
    print("counts:", json.dumps(counts, ensure_ascii=False))
    print("pageerrors:", errs[:5])
    b.close()
