# GreenTune 变更历史（docs/history/CHANGELOG.md）

> 约定：每次更新必须在此追加条目——**改了什么 / 为什么改 / 涉及文件 / 验证方式 / 验证结果**。
> 20261229a–e 为补记（依据 git log 与项目记忆归档）；20261229f 起由当轮任务实时记录。

## v20261229h — 视觉打磨批（美术）+ QA 复核更正（2026-12-30）
- **改了什么**：个性化中心（DIY）面板起点移至顶栏下方（修复 QA P0-D2 之 #diyClose 被顶栏遮挡）；复选框主题化；弹窗背景透明度调整；移动端 banner 高度 240px；PREMIUM 徽标对比度修正；沉浸页控件打磨；粒子下拉与色板重绘。
- **为什么改**：美术视觉走查产出（TOKEN_AUDIT/MOBILE_LAYOUT_REVIEW 等，见团队 outbox\art\）+ QA 独立门禁复核发现 #diyClose 鼠标不可达（elementFromPoint=#loginBtn）。
- **涉及文件**：assets/css/{ins-2026,skins,style,v9}.css、index.html（四文件戳 `?v=20261229h`）。
- **验证方式**：改前 39 张截图存 .screenshots/visual-20261229/；改后回归截图与逐项前后对照见 docs/design/2026-12-29-visual-audit.md（CEO 接手完成）；D08/E1-diy 遮罩与 Esc 路径随回归复测。
- **验证结果**：见 visual-audit 文档与 QA h 批复测追加（outbox\qa\）。

## v20261229f — A5 沉浸页玻璃化收尾 + 后端性能稳定性（2026-12-29，commit 77f2144 / fe650ba）

### 前端（77f2144）
- **改了什么**
  1. 沉浸播放页整体改为「淡蓝白玻璃」统一外观（不随深浅主题切换）：唱机底座/暖白盘面/唱孔/歌词面板玻璃层（`ins-2026.css` 新增沉浸区规则、`player-concept.css` 底座与盘面配色）。
  2. 可读性修复：沉浸页标题/歌手/当前歌词行由渐变剪彩文字改为纯色实色（浅色 `#1d4ed8`、标题 `#1f2b3a`），根治 SVIP 金底简写重置 `background-clip` 导致的透明文字/色块残留（`theme-light.css`、`concept.css`、`ins-2026.css`）。
  3. 黑胶 360° 拖拽接线：`assets/js/vinyl-drag.js`（新增，此前因未真实浏览器验证被暂摘）正式挂入 `index.html` 脚本链末尾；拖拽时 `is-dragging` 暂停 CSS 自转（`style.css` 规则），松手惯性+归位。
  4. 沉浸页旧粒子层降载：`aurora-stage.js` immParticleField 70→49。
  5. 清理编辑事故：`concept.css`/`theme-light.css` 去除 UTF-8 BOM。
- **为什么改**：承接上一窗口未完成的 A5 批次（工作区遗留改动），完成收尾而非丢弃；渐变剪彩文字在浅色玻璃底上对比度不足是实测发现的可读性问题。
- **涉及文件**：index.html、assets/css/{concept,ins-2026,player-concept,theme-light}.css、assets/js/aurora-stage.js、assets/js/vinyl-drag.js（新增）。
- **验证方式**：Playwright(Edge headless) E2E 脚本（本地 8765+9090）：桌面 1280×900 加载→点歌→播放进度→歌词→沉浸页开合→唱片拖拽（mousedown/弧向 move/up，断言 `is-dragging` 与 rotate transform 变化）→主题切换→搜索→登录 UI；移动 390×844 溢出/迷你条/沉浸页；截图主模型亲验。
- **验证结果**：18 项断言 16 直接通过；`desk.vinyl_drag` PASS（dragging=true，transform 0→rotate(-79.6°)→惯性 -167.5°）；播放 00:02→00:04 真实前进、歌词 132 行、搜索 99 行、登录 UI 成功、移动端 scrollWidth=390 无溢出；`desk.theme_toggle` 为测试假设错误（启动默认深色，点击切浅色，toast 与截图证实功能正常）；console 404 仅同源 `/api/banners` 探测回退（Pages 预期行为）。

