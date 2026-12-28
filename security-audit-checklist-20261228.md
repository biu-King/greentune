# 绿音 greentune 安全清退与 d 收口 — 内容设计交付清单

> 角色：内容设计师（只读审计，不改代码）。基于 greentune 仓库工作区（commit `ed50be2`，分支基于 origin/master `e6dceb1`）的实际文件状态归纳。
> 审计日期：2026-12-28。所有「文件位置」均为仓库内真实路径，未验证项已显式标注「待确认」。
> 本清单不代操任何密钥轮换、不改代码、不 push、不部署。

---

## 一、问题归类总表：29 条 →「d 阻断」与「上线后」

分类口径：
- **d 阻断（B 阻断）**：未处理完不得发布 v20261228d / 不得恢复 Sealos 全栈 / 不得重新开启 Pages 制品。
- **上线后**：不阻断 d 发布，但必须在公网可访问前或上线首周内闭环；多为历史 git 树残留与运行时密钥治理。

### 表 A — d 阻断（发布 v20261228d 前必须闭环）

| # | 问题 | 文件位置 | 处理方式 | 责任 |
|---|------|----------|----------|------|
| A1 | index.html 64 处版本戳仍为 `c` | `index.html`（全文 64 处 `v20261228c` 字面量） | bump 到 `d`；内容设计师给戳值，代码工程师替换 | 内容/代码 |
| A2 | lyrics.json 残留 `20261222j` 旧戳 | `assets/data/lyrics.json` | 版本戳 bump 到 `d`（CEO 已拍板纳入） | 代码 |
| A3 | modal 存在 2 处裸通配选择器 | `assets/css/` 内 modal 相关选择器（待代码工程师定位具体文件行号） | 收紧为容器白名单；删除 `.vip-modal` 死选择器 | 代码 |
| A4 | `cpolar_extracted2/cpolar_amd64.msi` 仍被 git 跟踪（~大体积二进制，非白名单发布项） | `cpolar_extracted2/cpolar_amd64.msi` | `git rm --cached cpolar_extracted2/`，并把 `cpolar_extracted2/` 补进 `.gitignore`（当前只忽略了 `cpolar_bin/`） | 代码 |
| A5 | `run-cpolar.bat` 仍被跟踪，含本机绝对路径与日志路径 | `run-cpolar.bat` | 移出仓库或 `git rm --cached`；属本地运维脚本，不应进制品 | 代码 |
| A6 | _site 白名单守卫未覆盖 `cpolar_extracted2` 目录名（仅 prune 了 `cpolar_bin`，但守卫脚本实际已含 `cpolar_extracted2`——待复核脚本是否与本仓一致） | `.github/workflows/deploy.yml`（Assemble _site whitelist 步骤的 prune 列表） | 复核 prune 列表含 `cpolar_extracted2`；若本地分支脚本与 commit 不一致，以本仓为准 | 代码 |
| A7 | `.gitignore` 缺 `cpolar_extracted2/` | `.gitignore`（末尾 2026-12-28 段） | 增补 `cpolar_extracted2/` | 代码 |
| A8 | 线上 503 / no healthy upstream（18/18 探测失败） | 运行时（Sealos 服务缩 0），非仓库文件 | 先恢复 c 版本优先于发布 d；待用户确认是否恢复全栈 | 代码/用户 |
| A9 | admin 默认口令 `admin/admin123` 仍在种子 | `server/src/main/resources/db/data.sql` 第 2、14-15 行 | 轮换（见操作单第二部分）；公网上线前必须改 | 代码/运维 |
| A10 | dev JWT 默认密钥硬编码在配置 | `server/src/main/resources/application.yml` 第 54 行 `${GT_JWT_SECRET:greentune-dev-secret-...}` | 轮换为环境变量注入强密钥（见操作单）；代码侧保留 dev 兜底但公网必须覆盖 | 运维 |
| A11 | cpolar authtoken 已暴露在历史日志 | 历史 cpo 轮转日志（已解除跟踪，本地目录已不在） | 轮换（见操作单）；历史日志强推清理需单独授权 | 运维 |

### 表 B — 上线后（不阻断 d 发布，但上线前/首周闭环）

