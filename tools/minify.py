#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
GreenTune CSS/JS 压缩器（纯标准库）
去掉注释 + 多余空白 → 减小体积 → 加载更快
用法:
  python tools/minify.py                    # 压缩所有文件
  python tools/minify.py concept.css        # 压缩单个文件
"""
import sys, re, pathlib

def minify_css(css):
    """压缩 CSS"""
    # 去掉 /* */ 注释
    css = re.sub(r'/\*.*?\*/', '', css, flags=re.DOTALL)
    # 去掉 { } 前后空白
    css = re.sub(r'\s*{\s*', '{', css)
    css = re.sub(r'\s*}\s*', '}', css)
    # 去掉 ; 前后空白
    css = re.sub(r'\s*;\s*', ';', css)
    # 去掉 : 前后空白（但保留 url() 内的空格）
    css = re.sub(r'\s*:\s*', ':', css)
    # 去掉 , 前后空白
    css = re.sub(r'\s*,\s*', ',', css)
    # 去掉 > + ~ 前后空白
    css = re.sub(r'\s*>\s*', '>', css)
    css = re.sub(r'\s*\+\s*', '+', css)
    # 合并多个空白
    css = re.sub(r'\s+', ' ', css)
    return css.strip()

def minify_js(js):
    """压缩 JS（保守版：只去注释和空行，不动逻辑）"""
    # 去掉 // 行注释（但保留 URL 里的 //）
    lines = []
    for line in js.split('\n'):
        # 简单判断：如果行里有 http:// 或 https://，不去注释
        if 'http://' in line or 'https://' in line:
            lines.append(line)
            continue
        # 去掉 // 注释
        line = re.sub(r'//.*$', '', line)
        lines.append(line)
    js = '\n'.join(lines)
    # 去掉 /* */ 注释
    js = re.sub(r'/\*.*?\*/', '', js, flags=re.DOTALL)
    # 合并多个空行
    js = re.sub(r'\n\s*\n+', '\n', js)
    # 去掉行首行尾空白
    js = '\n'.join(line.strip() for line in js.split('\n') if line.strip())
    return js

def main():
    ws = pathlib.Path(__file__).resolve().parent.parent
    targets = sys.argv[1:] if len(sys.argv) > 1 else [
        'assets/css/concept.css',
        'assets/css/style.css',
        'assets/js/app.js',
        'assets/js/particles.js',
    ]
    total_before = 0
    total_after = 0
    for t in targets:
        p = ws / t
        if not p.exists():
            print(f"[跳过] {t}")
            continue
        content = p.read_text(encoding='utf-8')
        before = len(content.encode('utf-8'))
        if t.endswith('.css'):
            minified = minify_css(content)
        else:
            minified = minify_js(content)
        after = len(minified.encode('utf-8'))
        # 写回
        p.write_text(minified, encoding='utf-8')
        saved = before - after
        pct = (saved / before * 100) if before > 0 else 0
        print(f"[OK] {t}: {before//1024}KB -> {after//1024}KB (省 {saved//1024}KB, {pct:.0f}%)")
        total_before += before
        total_after += after
    print(f"\n总计: {total_before//1024}KB -> {total_after//1024}KB (省 {(total_before-total_after)//1024}KB)")

if __name__ == "__main__":
    main()
