# 绿音（greentune）上线后只读缺陷巡检报告

- **巡检日期**：2026-12-29
- **巡检人**：测试优化工程师（独立质量门禁）
- **巡检性质**：只读实测，未改代码、未提交、未部署
- **被测入口**：
  - A. GitHub Pages 纯前端：`https://biu-king.github.io/greentune/`（版本戳 20261229a，66 处一致）
  - B. Sealos 全栈：`https://greentune.sealoshzh.site/`（版本戳 20261229a，69 处一致）
- **对照代码**：仓库 master（当前分支 `trae/agent-5a54806bf64bac2b`，HEAD `8f89a84`）
- **巡检方法**：Playwright/Chromium 无头实测 + curl 接口探测 + DOM/性能/可访问性采样

---

## 一、总体结论

| 维度 | Sealos 全栈 (B) | GitHub Pages 纯前端 (A) |
|---|---|---|
| 首页渲染 | ✅ 正常 | ✅ 正常（本地曲库模式） |
| 搜索 | ✅ 49 首单曲 | ✅ 23 首（本地开源曲库，数据量差异属设计） |
| 播放链路 | ✅ stream 206 流式成功 | ⚠️ `/api/*` 404，无法在线播放（纯前端无后端） |
| 切歌/歌词 | ✅ 底部播放器正常 | ⚠️ 依赖后端，降级 |
| 登录/注册弹窗 | ✅ `auth-modal` 正常 | ✅ 弹窗正常（登录后同步需后端） |
| 排行/歌手/歌单 | ✅ 三页渲染正常，无横向滚动 | ✅ |
| 控制台 error | ✅ 无 | ⚠️ 10 条 404（见 P1-02） |
| 网络 ≥400 | ✅ 无 | ⚠️ 6~10 条 |
| 版本戳一致性 | ✅ 69 处全 20261229a | ✅ 66 处全 20261229a，无残留旧戳 |
| 390/768/1440 横向滚动 | ✅ 均无（overflowX:hidden） | ✅ |

**性能基线（Sealos，1440）**：TTFB 272ms / DOMContentLoaded 1.1s / load 1.8s / 86 个资源约 4.1MB。性能良好，无 LCP 阻塞性问题。

**历史台账复核（好消息）**：Pages 敏感文件已全部 404 —— `research/gqh.cookie`、`server/data/greentune.mv.db`、`server/src/main/resources/application.yml` 复测均返回 404。台账 P0「敏感文件暴露」已闭环。

---

## 二、缺陷单（按严重度分级）

### P0（阻断级）

**本次巡检未发现 P0 级阻断缺陷。** 两套入口核心可用，播放链路、登录弹窗、三大导航页均正常。

---

### P1（严重，需本轮修复）

#### ISSUE-P1-01 ｜ Sealos 缺失路由无真 404 状态码，静态缺失也返回 JSON 包在 HTTP 200 内

- **等级**：P1
- **入口**：Sealos 全栈 (B)
- **复现步骤**：
  1. `curl https://greentune.sealoshzh.site/api/nonexistent-xyz`
  2. `curl https://greentune.sealoshzh.site/assets/js/nope-xyz.js`
  3. `curl -H "Authorization: Bearer fake.token" https://greentune.sealoshzh.site/api/user/me`
- **期望**：缺失路径返回 HTTP 404；缺失静态资源返回 404 状态码 + `text/html` 或空；伪造 token 返回 401/403。
- **实际**：三者均返回 **HTTP 200**，响应体统一为 `{"code":404,"message":"资源不存在","data":null}`（`content-type: application/json`）。伪造 token 也返回同一 `code:404` 而非 401。
- **证据**：
  ```
  /api/nonexistent-xyz        -> HTTP 200  {"code":404,"message":"资源不存在"}
  /assets/js/nope-xyz.js      -> HTTP 200  {"code":404,"message":"资源不存在"}  ctype:application/json
  /assets/css/nope.css        -> HTTP 200  {"code":404,"message":"资源不存在"}
  /api/user/me (无token)       -> HTTP 200  {"code":404,...}
  /api/user/me (伪造token)     -> HTTP 200  {"code":404,...}
  ```
- **影响**：① 浏览器/CDN/监控把 404 误判为 200，失效缓存与告警失效；② 前端路由 fallback 对静态缺失也吐 JSON，若资源被 `<link>/<img>` 引用会产生难以察觉的降级；③ 认证层缺失路由与未授权无法区分，安全审计信号丢失。
- **建议修复位置**：
  - `server/src/main/java/com/greentune/config/WebConfig.java` + `GlobalExceptionHandler.java`：对「资源不存在」抛出应映射到 HTTP 404 状态码（`ResponseStatus` 或 ResponseEntity.status(404)），而非统一 200 外壳。
  - 认证失败（伪造/缺失 JWT）应返回 HTTP 401（`AuthInterceptor.java`）。
  - 静态资源缺失应交给静态处理器返回真 404，不要落入全局 JSON 兜底。

#### ISSUE-P1-02 ｜ Pages 纯前端入口点击播放静默失败，控制台刷 10 条 404

- **等级**：P1（仅 Pages 入口；属纯前端站无后端的固有局限，但当前降级体验不达标）
- **入口**：GitHub Pages (A)
- **复现步骤**：
  1. 打开 `https://biu-king.github.io/greentune/`
  2. 搜索「慢火车」，点单曲行播放
  3. 观察控制台与网络面板
