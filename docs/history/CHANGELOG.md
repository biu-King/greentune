# GreenTune 变更历史（docs/history/CHANGELOG.md）

> 约定：每次更新必须在此追加条目——**改了什么 / 为什么改 / 涉及文件 / 验证方式 / 验证结果**。
> 20261229a–e 为补记（依据 git log 与项目记忆归档）；20261229f 起由当轮任务实时记录。
> 20261229i / 20261230a 为 2026-12-31 归档时按 git log 补记；20261231b–d 为当轮实时记录。
> 条目序号按批次递增，与前端资源戳 `?v=` 各自独立（S2 批无前端资产改动，占用 20261231a 序号；首屏提速批的 `assets/js/app.js` 资源戳为 20261231a）。

## v20261231f — 修复 390px 以下首页 banner「立即播放」按钮裁切（2026-12-31）

- 改了什么：`assets/css/ins-2026.css` 的 `@media (max-width:390px)` 块内 `.banner { height:130px !important; }` 改为 `.banner { min-height:240px; }`，不再覆盖 480px 断点的 240px。
- 为什么改：390px 及以下 130px 高度装不下 banner 内容，按钮被裁；实测 390px 溢 6px、375px 溢 13px、360px 溢 12px。
- 涉及文件：assets/css/ins-2026.css、index.html（ins-2026.css ?v=20261231b）。
- 验证方式：tools/banner_probe.py，Playwright + 系统 Edge，CDP 设 320/360/375/390 四档 × 深/浅主题，量 banner 高度与按钮底部余量。
- 验证结果：四档均 240px，按钮底部余量 -44.6/-51.6/-50.9/-50.3px，横向无溢出，console 0 error，PASS。

## v20261231e — 上线发布：release/20261228d → master（commit 7c15496，2026-12-31 11:45-12:10）

### 改了什么
- **代码零改动**：本次是**纯发布**，把已在 release/20261228d 分支累积的 23 个提交推到 master，触发 Pages 静态站与 build-server-image 两条 workflow，并刷新 Sealos 后端镜像。
- **推送方式**：`git fetch origin --prune` 后确认 `origin/master`(580cde4) 是 HEAD(7c15496) 的祖先（`git merge-base --is-ancestor` 退出码 0），再 `git push origin release/20261228d:master`（**显式 refspec**——该分支 upstream 指向 master，裸 push 会误推）。
- **Sealos 刷新**：`kubectl -n ns-6f79t2ir rollout restart deployment/greentune`（deployment 策略为 Recreate，因 H2 挂 RWO PVC 不能双 Pod 同卷）。接受约 1 分钟断服窗口。
- 本次发布包含的主要批次（详见各条）：Java 后端平稳性加固（logback 滚动日志 + 容器 JVM 内存参数 + 静态资源 ETag，a1f0638）、首屏提速第一批（LCP 图 preload 补 fetchpriority + 20 张非首屏轮播图改懒加载，f7c06b8）、Go 流式路由超时治理（84dbd41）、h 批视觉打磨 + S1 复测两缺陷修复。

### 为什么改
- release/20261228d 分支自 2026-12-28 起累积 23 个提交（含后端稳定性、前端首屏提速、视觉打磨、Go 超时治理），master 仍停在 580cde4，线上跑的是旧镜像 006ebc35，无法体现这些改进。
- 后端镜像不会随 GitHub 自动更新，Sealos 侧必须显式 rollout restart 才会拉到新 digest。

### 涉及文件
- 本次发布**无新增代码改动**；随发布同步归档的是 `docs/history/CHANGELOG.md`（本条上线记录）。

### 验证方式与结果
**1）推送与两条 workflow（全部 success，无失败、无重试第二次构建）**
| 项 | 结果 |
|---|---|
| 祖先校验 | `origin/master`=580cde4 是 HEAD=7c15496 的祖先，领先 23 个提交 ✓ |
| push | `580cde4..7c15496  release/20261228d -> master`，EXIT=0 ✓ |
| Pages workflow | run id **52896659900**，**success**，deploy job 12s ✓ |
| build-server-image | run id **52896659863**，**success**，build job 1m22s ✓ |

**2）Sealos 镜像刷新**
| 项 | 结果 |
|---|---|
| rollout restart | `RESTART_AT=11:51:45` → `READY_AT=11:52:58`，**就绪耗时 73.4s**（含 Recreate 停旧 Pod + 拉新镜像 + Spring Boot 启动）✓ |
| 新 Pod | `greentune-5dddcbb859-v2bwc` 1/1 Running，**restarts=0**，phase=Running ✓ |
| 新镜像 digest | **`sha256:21131042327c30f5a4b5da32bd6b63106d8ce2c4562d414647b4cffe5ec7b70b`**（旧：`sha256:006ebc35c1c27c72e78286dcbd49d4d555d769bc6b9675dc800d679ce8091ef0`）✓ |
| 启动日志 | `Picked up JAVA_TOOL_OPTIONS` 已生效；Spring Boot 3.3.5 / Tomcat 10.1.31 / Java 21.0.13；logback 滚动日志文件 `/app/logs/greentune-server.log` 已生成 ✓ |
| 资源占用 | CPU 6m、内存 RSS 268Mi（limits 384Mi 内，无 OOMKilled）✓ |
| H2 持久化 | PVC `greentune-data-pvc` 仍 Bound（1Gi RWO openebs-lvmpv），`SPRING_SQL_INIT_MODE=never` 保持不重建表 ✓ |

