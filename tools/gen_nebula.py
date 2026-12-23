#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
GreenTune SVG 星云生成器（纯标准库，毫秒完成）
生成矢量深空星云 SVG → 前端当背景用
用法:
  python tools/gen_nebula.py                    # 生成默认 nebula.svg
"""
import sys, random, pathlib

def generate_svg(width=1920, height=1080):
    """生成深空星云 SVG：径向渐变 + 星点 + 星云核心"""
    random.seed(42)
    # 星点
    stars = []
    for _ in range(300):
        x = random.randint(0, width)
        y = random.randint(0, height)
        r = random.choice([0.5, 0.8, 1.0, 1.2, 1.5])
        opacity = random.uniform(0.3, 1.0)
        stars.append(f'<circle cx="{x}" cy="{y}" r="{r}" fill="white" opacity="{opacity:.2f}"/>')
    stars_svg = '\n    '.join(stars)
    # 星云核心（紫/青/橙 三团径向渐变）
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" viewBox="0 0 {width} {height}">
  <defs>
    <radialGradient id="nebula-purple" cx="30%" cy="40%">
      <stop offset="0%" stop-color="#7836c8" stop-opacity="0.5"/>
      <stop offset="100%" stop-color="#7836c8" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="nebula-cyan" cx="70%" cy="60%">
      <stop offset="0%" stop-color="#3cb4c8" stop-opacity="0.4"/>
      <stop offset="100%" stop-color="#3cb4c8" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="nebula-orange" cx="50%" cy="30%">
      <stop offset="0%" stop-color="#c87836" stop-opacity="0.3"/>
      <stop offset="100%" stop-color="#c87836" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="bg" cx="50%" cy="50%">
      <stop offset="0%" stop-color="#0a0a1a"/>
      <stop offset="100%" stop-color="#03050f"/>
    </radialGradient>
  </defs>
  <rect width="{width}" height="{height}" fill="url(#bg)"/>
  <rect width="{width}" height="{height}" fill="url(#nebula-purple)"/>
  <rect width="{width}" height="{height}" fill="url(#nebula-cyan)"/>
  <rect width="{width}" height="{height}" fill="url(#nebula-orange)"/>
  <g>
    {stars_svg}
  </g>
</svg>'''

def main():
    out = sys.argv[1] if len(sys.argv) > 1 else "assets/img/nebula.svg"
    svg = generate_svg(1920, 1080)
    out_path = pathlib.Path(out)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(svg, encoding="utf-8")
    size_kb = len(svg) // 1024
    print(f"[OK] {out} ({size_kb}KB)")

if __name__ == "__main__":
    main()