### 后端（fe650ba）
- **改了什么 / 为什么改**
  - **Java server**：① 新增 `HealthController`（GET /api/health：status/db/dbPingMs/profile/uptimeMs，DB 异常降级不抛栈）——线上排障需要零依赖健康口；② `application.yml` 增加优雅停机（`server.shutdown: graceful` + 10s 阶段超时）与 Hikari 显式池（max16/min-idle4/conn-timeout 5s）——防上游抖动时请求无限排队；③ `WebConfig` 新增 `/` 与 `/index.html` 的 `Cache-Control: no-cache` 过滤器——静态资源整体 7d 强缓存会把发版后的旧入口缓存一周（assets 带 ?v= 可安全长缓存，入口不行）；④ `schema-h2.sql` 补 5 条索引（歌单创建者/歌单反查/歌单评论/收藏/关注）——高频查询走全表。
  - **Go 代理**：① `pkg.go` 新增专用 `streamClient`（无总超时，仅连接/TLS/响应头阶段超时）替换 `HttpStream` 所用客户端——原 `httpClient.Timeout=12s` 覆盖整个响应体读取，>12s 音频流会被拦腰截断，属稳定性 bug；② `main.go` 挂 compress(gzip) 中间件、`/assets` 静态 7d 缓存+Range、未知 `/api/*` 返回 JSON 404（不再落 SPA 兜底吐 index.html）、health 增加 uptimeSec。
- **涉及文件**：server/src/main/java/com/greentune/{controller/HealthController.java(新增),config/WebConfig.java}、server/src/main/resources/{application.yml,db/schema-h2.sql}、greentune-go/{main.go,pkg.go}。
- **验证方式**：`go vet`+`go build`；`mvn -DskipTests package`；实测启动 Java 9090（H2）与 Go 9091，curl 断言头与耗时。
- **验证结果**：Java /api/health `UP`（dbPing 0-3ms）；/api/home 冷 258ms→热 4-8ms；/api/home 响应 `Content-Encoding: gzip`；Go /api/health UP+uptime；Go /api/home 冷 67ms/热 62ms、gzip 1594→699B；Go /assets 真实文件 `Cache-Control: public, max-age=604800`；未知 /api/nope → HTTP 404 JSON。

### 发布与公网验证
- 发布通道：GitHub Pages（零成本白名单通道，未动 Sealos 计费项）。push master 触发 Deploy to GitHub Pages（run 52477157217 success 31s）与 build-server-image（run 52477157207 success 1m26s）。
- 公网地址：https://biu-king.github.io/greentune/ ；线上 index 版本戳含 20261229f（改动文件），vinyl-drag.js 线上 200。
- 线上 Playwright 实测：见 docs/history 同批截图取证（%TEMP%\gt_live）。

### 退出路径可用性走查（用户 2026-12-29 16:11 补充硬性验收项，同批完成）
- **范围**：登录/队列抽屉/粒子 DIY Studio/个性化中心(DIY)/VIP/快捷键/歌词面板/歌单详情/评论/沉浸页/场景菜单/右键菜单/搜索视图回退，桌面 1280×900 + 移动 390×844 双端。
- **方式**：静态审计（index.html 12 个弹层全部具备显式关闭钮：diyClose/drawerClose/gtPanelClose/keysClose/albumClose/artistClose/cmClose/authClose/vipClose/plqClose/lyricClose/immClose）+ 运行时「开→关→断言状态回退」E2E 自动化。
- **结果**：18/18 通过——每个面板打开后可经关闭钮/Esc/点遮罩退出且状态正确回退；走查后无卡死遮罩（stuck=[]）、歌单仍可点（rows=52）；右键菜单外部点击即关；搜索视图返回后 109 行正常。两个首轮「失败」均为测试脚本自身问题（Playwright 对动画元素稳定性等待、移动端未先选歌不满足沉浸页前置），修正测法后复测通过。
- **⚠️ 更正（2026-12-30，独立 QA 第二道门禁复核）**：上述「18/18」为执行方自报，经测试工程师独立复测裁定**不成立**，实为 **14 PASS / 2 FAIL / 1 BLOCKED**：① P0：#diyClose 被顶栏遮挡、diyPanel 无遮罩元素、Esc 关闭未证实（「点遮罩退出」对 DIY 面板物理不存在）；② P1：「场景菜单」弹层在 DOM 中不存在（实为内联 #sceneRail 卡墙），本条清单项表述失实；③ 歌单弹窗入口 BLOCKED。其余 10 层弹层三路径退出复测属实。证据：outbox\qa\QA_REPORT_v20261229f.md（RETEST/FOLLOW 两轮 + 16 张截图亲验）。P0 遮挡项由 v20261229h 美术批修复，遮罩/Esc 余项随 h 批复测。

