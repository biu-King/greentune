# GreenTune 可复用经验与踩坑档案（docs/history/LESSONS.md）

> 与 CHANGELOG.md 配套：CHANGELOG 记「改了什么」，本文记「学到什么」。每次任务结束由记录师追加，随仓库推送 GitHub 归档。

## 1. 发布与缓存
- 前端零构建，所有资源引用带 `?v=YYYYMMDDx` 版本戳；改文件必须同步 bump 该文件戳，否则 Pages/CDN 吃旧文件。
- 入口 `index.html` 绝不能被强缓存：后端整体 7d 缓存策略下，`/` 与 `/index.html` 必须单独 `Cache-Control: no-cache`（v20261229f 已在 WebConfig 加过滤器）。
- 发布走精确文件清单（禁 `git add -A`）；整文件发布前用 `gh api contents` 比对远端，防夹带未验证改动（L1 批教训）。
- 本地 git log 不代表线上版本（历史上有 gh api 直推时代）；判断线上以站点内容版本戳为准。
- push master 同时触发 Pages 与 build-server-image 两条 workflow（Actions 免费额度内）；Sealos 不会自动更新，需删 Pod 拉新镜像——当前主入口为 Pages（免费），Sealos 仅作后端增强，控制费用优先 Pages。

## 2. 播放链路铁律
- 切歌：`load()` 递增 `_switchToken` + 立即 pause 旧源，异步回调第一行校验 token。
- WaveSurfer v7 不传 peaks 时 `load(url)` 会先整曲 fetch+decode 才起播——用稳定伪 peaks 跳过解码，声音优先，真实波形起播后空闲替换。
- 音源优先级 Meting→GDStudio→后端代理→yyk/酷狗跨源；失败源记 `_badSrc` 负缓存 5 分钟。
- 页面不得出现第三方音乐平台名称，动态文案过 `brandText()` 净化。

## 3. 粒子/动效
- 任何新增 shader uniform 的平滑状态必须在构造函数初始化（`_hi` 漏初始化 → NaN 永久污染 → 线上粒子全灭且零报错，v20261225m 事故）。
- 粒子层「消失且零报错」优先怀疑构造期异常被 inline try/catch 吞掉；用真实浏览器探针确认 `__gtParticleSys` 存在。
- 移动端禁止在覆盖 WebGL canvas 的层用 `backdrop-filter`；`setParams` 跳过未变化值，禁止重建 BufferGeometry。
- 低饱和温和不刺眼、wave 点阵规则、reduced-motion 与 `data-perf` 必须门控全部动效。

## 4. 后端稳定性（v20261229f 实测数据）
- Go `http.Client.Timeout` 覆盖整个响应体读取：音频流代理必须用独立客户端（无总超时 + 连接/TLS/响应头阶段超时），否则 >12s 的歌被拦腰截断。
- Java `/api/home` 冷 258ms → 热 4-8ms（内存 TTL 缓存生效）；健康口 `/api/health` dbPing 0-3ms。
- H2 文件库 + `spring.sql.init.mode=ALWAYS` 需 `continue-on-error: true` 保证幂等启动；线上容器无 PVC 时数据重建属预期。
- 高频外键列（歌单创建者/歌单反查/收藏/关注）必须建索引，H2/MySQL 同理。

## 5. 测试方法
- Playwright 用系统 Edge（`channel='msedge'`）即可，无需下载 Chromium。
- 带持续 CSS 动画的元素（如 `#nowCover` 翻转）会让 Playwright「element is not stable」点不动——用 `el.click()` JS 直调或 force click。
- 主题回归勿用 `--init-key`（启动期皮肤联动会重置主题），要加载后真实点 `#themeBtn`；且注意启动默认是深色，断言别假设浅色起步。
- 同源 390×844 视口是可信移动端测法；`scrollWidth<=390` 判横向溢出；卡片横向滑出视口不算溢出。
- DOM 断言 PASS ≠ 视觉 PASS：必须截图主模型亲验（渐变文字白底白字、双 X 按钮等只有截图能抓到）。
- 本机到 github.io 偶发极慢（defer 脚本 1 分钟+未跑完，GT 未就绪但静态首屏正常）——线上 E2E 超时应给足 120-150s，或先本地全量回归 + 线上静态抽检（版本戳/新文件 200/首屏截图）。

