# GreenTune 绿音音乐

在线音乐播放网站：零构建原生 JS 前端（3D 粒子歌词、黑胶唱机、沉浸页）+ Spring Boot 主后端 + Go/Fiber 音源代理。

## 结构

| 目录 | 说明 |
|---|---|
| `index.html` + `assets/` | 前端唯一入口与按序加载的 JS/CSS 模块，无打包、无 Node 依赖 |
| `server/` | Spring Boot 3.3.5 主后端（Java 21 + MyBatis-Plus + JWT），账号/歌单/评论/榜单/播放上报，同时托管前端静态资源 |
| `greentune-go/` | Fiber 音源代理（网易云/QQ/酷狗），由 nginx 反代 `/api/` |
| `docs/` | 交接、历史、性能、规划、设计文档 |

## 本地运行

```bash
# 后端（:9090，同时托管前端）
cd server && mvn clean package -DskipTests && java -jar target/*.jar

# 音源代理（:9091）
cd greentune-go && go run .

# 前端纯静态预览
python -m http.server 8765
```

## 公网入口（均需保持可用）

- Sealos 主站：https://greentune.sealoshzh.site （前后端一体，完整功能）
- GitHub Pages：https://biu-king.github.io/greentune/ （纯静态，后端不可用时走 iTunes 兜底）

当前线上版本：**v20261231a**

## 文档地图

- `docs/handoff/` 跨账号交接说明（先读这个）
- `docs/history/CHANGELOG.md`、`docs/history/LESSONS.md` 变更历史与可复用经验
- `docs/perf/` 首屏性能基线
- `docs/planning/` 迭代方向会议纪要
- `docs/design/` 视觉规范

## 发版流程

1. 改动提交到 `release/20261228d`，同步 bump 资源版本戳
2. `git push origin release/20261228d:master` 触发 Pages 与后端镜像构建
3. `kubectl rollout restart deployment/greentune`（namespace `ns-6f79t2ir`）拉新镜像
4. 线上验收并写 CHANGELOG / LESSONS
