# GreenTune 美术 h 批视觉回归审计报告（v20261229h）

- **审计对象**：commit `f35c752`（fix(web): h 批视觉打磨——DIY 面板下移/复选框主题化/弹窗透明度/移动 banner 240/PREMIUM 对比度/沉浸控件/粒子色板，CSS 戳 `?v=20261229h`），检出目录本仓库工作树。
- **审计人**：测试工程师（QA）
- **日期**：2026-12-30
- **基线**：改前截图 38 张（`.screenshots/visual-20261229/before-*.png`，桌面 1440×900@1 / 移动 390×844@2）；QA 门禁报告 `outbox/qa/QA_REPORT_v20261229f.md`（缺陷单 P0-D2 / P2-D6 / P3-D5 / P3-D7 与 §5 三项终验）。

## 1. 范围与方法

1. **改后截图** 45 张：`.screenshots/visual-20261229/after/after-{dark,light}-{desktop,mobile}-01..15.png` + `after-extra-430-dark-home.png`，全部经 Read 逐张亲验。
2. **运行时探针**（Playwright，本地静态服 `node _http_server.js` :8765）：
   - `outbox/qa/run_H_AUDIT.js` → `H_AUDIT_results.json`：banner 高度、PREMIUM 标签 computed、复选框/下拉/色板 computed、弹窗背景 computed、DIY 面板几何与 elementFromPoint、关闭路径断言、控制台噪声采集；
   - `outbox/qa/run_H_ESC.js` → `H_ESC_results.json`：blur 净化后的 Esc 复测、matchMedia 390/480 断点证实、plq hash 路由、搜索回退三路径、immersive/drawer 遮挡复检；
   - `outbox/qa/run_H_MICRO.js` → `H_MICRO_results.json`：drawer/plq 关闭钮命中微探针；
   - `outbox/qa/run_H_CROP.js`：`after-*-14-toggle-crop.png` / `after-*-15-prefselect-crop.png` 局部放大；
   - `outbox/qa/run_H_RESHOOT.js`：重拍被首轮 `scrollIntoView` 时序污染的 `after-*-desktop-09/11`（干净版已亲验）。
3. **环境注记**：改后桌面视口 1280×900@1（改前 1440×900，两宽度均落同一桌面布局分支，判定不受影响）；移动 390×844@2 与改前一致；Java/Go 后端未启动，控制台 `ERR_CONNECTION_REFUSED`/404 与「在线曲库暂不可用」横幅属环境噪声，不计视觉缺陷。

## 2. h 批 7 项逐条判定（改前图 → 改后图 → 判定）

### 2.1 DIY 面板下移 —— 判定：改善 ✅
- 改前：`before-{dark,light}-desktop-08-diy.png` 面板头部被顶栏盖住，探针 `topAt=loginBtn`（P0-D2 主因）。
- 改后：`after-*-08-diy.png`；实测 panel top = 60 = topbarBottom（桌面）/ 56（移动），`#diyClose` elementFromPoint 命中自身，四组合（dark/light × desktop/mobile）E1.diy 全 PASS；鼠标点 `#diyClose` 关闭全 PASS。
- 遗留：仍无遮罩元素（scrim=null）、Esc 关不掉（见 §3）。

### 2.2 复选框主题化 —— 判定：改善（附暗色小缺陷 V-H3）✅⚠
- 改前：`before-dark-desktop-06-me.png` 原生方框。
- 改后：`after-*-06-me.png`、`after-*-14-toggle-crop.png`；实测 `appearance:none` 40×23 胶囊 + 白色圆钮，浅色 checked 为蓝色渐变 `linear-gradient(135deg,#3b82f6,#2563eb)`，观感统一。
- 缺陷 V-H3（P3）：深色主题 checked 轨道实测 `rgba(255,246,235,.14)`，与未选中同色，仅靠钮位区分状态；根因 style.css 暗色规则特异性 (0,3,2) 压过 `:checked` 规则 (0,3,1)。桌面/移动一致复现。

### 2.3 弹窗透明度 —— 判定：持平（h 批目标未达成，V-H2）➖
- 改前：`before-dark-desktop-03-playlist-modal.png` 等，透底干扰明显。
- 改后：实测 keysModal/plq 背景 dark `rgba(12,16,25,.66)`、light `rgba(255,255,255,.64)`——h 批 ins-2026:416/422 声明的 `.93/.9` 被同文件 238 行 `.promo-card,.modal...{background:var(--panel)!important}` 覆盖，未生效。
- 视觉证据：`after-dark-mobile-07-keys-modal.png`（下方歌单卡透底）、`after-light-mobile-13-plq-hash.png`（整页色块透底）、`after-dark-mobile-04-search-landing.png`（搜索下拉层透出「12月30日 星期三」）；桌面 keys 弹窗同样实测 0.66/0.64。透底干扰与改前相比未减轻。