| # | 问题 | 文件位置 | 处理方式 | 责任 |
|---|------|----------|----------|------|
| B1 | research/ 23 个文件已 `git rm --cached`，但历史 raw 直链仍 200 | 历史 git 树（research/） | 轮换 cookie 后，历史清理用 `git filter-repo` 强推——需用户单独授权，不在 d 范围 | 代码/用户 |
| B2 | .screenshots/ 354 张截图已解除跟踪，历史 raw 仍 200 | 历史 git 树 | 同 B1；强推后删除旧 Pages 制品 | 代码 |
| B3 | `server/data/greentune.mv.db`（BCrypt 哈希库）已解除跟踪，历史 raw 仍 200 | 历史 git 树 | 随 B1 强推；轮换 admin 密码后旧哈希即失效 | 代码 |
| B4 | `application.yml` 仍被 git 跟踪（含 dev JWT 兜底） | `server/src/main/resources/application.yml` | 保留 git 跟踪可接受（白名单不发布、镜像内运行时覆盖）；但建议把 dev 兜底改为占位并启动告警已存在（JwtUtil 第 26-29 行已告警） | 代码 |
| B5 | `cpolar_extracted2/cpolar_amd64.msi` 历史 raw 直链 | 历史 git 树 | 随 B1 强推；当前制品已不发布 | 代码 |
| B6 | cpo-*.log 轮转日志 4 个已解除跟踪 | 历史 git 树 | 随 B1 强推；authtoken 已轮换后失效 | 代码 |
| B7 | 根目录 mp4 2 个、`greentune.exe~` 1 个已解除跟踪 | 历史 git 树 | 随 B1 强推；不阻断 | 代码 |
| B8 | Pages 历史旧制品未删除（含 389 个已清退文件的旧版本） | GitHub Pages 制品仓库 | deploy.yml 重新发布 _site 白名单后，旧制品自动被新制品覆盖；若仍有旧 raw 直链 200，需手动删 Pages 缓存 | 代码 |
| B9 | `tools/deploy.py` 对二进制（jpg）处理逻辑需复核 | `tools/deploy.py` | 发布前确认不会把截图/二进制误打包；不阻断 d | 代码 |
| B10 | 发布通道待拍板：Pages 静态 vs Sealos 全栈 | 运行时决策 | 待用户拍板；d 可先以 Pages 静态兜底发布 | 用户 |
| B11 | `docker-compose.yml` / `start-all*.bat` 本地运维脚本含路径 | `docker-compose.yml`、`start-all*.bat`、`start-backend.bat` | 不上线、不进镜像（.dockerignore 已排 `Dockerfile*`、`*.md`、`nginx.conf`）；复核不进 _site | 代码 |
| B12 | `_diag_flicker.html`、`_fe_server.js`、`_http_server.js` 诊断脚本在根目录 | 根目录 `_diag_flicker.html`、`_fe_server.js`、`_http_server.js` | _site 白名单只复制 index/404/robots/sitemap/assets，不复制这些；确认不进镜像（.dockerignore `*.html` 已排，仅 `!index.html`） | 代码 |
| B13 | `robots.txt` / `sitemap.xml` 引用路径需与 d 版本一致 | `robots.txt`、`sitemap.xml` | 内容设计师复核引用的 URL 与版本戳一致；不阻断 | 内容 |
| B14 | `404.html` 版本与跳转逻辑 | `404.html` | 复核是否也含 c 戳；与 index.html 跳转逻辑一致 | 内容/代码 |
| B15 | nginx.conf 反代是否把 server/ 目录暴露 | `nginx.conf` | 复核反代 root 指向 _site/assets，非仓库全目录 | 代码 |
| B16 | Sealos 模板 `index.yaml` 是否引用旧制品 | `.sealos/template/greentune/index.yaml`、`.sealos/template/index.yaml` | 复核镜像 tag 指向 ghcr.io/biu-king/greentune-server:latest；不阻断 | 代码 |
| B17 | H2 控制台默认关闭但环境变量可开 | `application.yml` 第 80-84 行 | 公网部署确保 `GT_H2_CONSOLE_ENABLED` 不设为 true；运维核查 | 运维 |
| B18 | CORS 默认含 `http://localhost:*`、`10.*`、`192.168.*` 通配 | `application.yml` 第 51 行 | 公网用 `GT_CORS_ALLOWED_ORIGINS` 收敛为域名白名单 | 运维 |

---

## 二、密钥轮换操作单（只写步骤与验证方法，不代操、不索取明文）

> 执行角色：运维 / 代码工程师。内容设计师不代操。下列每一项均给「步骤」与「验证方法」。

### 2.1 admin 后台口令轮换

