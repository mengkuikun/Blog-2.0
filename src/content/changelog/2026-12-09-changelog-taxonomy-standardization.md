---
version: "v1.58.1"
date: 2026-12-09
time: "00:15"
type: refactor
description: 规范更新日志六类标签体系（新功能/优化/重构/样式/修复/维护），恢复图谱六色圆点与弹窗配色并统一全部历史日志标准标题
---

## 重构与优化

- **统一更新日志 6 类标准标签并恢复全彩配色**（`src/content.config.ts`、`src/utils/changelog.ts`、`src/components/about/ChangelogGraph.astro`、`src/styles/components/about-changelog.css`）：
  - 将 `ChangelogType` 统一对齐至与 Git 提交规范完全同名的 6 类体系：`feat`（新功能·青绿）/ `perf`（优化·天蓝）/ `refactor`（重构·橙）/ `style`（样式·紫）/ `fix`（修复·红）/ `chore`（维护·灰蓝），补齐 5 套语言文件新键，恢复图谱卡片与详情弹窗的彩色圆点与标签颜色；
  - 保留对上游 83 篇归档日志旧枚举（`feature`→`feat`、`improvement`→`perf`、`removal`→`chore`）的无缝兼容与自动归一化，确保 `/changelog/upstream/` 原版图谱分馆同步呈现清晰分类；
  - 修复 5 列更新日志卡片在中等视口下类型标签与日期竖排拆字的排版问题。

## 维护与归档

- **梳理全部 33 篇历史更新日志并立规**（`src/content/changelog/*.md`、`CLAUDE.md`、`AGENTS.md`）：
  - 逐篇校准历史日志的 `type` 分类（新功能 13 / 优化 3 / 重构 5 / 样式 3 / 修复 8 / 维护 2），并将正文二级标题统一收口为 6 个固定标准标题（`## 新功能`、`## 性能与体验优化`、`## 重构与优化`、`## 样式调整`、`## 问题修复`、`## 维护与归档`）；
  - 在 `CLAUDE.md` §21 补充面向 AI 与 Fork 贡献者的零歧义「标签选型决策表 + 混合改动优先级规则」，并在 `AGENTS.md` 更新入口提示。
