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
- H2 文件库 + `spring.sql.init.mode=ALWAYS` 需 `continue-on-error: true` 保证幂等启动（吞掉重复种子的主键冲突）；**但「无 PVC 时数据重建」只是表象——真因是 `data.sql` 的全表 `DELETE` + ALWAYS 每次启动清表重播种，挂 PVC 也不解决，详见 §11.1**。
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
- **`kubectl set env --from=secret/x` 与后续任何 `set env` 调用互踩**：后一次 set env 会静默丢掉 envFrom。给 Deployment 挂 Secret 一律用 `kubectl patch --type=json` 显式写 `/spec/template/spec/containers/0/envFrom`；验证看 Pod 内 initializer 日志而非仅 spec。**改 env 本身优先用 patch（merge/strategic），不会丢 envFrom，详见 §11.2。**
- 移除单个 env 用 `NAME-` 语法（`--unset=NAME` 与 `--unset NAME` 在 PowerShell 下都会报 unknown flag）。
- Spring 静态资源缓存头：过滤器 setHeader 会被 ResourceHttpRequestHandler 写响应阶段的 cachecontrol 覆盖，**必须**在 addResourceHandlers 层 `setCacheControl`。
- Pod 无 PVC：删 Pod 即重置 H2 数据（账号/歌单回种子），属设计内行为，操作前须知。**2026-12-31 已挂 1Gi PVC + `SPRING_SQL_INIT_MODE=never` + strategy=Recreate，删 Pod 不再丢数据；但「每次启动清表重播种」的真因与幂等种子改造仍待做，详见 §11.1。**
- **RWO PVC + RollingUpdate 会让双 Pod 同挂一卷 → H2 `The file is locked` CrashLoop**，单副本 H2 必须用 strategy=Recreate（详见 §11.1）。
- **降本按「稳态实测」定 requests、按「启动峰值」定 limits**：limits 压太狠会导致启动超出 liveness 窗口被反复杀（本次 250m → restarts=2，回调 400m）；JRE 镜像无 jcmd，堆上限只能用 `-XX:+PrintFlagsFinal` 验（详见 §11.3 / §11.4）。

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
- **仓库自身的写路径会放大这个假阴性——`io.Copy(c.Response().BodyWriter(), resp.Body)`：fasthttp 的 `BodyWriter` 会把整个 body 全量缓冲进内存，随后 `Response.Write` 对 31MB 音频「一次性写出」**。单次大 Write 恰好是最不容易阻塞的形态，于是**仓库这条真实写路径在本地永远测不出写超时**。换言之：**要验证写超时类改动，必须绕开仓库写路径**，改用隔离探针里的 `SetBodyStreamWriter` 分块写出（见下条）——**不能用仓库代码路径的「本地跑通了」当证据**。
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

## 11. Sealos 恢复/降本/持久化与容器 JVM（2026-12-31 实操）

### 11.1 丢数据的真因是「清表种子 + 每次启动都执行」，不是「没挂 PVC」
- `server/src/main/resources/db/data.sql` 开头是**一整屏 `DELETE FROM t_user; DELETE FROM t_song; …`（28 张表全清）再 INSERT 种子**，配合 `spring.sql.init.mode=ALWAYS`（application.yml L85）→ **每次启动都全表清空重播种**，任何用户数据活不过一次重启。
- **挂 PVC 不解决这个问题**：PVC 只保住「上一次写的数据文件」，但 `ALWAYS` 模式启动时照样先把表清空再重播种子。正确解法是**把 `data.sql` 改成幂等种子**（去掉 DELETE，或仅在空库时执行），或上线时设 `SPRING_SQL_INIT_MODE=never` 跳过重复清种（**注意：PVC 全新丢失时必须临时改回 always 重建表**）。
- `continue-on-error: true`（application.yml L88）只是**吞掉重复种子插入的主键冲突**，**不是**「清表不生效」的保证——这两件事互不相干，别混为一谈。
- 判定数据是否真的持久化，**唯一算数证据是「注册 → 登录 → 删 Pod → 重建 Ready → 复登录仍拿回 token」**，光看 Pod Ready 或 `/api/health` UP 都不算数（本次实测 `qa_persist_3` 复登录 code=0 且返回 token ✓）。
- **RWO 卷 + RollingUpdate = 双 Pod 同挂一卷 → H2 `The file is locked` CrashLoop**：单副本 H2 + RWO PVC 必须把 deployment strategy 改为 **Recreate**（更新窗口约 1 分钟中断）；别用 RollingUpdate 配 RWO。