**背景**：种子 `data.sql` 第 14-15 行 `t_admin` 表 id=1 用户名为 `admin`，BCrypt 哈希对应明文 `admin123`（见第 2 行注释）。该哈希已在历史 git 树的 `server/data/greentune.mv.db` 中暴露。

**步骤**：
1. 登录正在运行的后端管理接口（或直连当前运行库）。
2. 生成新口令的 BCrypt 哈希（强度 `$2a$10$`，10 轮）——在本地或运维机执行，不写入仓库。
3. 通过 `AdminController` / `AdminService` 的更新接口，或直接对运行库执行 `UPDATE t_admin SET password_hash='<新BCrypt>' WHERE id=1 AND username='admin'`。
4. **不要**修改 `data.sql` 种子里的演示哈希用于公网；公网镜像启动后应立即通过接口改密，或在部署脚本里注入。
5. 若公网复用 H2 文件库，先备份 `data/greentune.mv.db` 再改。

**验证方法**：
- 用旧口令 `admin/admin123` 调登录接口，应返回 401/失败。
- 用新口令调登录接口，应返回 200 并拿到 role=super 的 JWT。
- 数据库直查：`SELECT username, LEFT(password_hash,7) FROM t_admin WHERE id=1;`，前缀应为 `$2a$10$` 且哈希值与 `data.sql` 第 15 行的旧值不同。

### 2.2 GT_JWT_SECRET 轮换

**背景**：`application.yml` 第 54 行兜底 `greentune-dev-secret-please-change-in-prod-0123456789abcdef`（48 字节，dev 标记）。`JwtUtil` 第 26-29 行检测到 dev 兜底或 <48 字节会打告警。该兜底值已在仓库中，等同半暴露。

**步骤**：
1. 在运维机生成 ≥48 字节强随机串（例如 `openssl rand -base64 64`）。
2. 把该值配置为运行环境变量 `GT_JWT_SECRET`（Sealos / docker-compose / 容器 ENV）。
3. **不要**把新密钥写回 `application.yml`、不要 commit 到仓库、不要写进任何 `.bat` / `.ps1` / compose 文件。
4. 重启后端服务使新密钥生效。
5. 若有存量已签发 JWT，轮换后全部失效（需用户重新登录）——属预期行为。

**验证方法**：
- 启动日志中**不应**出现 `[安全告警] JWT 正在使用开发默认/弱密钥` 这行（`JwtUtil` 第 27 行）。
- 用新密钥环境变量下签发的 token 调受保护接口，应 200；用旧密钥/dev 兜底签发的 token，应 401。
- 直查容器环境：`echo $GT_JWT_SECRET | wc -c`，长度应 ≥49（含换行），且不等于 dev 兜底值。

### 2.3 cpolar authtoken 轮换

**背景**：历史 cpo 轮转日志（已解除跟踪的 `cpo-*.log.*` 与 `cpo-full.log`）曾包含 cpolar authtoken。`run-cpolar.bat` 第 3 行调用 `cpolar.exe`，authtoken 通常存于 cpolar 配置目录（非仓库）。

**步骤**：
1. 登录 cpolar 控制台（dashboard.cpolar.com），进入认证令牌页面。
2. 重置 / 重新生成 authtoken（旧 token 立即失效）。
3. 更新本机 cpolar 配置文件（`cpolar.yml` / 用户目录）中的 authtoken——**不进仓库**。
4. 重启 cpolar 隧道进程，确认隧道重新上线。
5. 由于历史日志中的旧 token 已失效，无需再清理历史日志内容（但历史 git 树仍建议后续强推，见 B1）。

**验证方法**：
- cpolar 本地 `cpolar.exe start` / dashboard 隧道列表显示隧道为 active。
- 用旧 token 调 cpolar API 应返回 401/unauthorized。
- 确认 `run-cpolar.bat` 与 `cpo-*.log*` 不在仓库跟踪中（`git ls-files | grep -i cpolar` 应只剩 `cpolar_extracted2/cpolar_amd64.msi`，且该项待 A4 解除跟踪）。

---

## 三、复核：research/、.screenshots/、cpolar 内容不进入 _site 与镜像

### 3.1 不进入 Pages 制品（_site）

复核 `.github/workflows/deploy.yml` 的 `Assemble _site whitelist` 步骤：

