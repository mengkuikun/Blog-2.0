<script lang="ts">
import {
	Check,
	Globe,
	Heart,
	Laptop,
	LoaderCircle,
	MapPin,
	MessageSquareReply,
	Minus,
	Monitor,
	Pencil,
	Pin,
	Plus,
	Rss,
	Trash2,
	X,
} from "lucide-svelte";
import { tick } from "svelte";
import I18nKey from "@/i18n/i18nKey";
import { i18n } from "@/i18n/translation";
import type {
	CommentAuthUser,
	CommentNode,
	CommentProfile,
	CommentStatus,
} from "@/types/comment";
import {
	countDescendantReplies,
	formatCommentFullTime,
	formatCommentRelativeTime,
	formatSiteHost,
} from "@/utils/comment-api";
import { getGuestbookInitials } from "@/utils/guestbook-chat";
import CommentEmojiButton from "./CommentEmojiButton.svelte";
import CommentImageButton from "./CommentImageButton.svelte";
import Self from "./CommentItem.svelte";

interface Props {
	node: CommentNode;
	serverURL?: string;
	rootId?: number;
	depth?: number;
	authUser: CommentAuthUser | null;
	profile: CommentProfile;
	likedIds: Set<number>;
	activeReplyId: number | null;
	onToggleLike: (node: CommentNode) => void;
	onOpenReply: (targetId: number | null) => void;
	onSubmitReply: (
		target: CommentNode,
		rootId: number,
		content: string,
	) => Promise<boolean>;
	onEditSave: (node: CommentNode, content: string) => Promise<boolean>;
	onDelete: (node: CommentNode) => Promise<boolean>;
	onChangeStatus: (node: CommentNode, status: CommentStatus) => Promise<void>;
	onToggleSticky: (node: CommentNode) => Promise<void>;
	onRequestLogin: () => void;
}

let {
	node,
	serverURL = "",
	rootId,
	depth = 0,
	authUser,
	profile,
	likedIds,
	activeReplyId,
	onToggleLike,
	onOpenReply,
	onSubmitReply,
	onEditSave,
	onDelete,
	onChangeStatus,
	onToggleSticky,
	onRequestLogin,
}: Props = $props();

const MAX_INDENT_DEPTH = 3;
const STATUS_OPTIONS: Array<{ value: CommentStatus; label: I18nKey }> = [
	{ value: "approved", label: I18nKey.cmStatusApproved },
	{ value: "waiting", label: I18nKey.cmStatusWaiting },
	{ value: "spam", label: I18nKey.cmStatusSpam },
];

let collapsed = $state(false);
let branchHighlighted = $state(false);
let isEditing = $state(false);
let editDraft = $state("");
let editError = $state("");
let isSavingEdit = $state(false);
let confirmingDelete = $state(false);
let isDeleting = $state(false);
let isStatusBusy = $state(false);
let isStickyBusy = $state(false);
let replyDraft = $state("");
let replyError = $state("");
let isReplying = $state(false);
let replyTextarea = $state<HTMLTextAreaElement | null>(null);
let editTextarea = $state<HTMLTextAreaElement | null>(null);

const isReply = $derived(depth > 0);
const effectiveRootId = $derived(rootId ?? node.objectId);
const isAdmin = $derived(authUser?.type === "administrator");
const isOwnComment = $derived(
	Boolean(
		authUser?.token &&
			typeof node.author.userId === "number" &&
			node.author.userId === authUser.objectId,
	),
);
const canManage = $derived(
	Boolean(authUser?.token && (isAdmin || isOwnComment)),
);
const replyRssUrl = $derived(
	isOwnComment && serverURL && typeof node.author.userId === "number"
		? `${serverURL}/api/comment/rss?user_id=${encodeURIComponent(String(node.author.userId))}`
		: "",
);
const isLiked = $derived(likedIds.has(node.objectId));
const hasChildren = $derived(node.children.length > 0);
const totalDescendants = $derived(countDescendantReplies(node));
const flattenChildren = $derived(depth >= MAX_INDENT_DEPTH);
const isReplyOpen = $derived(activeReplyId === node.objectId);
const initials = $derived(getGuestbookInitials(node.author.nick));
const timeLabel = $derived(formatCommentRelativeTime(node.createdAt));
const timeTitle = $derived(formatCommentFullTime(node.createdAt));
const siteHost = $derived(formatSiteHost(node.author.link));
const hasProfileInfo = $derived(
	Boolean(
		node.author.link ||
			node.author.addr ||
			node.author.browser ||
			node.author.os,
	),
);
const replyIdentityName = $derived(
	authUser?.display_name || profile.nick.trim() || i18n(I18nKey.gbNotLoggedIn),
);

