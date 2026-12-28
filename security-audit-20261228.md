# greentune 全历史敏感信息暴露面盘点报告

> 角色：测试优化工程师（独立质量门禁）
> 日期：2026-12-28
> 性质：**只读盘点** —— 未执行清理、未改业务代码、未 push、未强推。
> 仓库：`github.com/biu-King/greentune.git`（本地工作区 `/workspace/greentune-dlowlggu`）

---

## 0. 结论先行（放行/阻断判断）

**结论：阻断放行。** 当前状态虽已在工作区与 Pages 制品层完成清退（`_site` 白名单 + `.gitignore`），但**全历史中敏感 blob 仍可通过 GitHub raw 旧 SHA 链接直接下载**，凭据仍处于实质暴露状态。在凭据轮换 + 历史重写（filter-repo/BFG）获得用户明确授权并复测 404 之前，不得发布、不得强推、不得宣称"已清退"。

---

## 1. 仓库锚定事实

| 项 | 值 |
|---|---|
| 远端 | 仅 `origin` → `https://github.com/biu-King/greentune.git` |
| 远端分支 | **仅 `origin/master`**（`origin/HEAD` → `origin/master`） |
| 本地分支 | `master`、`trae/agent-be3538f3f716d9d2` |
| 标签 | **无任何 tag** |
| 全历史提交数 | **192**（本地原为浅克隆 1 提交，已 `git fetch --unshallow` 拉取完整历史，只读） |
| 当前 HEAD | `ed50be2` security(pages): _site 白名单发布并清退敏感跟踪文件 (20261228) |
| 所有 ref 是否同点 | 是 —— `master` / `trae/agent-...` / `origin/master` / `origin/HEAD` **全部指向 `ed50be2`** |

> 含义：不存在"其他远端分支还残留"的问题——全仓库仅一条 master 线。但**历史本身**（192 个提交中的旧 blob）仍完整保留。

---

## 2. 敏感文件暴露面清单（逐项核验）

### 2.1 汇总表

| 敏感路径 | 最早引入提交 | 删除提交 | 涉及提交数 | 当前 HEAD 是否仍含 | raw 旧 SHA 实测 |
|---|---|---|---|---|---|
| `research/gqh.cookie` | `4b966e9` (2026-12-19) | `ed50be2` | 2 | 已移除 | **HTTP 200，307B 完整可下** |
| `server/data/greentune.mv.db` | `4b966e9` | `ed50be2` | 2 | 已移除 | **HTTP 200，122,880B 完整可下** |
| `server/data/*.mv.db.lock` | —— 历史中不存在 | —— | 0 | —— | —— |
| `cpolar_bin/cpolar_amd64.msi` | `4b966e9` | `ed50be2` | 2 | 已移除 | 历史 blob 仍在（同批） |
| `cpolar_extracted2/cpolar_amd64.msi` | `4b966e9` | **未删除** | 1 | **⚠️ 仍在 HEAD（8,380,416B）** | —— |
| `cpolar_bin/cpolar/assets/webui.url` | `4b966e9` | `ed50be2` | 2 | 已移除 | 历史 blob 仍在 |
| `*.mp4` | —— 历史中不存在 | —— | 0 | —— | —— |
| `*.log` | —— 历史中不存在（顶部 `.gitignore` 已含 `*.log`/`cpo-*.log*`） | —— | 0 | —— | —— |
| `.screenshots/`（QA 截图） | `4b966e9` | `ed50be2` | 1（一次性引入 354 张） | 已移除 | **样图 HTTP 200，102,015B 完整可下** |
| `server/src/main/resources/application.yml` | `e4dfb6e` (2026-12-17) | **未删除** | 4 | **⚠️ 仍在 HEAD** | **HTTP 200，3,605B 完整可下** |

### 2.2 敏感内容性质（已读历史 blob 核实，非推断）