**3）线上验收（https://greentune.sealoshzh.site，全部通过）**
| 验收项 | 实测结果 | 判定 |
|---|---|---|
| `/api/home` | HTTP 200，**code=0**，data keys=[banners,playlists,newSongs,recommendSongs,charts,singers] | ✓ |
| `/api/health` | HTTP 200，**code=0**，status=UP、db=UP、dbPingMs=18、profile=h2 | ✓ |
| 首页 HTTP + 版本戳 | HTTP 200，解压后 93130 字节，版本戳集合 {20261229i, 20261230a, **20261231a**}，`assets/js/app.js?v=20261231a` 在位 | ✓ |
| LCP 预载 | `<link rel="preload" as="image" href="assets/img/slides/s1.jpg" fetchpriority="high">` 在位 | ✓ |
| `/index.html` 缓存头 | `Cache-Control: no-cache` + `ETag: W/"1a2ca3815f8-189e6"` + `Last-Modified` | ✓ |
| assets 缓存头 | `Cache-Control: max-age=604800, public` + `ETag`（js `W/"1a2ca3815f8-5d47c"`、css `W/"1a2ca3815f8-134b1"`、jpg `W/"1a2ca3815f8-1d101"`） | ✓ |
| gzip | `/index.html` **content-encoding: gzip**（93130 → 23824 字节，压缩率 74.4%）、CSS gzip、JSON API gzip | ✓ |
| 304 重验证 | `If-None-Match`（含 `W/` 前缀原样与去前缀两种）→ **304**；`If-Modified-Since` → **304**；两者同发（浏览器真实行为）→ **304** | ✓ |
| 首屏图片 + 轮播 | 真实浏览器实测：hero 显示真实照片背景（蝴蝶/女性特写，非空白），标题「320kbps 高品质随时畅享」+ 简介 + 两枚按钮 + 进度条齐全；点「下一张」后切到另一张（三人合影），标题文案同步更换 | ✓ |
| 静态图片 | s1/s2/s3/s4/s5、b1/b2/b3 全部 HTTP 200（LCP 图 s1.jpg = 119041 字节） | ✓ |
| console | 真实浏览器 console **无 JS 异常**；仅音频流 `net::ERR_ABORTED`（播放器主动中断，与本次发布无关） | ✓ |
| `/api/home` 延迟 | 40 次采样：avg 38ms、p95 41ms、max 210ms、**0 次 >1s**（探针 timeoutSeconds=1 无风险） | ✓ |

**4）公网前端验收（https://biu-king.github.io/greentune/）**
| 验收项 | 实测结果 | 判定 |
|---|---|---|
| 首页 | HTTP 200，100838 字节，**版本戳含 20261231a** | ✓ |
| `assets/js/app.js?v=20261231a` | HTTP 200，382076 字节，ETag `"6b35d0e0-5d47c"` | ✓ |
| `assets/css/ins-2026.css?v=20261229i` | HTTP 200，79025 字节 | ✓ |
| `assets/img/slides/s1.jpg?v=20261229i` | HTTP 200，119041 字节 | ✓ |
| 内容一致性 | Pages 的 index.html 与 app.js 与仓库版本**逐字节相同**（仅行尾 CRLF↔LF 差异，规范化后完全一致） | ✓ |
| gzip | Pages 侧 app.js `Content-Encoding: gzip`（GitHub 侧统一处理） | ✓ |

**5）本次发布附带发现的两条既有问题（非本次发布引入，未擅自修改）**
- **P1 · ≤390px 移动端 banner「立即播放」按钮被裁切 6-13px**：CDP 精确测量（390px 视口）显示 `.banner` 高 130px、`.slide` 底边 197px，而按钮底边 203px（溢出 6px；360px 溢出 12px、375px 溢出 13px）。根因是 `@media (max-width: 390px)` 块里的 `.banner { height: 130px }` 覆盖了 `@media (max-width: 480px)` 块的 240px。**该 390px 块在旧 master 580cde4 完全相同（130px），而本批只把 480px 块从 200px 提到 240px**，故属既有缺陷、且本次改动反而缩小了裁切幅度。393px 及以上视口（banner 240px）按钮不裁切。需在 390px 块同步抬高 banner 高度或缩小 slide 内边距。
- **P2 · 启动后周期性 ERROR 日志**：容器日志出现 `GlobalExceptionHandler: unhandled error`，根因全部是客户端在响应体写完前断开（`Connection reset by peer` / `Broken pipe`，堆栈止于 `AbstractJackson2HttpMessageConverter.writeInternal`），**与应用缺陷无关**；`GlobalExceptionHandler` 本次未改动。复现实验：Pod 内 `curl ... | head -c 50`（管道提前关闭）可稳定复现同类日志，而正常完整读取请求不产生。空载 150s 观察仅 4 条，Pod restarts=0、Ready 正常、API code=0。

### 回滚方案（若需回滚，等用户判断，不自行执行）
```powershell
# 1) 代码回退 master 到 580cde4（显式 refspec + force-with-lease）
git push origin 580cde4:master --force-with-lease

# 2) Sealos 回退到旧镜像 digest（Recreate 策略，Pod 会被替换）
$env:KUBECONFIG="C:\Users\李炳辉biubiu\.sealos\kubeconfig"
kubectl -n ns-6f79t2ir set image deployment/greentune `
  greentune-server=ghcr.io/biu-king/greentune-server@sha256:006ebc35c1c27c72e78286dcbd49d4d555d769bc6b9675dc800d679ce8091ef0