### 2.4 移动 banner 高度 240 —— 判定：部分改善，390 主流视口无效（V-H1b）⚠
- 改前：`before-{dark,light}-mobile-01-home.png` banner 200px，「立即播放」钮半裁。
- 改后：@390 实测 bannerH=130px（`X.mm390` 断言 matchMedia ≤390 命中，ins-2026:1325 的 130px 压过 ≤480 块的 240px），按钮仍贴底裁切（`after-*-mobile-01-home.png`）；@430 实测 240px、按钮完整（`after-extra-430-dark-home.png`）。修复仅对 430–480 区间生效。

### 2.5 PREMIUM 标签对比度 —— 判定：改善（附 P3 备注 V-H4）✅
- 改前：`before-light-desktop-01-home.png` 白底白字不可读。
- 改后：`.slide__tag` 实测 bg `rgba(20,26,40,.52)` + `text-shadow rgba(0,0,0,.55) 0 1px 8px`（v9.css 生效），浅色下深玻璃可读（`after-light-desktop-01-home.png`、`after-light-desktop-12-premium.png`）。
- 备注 V-H4（P3）：文字被 concept.css:421 SVIP 规则压成金色 `#ffe9a0`（非预期 `#fff`），仍可读，仅记录。

### 2.6 沉浸页控件（词/评论钮） —— 判定：改善，P3-D5 闭环 ✅
- 改前：`before-dark-desktop-10-immersive.png` 「评论」逐字竖排。
- 改后：`after-dark-desktop-10-immersive.png` 亲验不再竖排；实测 immLyric 44×44「词」、immComment 52×44「评论」，`white-space:nowrap` 且 fits=true（H6.imm_ctrl 四组合 PASS）。

### 2.7 粒子下拉与主题色板 —— 判定：回归（V-H1）❌
- 改后：`after-light-desktop-06-me.png`、`after-light-desktop-15-prefselect-crop.png`、`after-light-mobile-06-me.png` 亲验——浅色「背景粒子」下拉**整行被锯齿 chevron 纹样平铺覆盖，文字被淹**；深色（`after-dark-desktop-15-prefselect-crop.png`、`after-dark-mobile-06-me.png`）下拉**无任何箭头**（bi=none，原生箭头又被 `appearance:none` 移除）。
- 根因：skins.css 箭头 `background-image !important` 生效，但 ins-2026 `.pref-select{background:...!important}` 简写将 `background-repeat/position` 重置为 `repeat / 0% 0%`（实测 `bp="0% 0%"`、`bi=url(...)` 平铺）。
- 色板部分：accent-color 46×30 圆角 10px + 内衬圆角，观感改善（`after-*-06-me.png` 亲验），不受本回归影响。

**小结：7 项中 5 改善（2.1/2.2/2.5/2.6 + 色板子项）、1 持平/无效（2.3）、1 回归（2.7）；2.4 部分改善但对主流 390 视口无效。**

## 3. 退出路径复测（对照 QA_REPORT_v20261229f 缺陷单）

| 路径 | 结果 | 说明 |
|---|---|---|
| diy `#diyClose` 鼠标关闭 | PASS ×4 | 遮挡已修（P0-D2 主因闭环） |
| diy Esc（含 blur 净化复测） | **FAIL ×4** | app.js 全局 Esc 处理器无 diyPanel 分支 → **P0-D2 未完全闭环** |
| diy 点面板外关闭 | **FAIL ×4**（桌面）；移动面板全屏覆盖 N/A | scrim=null 无遮罩元素 → **P2-D6 未闭环** |
| keys Esc | blur 净化后 PASS ×4 | 首轮 FAIL 系 `#searchInput` 焦点污染（`e.target.tagName==='INPUT'` 早退），已排除 |
| immersive 鼠标/Esc | PASS ×2 / blur+PASS ×2 | `#immClose` 无遮挡（X.immclose_cover CLEAR）；首轮 FAIL 为同一焦点污染+时序伪影 |
| drawer 鼠标/Esc | PASS ×2 / PASS ×2 | `drawerClose` hit=true（X.drawercover CLEAR） |
| plq `#plqClose` 鼠标关闭 | PASS ×4 | hash 路由弹窗可正常关闭 |

## 4. QA §5 三项终验

