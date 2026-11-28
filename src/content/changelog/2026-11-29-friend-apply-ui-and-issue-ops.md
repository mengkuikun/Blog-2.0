---
version: "v1.57.0"
date: 2026-11-29
time: "01:08"
type: feature
description: 重构友链页面双通道交互申请面板（FriendApply），打通 GitHub Issue-Ops 全自动审批流与连续失联友链墓碑半自动告警迁移机制
---

## 友链申请交互面板升级（[`FriendApply.astro`](file:///f:/GitHub/Blog-plus/src/components/features/FriendApply.astro)）

- **上排双栏展示与原位形变复制**：
  - 左栏「注意事项」明确互链公约与友链墓碑机制，底部「已了解，申请友链」悬浮切换青色高亮并平滑定位至表单；
  - 右栏「本站信息」支持整行悬浮高亮及点击复制，引入 [`CopyCheckIcon.astro`](file:///f:/GitHub/Blog-plus/src/components/common/CopyCheckIcon.astro) 实现点击「复制 ↔ 描边对勾」原位形变动画（2 秒自动复原），避免提示文字撑高布局。
- **实时预览与双通道提交**：
  - 左侧圆形头像、站点名称与简介实时随输入内容同步预览，头像异常自动兜底提示；
  - 表单主标题保持精炼不折行，提示示例仅在鼠标悬浮或聚焦输入框时淡入显示，并针对移动端（`<= 640px`）采用左右等宽对称按钮排布；
  - 提供 **「GitHub 自动审批」**（URL 参数自动预填 Issue 表单直达）与 **「填入评论区提交」**（自动写入下方 Waline 昵称/邮箱/网址/正文）双通道。

## GitHub Issue-Ops 全自动审批与墓碑闭环

- **4 重安全门禁与防刷限流**（[`.github/scripts/process-friend-request.cjs`](file:///f:/GitHub/Blog-plus/.github/scripts/process-friend-request.cjs)）：
  - 单用户未关闭申请限流、禁填本站主域名、网站与友链页同域名强制校验、防 SSRF 内网过滤、头像/网站可达性探测，以及精确 `<a href>` 反链校验（`fetch` 优先 + Playwright 兜底）；
  - 审批通过后自动生成序号 `.md` 文件并写入北京时间 `added: YYYY-MM-DD` 与 `group: other`，同时兼容 `FRIEND_BOT_TOKEN` 触发下游截屏；
  - 按纯域名查重拦截已收录站点，防止重复提交或覆写老友链数据。
- **连续失联告警与墓碑确认迁移**：
  - 升级 [`scripts/友链状态检测/index.mjs`](file:///f:/GitHub/Blog-plus/scripts/友链状态检测/index.mjs) 累计 `consecutiveDown` 连续失联周数；
  - 连续 4 周不可达时由 [`.github/scripts/notify-tombstones.cjs`](file:///f:/GitHub/Blog-plus/.github/scripts/notify-tombstones.cjs) 自动发起 `[友链失联提醒]` Issue；仅当仓库所有者本人回复 `同意` / `/墓碑` 时，才由 [`.github/workflows/friend-tombstone-confirm.yml`](file:///f:/GitHub/Blog-plus/.github/workflows/friend-tombstone-confirm.yml) 自动将其迁入 `src/content/tombstones/`，绝不私自下线友链。

