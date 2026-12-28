# 绿音 GreenTune 线上状态只读取证复核报告

| 项 | 值 |
|---|---|
| 取证时间窗 | 2026-12-28T05:59:59Z – 06:00:51Z（北京时间 13:59:59 – 14:00:51，约 52 秒） |
| 取证位置 | 云端沙箱 `team-14-7v7s5`，经环境出口代理 `http://127.0.0.1:18080` 发起；curl 8.14.1 / OpenSSL 3.5.10 / HTTP/2 |
| 探测强度 | 两个入口各 3 轮、每轮 6 个目标，共 **36 次请求** |
| 操作约束 | 只读；敏感文件仅 HEAD（未 GET、未下载/保存其内容）；**未改代码、未提交、未部署** |
| 证据附件 | 原始日志 [raw-probe.log](./raw-probe.log)（含每次请求完整响应头/时间戳/响应体前 700 字节）；复现脚本 [probe_gt.sh](./probe_gt.sh) |

> 说明：原始日志中每个请求头部先出现一段 `HTTP/1.1 200 OK` + `date`，那是**本机出口代理的 CONNECT 建隧道确认**被 curl 转储，并非源站先回 200 再回 503；权威结果以随后的 `HTTP/2` 状态块和 curl `http=` 指标为准。

---

## 1. 结论摘要

1. **Sealos 主域 `https://greentune.sealoshzh.site/` 全站 503**：18/18 次请求（首页、CSS、JS、`/api/home`、两个敏感路径，GET+HEAD）全部为 `HTTP/2 503`，响应体固定 **19 字节纯文本 `no healthy upstream`**，响应头 `server: istio-envoy`，0.08–0.13 秒立即拒绝。DNS、TLS 证书（校验通过）、边缘网关均存活，故障域在 **Sealos 入口之后、greentune 工作负载没有可用上游端点**。
2. **GitHub Pages `https://biu-king.github.io/greentune/` 正常**：首页 200（3 轮一致，96180 字节），CSS/JS 200；`/greentune/api/home` 为 **404（静态托管无 API，属预期）**，返回仓库自带的 404 页面。线上首页与当前工作区提交 `e6dceb1`（v20261228c）的 `index.html` **SHA256 完全相同**，且线上版本已无 github.io → Sealos 的 JS 强制跳转。
3. **两个敏感文件在 GitHub Pages 确认公开可访问**（仅 HEAD 核对）：
   - `/greentune/research/gqh.cookie` → **200**，`Content-Length: 307`，与仓库被跟踪文件 307 字节一致；
   - `/greentune/server/data/greentune.mv.db` → **200**，`Content-Length: 122880`，与仓库被跟踪文件 122880 字节一致。
   - 两者均为 `application/octet-stream`、`accept-ranges: bytes`、`access-control-allow-origin: *`，CDN（Fastly/Varnish，东京 NRT 节点）缓存 HIT。
   - 遵约束未下载内容，因此只做到「状态码 + Content-Length + ETag + Last-Modified」核对，**未做远端字节哈希**；但状态/大小/ETag 尺寸后缀/发布时间均与仓库版本吻合。
4. **Sealos 侧的同两个路径当前被 503 覆盖**，无法在工作负载下线期间判断应用层行为；按镜像构建文件分析，容器本身不包含这两个仓库文件（见 §6），恢复后仍须实测复测。

---

## 2. 探测状态矩阵（3 轮）

### 2.1 Sealos — `https://greentune.sealoshzh.site`（18/18 全部 503）

| 路径 | 方法 | R1 | R2 | R3 | 关键指标 |
|---|---|---|---|---|---|
| `/`（首页） | GET | 503 | 503 | 503 | 每次下载 19B，`text/plain`，总耗时 0.11–0.13s |
| `/assets/css/style.css?v=20261228c` | HEAD | 503 | 503 | 503 | `content-length: 19` |
| `/assets/js/app.js?v=20261228c` | HEAD | 503 | 503 | 503 | 同上 |
| `/api/home`（后端聚合首页 API） | GET | 503 | 503 | 503 | 19B，响应体同为 `no healthy upstream` |
| `/research/gqh.cookie` | HEAD | 503 | 503 | 503 | 网关层拒绝，请求未到应用 |
| `/server/data/greentune.mv.db` | HEAD | 503 | 503 | 503 | 同上 |

三轮请求时间戳（UTC）：R1 05:59:59–06:00:00；R2 06:00:19–06:00:20；R3 06:00:37–06:00:37。

### 2.2 GitHub Pages — `https://biu-king.github.io/greentune`

