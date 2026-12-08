---
version: "v1.58.0"
date: 2026-12-08
time: "22:40"
type: feature
description: 重构原生 Svelte 5 文章评论区（支持多级树还原、圆角 L 形分支连线与节点折叠），并将留言板升级为极简零重叠叠层毛玻璃背板，全面打通全站登录态
---

## 文章评论区重构：原生 Svelte 5 + 多级圆角树形楼中楼

- **告别 `unpkg.com` 外链客户端，改由 `@waline/api` 原生驱动**（`src/components/comment/CommentSection.svelte`、`CommentComposer.svelte`、`CommentItem.svelte`、`CommentEmojiButton.svelte`、`CommentImageButton.svelte`、`src/styles/components/comment-section.css`）：
  - **保留梦酷专属「小剪刀跟随鼠标虚线分割线」**（`src/components/comment/index.astro`，并升级为 GPU `translate3d` 位移）；
  - **琉璃双层输入卡**：上浮毛玻璃输入卡支持 **Markdown 实时预览切换**、图床插图与 Waline 表情包；下挂可折叠 3 列身份条，保留 `id="waline"` 与 `name="nick/mail/link"` 完美兼容友链页「填入评论区提交」；
  - **多级树还原 + 圆角 L 形分支连线 + 一键折叠**：前端按 `pid` 将 Waline 扁平子回复还原为真实多级回复树，主评论大头像（`36px`）配逐级右缩进子评论小头像（`26px`），以纯 CSS 绘制平滑圆角 L 形弯钩连线且末项自动截断不拖尾；竖线嵌入 `⊖/⊕` 折叠圆钮（悬停高亮整支连线），并针对桌面（最多 4 级）与移动端（最多 2 级）限深防挤压；
  - **完整交互与治理能力**：支持桌面悬停轻量资料浮卡（站点/属地/浏览器/系统）、克制属地小标签、回复数展示、就地楼层回复、最新/最早/最热排序、点赞、管理员置顶/取消置顶切换、行内编辑、二次确认删除及管理员右上角三态分段审核条；补齐 Waline 原生 RSS 订阅入口（底部「订阅本文评论 / 订阅本站评论」与本人评论「订阅回复」图标）；`comment-section.css` 按需拆包不污染 `main.css`。

## 留言板升级：极简零重叠叠层毛玻璃背板 + 登录态互通

- **对称式双层毛玻璃交互**（`src/components/features/GuestbookChat.svelte`、`src/components/features/GuestbookChatComposer.svelte`、`src/components/features/GuestbookChatMessage.svelte`、`src/styles/components/guestbook-chat.css`）：
  - **完整保留 30px 高透毛玻璃主输入卡**：亮暗色延续 `blur(30px) saturate(1.8)` 模糊质感，升级为更柔和的 `1.35rem` 圆角、自动增高文本域、圆角引用条与发送键旁等宽字数计数，工具栏新增访客本地「显示/隐藏指纹信息」开关（`localStorage` 记忆）；
  - **三层无缝堆叠毛玻璃背板与抽屉**：上方零重叠贴合毛玻璃身份背板取代割裂的全屏 `<dialog>` 弹窗（3 列横排资料表单 + 自动防抖保存 + Waline 登录），「留言人 / 待审核留言」面板左右精准齐平并从背板后方丝滑弹起；
  - **行内编辑增强与登录态打通**（`src/utils/waline-auth.ts`、`src/utils/comment-api.ts`）：留言行内编辑新增插表情与传图按钮，保留全部管理员待审核抽屉与单条三态 Popover；统一读写全站 Waline 登录态与访客资料，留言板与文章评论区一次登录/填表全站实时同步。