kubectl -n ns-6f79t2ir rollout status deployment/greentune --timeout=300s
```

### 发布状态
**已发布并验收通过**：master=7c15496；Pages run 52896659900 success；镜像 run 52896659863 success；Sealos Pod greentune-5dddcbb859-v2bwc 运行新 digest sha256:21131042327c...，就绪耗时 73.4s。线上 API/首页/缓存头/gzip/304/首屏轮播/公网前端**全部通过**。两条附带发现（≤390px banner 按钮裁切、客户端断连 ERROR 日志）均为既有问题，不阻塞本次发布，已留待后续批次处理。

## v20261231d — Sealos 后端恢复 + 降本 + H2 持久化 + JVM 内存策略修正（2026-12-31）

### 改了什么
- **恢复（08:59-09:20）**：`greentune.sealoshzh.site` 打不开，根因为 Sealos 控制台「暂停应用」（deploy 带 `sealos.io/original-suspend-state` 注解，ns 内 3 个 deploy 副本 = 0）→ 09:05 用户授权 scale 1/1 → Pod 创建一度被 `debt-limit0` ResourceQuota 拒绝（账户欠费复发）→ 09:14 充值后配额解除，RS 退避结束后自动拉起。
- **降本（kubectl top 实测驱动）**：稳态 CPU 19-40m、内存 RSS 247-249Mi。改前 → 改后：`requests.cpu` 200m → **100m**；`limits.cpu` 500m → **400m**（首试 250m 启动超出 liveness 90s 窗口被反复杀、restarts=2，回调 400m；实测启动峰值 ≥400m）；`requests.memory` 256Mi 不变（RSS 已贴近）；`limits.memory` 512Mi → **384Mi**。
- **H2 持久化**：① PVC `greentune-data-pvc` 1Gi RWO `openebs-lvmpv`（WaitForFirstConsumer，挂上即 Bound，卷 `pvc-8f1306cd`，节点 sealos-run-node0032）；② strategic merge patch 挂载 `/app/data`（H2 绝对路径 `jdbc:h2:file:/app/data/greentune` 来自根 Dockerfile ENV，容器内 `df` 确认落在 LVM 卷），`/app/uploads` 按要求不挂、保持临时；③ env 增 `SPRING_SQL_INIT_MODE=never`（不动镜像/CI，跳过每次启动的清表重播种；**注意：若 PVC 全新丢失需临时改回 always 重建表**）；④ 发现 RWO + RollingUpdate 双 Pod 同挂一卷 → H2 `The file is locked` CrashLoop，**strategy 改为 Recreate**（滚动时先终止旧 Pod，代价为更新窗口约 1 分钟中断）。
- **JVM 内存策略修正（10:49 授权，紧急）**：**事实澄清**——当前运行 Pod 里原本**没有** `JAVA_TOOL_OPTIONS`（env/secret/镜像 ENV 均无），JVM 一直用默认策略；`-Xmx512m -XX:MaxDirectMemorySize=128m` 埋在 `.sealos/template/greentune/index.yaml`，**从模板再部署会带出旧值撞 384Mi limits → 真实风险源是模板**。修法：deployment env 新增 `JAVA_TOOL_OPTIONS=-XX:MaxRAMPercentage=60 -XX:InitialRAMPercentage=25 -XX:MaxDirectMemorySize=64m -XX:+ExitOnOutOfMemoryError`；**模板同文件该行同步改为一致值**（本次唯一仓库文件改动）。
- **跨项目（09:59 用户授权）**：`kubectl scale deploy hearing-assist-app hearing-mysql --replicas=0`，两 deploy 0/0、Pod 全部终止（计算费停止）；`hearing-mysql-pvc` 10Gi 保持 Bound 未删（存储费保留数据），greentune 未动仍 1/1。

### 为什么改
- 站点不可用是**应用被暂停 + 欠费配额**双因叠加，不是代码缺陷；恢复 priority 高于一切。
- 计算配额与实测用量严重不匹配（RSS 247-249Mi 却 requests 256Mi / limits 512Mi，CPU 常年 19-40m 却 requests 200m）→ 持续为闲置资源付费，降本是止血后的必要动作。
- **「删 Pod 就丢数据」的真因不是没 PVC，而是 `data.sql` 开头 28 条 `DELETE FROM ...` 全表清空 + `spring.sql.init.mode=ALWAYS`**：每次启动都清空重播种，任何用户数据活不过一次重启，**挂 PVC 不解决**（详见 LESSONS §11.1 的更正）。
- 显式 `-Xmx512m` 与容器 limits（384Mi）冲突，且模板会把该值带到任何新部署 → 必须把模板与运行态统一到按容器限额百分比计算。

### 涉及文件
- 仓库文件：`.sealos/template/greentune/index.yaml`（JAVA_TOOL_OPTIONS 行）、`docs/history/CHANGELOG.md`、`docs/history/LESSONS.md`、`docs/history/changes/2026-12-31-Sealos恢复降本与持久化.md`（本批原始运维记录，新建）。
- 集群侧（kubectl 操作，无仓库文件）：deployment/greentune、strategy、env、SPRING_SQL_INIT_MODE、PVC `greentune-data-pvc`、Secret `gt-admin-credentials` 保持不动。

### 验证方式
1. 恢复：Pod `greentune-6b646749c5-989dk` 创建→Ready 61s（含 Spring Boot 启动 40.7s）、restarts=0；镜像 digest `sha256:006ebc35c1c27c72e78286dcbd49d4d555d769bc6b9675dc800d679ce8091ef0`（=ghcr latest）；公网 `/api/home` code=0、`/api/health` code=0（12-29 后镜像已含真实映射，修正旧结论）、首页 200（102KB）+ gzip 生效、版本戳 `20261229e/f/g`；启动日志无建表/种子异常，7 条 ERROR 均为客户端断连 Broken pipe，非应用缺陷。
2. 降本：`kubectl top` 稳态读数；20 并发压测 20/20 成功；预热后 p95=339ms（基线 345ms，无劣化）；变更后终验 p95=393ms、20/20 成功、`/api/home` code=0。
3. 持久化（唯一算数证据）：注册 `qa_persist_3` → 登录 code=0 → 等 30s → 删 Pod → 61s 重建 Ready → **复登录 code=0 且返回 token** ✓。单副本保持，未建 HPA。
4. JVM：日志 `Picked up JAVA_TOOL_OPTIONS`；同 cgroup 下 PrintFlagsFinal 实测 MaxHeapSize=243269632（232Mi=384×60%）、Initial 96Mi、Direct 64Mi；复测新 Pod `greentune-58d944785b-j8hjv`：`/api/home` code=0、20 并发 20/20、p95=327ms（优于基线 345ms）、RSS 压测后 216Mi、restarts=0、无 OOMKilled → **384Mi 够用，无需回调 512Mi**。

### 验证结果
- 站点恢复可用，Pod 零重启、无 OOMKilled；降本后 CPU requests 减半、limits CPU −20%、limits 内存 −25%，p95 无劣化。
- 删 Pod 后用户数据存活（复登录拿回 token），持久化闭环成立。
- JVM 生效值与设计值一致（232Mi 堆 / 96Mi initial / 64Mi 直内存），OOM 策略改为「堆耗尽即退出（码 3）由编排器重启」而非半死不活继续服务。
- 计费影响：节省 greentune 计算 requests CPU 减半、limits CPU −20%、limits 内存 −25%；新增 1Gi 云盘存储费（openebs-lvmpv）。
- ⚠️ 局限（如实记录）：JRE 镜像无 jcmd，**堆内占用未直接测量**，以 RSS + p95 + 零重启为验收依据；「暂停期间（12-29 起）H2 运行期数据已丢失、本次拉起为重新种子化」为既成事实。

### 发布状态
**仓库改动已随 release/20261228d 分支推送归档；未推 master、未触发 Pages / build-server-image 两条 workflow；未重新部署、未删 Pod。**（集群侧恢复/降本/持久化操作已于 2026-12-31 当轮在授权下执行完毕。）

## v20261231c — Java 后端平稳性加固：logback 滚动日志 + 容器 JVM 内存参数 + 静态资源 ETag（commit a1f0638，2026-12-31）

### 改了什么
1. **日志滚动（新增 `server/src/main/resources/logback-spring.xml`）**：按「天 + 单文件 50MB」双维度滚动，归档 `.gz` 压缩；`maxHistory=7` 天、`totalSizeCap=1GB` 总盘上限，防止长期运行写满磁盘；文件 appender 走 `AsyncAppender`（`neverBlock=true`），日志 IO 慢不拖慢接口响应；console appender 复用 Spring Boot 内置定义保持输出格式一致；滚动阈值可用 `logging.logback.rolling.*` 外部覆盖，便于灰度验证。
2. **容器 JVM 参数（`Dockerfile.java`）**：`-XX:InitialRAMPercentage=25 -XX:MaxRAMPercentage=60`（堆按**容器内存限额**百分比计算，JDK10+ 默认感知 cgroup，不再按宿主机物理内存估算，避免容器内堆被撑爆被 OOMKill）；`-XX:+ExitOnOutOfMemoryError`（堆耗尽时 JVM 直接退出、码 3，交编排器重启，而不是在 OOM 边缘半死不活继续服务）；**移除固定 `-Xmx256m`**（显式 `-Xmx` 会让 `MaxRAMPercentage` 失效）。
3. **静态资源 ETag（`WebConfig.java`）**：Boot 3.3 未暴露静态资源 ETag 开关，改用 Spring 6.1 `ResourceHandlerRegistration.setEtagGenerator` 自定义弱校验 ETag（`lastModified` + `contentLength`）；`/index.html` 仍保持 `Cache-Control: no-cache`（983da8d 修复未回退），仅增强重校验能力；assets 等其余静态资源沿用 7d 强缓存 + Last-Modified，补 ETag 使 `If-None-Match` 同样命中 304。
4. **`server/.gitignore` 忽略 `logs/`**，避免本地日志目录误入版本库。

### 为什么改
- 长期运行且无日志滚动策略时，单文件日志会无限增长直至写满磁盘（容器根盘无冗余，写满即 Pod 异常）；且文件 appender 同步写会把 IO 延迟算进接口响应。
- 容器内 JVM 看不见 cgroup 限额时按宿主机内存估算堆大小，堆被撑爆即 OOMKill；固定 `-Xmx256m` 在 limits 调整后又会与实际限额脱节。
- 强缓存资源缺 ETag 时，客户端只能靠 `Last-Modified`（秒级粒度）重校验，改了文件但同秒内容变化会拿到旧内容；补 ETag 后 `If-None-Match` 能精确命中 304，避免重复传输整份 index.html。

### 涉及文件
`Dockerfile.java`、`server/src/main/resources/logback-spring.xml`（新增）、`server/src/main/java/com/greentune/config/WebConfig.java`、`server/.gitignore`。

### 验证方式
1. `cd server && mvn -o -B -DskipTests package` → **BUILD SUCCESS**（离线 module cache 解析，无外网依赖）。
2. 本地起 jar（`java -jar target/greentune-server-1.0.0.jar`，H2 profile、`GT_STATIC_DIR` 指向仓库根）实测响应头与重校验。
3. 观察 `server/logs/greentune-server.log` 是否由 logback 文件 appender 产出。

### 验证结果
- 构建通过，jar 正常启动，`/api/health` → `{"status":"UP","db":"UP","dbPingMs":3,"profile":"h2"}`。
- `/` 与 `/index.html`：`Cache-Control: no-cache` + `ETag: W/"1a2c9c520eb-18ffb"` + `Last-Modified`；`/assets/css/style.css`：`Cache-Control: max-age=604800, public` + `ETag: W/"1a2c612c892-1db28"`（7d 强缓存未被 no-cache 规则误伤）。
- 带 `If-None-Match` 重校验：入口与 assets 均返回 **304**（重复传输被消除）。
- `server/logs/greentune-server.log` 由 logback 文件 appender 正常落盘并持续追加（新 PID 行与启动日志一致），控制台输出格式未变。
- ⚠️ 局限：滚动/归档/总量上限阈值未在本地造满盘量验证（需长期运行观察），本轮只验证了「文件 appender 生效 + 格式不变 + 异步包装不报错」。

### 发布状态
**仅仓库改动，随 release/20261228d 分支推送归档；未推 master、未构建镜像、未部署。**（`Dockerfile.java` 的 JVM 参数变更需下次 CI 产出镜像并更新 Sealos Pod 后才在生产生效。）

## v20261231b — 首屏提速第一批：LCP 图 preload 补 fetchpriority + 非首屏轮播图改懒加载（commit f7c06b8，2026-12-31）

> 完整实测报告（含 3 次原始采样、审计项前后对比、体积明细、浏览器回归）见 [docs/history/changes/2026-12-31-首屏提速第一批.md](changes/2026-12-31-首屏提速第一批.md)，本条目只做五要素摘要，不重复该文。

### 改了什么
1. **index.html**：LCP 图 `<link rel="preload" as="image" href="assets/img/slides/s1.jpg?v=20261229i">` 追加 `fetchpriority="high"`。
2. **index.html**：第 2~11 张 slide 的 19 个背景元素（7 个 `.slide__img` + 3 组四宫格 `.slide__mosaic i`）由内联 `style="background-image:url(...)"` 改为 `data-bg="url(...)"`；**第 1 张 slide（s1.jpg，LCP 图）保留内联 style 继续 eager**。
3. **assets/js/app.js**：`initBanner()` 初始化只应用第 1 张，当前张背景 `onload` 后延迟 500ms 预取下一张（进浏览器缓存，6s 自动轮播不出现空白背景）；删除 `initGenImageFallback()`（它原先用 `new Image()` 无条件探测 b1/b2/b3，会绕过懒加载），改为在 `loadSlide()` 里「该背景真正被应用时」才探测 `probeGenFallback()`，AI 图失败回退 Pexels 稳定图的行为不变。
4. **版本戳**：`assets/js/app.js` 戳 `20261230a` → `20261231a`；图片与 CSS 内容未变，其 `?v=` 保持原值（避免 CDN 回源重下）。

### 为什么改
- 内联 `background-image` 在 HTML 解析阶段即被 preload scanner 抓取，**运行时再搬到 `data-bg` 已经太晚**；实测基线 20 张轮播图全部在 0.05~0.15s 同时发起、占 1.5MB，与 LCP 图抢同一条 4G 链路。
- preload 未带优先级提示时 Chrome 实测给 **Low** 优先级，LCP 图排在 12 个渲染阻塞 CSS + 13 个脚本之后，4G 上 `lcpLoadDuration` 达 6851ms；显式 `high` 后请求优先级变为 High，且 preload URL 与 slide 0 背景 URL 完全一致（含 `?v=`）命中同一份缓存响应。
- `loading="lazy"` / `decoding="async"` 只作用于 `<img>`，对 CSS 背景图无效，因此采用等效且更彻底的做法：URL 不进内联 style，由 JS 在需要时应用。

### 涉及文件
`index.html`、`assets/js/app.js`、`docs/history/changes/2026-12-31-首屏提速第一批.md`（本批详细记录，新建）。

### 验证方式
Lighthouse 13.9.1 + Edge headless，移动 4G simulate 档；改动前整仓副本作基线、交错 A/B 各跑 3 次取中位；逐 URL 实测 `Content-Length` 统计首屏体积；真实浏览器回归（slide 背景切换/四宫格/字体状态/控制台）。

### 验证结果
- LCP **8639ms → 3990ms（−54%）**；TTI 16151ms → 9075ms（−44%）；Speed Index 10523ms → 5529ms（−47%）；性能分 0.53 → **0.71**；首屏请求数 123 → 107。
- 首屏图片 29 个 / 1.99MB → **13 个 / 0.99MB（−50%）**；首屏传输 3.79MB → **2.80MB**（扣除 6s 自动轮播补拉的 s3+b1 共 346KB 非首屏图后为 2.45MB）。
- 审计项：`lcp-discovery-insight / priorityHinted` **false → true**；`lcpLoadDuration` 6851ms → 3911ms；`errors-in-console` 前后均 **0**；CLS 0.00076 持平；字体栈未改 → 不闪不塌（`document.fonts.status=loaded`）。
- ⚠️ 未达成项（如实记录）：目标「首屏传输 ≤ 2.2MB」未达成（改动后 2.45MB），剩余 1.28MB（占首屏 52%）是 Noto Serif SC 中文字体——实测三档字重共用同一批可变字体文件、**裁字重 0 字节收益**，子集裁剪因歌名等动态文本不可安全枚举，移除该 family 属设计变更，列入下一批候选。

### 发布状态
**仅仓库改动，随 release/20261228d 分支推送归档；未推 master、未部署。**（同批明确未做：12 个阻塞 CSS 结构、app.js 拆分、脚本加载顺序、图片格式转换、go/public 副本同步。）

## v20261231a — S2：Go 流式路由超时治理（commit 84dbd41，2026-12-31）

### 改了什么
- **Go 侧（`greentune-go/routetimeout.go` 新增，`greentune-go/main.go` 注册）**：用 fasthttp 的 `Server.HeaderReceived` 回调**按路由**覆盖写超时——流式音频路由 `/api/*/stream/*` 放宽到 `10m`，其余路由显式保留 `30s`；全局 `fiber.Config.WriteTimeout` 仍为 `30s` 不动（仅覆盖非流路由）。`ReadTimeout 15s`、KeepAlive/Idle 30s、`pkg.go` 中 `streamClient` 的阶段守卫（Dial 10s / TLS 10s / ResponseHeaderTimeout 15s）全部保留。
- **nginx 侧（`nginx.conf`）**：`/api/` location 内补 `proxy_read_timeout 300s;` 与 `proxy_send_timeout 300s;`；`proxy_buffering off` / `proxy_cache off` / `proxy_request_buffering off` / `chunked_transfer_encoding on` 及静态资源缓存头**全部未动**。

### 为什么改
`greentune-go/main.go` 原先全局 `WriteTimeout: 30s`。fasthttp v1.51.0 的写 deadline 在 **handler 返回之后**才设置（`server.go`：`writeTimeout` → `SetWriteDeadline`），因此它覆盖**整个响应体写出**，而非仅握手/首字节。实测上游取流单曲需 12.8–23.5s，500KB/s 移动网络下写出 31MB 音频需约 60s——**远超 30s，会被服务端主动掐断**，客户端表现为音频中途截断。`nginx` 的 `/api/` 反代未设 `proxy_read_timeout`/`proxy_send_timeout`，默认 60s，会在 Go 侧已放宽后**二次掐断**长响应，故两处必须一起改。

### 涉及文件
`greentune-go/routetimeout.go`（新增）、`greentune-go/main.go`、`nginx.conf`、`docs/history/CHANGELOG.md`、`docs/history/LESSONS.md`。

### 验证方式
1. `go vet ./...` + `go build`（均在 `greentune-go/` 下，退出码 0、无输出）。
2. **BEFORE/AFTER 慢速截断测试**：本地起 Go 服务（:9091），曲目 `32419095`（777s / 31,076,354B，≥300s），客户端按 **500KB/s** 限速读取，按 **Content-Length 比对实际字节数**判截断（不看 curl 退出码）。BEFORE 3 次、AFTER 1 次。
3. **BEFORE/AFTER B3 六路并行同曲**：同一曲目并行 6 个请求，逐路核对字节数是否等于完整长度。
4. **per-route 覆盖生效性验证（隔离探针，与仓库 `routetimeout.go` 同一份回调逻辑）**：同一 fasthttp 进程、全局 `WriteTimeout=30s`，流路由回 `10m`、非流路由回 `30s`；服务端用 `SetBodyStreamWriter` **分块 64KB 写出**（使写真正阻塞），客户端读头后 45s 不读 body。
5. **写 deadline 语义实测（隔离探针，同 fasthttp v1.51.0）**：连续分块写 + 5s deadline → **5.00s 准时 `i/o timeout`**；分块 64KB 写 + 30s deadline + 客户端 500KB/s → **30.00s 超时，只送出 16,121,856/31,076,354B**。

### 验证结果
- **慢速 500KB/s（31,076,354B）**：BEFORE 3 次均 **31,076,354B 全收到、截断率 0%**（耗时 60.63s / 60.78s / 61.06s）；AFTER 1 次 **31,076,354B 全收到、截断率 0%**（60.91s）。→ **未退化**。
- **B3 六路并行同曲**：BEFORE **6/6 完整**（单路 52.86–78.40s）；AFTER **6/6 完整**（单路 52.62–63.17s）。→ **6/6 未退化**。
- **per-route 覆盖生效（隔离探针）**：`/api/netease/stream/123`（10m）服务端**写完全部 67,108,864B**、客户端收全、无截断；`/api/banners`（30s）在 **458,752B 处报错截断**、客户端仅收到 192,512B。→ 同进程同全局 30s 下两类路由行为截然不同，**per-route 覆盖确实生效**。
- **写 deadline 语义实测**：见上「验证方式 5」，**deadline 生效且准时**。

### ⚠️ 验证局限（须如实记录，不以「0% 截断」当作缺陷已复现）
本地 BEFORE 慢速测试同样 0% 截断，**并非说明 30s 写超时无害**，而是本机环境失真：仓库写路径为 `io.Copy(c.Response().BodyWriter(), resp.Body)`——fasthttp 的 `BodyWriter` 会把整个 body **全量缓冲进内存**，随后 `Response.Write` 对 31MB **一次性写出**；而本机 Windows 回环的 socket 缓冲可一次性吞下整个 body（实测单次 `Write(512MB)` 仅耗时 0.11s 且无错），**写永不阻塞 → 写 deadline 根本不会触发**。故本地无法用「全量缓冲后单次写」这条路径复现截断；截断只有在写真正阻塞时才会发生（已由上述分块写实测证明）。
因此本次验证能证明的是：**① per-route 覆盖机制确实生效并把流路由 deadline 从 30s 放宽到 10m；② 改动后流路由与非流路由行为、并发能力均无退化；③ 慢速 500KB/s 下整曲成功率 100%、截断率 0%。** 「改动前在真实慢速移动网络下必然截断」这一生产结论，来自 fasthttp 写 deadline 语义的实测（30.00s 准时截断于 16.12MB/31.08MB）加上写路径为单次大 Write 的事实推导，**未经真实移动网络环境实测**。上线后建议在生产侧观察长音频请求的完整字节数与 `Content-Length` 是否一致以确认闭环。

### 发布状态
**仓库改动已随 release/20261228d 分支推送归档；未推 master、未触发 Pages / build-server-image 两条 workflow；未部署。**（未改根 Dockerfile、部署脚本、`assets/js` 脚本加载顺序。）

## v20261230a — S1 复测两缺陷修复：移动端 DIY 面板留 28px 遮罩可点区（C16）+ 登录弹窗第三方入口去「微信」改「绿音扫码」禁用（D15）（commit 95597cb，2026-12-30）

### 改了什么
- **C16（移动端退出路径）**：`assets/css/style.css` 的 `@media(max-width:640px)` 下 `.diy-panel` 宽度 `100vw` → `calc(100vw - 28px)`，并补 `border-radius:12px 0 0 12px`。移动端面板不再满宽盖死 `#diyBackdrop`，**露出 28px 遮罩可点区**，「点遮罩关闭」这条退出路径在移动端重新可用。桌面端几何不变（`min(420px,92vw)`）。
- **D15（第三方品牌口径）**：`index.html` 登录弹窗第三方登录第三钮 label「微信」→ 「绿音扫码」、title → 「绿音扫码（即将上线）」、补 `disabled`，与前两钮（网易云/QQ，均为自有品牌「即将上线」占位并禁用）保持一致；`assets/js/app.js` 的 `brandText()` 补 `微信|WeChat` → 「绿音扫码」兜底。
- **版本戳**：按 LESSONS §1 bump 受影响文件 `?v=20261229i` → `20261230a`（`assets/css/style.css`、`assets/js/app.js`）。

### 为什么改
- C16 来自 S1 QA 复测：移动端 DIY 面板满宽覆盖遮罩层，使「点遮罩关闭」在移动端物理上不可达——违反「每个面板必须有明确退出路径」的项目红线。P0-D2 的遮挡主因已由 h 批（f35c752）修复，Esc 与点遮罩两条路径当时仍未闭环，本批补 C16。
- D15 来自同一轮 QA：页面可见文案出现第三方平台名「微信」，违反「页面不得出现第三方音乐平台名称，统一自有品牌文案」铁律。

### 涉及文件
`assets/css/style.css`、`assets/js/app.js`、`index.html`。

### 验证方式
Playwright + 系统 Edge 复跑 `.screenshots/s1-qa/_run.js`，1440×900 深/浅 + 390×844 深/浅 **四配置**，D08 / E1-diy / C16 / D15 全 16 项断言。

### 验证结果
16 项全 PASS。C16 移动端可点遮罩采样点数 **0 → 24**（点外关闭可用）；D15 可见文本命中 **1 → 0**、title 命中 **1 → 0**（第三方名彻底清除）。

### 发布状态
**仅仓库改动，随 release/20261228d 分支推送归档；未推 master、未部署。**

## v20261229i — S1 功能批合并 + 全站版本戳统一 bump 至 20261229i（2026-12-30）

### 改了什么
- **S1 功能批合并（`f8a66cb`，合并 worktree 分支 `feat/20261229-beautify` 10 个 commit）**：
  - **成就墙 16 枚**（`0c3bed5`）：`ACHV_TABLE`（现有 7 + 新增 9）条件全部由现有 AR_LOG / AR_DAY / liked / comments 计算，无新埋点；`gt_achv_v1` 扩展 `unlocked:{id:ts}` 且旧数据首帧静默补写防 toast 轰炸；`renderAchievements` 统一解锁检测、删除签到 3/7 硬编码 toast 分支；新 overlay 成就墙（仿 AR_SHELL_HTML，关闭钮 + Esc + 遮罩三路径、空态兜底）；`skins.css` 补 `--achv-*` 5 档 tier token（深/浅双组）。
  - **帮助中心面板**（`563e47d`）：`HELP_COPY` 单点常量 + 新 overlay + 个人中心入口。
  - **彩胶 5 套盘面皮肤 + 皮肤格 SKINS 同源生成**（`d8e5b09`），并追加 turntable 特异度对抗层（`7d66f9e`，COLORVINYL_SPEC §3 前提修正）。
  - **P0-D2 闭环**（`4464b02`）：DIY 个性化中心补轻量遮罩 `#diyBackdrop` + Esc 关闭 + 点遮罩关闭；P2-D3 歌词占位去内部命令泄露改品牌文案。
  - **P1-D4 / 文案净化**（`d70a06b` / `f5a600b` / `e5e5752`）：登录弹窗第三方入口改自有品牌「即将上线」占位并禁用；`brandText()` 补裸 QQ 正则并挂接 registerTrack / toast / 歌手 / 专辑 / 横幅汇聚点；go/public 陈旧快照可见文案去平台名、去 320kbps「无损」虚标。
  - **CSS token 修正**（`d781e0c`）：未定义 token `--brand` 改接 `var(--green)`、`--sw` 改接 `var(--s1, var(--green))`（TOKEN_AUDIT §1.1/§1.2）。
- **三份未跟踪稿件入库**（`517cdff`，wip）：`docs/content/achv-checkin-help-final.md`、`docs/design/colorvinyl-achvwall-visual-spec.md`、`docs/planning/2026-12-30-下一步优化方向会议纪要.md`。
- **h 批视觉回归审计报告入库**（`705c188`）：`docs/design/2026-12-29-visual-audit.md`，7 项判定 5 改善 / 1 持平 / 1 回归，新增缺陷单 V-H1 / V-H1b / V-H2 / V-H3 / V-H4。
- **全站版本戳统一 bump**（`d22833a`）：主站 `index.html` 70 处 `?v=` 全部 → `20261229i`；`greentune-go/public/index.html` 19 处 → `20261229i`（原挂 `20261218p`，Go 侧 `/assets` 同为 7d 强缓存，不 bump 会继续供旧文件）。

### 为什么改
- 合并批改动了 `assets/js/{app,api,diy-center}.js` 与 `assets/css/{ins-2026,interactions,skins,style}.css`，但这些资源仍挂旧戳（`?v=20261229e/f/g/h`）。**资源带戳走 7d immutable 强缓存，戳不变 = 线上/CDN 继续供旧文件**，合并成果（成就墙 / 帮助面板 / 彩胶 / DIY 遮罩 / 品牌文案净化）不会生效。
- `greentune-go/public` 快照的 `assets/js/{app,api}.js` 同样在本批改动却仍挂 `?v=20261218p`，Go 侧 `/assets` 亦为 7d 强缓存 → 一并对齐。
- 沿用仓库既有惯例：**全站单一版本戳**（本次 20261229i，i 为 h 之后未占用字母）。
- 三份稿件原为未跟踪状态，若不入库则交接与后续复测拿不到基线（会议纪要 D3 文档卫生项）。

### 涉及文件
`index.html`（70 处戳）、`greentune-go/public/index.html`（19 处戳）、`assets/js/{app,api,diy-center}.js`、`assets/css/{ins-2026,interactions,skins,style,v9}.css`、`docs/content/achv-checkin-help-final.md`、`docs/design/colorvinyl-achvwall-visual-spec.md`、`docs/design/2026-12-29-visual-audit.md`、`docs/planning/2026-12-30-下一步优化方向会议纪要.md`。

### 验证方式
1. 合并冲突预演：合并前用 `git merge-tree` 预演验证零冲突，`index.html` 登录区两侧改动共存（h 批视觉戳 20261229h + 品牌占位 disabled），`app.js` 汇聚点净化与原有 toast 逻辑共存。
2. 戳归一化比对：node 脚本去 CRLF + 去版本戳后逐行对比 HEAD 版本 → 两文件**仅版本戳差异、无内容改动**；计数复核主站 `20261229i=70` 且残留旧戳=0、`go/public` `20261229i=19` 且残留旧戳=0；BOM 前后均为 false、CRLF 行数不变（1556 / 729）。
3. 功能面验收见 `docs/design/2026-12-29-visual-audit.md`（h 批 7 项逐条判定，45 张改后截图经 Read 逐张亲验）与 S1 QA 复测报告。

### 验证结果
- 合并零冲突，功能成果与 h 批视觉改动**双方均保留，无一方回退**。
- 戳归一化比对通过：仅戳差异、无内容改动、无残留旧戳、无 BOM 变化。
- ⚠️ 诚实记录（引自既有审计与 QA 更正）：h 批 7 项判定为 **5 改善 / 1 持平（弹窗透明度目标未达成，V-H2）/ 1 回归（粒子下拉箭头，V-H1）**，移动 banner 240px 仅对 430–480 区间生效、390 主流视口无效（V-H1b）；P0-D2 的 Esc 与点遮罩两条退出路径当时**仍未闭环**（h 批复测 diy Esc FAIL×4、点面板外关闭 FAIL×4），至 v20261230a 批才补上移动端遮罩可点区。

### 发布状态
**仅仓库改动，随 release/20261228d 分支推送归档；未推 master、未部署。**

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
