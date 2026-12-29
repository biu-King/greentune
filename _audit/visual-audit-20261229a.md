# 绿音（Greentune）20261229a 只读视觉巡检报告

- 巡检人：美术画面工程师
- 巡检日期：2026-12-29
- 入口：
  - https://biu-king.github.io/greentune/ （Pages，26 个 20261229a 戳命中）
  - https://greentune.sealoshzh.site/ （Sealos，26 个 20261229a 戳命中）
- 巡检方式：Chrome DevTools MCP 只读截图 + computed style 采样，未改代码、未提交。
- 视口矩阵：375×812（DPR2）/ 390×844（DPR3）/ 768×1024（DPR2）/ 1440×900（DPR1）
- 主题矩阵：dark（aurora）/ light（极简白）/ SVIP（violet 紫）
- 弹窗清单：快捷键 #keysModal、专辑 #albumModal、艺人 #artistModal、评论 #commentModal、登录 #authModal、VIP #vipModal、歌单 #playlistModal
- 沙箱限制：WebGL 上下文不可用（THREE.WebGLRenderer 报错），3D 歌词舞台未实测；粒子回退为 2D canvas，与线上真实效果可能有差异。

---

## 一、总体结论

弹窗体系（描边、阴影、圆角、层级）整体自洽：

| 弹窗 | z-index | 移动端宽 | 桌面宽 | 圆角 | 描边 | 阴影 | 结论 |
|---|---|---|---|---|---|---|---|
| #keysModal | 80 | 343 | 460 | 大圆角 | 弱描边 | 有 | 良好 |
| #authModal | 90 | 351 | 420 | 大圆角 | 金色描边 | 有 | 良好 |
| #vipModal | 80 | 363 | 720 | 大圆角 | 弱描边 | 有 | 良好 |
| #albumModal | 80 | 363 | — | 大圆角 | 弱描边 | 有 | 空容器态良好 |
| #artistModal | 80 | 363 | — | 大圆角 | 弱描边 | 有 | 空容器态良好 |
| #commentModal | 80 | 363 | — | 大圆角 | 弱描边 | 有 | 空容器态良好 |
| #playlistModal | 80 | 363 | — | 大圆角 | 弱描边 | 有 | 空容器态良好 |
| #toasts | 130 | 自动 | 自动 | 999px 胶囊 | 1px rgba(255,246,235,.1) | 金色柔光 | 良好 |

层级正确：toast(130) > auth(90) > 其他弹窗(80)，实测 toast 叠在 VIP 弹窗上方无遮挡错误。

---

## 二、问题单

### P1-01｜背景粒子过密，遮挡首页内容与弹窗边缘