1. **diy 干净态截图**：完成。拍前 clearOverlays + 探针确认无残留浮层，`after-{dark,light}-{desktop,mobile}-08-diy.png` 四张亲验干净。
2. **搜索导航回退**：**FAIL**。`#searchClear` 真实点击后 searchView 仍可见（G.back_clear STILL-OPEN ×4）、输入框内 Esc 也不关（G.back_esc STILL-OPEN ×4）；仅点侧栏导航可回退（G.back_nav CLOSED ×4）。与 QA FOLLOW B.search_back FAIL 一致，**非 h 批引入**，维持遗留 P2。
3. **plq 入口**：hash 路由 `#playlist/<id>` 可开弹窗（F.plq_hash PASS ×4，scrim7 出现，`after-*-13-plq-hash.png` 已拍）；但歌单广场 `.pcard` 前 6 张全部打开 albumModal 而非 playlistModal（F.pcard_diag），且后端未启动显示「歌单不存在」空态 → **UI 入口仍未证实，P3-D7 维持未闭环**（环境受限 + 入口缺失双重因素）。

## 5. 缺陷单（本轮新增/更新）

| 编号 | 级别 | 描述 | 复现 | 证据 |
|---|---|---|---|---|
| V-H1 | P2（回归） | 「背景粒子」下拉：浅色整行平铺锯齿 chevron 纹、文字被淹；深色无箭头 | me 页看「背景粒子」选择器（双主题） | `after-light-desktop-06-me.png`、`after-*-15-prefselect-crop.png`、`X.ctl` 探针 `bp=0% 0%` |
| V-H1b | P2 | 移动 banner 240px 修复在 ≤390 视口不生效（实测 130px），「立即播放」钮仍贴底裁切 | 390×844 首页 | `after-*-mobile-01-home.png`、`X.mm390` 探针 |
| V-H2 | P2 | keys/plq/搜索弹窗透明度 .93/.9 被 `.modal{background:var(--panel)!important}` 覆盖，实测 0.66/0.64，透底干扰未减 | 开快捷键弹窗观察底层内容 | `after-dark-mobile-07-keys-modal.png`、`after-light-mobile-13-plq-hash.png`、`H3.modal_bg` 探针 |
| V-H3 | P3 | 深色主题 checked 开关轨道与未选中同色（`rgba(255,246,235,.14)`），仅靠钮位区分 | me 页深色切换任一开关 | `after-dark-*-06-me.png`、`H2.checkbox` 探针 |
| V-H4 | P3 | PREMIUM 标签文字被 SVIP 规则压成金色 #ffe9a0（非预期 #fff，仍可读） | 首页轮播 PREMIUM 角标 | `after-*-12-premium.png`、`H1.banner` 探针 |

**遗留（非 h 批引入，维持）**：P0-D2 遮罩/Esc 两分支未补（见 §3）；P2-D6 diy 无遮罩；搜索回退 FAIL（§4.2）；P3-D7 plq UI 入口未证实；P2-D3 歌词占位泄露 `python tools/fetch_lyrics.py` 仍在 `after-*-10-immersive.png`/`after-*-11-drawer.png` 可见；「粒子」FAB 仍遮 me 页「后端连接」行尾文案、歌单卡「失真」标签与 DIY 面板右下（before 同款，未恶化）。

## 6. 历史坑清单扫描（改后全量）

- 白底白字：无（浅色首页/歌单/搜索/me 亲验）。
- 双 X：无。
- 逐字竖排：沉浸页已修（§2.6）。
- 弹窗溢出：无（keys/plq 内容内滚，四组合亲验）。
- 遮挡：粒子 FAB 见遗留项；DIY/immersive/drawer/plq 关闭钮均无遮挡（探针 hit=true/CLEAR）。

## 7. 结论与门禁建议

- h 批 7 项：**5 改善 / 1 持平（弹窗透明度实际无效）/ 1 回归（粒子下拉）**；移动 banner 修复对 390 主流视口不生效。
- **P0-D2 主因（关闭钮遮挡）已闭环**，但同缺陷单的遮罩（P2-D6）与 Esc 两分支未补，**P0-D2 整体不能判闭环**。
- P3-D5（沉浸页评论竖排）**已闭环**；P3-D7（plq 入口）维持未闭环。
- **建议**：修复 V-H1（下拉平铺/无箭头，属可见回归）、V-H2（透明度 !important 覆盖，目标未达成）、V-H1b（390 断点压过 480 断点）后再进合并评审；若需带条件通过，条件为：① V-H1 必须修复（回归项）；② V-H2/V-H1b 列入下一批并挂单跟踪；③ diy 遮罩/Esc 补齐后复跑 D08/E1-diy 两项即可将 P0-D2 转闭环。
