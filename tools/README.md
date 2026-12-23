# GreenTune Python 工具链

> 纯前端静态项目（GitHub Pages）的本地开发辅助工具，**不跑在线上**，只跑在你的开发机。

## 工具清单

### 1. `deploy.py` — 一键部署
自动 bump 版本号 + gh api 推送 5 个文件 + 等 CI。

```bash
# 交互式
python tools/deploy.py

# 直接执行
python tools/deploy.py k "feat: 新增黑洞吸积盘第 5 层光晕"
```

**替代**：之前手动跑 3 条 PowerShell 命令（bump + push 5 文件 + 等 CI）。

---

### 2. `fetch_lyrics.py` — 歌词爬取
从网易云音乐爬取歌词 → 生成 `assets/data/lyrics.json`（供前端时间晶体换色用）。

```bash
python tools/fetch_lyrics.py "晴天" "周杰伦"
python tools/fetch_lyrics.py "屋顶" "周杰伦 温岚"
```

**解决**：当前"暂无歌词"问题 → 时间晶体换色真正工作。

---

### 3. `serve.py` — 本地开发服务器
一键起 http.server + 自动开浏览器。

```bash
python tools/serve.py          # 默认 8765
python tools/serve.py 9000     # 自定义端口
```

---

### 4. `bench.py` — 性能跑分
自动切 concept 模式 + 测 FPS / 内存 + 截图。

```bash
pip install playwright
playwright install chromium

python tools/bench.py                    # 测本地
python tools/bench.py https://biu-king.github.io/greentune/  # 测线上
```

---

## 依赖

| 工具 | 需要的包 |
|---|---|
| deploy.py | 无（用 gh CLI） |
| fetch_lyrics.py | 无（用 urllib） |
| serve.py | 无（用 http.server） |
| bench.py | playwright |

## 约束

- **所有 Python 脚本只跑在本地开发机**
- **不修改线上架构**（GitHub Pages 仍是纯静态）
- **不引入后端依赖**（FastAPI / Flask 等暂不使用）