| 路径 | 方法 | R1 | R2 | R3 | Content-Length / 类型 / ETag / Last-Modified |
|---|---|---|---|---|---|
| `/`（首页） | GET | 200 | 200 | 200 | 96180B，`text/html; charset=utf-8`，`"6b31c72e-177b4"`，LM 02:19:26Z |
| `/assets/css/style.css?v=20261228c` | HEAD | 200 | 200 | 200 | 106384B，`text/css`，`"6b31c72b-19f90"`，LM 02:19:23Z |
| `/assets/js/app.js?v=20261228c` | HEAD | 200 | 200 | 200 | 354906B，`application/javascript`，`"6b31c72e-56a5a"`，LM 02:19:26Z |
| `/api/home` | GET | 404 | 404 | 404 | 1153B，`text/html`（自定义 404 页），`"6b31c72b-481"` |
| `/research/gqh.cookie` | HEAD | **200** | **200** | **200** | **307B**，`application/octet-stream`，`"6b31c72b-133"`，LM 02:19:23Z |
| `/server/data/greentune.mv.db` | HEAD | **200** | **200** | **200** | **122880B**，`application/octet-stream`，`"6b31c72e-1e000"`，LM 02:19:26Z |

三轮请求时间戳（UTC）：R1 06:00:00–06:00:16；R2 06:00:20–06:00:34；R3 06:00:38–06:00:51。

---

## 3. 关键响应头与响应体证据

### 3.1 Sealos 503（首页 R1 原始响应头，其余 17 次同构）

```http
HTTP/2 503
content-length: 19
content-type: text/plain
date: Mon, 28 Dec 2026 05:59:59 GMT
server: istio-envoy
```

- 响应体（GET 取得，仅 19 字节，非敏感网关错误文本）：`no healthy upstream`
- `/api/home` R3 响应体同样为 19 字节 `no healthy upstream`；所有 HEAD 的 `content-length` 均为 19。
- 时延特征：TLS 握手约 0.05–0.09s，首字节 0.08–0.13s，属**网关立刻拒绝**，不是 upstream 超时（超时通常表现为 504 且耗时数十秒）。
- DNS：`greentune.sealoshzh.site` → CNAME `nlb-kan6nhlm16c88adgs4.cn-hangzhou.nlb.aliyuncs.com`（阿里云杭州 NLB）→ A 记录 `121.40.213.28 / 223.4.211.186 / 118.31.58.217 / 47.98.36.227 / 120.26.162.94` 等；curl `ssl_verify_result=0`（证书可信）。

### 3.2 GitHub Pages 首页 / 静态资源 / API

首页 R1 关键响应头：

```http
HTTP/2 200
server: GitHub.com
content-type: text/html; charset=utf-8
last-modified: Mon, 28 Dec 2026 02:19:26 GMT
etag: "6b31c72e-177b4"
access-control-allow-origin: *
strict-transport-security: max-age=31556952
cache-control: max-age=600
x-github-edge-region: japaneast
via: 1.1 varnish
x-served-by: cache-nrt-...-NRT
x-cache: HIT
content-length: 96180
```

响应体关键信息（取自 R1 保存体，三轮字节数一致）：

