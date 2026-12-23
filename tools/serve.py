#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
GreenTune 本地开发服务器
用法:
  python tools/serve.py          # 默认 8765 端口 + 自动开浏览器
  python tools/serve.py 9000      # 自定义端口
"""
import http.server, socketserver, webbrowser, sys, os, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent

def main():
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
    os.chdir(ROOT)
    handler = http.server.SimpleHTTPRequestHandler
    with socketserver.TCPServer(("", port), handler) as httpd:
        url = f"http://127.0.0.1:{port}/index.html"
        print(f"🌐 GreenTune 本地服务器: {url}")
        print(f"   按 Ctrl+C 停止")
        webbrowser.open(url)
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\n👋 服务器已停止")

if __name__ == "__main__":
    main()