## 6. 可用性验收（退出路径，用户 2026-12-29 硬性要求）
- **每个页面/面板/弹窗必须有明确返回/关闭/退出路径**，「能显示能运行」不算过。验收法：静态审计关闭钮存在 + 运行时「开→关→断言 hidden/类回退」+ 走查后全页无卡死遮罩、主列表仍可交互。
- 本项目 12 个弹层入口对照表：authModal/#authClose、drawer/#drawerClose(+#scrim)、gtParticlePanel/#gtPanelClose(+Esc)、diyPanel/#diyClose(+点遮罩)、vipModal/#vipClose、keysModal/Esc、lyricPanel/#lyricClose、playlistModal/#plqClose、commentModal/#cmClose、immersive/#immClose、场景菜单/点外即关(.gt-ctx 同)、搜索视图/导航回退。
- 沉浸页有 `P.currentTrack()` 前置：无当前曲时点封面不开沉浸（测移动端必须先点歌；这也是走查脚本常见假阴性根因）。

## 7. Sealos 运维（2026-12-29 实操验证）
- 换镜像标准流程：CI 日志取 digest → 记录旧 Pod imageID（回滚凭证）→ `kubectl delete pod`（imagePullPolicy=Always）→ 等新 Pod imageID 与 digest 一致 → 用「新镜像独有接口」（如 /api/health）实证版本。
- **`kubectl set env --from=secret/x` 与后续任何 `set env` 调用互踩**：后一次 set env 会静默丢掉 envFrom。给 Deployment 挂 Secret 一律用 `kubectl patch --type=json` 显式写 `/spec/template/spec/containers/0/envFrom`；验证看 Pod 内 initializer 日志而非仅 spec。
- 移除单个 env 用 `NAME-` 语法（`--unset=NAME` 与 `--unset NAME` 在 PowerShell 下都会报 unknown flag）。
- Spring 静态资源缓存头：过滤器 setHeader 会被 ResourceHttpRequestHandler 写响应阶段的 cachecontrol 覆盖，**必须**在 addResourceHandlers 层 `setCacheControl`。
- Pod 无 PVC：删 Pod 即重置 H2 数据（账号/歌单回种子），属设计内行为，操作前须知。

## 8. 时长令牌收敛方法论（P1 第四批实操）
- 只做「与令牌定义字节等值」的替换（.16/.25/.45/.65s→var(--dur-1..4)），非标定值（.15/.18/.2/.22s）不动——零手感变化；脚本必须带数字边界守卫 `(?<![\d.])`、跳过 `--dur-N:` 定义行、花括号平衡校验、dry-run 先行。
- 验证三件套：残留统计（非定义行=0）+ 浏览器 getComputedStyle 实证令牌解析值 + 深浅主题截图回归。
- 颜色/阴影语义层与主题覆盖耦合（light 暖灰/dark 黑），机械替换会错色，维持专项评估，不与时长批混做。

## 9. 慢流超时治理（S2，2026-12-31 实操）

### fasthttp 写超时的真实语义
- **`Server.WriteTimeout` 是「响应体写盘」的总 deadline，不是握手/首字节超时**。它在 **handler 返回之后**才 `SetWriteDeadline`（fasthttp v1.51.0 `server.go`：`writeTimeout` → `SetWriteDeadline`），因此覆盖整个响应体写出。长音频在慢速移动网络下写出耗时远超该值，会被**服务端主动掐断**，客户端表现为音频中途截断。
- **按路由覆盖的官方入口是 `Server.HeaderReceived`**：回调返回 `fasthttp.RequestConfig{WriteTimeout: X}`，**`X>0` 才覆盖**全局值，`X=0` 表示沿用全局（`server.go`：`if reqConf.WriteTimeout > 0 { writeTimeout = reqConf.WriteTimeout } else { writeTimeout = s.WriteTimeout }`）。用 `RequestHeader.RequestURI()` 判定路由即可。
- 三个坑：① `app.Server()` 返回的 `*fasthttp.Server` 在 `fiber.New()` 时即已创建，故 `HeaderReceived` 必须在 `app.Listen` **之前**赋值，否则不生效；② 该回调对**每个**请求都会调用，返回 0 会把该请求的写超时**退回全局**（不是关闭超时）；③ `writeTimeout==0` 在 fasthttp 内表示「清除 deadline」，与「沿用全局」是两套语义，别混。
- **上游取流阶段的防挂死要独立于写超时**：`pkg.go` 的 `streamClient`（无总超时 + Dial 10s / TLS 10s / ResponseHeaderTimeout 15s）负责「连不上/响应头迟迟不来」，放宽写超时不会让请求无限期占用连接——两者是**互补**而非替代关系。