$effect(() => {
	if (isReplyOpen) {
		void tick().then(() => replyTextarea?.focus());
	}
});

async function startEdit() {
	editDraft = node.orig;
	editError = "";
	isEditing = true;
	confirmingDelete = false;
	await tick();
	editTextarea?.focus();
}

async function saveEdit() {
	const trimmed = editDraft.trim();
	if (trimmed.length < 2) {
		editError = i18n(I18nKey.cmMinLengthError);
		return;
	}
	isSavingEdit = true;
	editError = "";
	try {
		const ok = await onEditSave(node, trimmed);
		if (ok) isEditing = false;
	} catch (err) {
		editError = err instanceof Error ? err.message : i18n(I18nKey.cmEditFailed);
	} finally {
		isSavingEdit = false;
	}
}

async function handleDelete() {
	isDeleting = true;
	try {
		await onDelete(node);
	} finally {
		isDeleting = false;
		confirmingDelete = false;
	}
}

async function handleStatusChange(nextStatus: CommentStatus) {
	if (isStatusBusy || node.status === nextStatus) return;
	isStatusBusy = true;
	try {
		await onChangeStatus(node, nextStatus);
	} finally {
		isStatusBusy = false;
	}
}

async function handleStickyToggle() {
	if (isStickyBusy) return;
	isStickyBusy = true;
	try {
		await onToggleSticky(node);
	} finally {
		isStickyBusy = false;
	}
}

function insertIntoReply(snippet: string) {
	replyDraft = replyDraft ? `${replyDraft} ${snippet}` : snippet;
	void tick().then(() => replyTextarea?.focus());
}

async function submitInlineReply() {
	const trimmed = replyDraft.trim();
	if (trimmed.length < 2) {
		replyError = i18n(I18nKey.cmMinLengthError);
		return;
	}
	if (!authUser && profile.nick.trim().length < 2) {
		replyError = i18n(I18nKey.cmFillProfileFirst);
		return;
	}
	isReplying = true;
	replyError = "";
	try {
		const ok = await onSubmitReply(node, effectiveRootId, trimmed);
		if (ok) {
			replyDraft = "";
			collapsed = false;
			onOpenReply(null);
		}
	} catch (err) {
		replyError =
			err instanceof Error ? err.message : i18n(I18nKey.cmReplyFailed);
	} finally {
		isReplying = false;
	}
}
</script>

<article
	id={`comment-${node.objectId}`}
	class="cm-comment"
	class:cm-comment--reply={isReply}
	class:cm-comment--has-children={hasChildren && !collapsed}
	class:cm-comment--branch-hover={branchHighlighted}
	data-depth={depth}
