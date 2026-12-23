#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
GreenTune 一键部署脚本
用法:
  python tools/deploy.py                # 交互式: 输入版本号 + commit message
  python tools/deploy.py k "feat: xxx" # 直接: bump g->k + commit message
"""
import os, re, sys, json, base64, subprocess, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
INDEX = ROOT / "index.html"

# 需要推送的文件列表（相对 ROOT）
PUSH_FILES = [
    "index.html",
    "assets/css/concept.css",
    "assets/css/style.css",
    "assets/js/app.js",
    "assets/js/particles.js",
]

def run(cmd, check=True):
    r = subprocess.run(cmd, capture_output=True, text=True, shell=True)
    if check and r.returncode != 0:
        print(f"[ERR] {cmd}\n{r.stderr}")
        sys.exit(1)
    return r.stdout.strip()

def current_version():
    c = INDEX.read_text(encoding="utf-8")
    m = re.search(r'v=20261222([a-z])', c)
    return m.group(1) if m else 'a'

def bump_version(target_letter):
    c = INDEX.read_text(encoding="utf-8")
    old = re.search(r'(v=20261222[a-z])', c).group(1)
    new = f"v=20261222{target_letter}"
    n = c.count(old)
    c2 = c.replace(old, new)
    INDEX.write_text(c2, encoding="utf-8")
    print(f"[OK] bump {old} -> {new} ({n} 处)")
    return old, new

def gh_api(path, method="GET", body=None):
    cmd = f'gh api "{path}"'
    if method == "PUT" and body:
        tmp = os.path.join(os.environ["TEMP"], "gt_deploy_body.json")
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(body, f, ensure_ascii=False)
        cmd = f'gh api "{path}" -X PUT --input "{tmp}"'
    return run(cmd)

def push_file(local_rel, msg):
    local = ROOT / local_rel
    content = local.read_text(encoding="utf-8")
    b64 = base64.b64encode(content.encode("utf-8")).decode()
    sha = gh_api(f"repos/biu-King/greentune/contents/{local_rel} --jq '.sha'")
    body = {"message": msg, "content": b64, "branch": "master"}
    if sha and sha != "null":
        body["sha"] = sha
    gh_api(f"repos/biu-King/greentune/contents/{local_rel}", "PUT", body)
    print(f"[PUSH] {local_rel}")

def main():
    if len(sys.argv) >= 3:
        target = sys.argv[1]
        msg = sys.argv[2]
    else:
        cur = current_version()
        print(f"当前版本: v=20261222{cur}")
        target = input("目标版本字母 (如 k): ").strip()
        msg = input("commit message: ").strip()
    old, new = bump_version(target)
    print(f"\n开始推送 {len(PUSH_FILES)} 个文件...")
    for f in PUSH_FILES:
        push_file(f, msg)
    print(f"\n✅ 部署完成: {new}")
    print("⏳ 等 CI (约 60s)...")
    run("gh run list --limit 3")

if __name__ == "__main__":
    main()