### 11.2 strategic merge patch 改 env 不会丢 envFrom（对比 `kubectl set env`）
- `kubectl set env --from=secret/x` 之后再执行任何 `set env`，**后一次 set env 会静默丢掉 envFrom**（本项目 12-29 踩过：initializer 日志报「GT_ADMIN_PASSWORD 未配置」+ 登录 400 才定位）。
- **用 `kubectl patch --type=json` 显式写 `/spec/template/spec/containers/0/envFrom`** 挂 Secret 是安全做法；而**用 strategic merge patch 改 `env` 本身同样不会丢 envFrom**——`env` 与 `envFrom` 是两个独立字段，merge patch 只替换 `env` 数组。本次加 `JAVA_TOOL_OPTIONS` 用 strategic merge，核验 **envFrom 与既有 4 项 env 全保留**。
- 推论：**改 env 优先用 `kubectl patch`（merge/strategic），少用 `kubectl set env`**；改完必须回读 Pod spec 或 initializer 日志确认，**不能只看 patch 命令返回成功**。

### 11.3 JRE 镜像没有 jcmd 时，用 PrintFlagsFinal 验堆上限
- `Dockerfile.java` 用 `eclipse-temurin:21-jre-alpine`（**JRE 不是 JDK**），镜像内**没有 `jcmd`**，无法用 `jcmd <pid> GC.heap_info` 之类手段直接测堆内占用。
- 替代验证手段：`java -XX:+PrintFlagsFinal -version` 打印**生效后的最终参数**，直接读 `MaxHeapSize` / `InitialHeapSize` / `MaxDirectMemorySize` 三个值，即可确认容器内存限额百分比策略是否真的落到堆上限上。本次实测 MaxHeapSize=243269632（232Mi = 384×60%）、Initial 96Mi（384×25%）、Direct 64Mi。
- **注意 `-XX:+PrintFlagsFinal` 必须在目标容器内跑**（同 cgroup 限额下才是真值）；在宿主机跑出来的是宿主机内存换算结果，无参考意义。
- 堆上限**只能验「配得对不对」，验不了「用得满不满」**：JRE 无 jcmd 时堆内实际占用测不了，只能用 **RSS + p95 延迟 + 零重启/无 OOMKilled** 三件套做验收，且**如实记录「堆内占用未直接测量」**。
- `ExitOnOutOfMemoryError` 让堆耗尽时 JVM 直接退出（码 3）交编排器重启，而不是在 OOM 边缘半死不活继续服务——**它不减少 OOM 发生，只是让 OOM 的后果从「静默劣化」变成「明确重启」**。

### 11.4 容器内 JVM 参数与 limits 的匹配原则
- **显式 `-Xmx` 会让 `MaxRAMPercentage` 失效**：`-Xmx` 是绝对值，优先于百分比策略。容器场景应改用 `-XX:MaxRAMPercentage=60 -XX:InitialRAMPercentage=25`（JDK10+ 默认感知 cgroup），让堆跟着 limits 走。
- **模板里的旧 JVM 参数是「未来爆炸的地雷」**：本次线上 Pod 里本就没有 `JAVA_TOOL_OPTIONS`（env/secret/镜像 ENV 均无），JVM 用的是默认策略——真正把 `-Xmx512m` 藏住的是 **`.sealos/template/greentune/index.yaml`**。从模板再部署会把 512m 带出来撞 384Mi limits。**改运行时参数必须同步改模板，否则「下次从模板部署」会静默回退。**
- **CPU limits 不能按「看着够用」下调**：本轮首试把 limits.cpu 压到 250m，结果启动超出 liveness 90s 窗口被反复杀（restarts=2），回调 400m 才稳定——**启动峰值 ≥ 稳态用量**，limits 要按启动峰值而非稳态 RSS/CPU 定。
- 资源 requests/limits 的正确关系：**requests 贴近稳态实测**（本轮 CPU 200m→100m、内存 256Mi 不动）、**limits 留启动峰值余量**（limits.cpu 400m、limits.memory 512Mi→384Mi）；降 requests 不降 limits 才是真正的省钱杠杆。

