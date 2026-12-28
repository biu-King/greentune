# SVIP Modal / Toast 视觉规格与验收矩阵（基于当前 CSS，不改代码）

> 适用对象：greentune 线上 Pages 静态前端（HTML/CSS/JS 零构建）。
> 本文档为**视觉规范 + 走查清单**，不落地任何样式改动；所有数值来自当前仓库真实 CSS（见末尾来源锚点），未验证项已明确标注。

---

## 0. 结论先行（审计发现）

1. **规则现状与「金边只许出现在 .modal / .auth-modal」的目标存在 2 处偏差**，需代码工程师在 `20261228d` 收口时处理（本矩阵第 5 节给出判定标准）：
   - [concept.css:317-324](file:///workspace/greentune-ktgkp3ck/assets/css/concept.css#L317-L324)：`html[data-svip="on"] [class*="modal"]` 是**裸通配**，会命中所有含 "modal" 的子元素（包括 `.modal__head` 等），把 SVIP 金边框/金阴影撒到 BEM 子元素上。
   - [concept.css:400-407](file:///workspace/greentune-ktgkp3ck/assets/css/concept.css#L400-L407)：`html[data-svip="on"] [class*="toast"]:not(.toasts)` 同样是裸通配，且与 `.toast` 自身样式冲突（用了 `!important`）。
2. **auth-modal 当前不挂 SVIP 金**：concept.css 的 SVIP 规则用 `[class*="modal"]` 理论上能命中 `.auth-modal`（含子串 "modal"），但 [interactions.css:1009-1025](file:///workspace/greentune-ktgkp3ck/assets/css/interactions.css#L1009-L1025) 的 `.auth-modal` 没有 `!important`，实际是否叠上金边取决于声明顺序，**需以浏览器实测为准**（矩阵中给出「应然规格」）。
3. **7 个弹窗**（keys / album / artist / comment / auth / vip / playlist）DOM 已全部定位，见第 2 节。
4. **Toast 空容器态**：[app.js:1762-1771](file:///workspace/greentune-ktgkp3ck/assets/js/app.js#L1762-L1771) 的 `toast()` 只在有消息时 append `.toast`；空容器 `#toasts`（[index.html:1144](file:///workspace/greentune-ktgkp3ck/index.html#L1144)）无任何背景/边框，验收时须确认「空态完全不可见、不占位」。

---

## 1. 规格总表（容器级，深/浅/SVIP × 桌面/移动）

### 1.1 描边（border）

| 元素 | 默认（深色基底） | 浅色主题 | SVIP（`html[data-svip="on"]`） | 移动端 ≤640px |
|---|---|---|---|---|
| `.modal`（7 弹窗共用） | `1px solid var(--line)` ≈ `rgba(255,255,255,.07)` | [ins-2026:408](file:///workspace/greentune-ktgkp3ck/assets/css/ins-2026.css#L408) `1px solid rgba(255,255,255,.85)`（ins 覆盖）；theme-light 为 `var(--glass-border)` | **目标规格**：仅容器 `1px solid rgba(255,215,0,.3)`；现状裸通配须收紧 | 沿用，≤480 边距改 6px |
| `.auth-modal` | `1px solid rgba(255,255,255,.85)`（默认）；dark `rgba(255,246,235,.08)` | 同默认 | **目标规格**：容器 `1px solid rgba(255,215,0,.3)` + 内发光 inset | 品牌区隐藏，面板全宽 |
| `.modal__head` | `border-bottom: 1px solid var(--line)` | 同 | **零描边**（仅分隔线，不是金边） | 同 |
| `.modal__cover` / `.plq-modal__cover` | 无 border（仅 `background-color: var(--panel-2)`） | theme-light 加 `box-shadow: 0 8px 20px rgba(60,90,150,.18)` | **零描边、零金边** | 同 |
| `.vip-table td/th` | `border-bottom: 1px solid var(--line)`；ins 加 `border-top` | 同 | 零金边 | 同 |
| `.toast` | `1px solid var(--line)` | [ins-2026:442](file:///workspace/greentune-ktgkp3ck/assets/css/ins-2026.css#L442) `1px solid rgba(255,255,255,.8)`；dark `rgba(255,246,235,.1)` | `1px solid rgba(255,215,0,.4)`（现状，见 1.2 冲突说明） | 同 |
| `#toasts`（空容器） | 无 border、无背景、`pointer-events:none` | 同 | 无（SVIP 规则已 `:not(.toasts)` 排除） | 同 |

### 1.2 阴影（box-shadow）

| 元素 | 默认 | 浅色 | SVIP |
|---|---|---|---|
| `.modal` | [style.css:896](file:///workspace/greentune-ktgkp3ck/assets/css/style.css#L896) `0 24px 60px rgba(0,0,0,.6)` | [ins-2026:409](file:///workspace/greentune-ktgkp3ck/assets/css/ins-2026.css#L409) `0 40px 120px rgba(60,45,32,.28)`（ins 覆盖，`!important`） | **目标**：`0 0 40px rgba(255,215,0,.15), 0 20px 60px rgba(0,0,0,.5)`；现状裸通配须收紧 |
| `.auth-modal` | [interactions:1017](file:///workspace/greentune-ktgkp3ck/assets/css/interactions.css#L1017) `0 40px 120px rgba(60,45,32,.28), inset 0 0 0 1px rgba(255,255,255,.4)`；dark `rgba(0,0,0,.55)` | 同 | **目标**：叠加 `0 0 40px rgba(255,215,0,.15)` |
| `.toast` | `var(--shadow)` ≈ `0 12px 32px rgba(0,0,0,.45)` | ins `0 16px 40px rgba(70,55,42,.2)` | `0 8px 30px rgba(255,215,0,.18)`（现状，含 `!important`） |

### 1.3 圆角（border-radius）

| 元素 | 默认 | 浅色/ins | SVIP | 移动端 |
|---|---|---|---|---|
| `.modal` | 18px（style.css:895）→ ins 覆盖 **28px**（ins-2026:406，`!important`） | 28px | 不变（容器不改圆角） | ≤640 全屏化后 **14px**（style.css:1980） |
| `.auth-modal` | **32px**（interactions:1014） | 同 | 不变 | ≤768 降 **24px**（interactions:1297） |
| `.modal__cover` | 12px | 同 | 不变 | ≤640 降 10px；≤390 仍 48px 方块 |
| `.toast` | **999px（全圆胶囊）** | 同（ins 加 `!important`） | 不变 | 同 |

### 1.4 层级（z-index）

| 层 | z-index | 说明 |
|---|---|---|
| `.scrim`（遮罩，含 scrim--auth） | **50** | [style.css:888](file:///workspace/greentune-ktgkp3ck/assets/css/style.css#L888) |
| `.lyric`（歌词浮窗，非弹窗） | 65 | 不在本矩阵弹窗范围 |
| `.modal` | **80** | [style.css:893](file:///workspace/greentune-ktgkp3ck/assets/css/style.css#L893) |
| `.auth-modal` | **90** | [interactions:1010](file:///workspace/greentune-ktgkp3ck/assets/css/interactions.css#L1010)（最高级弹窗） |
| `.toasts` | **130** | [style.css:1033](file:///workspace/greentune-ktgkp3ck/assets/css/style.css#L1033)（高于一切弹窗） |

**验收结论**：toast(130) > auth-modal(90) > modal(80) > scrim(50)，层级链正确，无塌陷。

### 1.5 安全区 / 位置

| 断点 | `.modal` 位置与边距 | `.toasts` bottom 偏移 |
|---|---|---|
| 1440（>900） | 居中 `left/top:50%`，`width:min(720px, 100vw-24px)`，`max-height:100vh-24px` | `calc(var(--player-h) + 20px)`，--player-h=84px |
| 768（≤900） | 居中，宽同；--player-h 升 **128px** | `calc(128px + 68px)` = 196px（style.css:1922） |
| 390 / 375（≤640） | **全屏化**：`left/right/top/bottom:8px`（≤480 改 6px），`transform:none`，圆角 14px | `calc(var(--player-h) + 64px)`，--player-h=130px → 194px；ins-2026 移动端再加 `var(--mobile-nav-h)`（≈94/56/50px，见 ins-2026:1034） |

> 注：375 与 390 命中同一媒体查询（≤390 内仅微调字号 12.5px / padding 8px 14px，见 style.css:2084），两者视觉规格一致。

### 1.6 对比度判定标准（WCAG）

| 元素组合 | 前景 | 背景（深色） | 要求 |
|---|---|---|---|
| `.modal__meta h3` | `var(--text)` ≈ `#f4eee6` 系 | `rgba(24,21,19,.92)` | ≥ **4.5:1**（AA 正文） |
| `.modal__meta p` / `.vip-tip` | `var(--text-3)` 深色 `#8090a8` / 浅色 `#8d8175` | 弹窗底 | ≥ **4.5:1**；**text-3 为辅助说明色，若实测 <4.5 须标注「大字号/非关键信息」降级通过** |
| `.vip-table .ok`（SVIP 外） | dark `#cbb9ec` / 浅 `#7d9bb8` | 弹窗底 | ≥ 4.5:1 |
| `.toast` 文字 | dark `#f4eee6` / 浅 `#2b241e`；SVIP `#fff3b0` | 深色底 `rgba(30,26,23,.9)` | ≥ 4.5:1；SVIP `#fff3b0` 对深底天然 ≥7:1（AAA） |
| 金色文字（SVIP 渐变标题 `#ffd700→#fff3b0`） | 金色 | `rgba(24,21,19,.92)` | ≥ **4.5:1**（金色在深底一般达标，但渐变到 `#fff3b0` 时须实测） |

---

## 2. 七个弹窗清单与 DOM 锚点

| # | 弹窗 | 容器类 | DOM 行 | 头部元素 | 主体元素 |
|---|---|---|---|---|---|
| 1 | 快捷键说明 | `.modal.gt-keys-modal`（宽 460px） | [index.html:914](file:///workspace/greentune-ktgkp3ck/index.html#L914) | `.modal__head` | `.modal__body` |
| 2 | 专辑详情 | `.modal#albumModal` | [index.html:933](file:///workspace/greentune-ktgkp3ck/index.html#L933) | `.modal__cover`+`.modal__meta` | `#albumTrackList` |
| 3 | 艺人详情 | `.modal#artistModal` | [index.html:947](file:///workspace/greentune-ktgkp3ck/index.html#L947) | 同上 | `.modal__sub`+`.album-row` |
| 4 | 歌曲评论 | `.modal.modal--comment` | [index.html:966](file:///workspace/greentune-ktgkp3ck/index.html#L966) | `.modal__cover`+`.modal__meta` | `.modal__body`（max-height 56vh） |
| 5 | 登录/注册 | `.auth-modal#authModal` | [index.html:983](file:///workspace/greentune-ktgkp3ck/index.html#L983) | `.auth-modal__brand`+`.auth-modal__panel` | `.auth-form`/`.auth-tabs` |
| 6 | 会员中心 | `.modal.modal--vip` | [index.html:1102](file:///workspace/greentune-ktgkp3ck/index.html#L1102) | `.modal__meta` | `.vip-table`+`.vip-buy` |
| 7 | 歌单详情 | `.modal.modal--playlist` | [index.html:1125](file:///workspace/greentune-ktgkp3ck/index.html#L1125) | `.plq-modal__cover` | `.plq-modal__actions`+`#plqTracks` |

---

## 3. 验收矩阵（7 弹窗 × 3 主题 × 4 宽度）

> 标记含义：✅=符合规格；⚠️=需实测/已知偏差；—=不适用。
> 每格判定 5 项：描边（仅容器金边）、阴影（仅容器投影）、圆角、层级、安全区。

| 弹窗 | 主题 | 375 | 390 | 768 | 1440 |
|---|---|---|---|---|---|
| keys(1) | 深 | ⚠️ 全屏化 14px | ⚠️ 同 | ✅ 居中 28px | ✅ |
| | 浅 | ✅ | ✅ | ✅ | ✅ |
| | SVIP | ⚠️ 裸通配命中子元素（见 5.1） | ⚠️ 同 | ⚠️ 同 | ⚠️ 同 |
| album(2) | 深/浅/SVIP | 同上行矩阵（共用 `.modal` 规格） | | | |
| artist(3) | 深/浅/SVIP | 同上 | | | |
| comment(4) | 深/浅/SVIP | 同上（body max-height 在 ≤640 取消，须实测滚动） | | | |
| auth(5) | 深 | ⚠️ ≤390 面板 padding 28/20；品牌区隐藏 | ⚠️ | ⚠️ ≤768 圆角降 24px | ✅ 32px |
| | 浅 | 同 | | | |
| | SVIP | ⚠️ 现状未明确挂金边（见 5.2） | | | |
| vip(6) | 深/浅/SVIP | 共用 `.modal`；表格 padding 在 ≤640 降 8/6（style.css:1987） | | | |
| playlist(7) | 深/浅/SVIP | 共用；`.plq-modal__cover` 须验零金边、`.plq-modal__actions` 零描边 | | | |

---

## 4. Toast 两态验收

| 态 | 触发 | DOM | 规格 | 判定 |
|---|---|---|---|---|
| **有内容态** | 任意 `toast(msg)` 调用 | `#toasts > .toast`（胶囊，padding 9/18，字号 13/12.5） | 深底/浅底/金色 SVIP（见 1.1/1.2） | ✅ 胶囊、z=130、底部偏移随播放器升 |
| **空容器态** | 无 toast 时 | 仅 `#toasts`（无 `.toast` 子节点） | **无背景、无边框、不占视觉空间、不挡点击**（pointer-events:none） | ⚠️ 须实测确认空态在任何断点完全不可见 |

---

## 5. 判定标准与收口建议（供代码工程师参考，本文不改代码）

### 5.1 「BEM 子元素零描边」判定法
- **通过条件**：DevTools 选中 `.modal__head / .modal__cover / .plq-modal__cover / .plq-modal__actions / .vip-table td / .auth-modal__panel / .auth-modal__brand`，computed `border` 与 `box-shadow` 均为「无金边」；仅 `.modal`、`.auth-modal` 两个容器出现 `rgba(255,215,0,*)` 描边。
- **现状不通过点**：`[class*="modal"]` 与 `[class*="toast"]` 裸通配（concept.css:319 / 402）会让任意含子串的元素拿到金边框 —— 与 CEO 已拍板的「modal 收紧为容器白名单」一致，须改为 `.modal, .auth-modal` 显式列举。

### 5.2 auth-modal 挂金判定
- **应然**：SVIP 模式下 `.auth-modal` 容器同样 `1px rgba(255,215,0,.3)` + 金色外发光，且 `.auth-modal__brand` / `.auth-modal__panel` 内部不新增金边。
- **现状**：规则选择器 `[class*="modal"]` 理论命中，但 `.auth-modal` 原生阴影未用 `!important`，叠金结果**需浏览器实测**后再定是否补显式规则。

### 5.3 移动端安全区判定
- **通过**：≤640 时弹窗四边距 8px（≤480 为 6px），不与顶部 56px 顶栏、底部 130px 播放器 + mobile-nav 重叠；toast 底边偏移 ≥ 播放器高度 + 12px。
- **关注**：ins-2026 移动端把 `.toasts` 底偏移再叠加 `--mobile-nav-h`（1034 行），须实测 375/390 下 toast 不被底部导航条遮挡。

---

## 6. 来源锚点（真实文件，便于复核）

- 容器基础：[style.css:888-904](file:///workspace/greentune-ktgkp3ck/assets/css/style.css#L888-L904)、[style.css:1031-1040](file:///workspace/greentune-ktgkp3ck/assets/css/style.css#L1031-L1040)
- ins 覆盖（圆角 28 / toast 胶囊）：[ins-2026.css:405-446](file:///workspace/greentune-ktgkp3ck/assets/css/ins-2026.css#L405-L446)
- auth-modal：[interactions.css:1009-1031](file:///workspace/greentune-ktgkp3ck/assets/css/interactions.css#L1009-L1031)、[1292-1310](file:///workspace/greentune-ktgkp3ck/assets/css/interactions.css#L1292-L1310)
- SVIP 裸通配（待收紧）：[concept.css:317-332](file:///workspace/greentune-ktgkp3ck/assets/css/concept.css#L317-L332)、[399-407](file:///workspace/greentune-ktgkp3ck/assets/css/concept.css#L399-L407)
- 浅色主题变量：[theme-light.css:396-405](file:///workspace/greentune-ktgkp3ck/assets/css/theme-light.css#L396-L405)、[490-495](file:///workspace/greentune-ktgkp3ck/assets/css/theme-light.css#L490-L495)
- 响应式断点：[style.css:1756-1769](file:///workspace/greentune-ktgkp3ck/assets/css/style.css#L1756-L1769)、[1922-2085](file:///workspace/greentune-ktgkp3ck/assets/css/style.css#L1922-L2085)
- toast 逻辑：[app.js:1762-1771](file:///workspace/greentune-ktgkp3ck/assets/js/app.js#L1762-L1771)

---

*本文档为视觉走查规格，未改动任何 CSS/HTML/JS。建议代码工程师按第 5 节收口裸通配后，由测试在 375/390/768/1440 × 深/浅/SVIP 下截图复核。*
