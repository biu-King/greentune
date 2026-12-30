# GreenTune 最终视觉规范 · 彩胶 5 套皮肤 + 成就墙

- 定稿人：UI-001 美术工程师 ｜ 日期：2026-12-30 ｜ 状态：**定稿（final）**，供代码-B 在 worktree `feat/20261229-beautify` 实现，QA 按 §6 验收
- 输入依据：
  - 美术侧：`outbox/art/COLORVINYL_SPEC.md`（P2 核心规范）、`TOKEN_AUDIT.md`、`THEME_CONSISTENCY.md`、`CSS_PATCH_PROPOSAL.md`、`VISUAL_ACCEPTANCE_CHECKLIST.md`
  - 内容侧：`outbox/content/SKIN_NAMING.md`（5 套命名）、`ACHIEVEMENTS_SPEC.md`（16 枚成就清单）
  - CEO 裁决映射（2026-12-30 会话指令）：可乐旋胶↔可乐、樱酪大理石↔冰川、极光泼胶↔幽兰、薄荷汽水↔苔原、落日渐变↔落日
- 仓库基线锚点均已复核：[app.js](file:///D:/Users/李炳辉biubiu/Documents/Trae-CN/greentune-d/assets/js/app.js#L5597-L5609) `SKINS` 表、[skins.css](file:///D:/Users/李炳辉biubiu/Documents/Trae-CN/greentune-d/assets/css/skins.css#L115-L190) 皮肤卡网格、[style.css](file:///D:/Users/李炳辉biubiu/Documents/Trae-CN/greentune-d/assets/css/style.css#L1169-L1181) 盘面、[ins-2026.css](file:///D:/Users/李炳辉biubiu/Documents/Trae-CN/greentune-d/assets/css/ins-2026.css#L684-L702) 玻璃盘与 [光晕](file:///D:/Users/李炳辉biubiu/Documents/Trae-CN/greentune-d/assets/css/ins-2026.css#L1467-L1486)、[interactions.css](file:///D:/Users/李炳辉biubiu/Documents/Trae-CN/greentune-d/assets/css/interactions.css#L2254-L2277) 徽章渲染链、[index.html](file:///D:/Users/李炳辉biubiu/Documents/Trae-CN/greentune-d/index.html#L855-L867) skinGrid 与 [SKIN_COLORS](file:///D:/Users/李炳辉biubiu/Documents/Trae-CN/greentune-d/index.html#L1458-L1462)
- 本文档为规范定稿，**不改任何业务代码、不 commit、不 push**。

---

## 0. CEO 映射裁决落定：名称 × data-skin × 色板三元组

| # | 定稿皮肤名（内容侧） | data-skin 键（沿用美术侧） | 色板来源（美术侧 §2） | 氛围文案（切换 toast） |
|---|---|---|---|---|
| 1 | 可乐旋胶 | `vinyl-cola` | 可乐胶（暖褐透红） | 琥珀色的气泡年代，慢慢转。 |
| 2 | 樱酪大理石 | `vinyl-glacier` | 冰川胶（半透明冰蓝） | 樱粉撞进奶白，像春天搅了杯冰乳。 |
| 3 | 极光泼胶 | `vinyl-orchid` | 幽兰胶（低饱和深紫） | 把极光泼上唱片，纹路里流光在走。 |
| 4 | 薄荷汽水 | `vinyl-moss` | 苔原胶（哑光苔绿） | 绿色的气泡感，一转就凉快。 |
| 5 | 落日渐变 | `vinyl-sunset` | 落日胶（橘粉渐变） | 唱片停在了傍晚六点半。 |

**裁决落定说明（美术侧）**：

1. **键名取美术侧**（`vinyl-cola/glacier/orchid/moss/sunset`）：COLORVINYL_SPEC §1 全部代码锚点、CSS 前缀规则 `html[data-skin^="vinyl-"]` 与粒子联动链均按此键编写，改名即破坏实现契约；内容侧提案键（vinyl-sakuramarble 等）废弃。显示名一律用内容侧五名，meView 皮肤格与 diyPanel 皮肤列表同源生成（SKIN_NAMING §二-4，顺带修复 COPY_AUDIT D6 的 11 vs 6 漂移）。
2. **名色桥接**（CEO 按位次配对后，美术在锁定色相族内用材质层呼应名）：
   - 樱酪大理石 ↔ 冰川：保持冰蓝族主色，大理石纹以**乳白矿脉 + 一缕樱粉细纹**呈现（§2.2 material 层），标签圈 #eef5fc 即「酪白」；
   - 极光泼胶 ↔ 幽兰：深紫底上以**淡紫/冰蓝泼溅点**呈现「极光泼」，深底留白少，符合内容侧色板方向；
   - 薄荷汽水 ↔ 苔原：苔绿族 + **奶油白点彩气泡层**（§2.4）；
   - 可乐旋胶 ↔ 可乐、落日渐变 ↔ 落日：名色天然一致，仅补旋涡/垂直渐变材质层。
3. 粒子铁律不变：低饱和温和不刺眼；每套 pcolors 沿用 COLORVINYL_SPEC §2 定值。

---

## 1. 盘面渲染公共结构（四层背景栈）

盘面只作用于沉浸页/桌面 `.disc`（`#immDisc`），迷你条与悬浮唱片维持封面图、**不叠盘面纹**（防小尺寸摩尔纹，COLORVINYL_SPEC §3 约束沿用）。

```css
/* skins.css 末尾追加；特异度 0,1,1 天然胜 style.css:1171 .disc(0,1,0)，盘面不加 !important */
html[data-skin^="vinyl-"] .disc {
  background:
    conic-gradient(from var(--vy-sweep) at 50% 50%,
      transparent 0 12%, var(--vy-edge) 18%, transparent 26% 100%),   /* L1 边缘高光扫掠 */
    var(--vy-material, none),                                        /* L2 材质层（每套变体） */
    repeating-radial-gradient(circle at 50% 50%,
      transparent 0 3px, var(--vy-groove) 3px 4px),                  /* L3 沟槽纹 */
    var(--vy-face);                                                  /* L4 盘面基底 */
}
html[data-skin^="vinyl-"] .disc__hole {
  background: var(--vy-label) !important;   /* 对抗 ins-2026.css:700-701 既有 !important，唯一允许点 */
  box-shadow: inset 0 0 0 2px rgba(0,0,0,.12),
              0 0 0 10px color-mix(in srgb, var(--vy-label) 55%, transparent) !important;
}
```

- 沟槽为同心圆，盘体旋转（style.css:1169 discSpin 仅转封面 img）时纹路不可见，天然兼容 vinyl-drag 拖拽。
- `.disc::after` 已被 ins-2026.css:1474 光晕 gtHalo 占用，高光一律走 L1 conic 层，不动伪元素。
- `--vy-material` 允许多层逗号展开（泼胶/大理石纹即如此），展开后层序自 L2 位置向后顺延。

---

## 2. 五套定稿色值（深/浅主题 × 完整 token 登记）

每套登记：盘面 token（`--vy-*`）、皮肤卡（`--s1/--s2`）、强调色五件套（深/浅两组）、粒子五件套（`--pc-*`）、SKINS.pcolors。浅色主题下盘面不随主题变（沉浸页固定淡蓝白，ins-2026.css:611-618），变体体现在强调色/粒子/皮肤卡。

### 2.1 可乐旋胶 `vinyl-cola`

| 层 | 值 |
|---|---|
| `--vy-face` | `radial-gradient(circle at 50% 50%, #4a1a22 0 30%, #7e2f38 31% 62%, #4a1a22 63%)` |
| `--vy-material`（旋涡+气泡高光） | `conic-gradient(from 210deg at 50% 50%, transparent 0 8%, rgba(255,196,120,.10) 14%, transparent 22% 46%, rgba(255,196,120,.07) 52%, transparent 60% 100%)` |
| `--vy-groove` / `--vy-label` / `--vy-edge` | `rgba(255,235,225,.06)` / `#f0dfc8` / `rgba(255,176,150,.42)` |
| **渐变角度** | 盘面径向环（无方向）；旋涡臂 `from 210deg`；高光扫掠 `--vy-sweep: 210deg`（扫掠峰 18% 处） |

| token | 深色 | 浅色（P1-1 专用加深） |
|---|---|---|
| `--green` | `#e07a84`（on #05060a ≈7.5:1） | `#a8434f`（on #f5f1eb ≈4.6:1） |
| `--green-2` | `#c05a64` | `#8e3540` |
| `--green-soft` | `rgba(224,122,132,.16)` | `rgba(168,67,79,.14)` |
| `--accent / --accent-2` | `#f0a8ae` / `#f5c8b8` | `#c97882` / `#d9a898` |
| `--pc-a/b/c` | `#e8a8ac` / `#f0c8b0` / `#f5d8c8` | 同值（粒子低饱和不变） |
| `--pc-glow / --pc-cyan` | `rgba(232,168,172,.45)` / `rgba(240,200,176,.45)` | 同值 |
| `--s1 / --s2` | `#c05a64` / `#e8a898` | 同值（皮肤卡双色点） |
| pcolors | `['#e8a8ac','#f0c8b0']` | 同值 |

### 2.2 樱酪大理石 `vinyl-glacier`

| 层 | 值 |
|---|---|
| `--vy-face` | `radial-gradient(circle at 50% 50%, #3c5f88 0 30%, #6f9cc4 31% 62%, #3c5f88 63%)` |
| `--vy-material`（大理石矿脉） | `conic-gradient(from 140deg at 50% 50%, transparent 0 6%, rgba(255,255,255,.14) 10%, transparent 14% 40%, rgba(248,200,215,.10) 46%, transparent 52% 100%)`（乳白主脉 + 樱粉细脉） |
| `--vy-groove` / `--vy-label` / `--vy-edge` | `rgba(240,250,255,.07)` / `#eef5fc` / `rgba(190,230,255,.5)` |
| **渐变角度** | 矿脉 `from 140deg`；高光扫掠 `--vy-sweep: 30deg`（与矿脉成 ~110° 夹角，避免叠位） |

| token | 深色 | 浅色 |
|---|---|---|
| `--green` | `#8fb8e0` | `#3a6ea8` |
| `--green-2` | `#6f9cc4` | `#2f5a8a` |
| `--green-soft` | `rgba(143,184,224,.16)` | `rgba(58,110,168,.14)` |
| `--accent / --accent-2` | `#b8d8f0` / `#d0e8f5` | `#7fa8d0` / `#a8c8e0` |
| `--pc-a/b/c` | `#a8cfe8` / `#c8e4f2` / `#d8ecf8` | 同值 |
| `--pc-glow / --pc-cyan` | `rgba(168,207,232,.45)` / `rgba(200,228,242,.45)` | 同值 |
| `--s1 / --s2` | `#7fa8d0` / `#c8e4f2` | 同值 |
| pcolors | `['#a8cfe8','#c8e4f2']` | 同值 |

### 2.3 极光泼胶 `vinyl-orchid`

| 层 | 值 |
|---|---|
| `--vy-face` | `radial-gradient(circle at 50% 50%, #382a56 0 30%, #5f4a88 31% 62%, #382a56 63%)` |
| `--vy-material`（泼溅 4 点，多层展开） | `radial-gradient(circle at 32% 28%, rgba(200,170,255,.18) 0 2.5%, transparent 3.2%), radial-gradient(circle at 68% 40%, rgba(160,220,255,.14) 0 1.8%, transparent 2.4%), radial-gradient(circle at 45% 70%, rgba(220,200,240,.12) 0 2.2%, transparent 3%), radial-gradient(circle at 74% 66%, rgba(200,170,255,.10) 0 1.4%, transparent 2%)` |
| `--vy-groove` / `--vy-label` / `--vy-edge` | `rgba(235,225,255,.06)` / `#ece4f8` / `rgba(200,170,255,.45)` |
| **渐变角度** | 泼点位置角约 250° 象限偏置；高光扫掠 `--vy-sweep: 250deg` |

| token | 深色 | 浅色 |
|---|---|---|
| `--green` | `#b0a0e0` | `#6a54a8` |
| `--green-2` | `#8f7bc8` | `#57448c` |
| `--green-soft` | `rgba(176,160,224,.18)` | `rgba(106,84,168,.14)` |
| `--accent / --accent-2` | `#c8b8f0` / `#e0d0f8` | `#9a86d8` / `#c0a8e0` |
| `--pc-a/b/c` | `#c0a8e0` / `#dcc8f0` / `#e8d8f5` | 同值 |
| `--pc-glow / --pc-cyan` | `rgba(192,168,224,.45)` / `rgba(220,200,240,.45)` | 同值 |
| `--s1 / --s2` | `#9a86d8` / `#c8b8f0` | 同值 |
| pcolors | `['#c0a8e0','#dcc8f0']` | 同值 |

### 2.4 薄荷汽水 `vinyl-moss`

| 层 | 值 |
|---|---|
| `--vy-face` | `radial-gradient(circle at 50% 50%, #38502f 0 30%, #5f7e52 31% 62%, #38502f 63%)` |
| `--vy-material`（汽泡点彩，单层平铺） | `radial-gradient(circle at 50% 50%, rgba(232,240,216,.16) 0 1.5%, transparent 2.4%)` + **`background-size: auto, 16px 16px, auto, auto`**（仅本套覆盖，L2 平铺成细密气泡阵） |
| `--vy-groove` / `--vy-label` / `--vy-edge` | `rgba(235,245,225,.06)` / `#e8f0d8` / `rgba(190,230,170,.42)` |
| **渐变角度** | 气泡阵网格轴向 0°（正交平铺，避免斜纹摩尔纹）；高光扫掠 `--vy-sweep: 320deg` |

| token | 深色 | 浅色 |
|---|---|---|
| `--green` | `#a8c890` | `#4f7040` |
| `--green-2` | `#84a870` | `#3f5c33` |
| `--green-soft` | `rgba(168,200,144,.16)` | `rgba(79,112,64,.14)` |
| `--accent / --accent-2` | `#c0d8a8` / `#d8e8c8` | `#84a870` / `#a8c890` |
| `--pc-a/b/c` | `#b8d8a8` / `#d0e8c0` / `#dcecc8` | 同值 |
| `--pc-glow / --pc-cyan` | `rgba(184,216,168,.45)` / `rgba(208,232,192,.45)` | 同值 |
| `--s1 / --s2` | `#84a870` / `#c0d8a8` | 同值 |
| pcolors | `['#b8d8a8','#d0e8c0']` | 同值 |

### 2.5 落日渐变 `vinyl-sunset`

| 层 | 值 |
|---|---|
| `--vy-face`（**唯一非径向环**：名即「渐变」） | `linear-gradient(180deg, #c96f42 0%, #b85f50 45%, #8e4a5e 100%)`（橘→玫红→紫垂直渐变，仿日落彩胶） |
| `--vy-material`（地平线余晖带） | `linear-gradient(180deg, transparent 0 55%, rgba(255,220,180,.10) 62%, transparent 70% 100%)` |
| `--vy-groove` / `--vy-label` / `--vy-edge` | `rgba(255,240,220,.06)` / `#f8e8d0` / `rgba(255,200,150,.48)` |
| **渐变角度** | 盘面 `180deg`（垂直）；余晖带 `180deg`；高光扫掠 `--vy-sweep: 275deg`（峰在左上，模拟落日反光） |

| token | 深色 | 浅色 |
|---|---|---|
| `--green` | `#e89a6a` | `#b0603a` |
| `--green-2` | `#c96f42` | `#94502e` |
| `--green-soft` | `rgba(232,154,106,.18)` | `rgba(176,96,58,.14)` |
| `--accent / --accent-2` | `#f0b890` / `#f5c8b0` | `#c97850` / `#e0a888` |
| `--pc-a/b/c` | `#f0b890` / `#e8a8b8` / `#f0c8b8` | 同值 |
| `--pc-glow / --pc-cyan` | `rgba(240,184,144,.45)` / `rgba(232,168,184,.45)` | 同值 |
| `--s1 / --s2` | `#e08a5a` / `#f0b8a0` | 同值 |
| pcolors | `['#f0b890','#e8a8b8']` | 同值 |

---

## 3. 接入与注册（代码-B 实现清单，均指到锚点）

1. **SKINS 注册表**（app.js:5597-5609）：追加 5 键，`theme:'dark'` 缺省，pcolors 取 §2 各套值。
2. **首屏粒子内联 SKIN_COLORS**（index.html:1458-1462）：必须补 5 个 vinyl 键 + 顺手补 peach/mist/mint/rose 4 个既有缺口，否则冷启动首帧粒子回落预设色（COLORVINYL_SPEC §5-3 必测项）。
3. **皮肤卡**（index.html:855-867 后追加「彩胶」分组小标题 + 5 卡，沿用 `.sidebar__label` 语言）：

```html
<button class="skin-card" type="button" data-skin="vinyl-cola"    style="--s1:#c05a64;--s2:#e8a898"><i class="skin-card__dot"></i>可乐旋胶</button>
<button class="skin-card" type="button" data-skin="vinyl-glacier" style="--s1:#7fa8d0;--s2:#c8e4f2"><i class="skin-card__dot"></i>樱酪大理石</button>
<button class="skin-card" type="button" data-skin="vinyl-orchid"  style="--s1:#9a86d8;--s2:#c8b8f0"><i class="skin-card__dot"></i>极光泼胶</button>
<button class="skin-card" type="button" data-skin="vinyl-moss"    style="--s1:#84a870;--s2:#c0d8a8"><i class="skin-card__dot"></i>薄荷汽水</button>
<button class="skin-card" type="button" data-skin="vinyl-sunset"  style="--s1:#e08a5a;--s2:#f0b8a0"><i class="skin-card__dot"></i>落日渐变</button>
```

   16 卡 × 3 列 = 6 行（skins.css:115-119 网格、≤520 两列 skins.css:186-190 现成规则自动生效）。
4. **切肤联动/DIY 守卫/持久化**：零改动复用（app.js:5655-5680 `!window.__gtCustomParticles` 守卫；`gt_skin` 字符串透传）。换彩胶时若已有 DIY custom 粒子，只换 CSS 变量不换粒子。
5. **浅色联动确认项**（COLORVINYL_SPEC 自省 3）：vinyl 键 theme 缺省 dark，用户主动切肤会联动切回深色（app.js:5667-5673 既有行为）——维持现交互不另开例外，若产品后续否决再改。

---

## 4. 禁用态与降级态（盘面）

| 态 | 触发 | 最终行为 |
|---|---|---|
| reduced-motion | `@media (prefers-reduced-motion: reduce)` | 盘面静止：沿用 ins-2026.css:848-849 `.disc{animation:none}`；新增 `html[data-skin^="vinyl-"] .disc img{animation:none !important}`（停 discSpin）；gtHalo 停（ins-2026.css:1481）；**保留** vinyl-drag 手动拖拽（用户主动操作非自动动效） |
| 性能模式 | `html[data-perf="on"]` | 去 L1 高光扫掠 + L2 材质层，只留 2 层：L3 沟槽降为 3 段静态环 `radial-gradient(circle, transparent 0 34%, var(--vy-groove) 34% 35%, transparent 35% 66%, var(--vy-groove) 66% 67%, transparent 67%)` + L4 盘面；`.disc::after` 光晕 `display:none` |
| 不支持 color-mix | `@supports not (color: color-mix(in srgb, red, blue))` | `.disc__hole` 外圈退化：深 `0 0 0 10px rgba(255,255,255,.35)` / 浅固定 `rgba(255,255,255,.6)` |
| 小盘摩尔纹 | ≤480 档 176px 盘（ins-2026.css:843 180px 档同源） | 若 QA 截图出现摩尔纹：小盘 L3 降为性能模式同款 3 段静态环，L2 材质层保留 |
| 不作用域 | 迷你条 46px 圆封面（player-concept.css:746-749）、悬浮唱片 | 恒用封面图，不叠任何盘面纹 |

---

## 5. 成就墙面板视觉规范

结构定性：新 overlay（仿 `AR_SHELL_HTML` 模式，ACHIEVEMENTS_SPEC §四-5），meView 听歌足迹区保留现 6+1 预览与入口按钮 `查看全部徽章（已解锁 {n}/16）→`。

### 5.1 栅格

```css
.achv-wall__grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; }
@media (max-width: 899px) { .achv-wall__grid { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
@media (max-width: 640px) { .achv-wall__grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; } }
```

- 面板：居中弹窗，`max-width: 720px; width: min(92vw, 720px); max-height: 82vh; overflow: auto`；入场沿用 modal-rise 关键帧语言（interactions.css:565-569），禁共用 `transform:none` 反模式（LESSONS 铁律）。
- 排序：**按 ACHV_TABLE 声明序固定**（1.1 现有 7 枚 → 1.2 新增 9 枚），不随解锁状态重排，保证肌肉记忆。
- 16 枚 = 桌面 4×4、平板 3+1 行、移动 2×8 行；双旦限定在窗口外仍占位（未解锁者显示限定位，见 5.4）。

### 5.2 卡片层级（自上而下四层，DOM 顺序即 z 序）

| 层 | 元素 | 规格 |
|---|---|---|
| L1 徽章圆 | `.achv-card__ic`（内嵌 `icon(name)` 16→20px） | 44px 圆（≤640 为 40px）；解锁态底 = tier 渐变 `linear-gradient(135deg, var(--achv-1), var(--achv-2))` + 同色投影 `0 4px 12px color-mix(in srgb, var(--achv-1) 35%, transparent)`；未解锁态底 = 中性 `rgba(140,160,200,.14)`（浅 `rgba(80,66,52,.07)`） |
| L2 名称 | `.achv-card__meta b` | 12.5px/700（≤640 12px），单行 ellipsis；解锁 `--text`，未解锁 `--text-2` |
| L3 状态行 | `.achv-card__meta em` | 10.5px；解锁 `YYYY-MM-DD 点亮`（--text-2）；未解锁进度串（--text-3，P0-4 修正后浅底达标）；**≤390px 允许换行至多 2 行**（行高 1.35），「深夜 x/10 · 清晨 y/10」不截断不合并——信息真实优先 |
| L4 进度条 | `.achv-card__bar` | 高 3px 圆角 pill，track `var(--line)`，fill `linear-gradient(90deg, var(--achv-1), var(--achv-2))`，宽 = prog 比例；仅「未解锁且有数值进度」显示；解锁后隐藏（避免与日期行争空间） |

- 卡片容器：`padding: 12px 10px; border-radius: 14px; text-align: center; display: flex; flex-direction: column; align-items: center; gap: 6px; min-height: 118px`（≤640 为 108px，保证 2 列 8 行不溢出 390 视口）。
- tier 色只上 L1 底圈/描边/L4 进度条，**绝不用于浅底小字**（ACHIEVEMENTS_SPEC §二-1，TOKEN_AUDIT G3 教训）；文字恒走 `--text/--text-2/--text-3`。

### 5.3 tier token（`--achv-1/--achv-2`，深/浅各一组，定义于 skins.css）

| tier | 深色（现值=内容侧建议） | 浅色（美术降级值，环/条 ≥3:1 on #f5f1eb） |
|---|---|---|
| common 石墨微光 | `#8ea4be → #b8c6d8` | `#6f83a0 → #93a7c2` |
| rare 极光蓝 | `#4f8cff → #4df2ff` | `#2f66d0 → #1f8fb0` |
| epic 星云紫 | `#a06bff → #ff7ad9` | `#6a44c0 → #c93a70` |
| legend 暗金流转 | `#ffb347 → #ffd76a` | `#b0701a → #d19a2e` |
| limited 樱粉季节 | `#ff6fa5 → #ffc2dd` | `#c93a70 → #e07aa0` |

```css
.achv-card--common  { --achv-1:#8ea4be; --achv-2:#b8c6d8; }
/* rare/epic/legend/limited 同构；浅色一律挂 html:not([data-theme="dark"]) 前缀，与 skins.css 惯例一致 */
```

### 5.4 状态矩阵（含空态/未解锁态）

| 态 | 触发 | 视觉 |
|---|---|---|
| 已解锁 | `d.unlocked[id]` 存在 | L1 tier 渐变 + 白 icon；卡描边 `color-mix(in srgb, var(--achv-1) 45%, transparent)`；卡底 `linear-gradient(135deg, color-mix(in srgb, var(--achv-1) 12%, transparent), color-mix(in srgb, var(--achv-2) 10%, transparent))`；L3 日期 |
| 未解锁 | on=false | 全卡灰阶：描边 `var(--line)`、底 `rgba(125,145,190,.06)`（浅 `rgba(80,66,52,.04)`）、L1 中性底 + `--text-3` icon（CSS 降饱和，**不新增锁形 icon**，ACHIEVEMENTS_SPEC §二-2）；L3 进度串；hover 无位移（未获得无奖励感暗示） |
| 限定·窗口外未解锁 | festive 窗口外且未点亮 | 同未解锁 + L3 换文案 `季节限定 · 未赶上明年再见`；已解锁者正常展示不受窗口影响（沿用现逻辑） |
| 空态（兜底） | 0 枚解锁（理论态） | `.sv-empty` 家族语言（interactions.css:871-902，THEME §3 唯一模板）：`icon #i-star 88px` + 主句 `还没有点亮的徽章` + 副句 `随便播一首歌，就能拿到「第一首歌」。` + 胶囊 CTA `去听推荐歌`（min-height 42，关怀模式 44；动作=关面板回推荐页） |
| 解锁瞬间 | 渲染链检测新 on | toast `🏅 解锁成就「{name}」` + L1 一次性 `scale(.9→1.06→1)` 弹性（`--ease-spring`，≤.4s，reduced-motion 下仅透明度） |

### 5.5 面板骨架与退出路径（红线）

- 标题 `听歌徽章` + 副标题 `每一枚，都是你和音乐相处的日子` + 进度行 `已解锁 {n}/16 · 继续点亮`（--text-2，12px）。
- 关闭钮 `✕`（aria-label `关闭听歌徽章`，≥40×40）+ Esc + 遮罩点击三路径齐备；无卡死遮罩；面板底部小字 `按 Esc 或点空白处可关闭`。
- 双主题变量各写一组（参照 style.css:2327-2338 白名单玻璃模式），禁只写深色（THEME §4 接口结论）。

---

## 6. 验收口径（交测试工程师，编号并入 VISUAL_ACCEPTANCE_CHECKLIST B1/B3）

1. **彩胶 30+3 张**：每套 D-DK/D-LT/M-DK/M-LT 沉浸盘面 + RM/PF 降级位；全局 skinGrid 16 卡双主题、粒子取色 ≈ pcolors（±ΔE 5）、custom 粒子守卫。断言：console 0 error；浅色各 vinyl `--green` 小字 ≥4.5:1；390 小盘无摩尔纹（超纹则按 §4 小盘降级复拍）。
2. **成就墙 B1 扩展**：16 卡网格 D×1280（4 列）、M×390（2 列不溢出）、未解锁灰态+进度条、空态兜底（清 localStorage 模拟）、限定窗口外文案、退出三路径截图。
3. 首验抽 2 套全量 + 3 套仅 D-DK/M-LT（COLORVINYL_SPEC 自省 4 的资源请求，按原议执行）。

## 7. 变更记录与经验沉淀

- **改了什么**：彩胶 5 套由「美术名」定稿为「内容名 × 美术键 × 美术色板」三元组；补齐 COLORVINYL_SPEC 未展开的 `--green-2/--green-soft/--accent/--accent-2/--pc-*` 全量 token、每套渐变角度与材质层、成就墙栅格/卡片层级/状态矩阵/`--achv-*` 浅色降级值。
- **为什么**：CEO 已裁决名↔色板映射，实现契约（键名、CSS 锚点）须稳定；名色偏差以材质层桥接而非改色板，避免推翻已过对比度校核的色值。
- **涉及文件**：本规范仅新增文档；实现落点预告 skins.css 末尾、index.html（SKIN_COLORS/skinGrid）、app.js SKINS 表、新 overlay DOM。
- **验证方式**：全部锚点行号已对照当前仓库复核；对比度为静态手算（±0.1），最终以 QA 取色为准。
- **可复用经验**：① 名↔色板错位时优先用「材质纹理层」桥接语义，不动锁定色相族；② `--vy-material` 借 CSS 变量逗号展开承载多层背景，但平铺层需配套 `background-size` 位置对齐；③ 成就类 tier 色「只上环/条、不上小字」是浅底 AA 达标的通用安全线。

## 自省四问

1. **能力边界**：色值为设计推导未渲染实拍；泼胶 4 点与气泡 16px 平铺在 176px 小盘上的密度需 M 档截图裁决，必要时泼点减为 3 个、气泡格放大到 20px。
2. **优化点**：代码-B 可用「`:root` 变量表 + 公共前缀规则」生成 5 套，skins.css 膨胀约 +70 行可控。
3. **漏洞风险**：`--vy-material` 多层展开会顺延背景层序——若实现者改动公共栈层数，`background-size` 对齐即错位；已在 §2.4 标注仅 moss 需要该覆盖。
4. **资源请求**：请内容工程师确认 §0 表中 toast 文案随名定稿无改（成就墙空态引用的 `#i-star` symbol 已核实存在于 index.html:138，无新增图标需求）。