- `<title>绿音音乐 GreenTune — 发现好音乐，听见每一句歌词</title>`
- 版本戳 `v=20261228c` 出现 **64 处**；包含 `NEBULA-A3 2026-12-28: 取消 github.io 强制跳转 Sealos` 注释。
- 未发现 `location.href` / `location.replace` / `http-equiv="refresh"` 跳转逻辑；`sealoshzh` 字样全文仅 1 处，位于解释旧跳转问题的 **HTML 注释**内。即当前 Pages 线上版为纯前端独立运行版本。
- 首页响应体 SHA256 `cfd37a92bdb061a1a97487192b1f86c7e04078a5ad5895982f01835d17551c46`，与工作区 [index.html](file:///workspace/greentune-04zv6dtu/index.html) 的 SHA256 **完全一致**（同为 96180 字节）。该文件对应提交 `e6dceb1`（提交时间 2026-12-28 10:18:59 +0800），Pages `last-modified` 02:19:26Z（北京 10:19:26），与推送后部署时间吻合。
- `/greentune/api/home` 的 404 响应体标题为 `<title>404 · 绿音音乐 GreenTune</title>`（1153B），SHA256 `d2bf594ce3fd58090fc2a3d3318cda615ddaa60d643af3be476a6f4e7715868a`，与仓库 [404.html](file:///workspace/greentune-04zv6dtu/404.html) **完全一致**——是 Pages 静态托管返回自定义 404，不是后端 API。
- ETag 尾段为文件大小的十六进制，可作交叉验证：`177b4`=96180、`19f90`=106384、`56a5a`=354906、`481`=1153、`133`=307、`1e000`=122880，均与 `Content-Length` 相等。

### 3.3 敏感文件公开访问证据（仅 HEAD）

| URL | 轮次 | 状态 | Content-Type | Content-Length | ETag | Last-Modified (UTC) | 其他头 |
|---|---|---|---|---|---|---|---|
| `/greentune/research/gqh.cookie` | R1/R2/R3 | 200/200/200 | application/octet-stream | **307** | `"6b31c72b-133"` | 2026-12-28 02:19:23 | `accept-ranges: bytes`、`access-control-allow-origin: *`、HIT |
| `/greentune/server/data/greentune.mv.db` | R1/R2/R3 | 200/200/200 | application/octet-stream | **122880** | `"6b31c72e-1e000"` | 2026-12-28 02:19:26 | 同上，另有 `x-origin-cache: HIT` |

- 仓库侧事实：两文件均被 git 跟踪（`git ls-files` 确认）；[.gitignore](file:///workspace/greentune-04zv6dtu/.gitignore) 只忽略 `server/data/*.lock.db / *.trace.db / *.log.db`，**未忽略 `*.mv.db`**，也未排除 `research/`。
- 本地工作区文件大小：`research/gqh.cookie` = 307B、`server/data/greentune.mv.db` = 122880B，与线上 `Content-Length` 精确相等。
- 严谨边界：按任务约束未对这两个 URL 做 GET，故未取得远端内容哈希；上述证据可证明「该 URL 公开返回与仓库同名、同大小、同批部署时间的文件」，字节级同一性未通过下载比对。

---

## 4. 503 的范围判定

**受影响范围：仅 Sealos 域名，且为该域名下全路径、全方法、全时段（本次取证窗口内）的入口级不可用。**

- 覆盖首页、带版本号的静态 CSS/JS、后端 API `/api/home`，以及本不属于应用路由的 `/research/...`、`/server/data/...`——六类目标响应完全同构（503 + 19B `no healthy upstream` + `istio-envoy`），说明请求**没有一条到达 Spring Boot 应用**，与具体业务路由无关。
- 不受影响：GitHub Pages 整站（含静态资源与自定义 404）；同一沙箱、同一出口代理下 Pages 请求全部正常，可排除沙箱断网/代理故障。
- 边缘面正常：DNS 解析、TCP/TLS、HTTP/2、envoy 响应均正常，证书可信。

## 5. 503 可能原因（事实与推断分级）

**已证实的事实层**：Sealos 入口 envoy 找不到健康上游端点（`no healthy upstream` 是 Istio/Envoy 在后端集群无 ready endpoint 时的标准响应）；故障点在「Ingress/服务网格 → greentune 工作负载」之间。

**推断层（按可能性排序，需 Sealos 控制台/K8s 事件与日志验证，本次只读取证无集群权限）**：

| # | 可能原因 | 吻合度 | 后续验证点 |
|---|---|---|---|
| 1 | **工作负载被缩容到 0 或 App 已停止**。团队台账记录「今晨缩 0 止损，恢复 c 优先于发布 d，待用户确认」；[Sealos 模板](file:///workspace/greentune-04zv6dtu/.sealos/template/greentune/index.yaml) 中 StatefulSet `replicas: 1`，Service 80→容器 9090 | 最高，且与台账背景一致；但云端探测本身不能直接证明副本数 | 控制台看工作负载副本数、App 运行状态、Endpoints |
| 2 | Pod 存在但未 Ready：镜像拉取失败（`ghcr.io/biu-king/greentune-server:latest` 在国内节点拉取）、启动失败（H2 文件锁/`AUTO_SERVER`、PVC `/app/data` 挂载、1Gi 内存上限与 JVM 参数）、健康检查失败 | 高；同样表现为 Endpoint 为空 → 503 | Pod 状态、Events（ImagePullBackOff/OOMKilled/CrashLoopBackOff）、容器日志；[Dockerfile.java](file:///workspace/greentune-04zv6dtu/Dockerfile.java#L27-L28) 配置的健康检查为 `curl -f http://localhost:9090/api/netease/newsongs?limit=1` |
| 3 | Service/Ingress 选择器、端口（80→9090）、域名绑定或 Sealos 应用配置被改动，导致无匹配 Endpoint | 中；若近期未手工改配置则可能性低 | 对照 `.sealos/template/greentune/index.yaml` 核对 Service/Ingress/域名 |

**倾向排除**：

- Spring Boot 应用内部错误：请求若到达 Java 层，应返回 JSON（`{"code":500,...}`）或白标错误页，而非 envoy 的 19 字节纯文本；[index.html 第 5–9 行注释](file:///workspace/greentune-04zv6dtu/index.html#L5-L9)记录过应用层兜底 500 JSON 的真实形态，与本次不同。
- 上游处理超时/过载：通常为 504 或长耗时，本次全部 ~0.1s 快速拒绝。
- 客户端 DNS/TLS/网络问题：同出口 Pages 全部正常，Sealos 边缘 TLS 校验通过且正常返回响应头。

## 6. 敏感文件暴露面根因与 Sealos 镜像侧事实

- **Pages 暴露根因（已证实）**：[.github/workflows/deploy.yml](file:///workspace/greentune-04zv6dtu/.github/workflows/deploy.yml#L31-L34) 使用 `actions/upload-pages-artifact@v3` 且 `path: .`，即**整个仓库工作目录原样发布**；两个敏感文件被 git 跟踪且未被 `.gitignore` 排除，因此随 02:19Z 的部署公开。响应还带 `access-control-allow-origin: *` 与 `accept-ranges: bytes`（可被任意站点跨域读取/分段下载），边缘缓存 `cache-control: max-age=600`。
- **Sealos 镜像侧（配置事实，非运行验证）**：[Dockerfile.java](file:///workspace/greentune-04zv6dtu/Dockerfile.java#L12-L18) 仅 COPY 预编译 jar、`index.html` 与 `assets/`；[.dockerignore](file:///workspace/greentune-04zv6dtu/.dockerignore#L27-L34) 显式排除 `research/`（`server/data/` 虽未显式忽略，但 Dockerfile 从未 COPY 它）。容器运行时 H2 文件落在 `/app/data`（Sealos 模板为该路径挂 1Gi PVC）。即**镜像/容器静态面不含仓库里的 `gqh.cookie` 与 `greentune.mv.db`**；除非有额外挂载把仓库 `server/data` 挂入 Pod，否则 Sealos 恢复后这两个 URL 预期不会取到文件，但须以恢复后的实测为准。

## 7. 建议动作（仅建议，本轮均未执行）

1. **Sealos 503（待用户拍板恢复）**：先在 Sealos 控制台确认副本数/Pod Events/日志/Endpoints，再按同一探测矩阵回归（首页、静态、`/api/home`、两个敏感路径在 Sealos 域的状态），恢复优先于发布 d。
2. **Pages 敏感文件（台账 P0，待授权处置）**：从仓库与 Pages 移除（`git rm --cached` + 收紧发布目录，例如改为只发布前端目录，或补充 `.gitignore`/Pages 排除）、清理 git 历史中的 cookie 与 `greentune.mv.db`、**轮换 `gqh.cookie` 及相关音源凭据**；H2 库（默认 `sa` 空密码、含用户/评论等业务数据，公网虽未开 H2 Console）按已泄露评估。删除后注意 Fastly/Varnish 缓存（`max-age=600`、观察 `age`/`x-cache`），必要时 purge 并复测 URL 应转为 404。
3. **发布通道**：当前 Pages 上的 v20261228c 为完整纯前端版本且无强制跳转，静态访问可用；`/api/*` 在 Pages 无后端（404 符合预期），动态能力在 Sealos 恢复前依赖前端内置曲库/公共音源兜底，建议由模拟用户走查确认降级体验。

## 附录：方法与可复现性

- 探测脚本 [probe_gt.sh](./probe_gt.sh)：对每轮每个目标记录 UTC 起始时间、curl 指标（`http_code/remote_ip/各阶段耗时/size_download/ssl_verify`）、完整响应头；GET 响应体保存于沙箱 `/tmp/gt_evidence/bodies/`（仅公开首页/静态/404/网关错误文本；敏感路径只用 HEAD，无_body 文件）。
- 原始日志 [raw-probe.log](./raw-probe.log) 为本次 36 次请求的完整记录，未删减。
- 局限：仅单一云沙箱出口，未做跨地域/第三方节点复测；未登录 Sealos/云控制台，503 根因属「网关层证据 + 仓库配置推断」；本次未执行任何写操作，工作区仅新增本证据目录（未跟踪、未提交，当前 git 分支 `trae/agent-1ac40036360e3546`，非 detached HEAD）。