## 12. 上线验收方法论（2026-12-31 实战沉淀）
- **发布分支 ≠ 可直接 push 的分支**：本项目 release 分支的 upstream 指向 master，裸 `git push` 会误推；必须 `git push origin <branch>:<target>` 显式 refspec。推前先 `git merge-base --is-ancestor origin/master HEAD` 确认快进关系。
- **代理（ingress）返回的 ETag 要用 node 而不是 PowerShell curl 验证**：`curl.exe -H 'If-None-Match: W/"xxx"'` 在 PowerShell 里双引号被吞，实测会把 304 误判成 200，得出「ETag 失效」的错误结论。**用 node `https.request` 显式设 header 才能测准**——本次即因此从「假故障」修正为「304 正常」。
- **判断 304 是否真的生效，要同时测四种组合**：原样 ETag（含 `W/`）、去 `W/` 前缀、`If-Modified-Since`、两者同发（浏览器真实行为）。只测一种容易误判。
- **`Content-Type` 决定 gzip 是否命中**：Spring/Tomcat 对 `.js` 返回 `text/javascript`，而 `server.compression.mime-types` 里写的是 `application/javascript` → **JS 资源永远不会被压缩**（本次实测 app.js 无 `content-encoding`，CSS/HTML/JSON 有）。要压 JS 必须把 `text/javascript` 也加进 mime-types。
- **判断「客户端断连」类 ERROR 日志的复现法**：在 Pod 内 `curl <接口> | head -c 50`（管道提前关闭让 SIGPIPE 打断响应体写出）可稳定复现 `Connection reset by peer` + `ClientAbortException`；完整读取则不产生。**这类日志与应用缺陷无关**，但要如实记为「客户端提前断开」而不是「服务端报错」。
- **移动端裁切要用 CDP 量，不能靠截图目测**：用 `Emulation.setDeviceMetricsOverride` 设 390×844，再比较 `.banner` / `.slide` / 按钮三者的 `getBoundingClientRect().bottom`，才能给出「溢出 6px」这样的可判定结论。**且必须逐档位扫（360/375/390/393/412/430）**——本次正是 393px 一档不裁切、390px 及以下裁切，才定位到是 `@media (max-width: 390px)` 的旧规则覆盖了新规则。
- **媒体查询「后写的更窄断点」会覆盖「先写的更宽断点」**：本项目 `@media (max-width: 480px)` 写 240px banner，后面的 `@media (max-width: 390px)` 写 130px，390px 视口同时命中两条 → 130px 生效。**改 banner 高度必须同步所有更窄断点**，否则「改了没生效」会被误判为浏览器缓存问题。
- **本次发布做「既有缺陷」判定的方法**：对比旧 master 的同名 CSS 块与本次 diff（`git show 580cde4:assets/css/ins-2026.css`）→ 390px 块逐字节相同 → 判定为既有缺陷、本次改动反而缩小了裁切幅度，**不阻塞发布、不擅自修改**，交由用户决策。


## 13. 390px banner 裁切修复（2026-12-31）
- 窄断点会覆盖宽断点：`@media(max-width:390px)` 的 `height:130px` 覆盖了 `@media(max-width:480px)` 的 240px，只改宽断点等于白改。
- 修法用 `min-height` 而不是再写死一个 `height`，内容多时能自然撑开。
- 验收用 CDP 逐档量 banner 高度、按钮 bottom、scrollWidth，四档 × 双主题 + console 0 error 才算过。