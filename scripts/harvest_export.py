# -*- coding: utf-8 -*-
"""Playwright 收割/冒烟脚本：
  1. 打开构建后的预览站，采集控制台异常与截图
  2. 驱动第37格复盘 -> 修复，校验 DOM 顺序
  3. 真实/模拟 HTML5 拖入像素块
  4. 打开验收清单弹窗跑全部自查，下载自查报告到 docs/
  5. 通过 window.__PS__.buildExportFiles() 收割全部导出文件到 exports/
  6. ZIP 下载校验；1200 装饰 + 8 粒子层满密度 FPS 采样
运行: python scripts/harvest_export.py [base_url]
"""
import json
import os
import sys
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
EXPORTS = ROOT / "exports"
SHOTS = EXPORTS / "screenshots"
DOCS = ROOT / "docs"
for d in (EXPORTS, SHOTS, DOCS):
    d.mkdir(parents=True, exist_ok=True)

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:4174/"

console_errors = []
page_errors = []


def main():
    summary = {"base": BASE, "steps": {}}
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True, args=["--force-color-profile=srgb"])
        context = browser.new_context(viewport={"width": 1600, "height": 900}, device_scale_factor=1)
        page = context.new_page()
        page.on("console", lambda m: console_errors.append(f"[{m.type}] {m.text}") if m.type == "error" else None)
        page.on("pageerror", lambda err: page_errors.append(str(err)))

        page.goto(BASE, wait_until="networkidle", timeout=60000)
        page.wait_for_function("() => !!(window.__PS__ && document.querySelector('ps-app'))", timeout=30000)
        page.wait_for_timeout(2800)  # 等 ECharts 首渲 + FPS 统计
        page.screenshot(path=str(SHOTS / "01-curated.png"))
        summary["steps"]["default_fps"] = page.evaluate("() => window.__PS__.getFps()")
        summary["steps"]["default_batches"] = page.evaluate("() => window.__PS__.getBatchCount()")
        summary["steps"]["default_decos"] = page.evaluate("() => window.__PS__.getState().decorations === undefined ? null : Object.keys(window.__STUDIO__.state.decorations).length")
        print("default fps/batches/decos:", summary["steps"]["default_fps"], summary["steps"]["default_batches"], summary["steps"]["default_decos"])

        # ---------- 第37格复盘 ----------
        page.evaluate("() => window.__PS__.loadBugScenario()")
        page.wait_for_timeout(1400)
        page.screenshot(path=str(SHOTS / "02-bug-frame37.png"))
        bug = page.evaluate(
            """() => {
              const s = window.__PS__.getState();
              const arm = document.querySelector('.layer-row[data-layer-id="char_xiaoou_left_arm"]');
              const body = document.querySelector('.layer-row[data-layer-id="char_xiaoou_body"]');
              const r = el => el ? Math.round(el.getBoundingClientRect().top) : null;
              return {
                frame: s.currentFrame, overlay: s.overlayPrev, bugScenario: s.bugScenario,
                orderArm: s.order.indexOf('char_xiaoou_left_arm'),
                orderBody: s.order.indexOf('char_xiaoou_body'),
                armTop: r(arm), bodyTop: r(body),
                ghostSeries: ((window.__STUDIO__.renderer && window.__STUDIO__.renderer.main && window.__STUDIO__.renderer.main.frameIds) || []).filter(x => x.startsWith('ghost_')).length,
                frame37Marked: !!document.querySelector('[data-frame="37"].is-bug'),
              };
            }""")
        summary["steps"]["bug"] = bug
        print("bug scenario:", json.dumps(bug, ensure_ascii=False))

        page.evaluate("() => window.__PS__.fixArmOrder()")
        page.wait_for_timeout(700)
        page.screenshot(path=str(SHOTS / "03-arm-fixed.png"))
        fixed = page.evaluate(
            """() => {
              const s = window.__PS__.getState();
              const arm = document.querySelector('.layer-row[data-layer-id="char_xiaoou_left_arm"]');
              const body = document.querySelector('.layer-row[data-layer-id="char_xiaoou_body"]');
              const r = el => el ? Math.round(el.getBoundingClientRect().top) : null;
              return { orderArm: s.order.indexOf('char_xiaoou_left_arm'), orderBody: s.order.indexOf('char_xiaoou_body'),
                       armTop: r(arm), bodyTop: r(body), fixed: window.__STUDIO__.isArmOrderFixed() };
            }""")
        summary["steps"]["fixed"] = fixed
        print("fixed:", json.dumps(fixed, ensure_ascii=False))

        # ---------- 真实鼠标拖拽库卡片 -> 画布 ----------
        before = page.evaluate("() => Object.keys(window.__STUDIO__.state.decorations).length")
        drag_ok = False
        try:
            card = page.locator('.block-card[data-block="flower_pink"]').first
            host = page.locator('.ps-canvas-host').first
            card.drag_to(host, timeout=8000)
            page.wait_for_timeout(600)
            after = page.evaluate("() => Object.keys(window.__STUDIO__.state.decorations).length")
            drag_ok = after > before
            print("real drag_to decorations:", before, "->", after, "ok=", drag_ok)
        except Exception as e:
            print("real drag_to failed:", e)
        # 兜底：合成 HTML5 DnD 事件（走同一套处理器）
        synth = page.evaluate(
            """() => {
              const card = document.querySelector('.block-card[data-block="grass_tuft"]');
              const host = document.querySelector('.ps-canvas-host');
              const dt = new DataTransfer();
              card.dispatchEvent(new DragEvent('dragstart', {bubbles:true, cancelable:true, dataTransfer: dt}));
              const r = host.getBoundingClientRect();
              const cx = r.left + r.width*0.32, cy = r.top + r.height*0.72;
              host.dispatchEvent(new DragEvent('dragover', {bubbles:true, cancelable:true, dataTransfer: dt, clientX:cx, clientY:cy}));
              host.dispatchEvent(new DragEvent('drop', {bubbles:true, cancelable:true, dataTransfer: dt, clientX:cx, clientY:cy}));
              return Object.keys(window.__STUDIO__.state.decorations).length;
            }""")
        page.wait_for_timeout(500)
        page.screenshot(path=str(SHOTS / "04-after-drag.png"))
        summary["steps"]["drag"] = {"realDragOk": drag_ok, "afterSyntheticCount": synth}
        print("synthetic drag count:", synth)

        # ---------- 验收清单弹窗 + 运行自查 + 下载报告 ----------
        page.click('[data-action="open-checklist"]')
        page.wait_for_selector('.ps-check-modal', timeout=5000)
        page.wait_for_timeout(300)
        page.click('.ps-check-modal [data-action="run"]')
        try:
            page.wait_for_function(
                "() => { const s = document.querySelector('.ps-check-modal [data-role=summary]'); return s && /全部通过|存在未通过/.test(s.textContent||''); }",
                timeout=120000,
            )
        except Exception as e:
            print("checklist wait timeout:", e)
        page.wait_for_timeout(800)
        page.screenshot(path=str(SHOTS / "05-checklist.png"))
        report = page.evaluate("() => window.__LAST_CHECK__")
        summary["checkReport"] = report
        (EXPORTS / "selfcheck-report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        print("selfcheck allPass:", report and report.get("allPass"),
              "items:", len(report.get("items", [])) if report else 0)
        if report:
            for it in report.get("items", []):
                print(f"  [{'PASS' if it['pass'] else 'FAIL'}] {it['id']} :: {it.get('metrics','')}")
        # 下载自查报告 md
        try:
            with page.expect_download(timeout=15000) as dl_info:
                page.click('.ps-check-modal [data-action="download-report"]')
            dl = dl_info.value
            dl.save_as(str(DOCS / "验收自查报告.md"))
            print("saved docs/验收自查报告.md from download:", dl.suggested_filename)
        except Exception as e:
            print("report download failed:", e)
        page.keyboard.press("Escape")
        page.evaluate("() => document.querySelector('ps-checklist-dialog').toggleOpen(false)")
        page.wait_for_timeout(300)

        # ---------- 收割导出文件（当前已恢复示例场景） ----------
        files = page.evaluate("async () => await window.__PS__.buildExportFiles()")
        written = []
        for path, content in files.items():
            target = EXPORTS / path
            target.parent.mkdir(parents=True, exist_ok=True)
            if isinstance(content, str) and content.startswith("data:"):
                import base64
                header, b64 = content.split(",", 1)
                ext = "." + (header.split(";")[0].split("/")[-1] or "png")
                if target.suffix == "":
                    target = target.with_suffix(ext)
                target.write_bytes(base64.b64decode(b64))
            else:
                target.write_text(content, encoding="utf-8")
            written.append(str(target.relative_to(ROOT)))
        summary["exportFiles"] = written
        print("export files written:", len(written))

        # ---------- ZIP 下载 ----------
        page.click('[data-action="open-export"]')
        page.wait_for_selector('.ps-export-modal', timeout=5000)
        with page.expect_download(timeout=60000) as dl_info:
            page.click('.ps-export-modal [data-action="zip"]')
        dl = dl_info.value
        zip_path = EXPORTS / "pixel-scene-46911-资源包.zip"
        dl.save_as(str(zip_path))
        summary["zip"] = {"name": dl.suggested_filename, "size": zip_path.stat().st_size}
        print("zip saved:", zip_path.stat().st_size, "bytes")
        page.evaluate("() => document.querySelector('ps-export-dialog').toggleOpen(false)")

        # ---------- 满负载压测 + 满密度粒子 FPS ----------
        perf = page.evaluate("async () => await window.__PS__.loadStressScene()")
        summary["stressPerf"] = perf
        page.evaluate(
            """() => { window.__STUDIO__.particleLayers().forEach(l => window.__STUDIO__.setParticleDensity(l.id, 260)); }""")
        page.wait_for_timeout(1200)
        fps_samples = []
        for _ in range(6):
            fps_samples.append(page.evaluate("() => window.__PS__.getFps()"))
            page.wait_for_timeout(500)
        summary["stressMaxDensityFpsSamples"] = fps_samples
        summary["stressCounts"] = page.evaluate(
            """() => ({ decos: Object.keys(window.__STUDIO__.state.decorations).length,
                        fxLayers: window.__STUDIO__.particleLayers().length,
                        particles: window.__STUDIO__.particleSys.totalParticles(window.__STUDIO__.particleLayers()),
                        batches: window.__PS__.getBatchCount() })""")
        page.screenshot(path=str(SHOTS / "06-stress-max.png"))
        print("stress:", json.dumps(summary["stressCounts"], ensure_ascii=False), "fps samples:", fps_samples)

        # ---------- 控制台异常 ----------
        summary["consoleErrors"] = [e for e in console_errors if "powerPreference" not in e][:30]
        summary["pageErrors"] = page_errors[:30]
        (EXPORTS / "harvest-summary.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8")
        browser.close()

    print("\n=== HARVEST SUMMARY ===")
    print(json.dumps({k: summary[k] for k in ("steps", "stressPerf", "stressMaxDensityFpsSamples", "stressCounts", "zip")}, ensure_ascii=False, indent=2))
    if page_errors or any("Uncaught" in e for e in console_errors):
        print("!!! PAGE ERRORS:", page_errors)
        sys.exit(2)


if __name__ == "__main__":
    main()