- **白名单复制循环**（第 ~30-40 行）：只复制 `index.html 404.html robots.txt sitemap.xml assets`。research/、.screenshots/、server/、cpolar* **不在复制列表**。✅
- **防御性清扫**（find -delete）：删除 `*.cookie *.db *.mv.db *.log *.log.* *.mp4 *.msi *.exe *.exe~`。✅ 覆盖 `.mv.db`（H2 库）、`.cookie`（gqh.cookie）、`.msi`（cpolar 安装包）。
- **目录 prune**（find -depth -prune -exec rm -rf）：覆盖 `research server .trae .screenshots tools cpolar_bin cpolar_extracted2`。✅ 覆盖 research/、.screenshots/、cpolar_extracted2。
- **Verify 步骤**（`Verify no sensitive path in _site`）：find 命中即 `exit 1` 终止发布。✅ 门禁存在。

**结论**：当前 deploy.yml 已保证 research/、.screenshots/、cpolar* 不进入 _site 制品。唯一遗留是 `cpolar_extracted2/` 本身仍在 git 树（A4），但即使 checkout 出来，也不会被白名单复制，且 prune 列表已含该目录名。

### 3.2 不进入 Docker 镜像

复核 `.dockerignore` 与 `Dockerfile.java` / `Dockerfile`：

- **.dockerignore** 排除：`research/`、`*.log`、`*.mp4`、`*.html`（仅 `!index.html` 豁免）、`.git`、`.github`、`node_modules`、`.sealos/state.json`、`.sealos/build/`、`Dockerfile*`、`docker-compose*.yml`、`*.md`、`nginx.conf`、`start.ps1`、`greentune-go/public/`、`greentune-go/run.log`、`greentune-go/service*.log`。✅
- **Dockerfile.java** COPY 清单：`server/target/greentune-server-1.0.0.jar`、`index.html`、`assets`。✅ 不含 research/、.screenshots/、cpolar。
- **Dockerfile**（多阶段）COPY：`server/pom.xml`、`server/src`、构建产物 jar、`index.html`、`assets`。✅
- **build-server-image.yml** context = `.`，但 .dockerignore 在 build 时生效，排除 research/log/mp4/html。✅

**结论**：research/、.screenshots/、cpolar* 不进入 Java 镜像。

### 3.3 复核发现的残留缺口（需代码工程师处理）

| 缺口 | 位置 | 说明 |
|------|------|------|
| `.dockerignore` 未显式排除 `.screenshots/` | `.dockerignore` | 靠 `*.html` 兜底排了截图中的 html，但截图是 jpg，不在 `*.html` 排除内；不过 .screenshots/ 目录不在白名单 COPY 清单，且 .dockerignore 未排 `.screenshots/` 目录名本身——若 build context 含 .screenshots/，理论上会进镜像层（虽未被 COPY）。建议补 `.screenshots/` 到 .dockerignore |
| `.dockerignore` 未排除 `cpolar_extracted2/` | `.dockerignore` | 同上，建议补 `cpolar_extracted2/` 与 `cpolar_bin/` |
| `.gitignore` 未含 `cpolar_extracted2/` | `.gitignore` | A7 已列 |

> 注：以上「镜像层」指 build context 会被 docker daemon 读取并可能进入构建缓存层，但最终镜像文件系统（layers）只有 COPY 指令引入的内容。不 COPY 即不会出现在运行容器里。补 .dockerignore 是缩小 context、避免误 COPY 的纵深防御。

---

## 四、交付路径汇总

- 本清单文件：`/workspace/greentune-qnfdnyt9/security-audit-checklist-20261228.md`
- 关键参考文件（只读）：
  - [.github/workflows/deploy.yml](file:///workspace/greentune-qnfdnyt9/.github/workflows/deploy.yml)
  - [.gitignore](file:///workspace/greentune-qnfdnyt9/.gitignore)
  - [.dockerignore](file:///workspace/greentune-qnfdnyt9/.dockerignore)
  - [application.yml](file:///workspace/greentune-qnfdnyt9/server/src/main/resources/application.yml)
  - [data.sql](file:///workspace/greentune-qnfdnyt9/server/src/main/resources/db/data.sql)
  - [JwtUtil.java](file:///workspace/greentune-qnfdnyt9/server/src/main/java/com/greentune/common/JwtUtil.java)
  - [Dockerfile.java](file:///workspace/greentune-qnfdnyt9/Dockerfile.java)
  - [Dockerfile](file:///workspace/greentune-qnfdnyt9/Dockerfile)
  - [run-cpolar.bat](file:///workspace/greentune-qnfdnyt9/run-cpolar.bat)
