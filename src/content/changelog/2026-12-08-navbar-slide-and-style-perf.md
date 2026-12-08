---
version: "v1.57.1"
date: 2026-12-08
time: "14:00"
type: improvement
description: 全面治理顶部导航栏白色滑块掉帧问题：根除页脚每秒全页样式核爆、消除导航悬停同步回流、暂停隐藏资料卡空转动画并完成 14 份页面专属 CSS 按页拆包
---

## 导航栏滑动与全站样式重算深度优化

- **根除每秒一次的全页面 `:has()` 样式重算核爆**（`src/components/layout/Footer.astro:167`、`src/styles/components/theme-transition.css:91`）：
  - 原页脚运行时间计时器每秒调用 `innerHTML` 销毁并重建 4 个 `<span>` 节点，触发挂在 `html` / `body` / `#main-grid` 上的 `:has()` 规则与 `MutationObserver`，导致每 1 秒全页重算 1,400~2,100+ 个 DOM 节点（耗时 18~60ms）；
  - 改为静态 `<span>` 仅更新 `.textContent`，配合 `IntersectionObserver` 与 `visibilitychange` 在页脚离开视口或标签页隐藏时暂停更新，并清理 `theme-transition.css` 中两条冗余 `body:has(#wallpaper-wrapper)` 规则。
- **消除导航栏悬停读写交替回流并启用 GPU 合成位移**（`src/components/layout/Navbar.astro:186`、`src/utils/navbar-dropdown-controller.ts:104`、`src/styles/layout/navbar-new.css:299`、`src/styles/layout/dropdown-menu.css:70`）：
  - 在初始化、`resize`、`fontsLoaded` 与 `ResizeObserver` 时集中缓存导航项坐标与下拉内容页宽高，悬停滑动期间做到零 `getBoundingClientRect()`、零 `offsetWidth/offsetHeight` 读取；
  - 白色高亮滑块 `.navbar-hover-highlight` 位移由 `left/top` 改为 `transform: translate3d(...)` 并移除无效的 `will-change: left, width`；共享下拉面板及箭头位移亦通过 `--dropdown-x` / `--arrow-x` 走纯 `transform` 合成，并用 `requestAnimationFrame` 替代收起态打开时的 `void offsetWidth` 强制同步回流。
- **停止隐藏资料卡 50 个脉冲动画后台空转**（`src/styles/layout/navbar-profile-card.css:486`）：
  - 将 `profile-card-pulse` 骨架脉冲限定为仅在 `.navbar-profile-dropdown.is-open` 展开态生效，消除隐藏态每帧大量无效样式失效。
- **按页拆包 14 份专属 CSS、去重外部字体并升级 Swup 切页链路**（`src/styles/main.css:1`、`src/layouts/Layout.astro:201`、`src/utils/progress-bar.ts:1`、`src/utils/swup-css-prefetch.ts:1`、`astro.config.mjs:71`）：
  - 将 `article-list`、`music-visualizer`、`guestbook-chat`、`notebooks`、`movies-games`、`about-changelog`、`post-hero` 及 7 份 `home-*` 专属样式从 `main.css` 摘出，改由消费页面与组件按需 `import`；
  - 移除 `Layout.astro` 中与 `FontManager.astro` 重复的霞鹜文楷 `<link>`；
  - 切页进度条改用 WAAPI（`transform: scaleX` + `opacity`）去掉 `void offsetWidth` 强制重排，Swup 预载收敛为 `{ hover: true, visible: false }` 并新增 `swup-css-prefetch.ts` 悬停预取按页拆包样式表。
- **修复生产构建后留言板输入栏及全站磨砂玻璃失效变透明**（`src/styles/components/guestbook-chat.css:1222` 等全站 20 份文件共 41 处）：
  - 排查定位：并非 EdgeOne 构建脚本问题，而是 `pnpm build` 使用的 LightningCSS（1.32）在压缩时遇到「标准 `backdrop-filter` 在前、`-webkit-backdrop-filter` 在后」会删掉标准 `backdrop-filter` 仅保留 `-webkit-` 前缀，导致 Chrome/Edge/Firefox 生产环境 `backdrop-filter: none`；叠加本站 `--card-bg: transparent`，`var(--card-bg, #ffffff)` 不会触发 `#ffffff` 回退，使留言板输入栏在亮色模式下彻底透明；
  - 修复方案：全站 20 份文件共 41 处统一调整为 `-webkit-backdrop-filter` 在前、标准 `backdrop-filter` 在后，并将 `guestbook-chat.css` 中 5 处亮色磨砂背景由 `var(--card-bg, #ffffff)` 改为语义实色令牌 `var(--float-panel-bg)`。