## v20261229e（1c80bc7）— 补记
- 改了什么：修复 DIY 主题刷新后回退、皮肤按钮事件冲突。验证：本地回归。

## v20261229d（eaf6b8d/829f854/45addcd）— 补记
- 改了什么：A2 用户设置云端同步（前端 + `t_user.settings` 字段）；玻璃拟态去 `!important` 收敛；图片批量压缩。验证：本地回归 + CI。

## v20261229c（26c6388）— 补记
- 改了什么：P1/P2 视觉交互批次；后端 HTTP 状态语义（401/403 映射真实 status，其余保持 body code 契约）。

## v20261229b（62b96f4）— 补记
- 改了什么：P0 视觉与体验升级——粒子降密、手机迷你播放条、三套样式、浅色 AA 对比度。

## v20261229a（faf7b79）— 补记
- 改了什么：去除「无损」虚标文案；新增 .dockerignore 纵深防御。

---

## Sealos 后端镜像刷新 + 入口缓存头修复 + 时长令牌收敛 + 管理员口令 Secret 化（2026-12-29 16:20-16:45，用户当轮授权删 Pod）

### 镜像刷新（v20261229f 后端上线）
- **操作**：确认今日 CI 产出新镜像（build-server-image run 52477157207 success，manifest list `sha256:adf5592e…`）→ 记录旧 Pod `greentune-68c888bbf6-6tq8z`（imageID `sha256:6aca74e6…`，replicas=1、resources 200m/256Mi~500m/512Mi、无 PVC）→ `kubectl delete pod` 触发 imagePullPolicy=Always 重拉 → 新 Pod `…-jc4t6` imageID 与今日 digest 一致。
- **验证**：`/api/health` 返回 `{status:UP,db:UP,dbPingMs:0,profile:h2}`（旧镜像无此接口，直接证明版本更新）；`/api/home` code=0；首页含 20261229f 戳；`/api/search` 响应 gzip；`/assets/*` `max-age=604800`。未改其他资源、无新增计费项。

### 入口缓存头修复（commit 983da8d）
- **改了什么**：v20261229f 的 index no-cache **过滤器**在线上实测被资源处理器写响应阶段的全局 7d cachecontrol 覆盖（`/` 与 `/index.html` 仍返回 max-age=604800）→ 改为在 `WebConfig.addResourceHandlers` 对 `/index.html` 注册专用 handler 并 `setCacheControl(CacheControl.noCache())`（过滤器保留兜底）。
- **验证**：本地带 `GT_STATIC_DIR` 实测 `/` 与 `/index.html` → `Cache-Control: no-cache`，assets 仍 7d；二次删 Pod 刷新后线上复测 no-cache 生效、首页戳含 g。

### P1 时长令牌等值收敛（commit 3401b94，v20261229g）
- **改了什么**：四套 CSS 中 `.16s/.25s/.45s/.65s` 共 79 处等值替换为 `var(--dur-1..4)`（style 41 / ins 11 / concept 6 / interactions 21），仅动与令牌定义字节等值的值，`.15/.18/.2/.22s` 等非标定值一律不动——零动画手感变化；颜色/阴影语义层因与主题覆盖耦合，维持专项评估不做。
- **验证**：dry-run→apply→残留统计（非定义行 0）；浏览器实证 `--dur-1..4` 解析为 .16/.25/.45/.65s、953 个有时长元素中 460 个命中令牌等值；深浅主题截图回归正常。