- **`research/gqh.cookie`**：Netscape cookie 文件，含 `www.gequhai.com` 的 `PHPSESSID=orfd1tf1oage6uegukndhela0g` 与 `server_session_3f935ee9=e63e7e9c...`。**会话凭据，已过期但仍属暴露面。**
- **`server/data/greentune.mv.db`**：H2 运行数据库（120KB）。台账载明含 **BCrypt 哈希 + 默认 `admin/admin123`**。
- **`application.yml`**：含 dev 默认 JWT 密钥 `${GT_JWT_SECRET:greentune-dev-secret-please-change-in-prod-0123456789abcdef}`（从 `e4dfb6e` 引入起即存在，4 个提交演进）。**生产若未注入 `GT_JWT_SECRET`，此默认密钥即等于真实签名密钥。**
- **`cpolar_extracted2/cpolar_amd64.msi`**：8.38MB 安装包，**当前 HEAD 仍跟踪**（`ed50be2` 清退时漏删此路径）。

### 2.3 历史敏感 blob 体积估算

`4b966e9` 一次性引入的敏感 blob 合计约 **53.9 MB**（含 354 张截图 + cpolar msi + mv.db + cookie）。

---

## 3. 当前暴露状态实测（2026-12-28 当场 curl）

| 入口 | URL | 结果 |
|---|---|---|
| Pages 线上 cookie | `biu-king.github.io/greentune/research/gqh.cookie` | **404**（清退生效 ✅） |
| Pages 线上 mv.db | `.../server/data/greentune.mv.db` | **404**（清退生效 ✅） |
| Pages 线上 cpolar msi | `.../cpolar_extracted2/cpolar_amd64.msi` | **404**（Pages 白名单未发布该路径 ✅） |
| Pages 线上截图 | `.../.screenshots/A1_...jpg` | **404**（清退生效 ✅） |
| **raw 旧 SHA cookie** | `raw.githubusercontent.com/.../4b966e9/research/gqh.cookie` | **200，307B** ❌ |
| **raw 旧 SHA mv.db** | `.../4b966e9/server/data/greentune.mv.db` | **200，122,880B** ❌ |
| **raw 旧 SHA 截图** | `.../4b966e9/.screenshots/A1_...jpg` | **200，102,015B** ❌ |
| **raw 当前 master application.yml** | `raw.githubusercontent.com/.../master/server/src/main/resources/application.yml` | **200，3,605B** ❌ |

> 关键判断：**Pages 制品层已清退 ≠ 已安全。** GitHub 的 raw / git 协议按提交 SHA 永久保留历史 blob，只要知道 `4b966e9` 这个旧 SHA，任何人都能下载完整敏感文件。Pages 404 仅切断"从站点入口"的下载，未切断"从 git 历史"的下载。

---

## 4. 处置方案

### 4.1 凭据轮换兜底（**不重写历史也必须先做，本轮即可授权执行**）

无论是否重写历史，以下轮换都应先行——因为旧 blob 已在远端公开，无法确保未被下载：

1. **轮换 admin 密码**：H2/MySQL 中 `admin` 账户重置（默认 `admin/admin123` 已随 mv.db 公开）。
2. **轮换 `GT_JWT_SECRET`**：生成 ≥48 字节强随机值，通过环境变量注入生产，**不再回退 dev 默认密钥**；并确认生产实际生效值 ≠ 仓库默认值。
3. **轮换 cpolar authtoken**：在 cpolar 控制台重置。
4. **作废旧 PHPSESSID**：gequhai 侧登出/使 `server_session_*` 失效（虽已过期，仍建议主动作废）。

> 轮换后，即便旧 blob 被下载，其中凭据已失效，暴露面降为"历史快照"而非"可用凭据"。

### 4.2 历史重写预案（filter-repo / BFG）—— **需用户单独明确授权**

目标：从 192 个提交历史中彻底移除敏感 blob，使 `4b966e9` 等旧 SHA 的 raw 链接永久 404。