- **位置**：全站 body 背景（particles.js / scene-fx），深色主题下尤甚
- **现象**：在 375/390/768/1440 所有视口下，首页「每日精选 / 双旦问候 / 音乐日历」卡片文字被密集粒子覆盖，对比度下降；弹窗右侧边缘（距 viewport 右缘约 12px）被背景粒子透出，弹窗「闭合感」被削弱。
- **截图证据**：
  - [toast-content-375.png](computer:///workspace/greentune-mdvy0osd/_audit/screenshots/toast-content-375.png) — 375 深色，首页文字被粒子覆盖
  - [auth-dark-768.png](computer:///workspace/greentune-mdvy0osd/_audit/screenshots/auth-dark-768.png) — 768 平板，粒子穿透弹窗边缘
  - [keys-dark-1440.png](computer:///workspace/greentune-mdvy0osd/_audit/screenshots/keys-dark-1440.png) — 1440 桌面，粒子遮挡 banner 文字
- **严重级别**：P1（可读性 + 弹窗视觉完整性）
- **建议**：
  1. 粒子密度按视口降级：< 768 视口粒子数减半；
  2. 弹窗打开时对背景粒子容器加 `filter: blur(2px) / opacity(.5)` 或降速；
  3. 弹窗右侧 padding 从当前 6px 提到 12–16px，避免粒子贴边。

### P2-02｜移动端弹窗安全区 padding 偏小，贴边感强

- **位置**：#keysModal / #vipModal / #albumModal / #artistModal / #commentModal / #playlistModal
- **现象**：375 视口下弹窗 `top: 6px`、`left: 6px`，几乎贴到屏幕边缘；iPhone 刘海/状态栏区域（顶部约 44px）与弹窗 header 距离过近，关闭按钮（×）距离顶部仅约 24px，单手操作易误触。
- **截图证据**：
  - [keys-dark-375.png](computer:///workspace/greentune-mdvy0osd/_audit/screenshots/keys-dark-375.png)
  - [vip-dark-375.png](computer:///workspace/greentune-mdvy0osd/_audit/screenshots/vip-dark-375.png)
- **严重级别**：P2（移动端可用性 + 安全区）
- **建议**：弹窗 `top` 改为 `max(12px, env(safe-area-inset-top))`，`left/right` 改为 `max(12px, env(safe-area-inset-left/right))`；关闭按钮点击区域不小于 44×44px。

### P2-03｜空容器弹窗无占位文案，用户以为加载失败

- **位置**：#albumModal / #artistModal / #playlistModal / #commentModal
- **现象**：未选中具体条目时直接打开弹窗，卡片内部为纯黑/纯白大空白，仅顶部有标题或输入框；艺人弹窗有「热门歌曲 / 专辑」标题但下方无数据行，无「暂无数据 / 点击首页卡片查看详情」引导。
- **截图证据**：
  - [album-dark-375.png](computer:///workspace/greentune-mdvy0osd/_audit/screenshots/album-dark-375.png)
  - [artist-dark-375.png](computer:///workspace/greentune-mdvy0osd/_audit/screenshots/artist-dark-375.png)
  - [playlist-dark-375.png](computer:///workspace/greentune-mdvy0osd/_audit/screenshots/playlist-dark-375.png)
  - [comment-dark-375.png](computer:///workspace/greentune-mdvy0osd/_audit/screenshots/comment-dark-375.png)
- **严重级别**：P2（信息架构/空状态设计）
- **建议**：空容器态加居中占位插画 + 「从首页歌单/专辑卡片进入查看详情」引导文案；评论弹窗加「暂无评论，来抢沙发」。

### P3-04｜浅色主题 VIP 弹窗按钮文字对比度偏低

- **位置**：#vipModal「立即开通（模拟支付）」按钮
- **现象**：浅色主题下按钮为紫→粉渐变背景，文字为深色；375 视口下按钮宽度约 200px，文字「立即开通（模拟支付）」在渐变中段（紫色区）对比度尚可，但渐变起点（淡紫）处文字边缘发虚。
- **截图证据**：[vip-light-375.png](computer:///workspace/greentune-mdvy0osd/_audit/screenshots/vip-light-375.png)
- **严重级别**：P3（对比度，可接受但需关注）
- **建议**：按钮文字加 `text-shadow: 0 1px 2px rgba(0,0,0,.15)` 或按钮渐变加深一档。

### P3-05｜登录弹窗第三方登录按钮「!」占位

- **位置**：#authModal「或」下方三个圆形按钮
- **现象**：三个第三方登录按钮均显示「!」占位图标，未接入实际第三方登录（代码中 toast「第三方登录暂未接入」）。视觉上像错误状态，易引起用户困惑。
- **截图证据**：
  - [auth-dark-375.png](computer:///workspace/greentune-mdvy0osd/_audit/screenshots/auth-dark-375.png)
  - [auth-dark-768.png](computer:///workspace/greentune-mdvy0osd/_audit/screenshots/auth-dark-768.png)
- **严重级别**：P3（视觉一致性）
- **建议**：未接入前先隐藏这三个按钮，或改为「第三方登录即将上线」灰态占位。

---

## 三、已确认无问题项

| 检查项 | 结论 |
|---|---|
| 弹窗层级（z-index） | toast 130 > auth 90 > 其他弹窗 80，正确 |
| 弹窗圆角 | 统一大圆角（移动端约 24px，桌面 16–20px），自洽 |
| 弹窗阴影 | 深色主题有金色/青色柔光，浅色主题有中性阴影，方向一致 |
| 弹窗描边 | 1px 弱描边，深色 rgba(255,246,235,.1)，浅色更明显，可辨 |
| toast 空容器态 | #toasts childCount=0 时 display:none，不占位 |
| toast 有内容态 | 金色胶囊，999px 圆角，z-index 130 叠在所有弹窗上方 |
| 375/390 移动端溢出 | documentElement.scrollWidth = 375/390，无横向溢出 |
| 768/1440 桌面居中 | 弹窗水平居中，垂直居中偏上，无错位 |
| 浅色主题切换 | data-theme=light 切换后弹窗背景变白，描边/阴影适配 |
| SVIP（violet）皮肤 | 弹窗背景随皮肤色微调，无穿帮 |
| 双入口版本一致性 | Pages 与 Sealos 均命中 26 个 20261229a 戳 |

---

## 四、兼容性说明

- 本巡检在 Chrome DevTools 无头沙箱中完成，WebGL 不可用，3D 粒子歌词舞台（#stage）未实测。
- iOS Safari safe-area-inset 未在真机验证，P2-02 的安全区建议需真机回归。
- 截图均为视口截图（非全页），长列表弹窗内部滚动区域未逐屏覆盖。

---

## 五、截图清单（15 张）

| 文件 | 场景 |
|---|---|
| [keys-dark-375.png](computer:///workspace/greentune-mdvy0osd/_audit/screenshots/keys-dark-375.png) | 快捷键弹窗 · 375 深色 |
| [auth-dark-375.png](computer:///workspace/greentune-mdvy0osd/_audit/screenshots/auth-dark-375.png) | 登录弹窗 · 375 深色 |
| [vip-dark-375.png](computer:///workspace/greentune-mdvy0osd/_audit/screenshots/vip-dark-375.png) | VIP 弹窗 · 375 深色 |
| [vip-light-375.png](computer:///workspace/greentune-mdvy0osd/_audit/screenshots/vip-light-375.png) | VIP 弹窗 · 375 浅色 |
| [album-dark-375.png](computer:///workspace/greentune-mdvy0osd/_audit/screenshots/album-dark-375.png) | 专辑弹窗（空）· 375 深色 |
| [artist-dark-375.png](computer:///workspace/greentune-mdvy0osd/_audit/screenshots/artist-dark-375.png) | 艺人弹窗（空）· 375 深色 |
| [comment-dark-375.png](computer:///workspace/greentune-mdvy0osd/_audit/screenshots/comment-dark-375.png) | 评论弹窗（空）· 375 深色 |
| [playlist-dark-375.png](computer:///workspace/greentune-mdvy0osd/_audit/screenshots/playlist-dark-375.png) | 歌单弹窗（空）· 375 深色 |
| [toast-empty-375.png](computer:///workspace/greentune-mdvy0osd/_audit/screenshots/toast-empty-375.png) | toast 空容器 · 375 深色 |
| [toast-content-375.png](computer:///workspace/greentune-mdvy0osd/_audit/screenshots/toast-content-375.png) | toast 有内容 · 375 深色 |
| [vip-svip-390.png](computer:///workspace/greentune-mdvy0osd/_audit/screenshots/vip-svip-390.png) | VIP 弹窗 · 390 SVIP 紫 |
| [auth-dark-768.png](computer:///workspace/greentune-mdvy0osd/_audit/screenshots/auth-dark-768.png) | 登录弹窗 · 768 平板 |
| [keys-dark-1440.png](computer:///workspace/greentune-mdvy0osd/_audit/screenshots/keys-dark-1440.png) | 快捷键弹窗 · 1440 深色 |
| [keys-light-1440.png](computer:///workspace/greentune-mdvy0osd/_audit/screenshots/keys-light-1440.png) | 快捷键弹窗 · 1440 浅色 |
| [vip-svip-1440.png](computer:///workspace/greentune-mdvy0osd/_audit/screenshots/vip-svip-1440.png) | VIP 弹窗 · 1440 SVIP 紫 |