>
	<div class="cm-comment-main">
		<!-- 左侧头像 + 可折叠树干竖线 -->
		<div class="cm-rail">
			<span class="cm-avatar" class:cm-avatar--sm={isReply}>
				<span class="cm-avatar__fallback" aria-hidden="true">{initials}</span>
				{#if node.author.avatar}
					<img
						src={node.author.avatar}
						alt=""
						loading="lazy"
						referrerpolicy="no-referrer"
						onerror={(event) =>
							((event.currentTarget as HTMLImageElement).style.display = "none")}
					/>
				{/if}
			</span>

			{#if hasChildren}
				<button
					type="button"
					class="cm-rail__toggle"
					class:is-collapsed={collapsed}
					onclick={() => (collapsed = !collapsed)}
					onmouseenter={() => (branchHighlighted = true)}
					onmouseleave={() => (branchHighlighted = false)}
					aria-expanded={!collapsed}
					aria-label={collapsed
						? `展开 ${totalDescendants} 条回复`
						: "折叠子回复"}
					title={collapsed
						? `展开 ${totalDescendants} 条回复`
						: "折叠子回复"}
				>
					{#if collapsed}
						<Plus size={10} strokeWidth={2.5} aria-hidden="true" />
					{:else}
						<Minus size={10} strokeWidth={2.5} aria-hidden="true" />
					{/if}
				</button>
			{/if}
		</div>

		<div class="cm-body">
			<header class="cm-head">
				<div class="cm-identity">
					{#if node.sticky && !isReply}
						<span class="cm-badge cm-badge--sticky">{i18n(I18nKey.cmPinned)}</span>
					{/if}

					<span class="cm-author-wrap">
						{#if node.author.link}
							<a
								class="cm-name cm-name--link"
								href={node.author.link}
								target="_blank"
								rel="nofollow noopener noreferrer"
								title={i18n(I18nKey.gbVisitSiteTitle).replace(
									"{nick}",
									node.author.nick,
								)}
							>
								{node.author.nick}
							</a>
						{:else}
							<span class="cm-name">{node.author.nick}</span>
						{/if}

						{#if hasProfileInfo}
							<div class="cm-profile" role="tooltip">
								{#if node.author.link}
									<a
										class="cm-profile__row cm-profile__row--link"
										href={node.author.link}
										target="_blank"
										rel="nofollow noopener noreferrer"
									>
										<Globe size={13} aria-hidden="true" />
										<span class="cm-profile__label">{i18n(I18nKey.gbLink)}</span>
										<span class="cm-profile__value">{siteHost}</span>
									</a>
								{/if}
								{#if node.author.addr}
									<span class="cm-profile__row">
										<MapPin size={13} aria-hidden="true" />
										<span class="cm-profile__label">{i18n(I18nKey.cmLocation)}</span>
										<span class="cm-profile__value">{node.author.addr}</span>
									</span>
								{/if}
								{#if node.author.browser}
									<span class="cm-profile__row">
										<Monitor size={13} aria-hidden="true" />
										<span class="cm-profile__label">{i18n(I18nKey.cmBrowser)}</span>
										<span class="cm-profile__value">{node.author.browser}</span>
									</span>
								{/if}
								{#if node.author.os}
									<span class="cm-profile__row">
										<Laptop size={13} aria-hidden="true" />
										<span class="cm-profile__label">{i18n(I18nKey.cmOs)}</span>
										<span class="cm-profile__value">{node.author.os}</span>
									</span>
								{/if}
							</div>
						{/if}
					</span>

					{#if node.author.isAdmin}
						<span class="cm-badge cm-badge--role">{i18n(I18nKey.gbAdmin)}</span>
					{/if}
					{#if node.author.label}
						<span class="cm-badge">{node.author.label}</span>
					{/if}
					{#if node.author.addr}
						<span class="cm-addr-tag">{node.author.addr}</span>
					{/if}
					{#if node.status === "waiting"}
						<span class="cm-badge cm-badge--waiting">
							{i18n(I18nKey.gbPendingReview)}
						</span>
					{:else if node.status === "spam"}
						<span class="cm-badge cm-badge--spam">{i18n(I18nKey.gbStatusSpam)}</span>
					{/if}
				</div>

				{#if isAdmin && !isEditing}
					<div class="cm-status" role="group" aria-label="审核状态">
						{#each STATUS_OPTIONS as opt (opt.value)}
							<button
								type="button"
								class="cm-status__btn"
								class:is-current={node.status === opt.value}
								data-status={opt.value}
								disabled={isStatusBusy || node.status === opt.value}
								onclick={() => void handleStatusChange(opt.value)}
							>
								{i18n(opt.label)}
							</button>
						{/each}
					</div>
				{/if}
			</header>

			{#if isReply && node.replyToNick && depth >= MAX_INDENT_DEPTH}
				<div class="cm-reply-to">
					{i18n(I18nKey.cmReplyToPrefix)} @{node.replyToNick}
				</div>
			{/if}

			{#if isEditing}
				<div class="cm-edit">
					<textarea
						bind:this={editTextarea}
						class="cm-edit__input"
						bind:value={editDraft}
						rows="3"
						disabled={isSavingEdit}
					></textarea>
					<div class="cm-edit__bar">
						{#if editError}
							<span class="cm-edit__error">{editError}</span>
						{/if}
						<button
							type="button"
							class="cm-edit__cancel"
							onclick={() => (isEditing = false)}
							disabled={isSavingEdit}
						>
							<X size={13} aria-hidden="true" />
							<span>{i18n(I18nKey.cancel)}</span>
						</button>
						<button
							type="button"
							class="cm-edit__save"
							onclick={() => void saveEdit()}
							disabled={isSavingEdit}
						>
							{#if isSavingEdit}
								<LoaderCircle class="is-spinning" size={13} aria-hidden="true" />
							{:else}
								<Check size={13} aria-hidden="true" />
							{/if}
							<span>{isSavingEdit ? i18n(I18nKey.saving) : i18n(I18nKey.save)}</span>
						</button>
					</div>
				</div>
			{:else}
				<div class="cm-content">{@html node.html}</div>
			{/if}

			{#if !isEditing}
				<div class="cm-actions">
					<time
						class="cm-time"
						datetime={new Date(node.createdAt).toISOString()}
						title={timeTitle}
					>
						{timeLabel}
					</time>

					<button
						type="button"
						class="cm-action"
						class:is-liked={isLiked}
						onclick={() => onToggleLike(node)}
						aria-pressed={isLiked}
						aria-label={i18n(I18nKey.cmLike)}
					>
						<Heart size={13} aria-hidden="true" />
						{#if node.likes > 0}
							<span class="cm-action__count">{node.likes}</span>
						{/if}
					</button>

					<button
						type="button"
						class="cm-action"
						class:is-active={isReplyOpen}
						onclick={() => onOpenReply(isReplyOpen ? null : node.objectId)}
					>
						<MessageSquareReply size={13} aria-hidden="true" />
						<span>{isReplyOpen ? i18n(I18nKey.cancel) : i18n(I18nKey.cmReply)}</span>
						{#if !isReplyOpen && totalDescendants > 0}
							<span class="cm-action__count">{totalDescendants}</span>
						{/if}
					</button>

					{#if canManage}
						<div class="cm-actions__tools">
							{#if isAdmin && !isReply}
								<button
									type="button"
									class="cm-action cm-action--pin"
									class:is-active={node.sticky}
									onclick={() => void handleStickyToggle()}
									disabled={isStickyBusy}
									title={node.sticky ? i18n(I18nKey.cmUnpin) : i18n(I18nKey.cmPin)}
								>
									{#if isStickyBusy}
										<LoaderCircle class="is-spinning" size={13} aria-hidden="true" />
									{:else}
										<Pin size={13} aria-hidden="true" />
									{/if}
									<span>{node.sticky ? i18n(I18nKey.cmUnpin) : i18n(I18nKey.cmPin)}</span>
								</button>
							{/if}
							{#if replyRssUrl}
								<a
									class="cm-action cm-action--rss"
									href={replyRssUrl}
									target="_blank"
									rel="noopener noreferrer"
									title={i18n(I18nKey.cmSubReplies)}
									aria-label={i18n(I18nKey.cmSubReplies)}
								>
									<Rss size={13} aria-hidden="true" />
								</a>
							{/if}
							<button
								type="button"
								class="cm-action"
								onclick={() => void startEdit()}
								title={i18n(I18nKey.gbEditMessage)}
							>
								<Pencil size={13} aria-hidden="true" />
							</button>
							{#if confirmingDelete}
								<span class="cm-confirm">
									<button
										type="button"
										class="cm-confirm__danger"
										onclick={() => void handleDelete()}
										disabled={isDeleting}
									>
										{isDeleting ? "…" : i18n(I18nKey.deleteLabel)}
									</button>
									<button
										type="button"
										class="cm-confirm__cancel"
										onclick={() => (confirmingDelete = false)}
										disabled={isDeleting}
									>
										{i18n(I18nKey.cancel)}
									</button>
								</span>
							{:else}
								<button
									type="button"
									class="cm-action cm-action--danger"
									onclick={() => (confirmingDelete = true)}
									title={i18n(I18nKey.gbDeleteMessage)}
								>
									<Trash2 size={13} aria-hidden="true" />
								</button>
							{/if}
						</div>
					{/if}
				</div>
			{/if}

			{#if hasChildren && collapsed}
				<button
					type="button"
					class="cm-collapsed-pill"
					onclick={() => (collapsed = false)}
				>
					<Plus size={12} aria-hidden="true" />
					<span>展开 {totalDescendants} 条回复</span>
				</button>
			{/if}

			<!-- 就地楼层回复框 -->
			{#if isReplyOpen}
				<div class="cm-inline-reply">
					<div class="cm-inline-reply__identity">
						<span>
							{i18n(I18nKey.cmReplyToPrefix)} <strong>@{node.author.nick}</strong>
						</span>
						<span class="cm-sep" aria-hidden="true">·</span>
						<span class="cm-inline-reply__name">{replyIdentityName}</span>
						{#if !authUser && profile.nick.trim().length < 2}
							<button
								type="button"
								class="cm-inline-reply__login"
								onclick={onRequestLogin}
							>
								{i18n(I18nKey.login)}
							</button>
						{/if}
					</div>

					<textarea
						bind:this={replyTextarea}
						class="cm-inline-reply__input"
						bind:value={replyDraft}
						rows="2"
						disabled={isReplying}
						placeholder={i18n(I18nKey.cmInlineReplyPlaceholder).replace(
							"{nick}",
							node.author.nick,
						)}
						onkeydown={(event) => {
							if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
								event.preventDefault();
								void submitInlineReply();
							}
						}}
					></textarea>

					<div class="cm-inline-reply__bar">
						<div class="cm-inline-reply__tools">
							<CommentImageButton
								disabled={isReplying}
								onInsert={insertIntoReply}
								onError={(m) => (replyError = m)}
							/>
							<CommentEmojiButton
								disabled={isReplying}
								onInsert={insertIntoReply}
							/>
						</div>

						<div class="cm-inline-reply__actions">
							{#if replyError}
								<span class="cm-inline-reply__error">{replyError}</span>
							{/if}
							<button
								type="button"
								class="cm-inline-reply__cancel"
								onclick={() => onOpenReply(null)}
								disabled={isReplying}
							>
								{i18n(I18nKey.cancel)}
							</button>
							<button
								type="button"
								class="cm-inline-reply__send"
								onclick={() => void submitInlineReply()}
								disabled={isReplying || !replyDraft.trim()}
							>
								{#if isReplying}
									<LoaderCircle class="is-spinning" size={13} aria-hidden="true" />
								{/if}
								<span>{i18n(I18nKey.send)}</span>
							</button>
						</div>
					</div>
				</div>
			{/if}
		</div>
	</div>

	<!-- B站/Reddit 风格逐级右缩进圆角 L 形分支楼中楼 -->
	{#if hasChildren && !collapsed}
		<div
			class="cm-replies"
			class:cm-replies--from-root={!isReply}
			class:cm-replies--flat={flattenChildren}
		>
			{#each node.children as child (child.objectId)}
				<div class="cm-reply-node">
					<Self
						node={child}
						{serverURL}
						rootId={effectiveRootId}
						depth={depth + 1}
						{authUser}
						{profile}
						{likedIds}
						{activeReplyId}
						{onToggleLike}
						{onOpenReply}
						{onSubmitReply}
						{onEditSave}
						{onDelete}
						{onChangeStatus}
						{onToggleSticky}
						{onRequestLogin}
					/>
				</div>
			{/each}
		</div>
	{/if}
</article>