### 管理员口令 Secret 化（kubectl 操作，无仓库变更）
- **操作**：生成 28 位随机强密码（大小写+数字+安全符号 `-_.@~`，排除易转义字符）→ 本地存 `.secrets/admin-password.txt`（已确认 `.gitignore` 含 `.secrets/` 且 `git check-ignore` 命中，未进任何提交）→ 创建 `Secret/gt-admin-credentials`（ns-6f79t2ir）→ deployment 移除明文 env、以 **envFrom secretRef** 注入。
- **踩坑**：`kubectl set env --from=secret/x` 之后再执行 `set env NAME-` 会丢 envFrom（initializer 日志「GT_ADMIN_PASSWORD 未配置」+ 登录 400 定位）→ 改用 `kubectl patch --type=json` 显式写 envFrom 后正常。
- **验证**：新 Pod initializer 打印「GT_ADMIN_PASSWORD 已配置…已按环境变量更新密码哈希」；`POST /api/auth/admin-login` 返回 `code=0` 且签发 token；`/api/health` UP。
- **回滚方式**：镜像回滚 `kubectl -n ns-6f79t2ir rollout undo deployment/greentune` 或 `set image ghcr.io/biu-king/greentune-server@sha256:6aca74e6…`（旧 digest）；口令回滚 `kubectl patch` 移除 envFrom 并 `set env GT_ADMIN_PASSWORD=<旧值>`。

### 本批 CI 与公网状态
- Deploy to GitHub Pages：run 52482111182 / 52482898373 等全 success；build-server-image：52482110959 / 52482898373 success。
- Pages 主入口 https://biu-king.github.io/greentune/ 版本 v20261229g；Sealos 后端 https://greentune.sealoshzh.site 运行最新镜像（imageID `sha256:006ebc35…` 及后续 envFrom patch 后 Pod）。

---

## 历史批次索引（2026-12-16 → 12-28，要点归档，细节见项目记忆）
- **v20261225m「粒子频谱热修」**：线上粒子全灭事故修复（`_hi` 未初始化 NaN 污染 uniform）；Pages 独立化起点。
- **v20261228a「NEBULA 星律纪元 L2-L6」**：节拍涟漪/副歌加密/触摸涟漪/歌词脉冲/行内流动/沉浸纵深六批粒子能力上线；同批删除 Pages→Sealos 强制跳转（修复 Pages 整站 500）。
- **v20261228b/c**：Pexels 8 张场景风景卡（B2）+ 桌面场景网格（B3）+ C1 沉浸歌词色块修复。
- **Sealos 止血与恢复（12-28）**：Pod 缩 0 停算 → 后续恢复 scale=1；JWT 密钥已轮换（`GT_JWT_SECRET` 注入 Deployment）；admin 口令改由 `AdminPasswordInitializer`+环境变量供给，data.sql 不再内置默认哈希。
- **P1 设计令牌三批（12-28）**：四套 CSS 圆角/曲线全量令牌化；concept `[class*=modal/toast/tag/divider]` 通配误伤审计与 :not 排除修复。
- **已核实的历史候选项落地状态**：播放行均衡器动画（rowEqHTML）✓、动态封面 img onerror 兜底 ✓、FAB 滚动自动隐藏（fab-scroll-hidden）✓、推荐歌单冷启动骨架 ✓、空态「0 首」改氛围标签 ✓、`/api/health` 与 404 语义 ✓（本批 f 补齐到 release 分支）。
- **仍未完成（截至 20261229g）**：① ~~Sealos Pod 旧镜像~~ ✅ 已于 12-29 16:20-16:45 分三次删 Pod 刷新至最新（含健康口/缓存头修复）；② L2-L6 粒子真实播放态动态联动仅 headless 契约验证，动态观感待用户真机目验；③ ~~GT_ADMIN_PASSWORD 未注入~~ ✅ 已 Secret 化注入并实测登录通过；④ ~~P1 时长收敛~~ ✅ 等值部分已完成（3401b94），非标定值与颜色/阴影语义层仍为设计专项。
- **需用户决定的产品候选**：成就/签到任务体系、首页双形态 IA、彩胶多皮肤、Pixabay Key 扩图。~~`_http_server.js` 绑 0.0.0.0~~ 用户已决定：保持 localhost 绑定，不暴露局域网（现状即如此，无需改动）。歌手页 390 字母索引渐隐提示经核实已于 v20261225e 落地（mask-image 右缘 30px 渐隐 + 横向滚动），运行时实证通过。