- **期望**：纯前端站点对在线 API 404 应有**明确的用户提示**（如「当前为离线演示模式，播放需全栈版」toast），且不在控制台刷红。
- **实际**：点击播放后 `/api/netease/stream/*`（多条）与 `/api/banners` 连续 404，控制台出现 10 条 error，无任何面向用户的降级提示。
- **证据**：
  ```
  404 GET /api/banners (x5)
  404 GET /api/netease/newsongs?limit=40
  404 GET /api/netease/stream/186855
  404 GET /api/netease/stream/447925533
  404 GET /api/netease/stream/5257138
  console error: "Failed to load resource: the server responded with a status of 404" x10
  ```
- **影响**：纯前端访客误以为「播放坏了」；控制台噪声掩盖真实错误；banners 轮播依赖后端接口但本地图（s1/s2.jpg）已兜底，说明降级机制部分存在，播放侧未补齐。
- **建议修复位置**：
  - `assets/js/api.js` / `online.js`：对 `/api/*` 请求 404 做统一捕获，若检测到当前 origin 为 Pages（无后端）则切换为「离线模式」标志并给出一次性 toast。
  - 播放失败分支（`player.js`）：捕获 stream 404 后提示「演示模式·请到全栈版体验播放」，而非静默。

---

### P2（一般体验/规范问题）

#### ISSUE-P2-01 ｜ 移动端 390 视口下 banner 主标题与副文案/按钮叠影

- **等级**：P2
- **复现步骤**：390×844 视口打开首页，看顶部「场景电台」轮播卡。
- **期望**：标题「场景电台 / 随心切换此刻」与副文案「通勤·学习·运动·雨夜…」及「立即播放」按钮分层排布、互不遮挡。
- **实际**：小屏下主副标题与按钮出现重叠叠影（见 `vp-mobile-390.png`）。
- **证据**：[vp-mobile-390.png](file:///workspace/greentune-0fjdf4hx/qa-report/screenshots/vp-mobile-390.png)
- **建议修复位置**：`assets/css/stage.css` / `ins-2026.css` 的 `.banner__*` 响应式断点（<480px），压缩副文案行高与按钮 margin。

#### ISSUE-P2-02 ｜ 可访问性：69 张图 68 张缺 alt，25 个按钮无文本/aria-label

- **等级**：P2
- **复现步骤**：1440 视口加载首页后采样 DOM。
- **期望**：内容图有描述性 alt；图标按钮有 `aria-label`。
- **实际**：`imgs_no_alt=68/69`，`buttons_no_label=25`。
- **证据**：
  ```
  a11y: { imgs_no_alt: 68, total_imgs: 69, buttons_no_label: 25 }
  ```
- **影响**：屏幕阅读器无法朗读封面/播放按钮；不利于无障碍合规与 SEO。
- **建议修复位置**：`index.html` 各 `<img>` 补 alt；播放/切歌/关闭等 icon-btn 补 `aria-label`（`assets/js` 动态渲染处同步补）。

#### ISSUE-P2-03 ｜ 沉浸模式切换未观察到 body class 变化（待确认是否真生效）

- **等级**：P2（存疑项，需人工复核）
- **复现步骤**：首页点 `button.mode-btn`，采样 `document.body.className`。
- **期望**：切换沉浸/舞台模式后 body 或根容器出现对应 class（如 `immersive`/`stage-on`）。
- **实际**：点击前后 body class 均为 `player-empty theme-ins-korean`，未观察到变化（`mode_toggled` 前后一致）。可能切换作用于非 body 元素，或该按钮为纯视觉 toggle 无持久状态。
- **证据**：`immersive: {before:"player-empty theme-ins-korean", after:"player-empty theme-ins-korean"}`
- **建议修复位置**：`assets/js/interactions.js` / `app.js` 中 mode-btn 处理逻辑——确认切换目标元素；若为舞台/歌词全屏，应给可观察容器加状态 class 便于自动化回归。

---

## 三、已验证正常（无需处理）

- ✅ 版本戳：两套入口全部资源均为 `?v=20261229a`，无残留旧戳（Pages 66 处 / Sealos 69 处）。
- ✅ 播放链路（Sealos）：单曲行点击后 `/api/netease/stream/*` 返回 206 流式、`/api/kugou/stream/*` 206、歌词 `/api/kugou/lyric` 200，底部播放器进度 00:02/04:19 正常。
- ✅ 切歌/歌词/倍速/音效：底部播放器控件齐全。
- ✅ 登录/注册弹窗：`auth-modal` 正常弹出，登录/注册 tab 可切换。
- ✅ 排行/歌手/歌单三页：卡片正常渲染（116/156/168 元素）。
- ✅ 视口：390/768/1440 均无横向滚动（overflowX:hidden）。
- ✅ 历史 P0 敏感文件：Pages 三处敏感路径已全部 404。
- ✅ 性能：TTFB 272ms / load 1.8s，健康。

---

## 四、放行建议

- **Sealos 全栈入口**：核心功能可用，但 **ISSUE-P1-01（404 状态码失真 + 伪造 token 无 401）涉及安全审计信号**，建议本轮修复后再放行。
- **Pages 纯前端入口**：作为离线演示版可保留，但 **ISSUE-P1-02（播放静默失败无提示）** 影响访客感知，建议补降级 toast 后再作为对外门面。
- **P2 项**：可随下一迭代一并处理，不阻断本次上线。

> 本报告仅为只读巡检结论，未对仓库做任何修改。修复定位供代码工程师参考，是否 push / 部署须另行取得明确授权。