### nginx 二次掐断
- nginx 反代默认 `proxy_read_timeout` / `proxy_send_timeout` 为 **60s**。Go 侧放宽后若不同步放宽 nginx，长响应仍会被 nginx 掐断——**两侧必须一起改**，只改一边等于没改。
- `proxy_buffering off` + `chunked_transfer_encoding on` 的流式反代与 `proxy_read_timeout` 是**独立**指令，放宽超时不需要动缓冲策略。

### 验证方法（本次踩坑最深的部分）
- **判截断必须按 `Content-Length` 比对实际收到的字节数**，不能只看 curl/HTTP 客户端退出码：截断时客户端常以「正常 EOF」结束，退出码为 0。
- **限速客户端用裸 socket + 小接收缓冲**（`SetReadBuffer(4096)`）比默认缓冲更接近窄 TCP 窗口的真实移动端；默认缓冲会把慢网条件掩盖掉。
- **致命陷阱：本机 Windows 回环的 socket 缓冲几乎无限。**实测单次 `Write(512MB)` 仅耗时 **0.11s** 且无错，客户端 30s 完全不读也不阻塞——**写永不阻塞，写 deadline 根本不会触发**，于是「30s 写超时会截断」这个缺陷在本地**测不出来**，BEFORE/AFTER 都是 0% 截断。**切勿把这种 0% 当成「缺陷不存在」**，也不得据此声称改动修好了问题。
- **要逼出写 deadline 必须让写真正分块**：`SetBodyStreamWriter` 分块 64KB 写出 + `Flush`，写才会阻塞。实测：连续分块写 + 5s deadline → **5.00s 准时 `i/o timeout`**；分块 64KB 写 + 30s deadline + 客户端 500KB/s → **30.00s 准时超时，只送出 16,121,856/31,076,354B**。这条才是 deadline 语义的有效证据。
- **验证「per-route 覆盖生效」的最干净方法**：同一 fasthttp 进程、同一个全局 `WriteTimeout`，让流路由回 `10m`、非流路由回 `30s`，服务端分块写、客户端读头后长时间不读 body —— 实测流路由**写完全部 64MB 无截断**，非流路由在 **458,752B 处报错截断**。行为差异即证明覆盖生效，比「看代码觉得对」可靠得多。
- **B3 六路并行测并行度时，客户端超时要给足**：上游取流单曲需 12.8–23.5s，六路并发争用上游带宽后单路可达 52.9–78.4s。客户端超时设 60s 会把**上游争用**误判成服务端缺陷（首测曾得 1/6 的假失败），放宽到 300s 后即 6/6 完整——**先排除客户端超时与上游争用，再判定服务端问题**。
- **上游曲目要先探活**：用 `Range: bytes=0-1023` 请求拿 `Content-Range` 即可拿到完整长度与可用性，避免为 404 曲目白等几十秒。实测可用：`32419095`(777s/31,076,354B)、`1403071452`(737s/29,481,840B)、`3414451543`(361s/14,445,758B)；`32334374` 返回 404 不可用。

### 环境与工程约束
- Go 服务必须用**后台方式**启动（`run_in_background`），`Start-Process` 会被 shell 回收，表现为连接被拒（exit=7）。
- PowerShell 里 `curl -w "..."` 会被当命令解析报错（`-w : The term '-w' is not recognized`），要用 `--write-out` 且格式串加引号；本轮改用裸 socket 脚本绕开。
- `go mod` 离线环境：`GOPROXY=off` + `GOSUMDB=off`，从本机 module cache 解析；复制他人 `go.mod` 时注意 **UTF-8 BOM** 会让 go 报 `unexpected input character '\ufeff'`，须以无 BOM 的 UTF-8 重写。

## 10. 编辑卫生
- PowerShell/编辑器写 CSS 可能引入 UTF-8 BOM（`\xEF\xBB\xBF`），提交前检查 `assets/css/*.css` 首字节；BOM 会让首行规则前多出不可见字符。
- 压缩单行 CSS 的 diff 不可读，审查改动用「新增行内容预览 + 定向 grep」而非整段 diff。
- 根 Dockerfile、部署脚本、`assets/js` 脚本加载顺序为高危区，改动需专项评估（本项目用户明令）。
