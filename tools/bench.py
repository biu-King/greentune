#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
GreenTune 性能跑分脚本（需要 playwright）
用法:
  pip install playwright
  playwright install chromium
  python tools/bench.py                    # 测本地
  python tools/bench.py https://biu-king.github.io/greentune/  # 测线上
"""
import sys, time, json

def main():
    url = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8765/index.html"
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        print("[ERR] 请先安装: pip install playwright && playwright install chromium")
        return
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 1280, "height": 800})
        print(f"[加载] {url}")
        page.goto(url, wait_until="networkidle")
        # 切 concept 模式
        page.click("#conceptBtn")
        time.sleep(2)
        # 测 FPS
        fps = page.evaluate("""() => new Promise(resolve => {
            let frames = 0;
            const start = performance.now();
            function count() {
                frames++;
                if (performance.now() - start < 3000) requestAnimationFrame(count);
                else resolve(Math.round(frames / 3));
            }
            requestAnimationFrame(count);
        })""")
        # 测内存
        mem = page.evaluate("() => performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : -1")
        print(f"📊 FPS: {fps}")
        print(f"💾 内存: {mem} MB")
        # 截图
        page.screenshot(path="tools/bench_screenshot.png")
        print(f"📸 截图: tools/bench_screenshot.png")
        browser.close()

if __name__ == "__main__":
    main()