**A. 需重写的路径清单（paths-to-remove）：**
```
research/gqh.cookie
server/data/greentune.mv.db
cpolar_bin/
cpolar_extracted2/        # 当前 HEAD 仍含，重写时一并清除
.screenshots/
# 注：application.yml 不删除文件本身（仍需保留），仅移除其中的默认密钥行
```
**对 `application.yml` 的特殊处理**：用 `--replace-text` 把 `greentune-dev-secret-please-change-in-prod-0123456789abcdef` 替换为占位符，而非删文件。

**B. 推荐工具与命令（授权后由代码工程师执行，测试复测）：**
```bash
# 1. 备份
git clone --mirror origin greentune.git.bak

# 2a. 选项一：git filter-repo（推荐，更精准）
git filter-repo --invert-paths \
  --path research/gqh.cookie \
  --path server/data/greentune.mv.db \
  --path cpolar_bin \
  --path cpolar_extracted2 \
  --path .screenshots \
  --replace-text <(echo 'greentune-dev-secret-please-change-in-prod-0123456789abcdef==>REDACTED')

# 2b. 选项二：BFG（更简单，但对 application.yml 需配合 --replace-text）
bfg --delete-folders '{cpolar_bin,cpolar_extracted2,.screenshots}' \
    --delete-files '{gqh.cookie,greentune.mv.db}'
```

**C. 强推影响评估（必须告知用户）：**

| 影响面 | 说明 |
|---|---|
| **SHA 全部变更** | 192 个提交的 SHA 全部重算，`ed50be2`/`4b966e9` 等旧 SHA 在主线上失效。 |
| **克隆断裂** | 所有现有克隆（含本地 `D:\...` 工作区、其他团队成员）必须**重新克隆**或 `git reset --hard` 到新 master；`git pull` 会冲突。 |
| **PR / 分支断裂** | 当前无开放 PR、无其他分支，影响小；但任何基于旧 SHA 的本地分支、patch、release 引用全部失效。 |
| **标签断裂** | 无 tag，无影响。 |
| **raw 链接残留** | 强推后 GitHub 会对"悬空"旧 blob 保留一段时间（缓存/不可达对象），**raw 旧 SHA 可能仍可访问数小时至数天**，需复测直至 404；并联系 GitHub Support 清理不可达对象缓存。 |
| **Fork 残留** | 若存在 fork，fork 不会被自动重写，旧 blob 在 fork 中永久存在（本仓库目前未见 fork 公开证据）。 |
| **Pages 制品** | 强推不影响已发布 Pages；但建议强推后重新触发一次 Pages 发布，确保 `_site` 白名单与新历史一致。 |

---

## 5. 复测验收清单（授权执行后由测试门禁逐项打勾）

- [ ] 强推后 `git rev-list --all --count` 历史重写完成
- [ ] 旧 SHA raw 链接（cookie / mv.db / 截图 / application.yml 默认密钥行）**全部 404**
- [ ] 新 `application.yml` 历史版本中已无 dev 默认密钥明文
- [ ] `admin` 密码已轮换，默认 `admin/admin123` 登录失败
- [ ] 生产 `GT_JWT_SECRET` ≠ 仓库默认值
- [ ] cpolar authtoken 已重置
- [ ] Pages 入口对敏感路径 404（回归确认）
- [ ] 本地工作区与远端新 master 同步

---

## 6. 状态与边界声明

- 本次仅做**只读盘点**：`git fetch --unshallow` 仅下载历史，**未改工作区文件、未改 `.gitignore`、未 commit、未 push、未强推**。
- `cpolar_extracted2/cpolar_amd64.msi` 与 `application.yml` **当前 HEAD 仍跟踪**，属"工作区层未清退干净"的已知缺口，建议代码工程师在重写前先补一个清退 commit（但不解决历史暴露问题）。
- 历史重写 + 强推 + 凭据轮换，**均需用户当轮明确授权**，本报告不擅自执行。

---

*报告路径：`/workspace/greentune-dlowlggu/security-audit-20261228.md`*
