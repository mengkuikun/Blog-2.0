<script lang="ts">
import "@/styles/components/comment-section.css";
import {
	AlertCircle,
	ChevronDown,
	LoaderCircle,
	MessageSquareText,
	RotateCcw,
	Rss,
} from "lucide-svelte";
import { onMount } from "svelte";
import I18nKey from "@/i18n/i18nKey";
import { i18n } from "@/i18n/translation";
import type {
	CommentAuthUser,
	CommentNode,
	CommentProfile,
	CommentSortBy,
	CommentStatus,
} from "@/types/comment";
import {
	countDescendantReplies,
	fetchCommentsPage,
	getCommentErrorMessage,
	getWalineLoginMode,
	getWalineServerURL,
	insertReplyIntoTree,
	loadLikedCommentIds,
	removeComment,
	saveLikedCommentIds,
	submitComment,
	toggleLikeComment,
	triggerWalineLogin,
	updateCommentContent,
	updateCommentStatus,
	updateCommentSticky,
} from "@/utils/comment-api";
import {
	AUTH_CHANGED_EVENT,
	loadSharedAuthUser,
	loadSharedProfile,
	PROFILE_CHANGED_EVENT,
	saveSharedAuthUser,
	saveSharedProfile,
} from "@/utils/waline-auth";
import CommentComposer from "./CommentComposer.svelte";
import CommentItem from "./CommentItem.svelte";

interface Props {
	path: string;
}

let { path }: Props = $props();

const PAGE_SIZE = 10;
const SORT_OPTIONS: Array<{ value: CommentSortBy; label: I18nKey }> = [
	{ value: "insertedAt_desc", label: I18nKey.cmSortLatest },
	{ value: "insertedAt_asc", label: I18nKey.cmSortOldest },
	{ value: "like_desc", label: I18nKey.cmSortHottest },
];

const serverURL = getWalineServerURL();
const normalizedServerURL = serverURL.replace(/\/+$/u, "");
const loginMode = getWalineLoginMode();

let items = $state<CommentNode[]>([]);
let totalCount = $state(0);
let page = $state(1);
let totalPages = $state(1);
let sortBy = $state<CommentSortBy>("insertedAt_desc");
let isLoading = $state(true);
let isLoadingMore = $state(false);
let loadError = $state("");
let draft = $state("");
let composerError = $state("");
let isSending = $state(false);
let isLoggingIn = $state(false);
let activeReplyId = $state<number | null>(null);
let profile = $state<CommentProfile>({ nick: "", mail: "", link: "" });
let authUser = $state<CommentAuthUser | null>(null);
let likedIds = $state<Set<number>>(new Set());
let abortController: AbortController | null = null;

const hasMore = $derived(page < totalPages);
const postRssUrl = $derived(
	normalizedServerURL
		? `${normalizedServerURL}/api/comment/rss?path=${encodeURIComponent(path)}`
		: "",
);
const siteRssUrl = $derived(
	normalizedServerURL ? `${normalizedServerURL}/api/comment/rss` : "",
);
const countLabel = $derived(
	i18n(I18nKey.cmCountLabel).replace("{count}", String(totalCount)),
);

async function loadPage(nextPage: number, append: boolean) {
	if (!serverURL) {
		isLoading = false;
		loadError = "";
		return;
	}
	abortController?.abort();
	abortController = new AbortController();

	if (append) isLoadingMore = true;
	else {
		isLoading = true;
		loadError = "";
	}

	try {
		const res = await fetchCommentsPage({
			path,
			page: nextPage,
			pageSize: PAGE_SIZE,
			sortBy,
			token: authUser?.token,
			signal: abortController.signal,
		});
		totalCount = res.count;
		page = res.page;
		totalPages = res.totalPages;
		if (append) {
			const seen = new Set(items.map((item) => item.objectId));
			const incoming = res.items.filter((item) => !seen.has(item.objectId));
			items = [...items, ...incoming];
		} else {
			items = res.items;
		}
	} catch (err) {
		const msg = getCommentErrorMessage(err);
		if (msg) {
			if (append) composerError = msg;
			else loadError = msg;
		}
	} finally {
		isLoading = false;
		isLoadingMore = false;
	}
}

function handleProfileChange(next: CommentProfile) {
	profile = next;
	saveSharedProfile(next);
}

async function handleLogin() {
	if (isLoggingIn || !serverURL) return;
	isLoggingIn = true;
	composerError = "";
	try {
		const user = await triggerWalineLogin();
		authUser = user;
		saveSharedAuthUser(user);
		await loadPage(1, false);
	} catch (err) {
		const msg = getCommentErrorMessage(err);
		if (msg) composerError = msg;
	} finally {
		isLoggingIn = false;
	}
}

function handleLogout() {
	authUser = null;
	saveSharedAuthUser(null);
	void loadPage(1, false);
}

async function handleSendRoot(): Promise<boolean> {
	const content = draft.trim();
	if (content.length < 2) {
		composerError = i18n(I18nKey.cmMinLengthError);
		return false;
	}
	isSending = true;
	composerError = "";
	try {
		const created = await submitComment({
			path,
			content,
			profile,
			authUser,
		});
		draft = "";
		if (sortBy === "insertedAt_asc") {
			items = [...items, created];
		} else {
			const pinned = items.filter((item) => item.sticky);
			const regular = items.filter((item) => !item.sticky);
			items = [...pinned, created, ...regular];
		}
		totalCount += 1;
		return true;
	} catch (err) {
		composerError = getCommentErrorMessage(err);
		return false;
	} finally {
		isSending = false;
	}
}

async function handleSubmitReply(
	target: CommentNode,
	rootId: number,
	content: string,
): Promise<boolean> {
	const created = await submitComment({
		path,
		content,
		profile,
		authUser,
		pid: target.objectId,
		rid: rootId,
		at: target.author.nick,
	});
	items = insertReplyIntoTree(items, rootId, target.objectId, created);
	totalCount += 1;
	return true;
}

function mapTree(
	nodes: CommentNode[],
	updater: (node: CommentNode) => CommentNode | null,
): CommentNode[] {
	const result: CommentNode[] = [];
	for (const node of nodes) {
		const next = updater(node);
		if (!next) continue;
		result.push({
			...next,
			children: mapTree(next.children, updater),
		});
	}
	return result;
}

async function handleToggleLike(target: CommentNode) {
	const alreadyLiked = likedIds.has(target.objectId);
	const nextLiked = !alreadyLiked;
	const nextSet = new Set(likedIds);
	if (nextLiked) nextSet.add(target.objectId);
	else nextSet.delete(target.objectId);
	likedIds = nextSet;
	saveLikedCommentIds(nextSet);

	const delta = nextLiked ? 1 : -1;
	items = mapTree(items, (n) =>
		n.objectId === target.objectId
			? { ...n, likes: Math.max(0, n.likes + delta) }
			: n,
	);

	try {
		await toggleLikeComment({
			objectId: target.objectId,
			like: nextLiked,
			token: authUser?.token,
		});
	} catch {
		// 失败回滚
		const rollback = new Set(likedIds);
		if (alreadyLiked) rollback.add(target.objectId);
		else rollback.delete(target.objectId);
		likedIds = rollback;
		saveLikedCommentIds(rollback);
		items = mapTree(items, (n) =>
			n.objectId === target.objectId
				? { ...n, likes: Math.max(0, n.likes - delta) }
				: n,
		);
	}
}

async function handleEditSave(
	target: CommentNode,
	content: string,
): Promise<boolean> {
	if (!authUser?.token) return false;
	const updated = await updateCommentContent({
		objectId: target.objectId,
		content,
		token: authUser.token,
	});
	items = mapTree(items, (n) =>
		n.objectId === target.objectId
			? { ...n, html: updated.html, orig: updated.orig }
			: n,
	);
	return true;
}

async function handleDelete(target: CommentNode): Promise<boolean> {
	if (!authUser?.token) return false;
	try {
		await removeComment({
			objectId: target.objectId,
			token: authUser.token,
		});
		const removedCount = 1 + countDescendantReplies(target);
		items = mapTree(items, (n) => (n.objectId === target.objectId ? null : n));
		totalCount = Math.max(0, totalCount - removedCount);
		return true;
	} catch (err) {
		composerError = getCommentErrorMessage(err);
		return false;
	}
}

async function handleChangeStatus(target: CommentNode, status: CommentStatus) {
	if (!authUser?.token) return;
	try {
		await updateCommentStatus({
			objectId: target.objectId,
			status,
			token: authUser.token,
		});
		items = mapTree(items, (n) =>
			n.objectId === target.objectId ? { ...n, status } : n,
		);
	} catch (err) {
		composerError = getCommentErrorMessage(err);
	}
}

async function handleToggleSticky(target: CommentNode) {
	if (!authUser?.token) return;
	const nextSticky = !target.sticky;
	composerError = "";
	try {
		await updateCommentSticky({
			objectId: target.objectId,
			sticky: nextSticky,
			token: authUser.token,
		});
		items = items
			.map((n) =>
				n.objectId === target.objectId ? { ...n, sticky: nextSticky } : n,
			)
			.sort((a, b) => {
				const stickyDiff = Number(b.sticky) - Number(a.sticky);
				if (stickyDiff !== 0) return stickyDiff;
				if (sortBy === "insertedAt_asc") return a.createdAt - b.createdAt;
				if (sortBy === "like_desc") return b.likes - a.likes;
				return b.createdAt - a.createdAt;
			});
	} catch (err) {
		composerError = getCommentErrorMessage(err);
	}
}

function handleSortChange(nextSort: CommentSortBy) {
	if (sortBy === nextSort) return;
	sortBy = nextSort;
	void loadPage(1, false);
}

onMount(() => {
	profile = loadSharedProfile();
	authUser = loadSharedAuthUser();
	likedIds = loadLikedCommentIds();

	const onAuthChanged = (event: Event) => {
		const nextUser = (event as CustomEvent<CommentAuthUser | null>).detail;
		authUser = nextUser ?? null;
	};
	const onProfileChanged = (event: Event) => {
		const nextProfile = (event as CustomEvent<CommentProfile>).detail;
		if (nextProfile) profile = nextProfile;
	};
	window.addEventListener(AUTH_CHANGED_EVENT, onAuthChanged);
	window.addEventListener(PROFILE_CHANGED_EVENT, onProfileChanged);

	void loadPage(1, false);

	return () => {
		abortController?.abort();
		window.removeEventListener(AUTH_CHANGED_EVENT, onAuthChanged);
		window.removeEventListener(PROFILE_CHANGED_EVENT, onProfileChanged);
	};
});
</script>

<div id="waline" class="cm-section" aria-label={i18n(I18nKey.commentSection)}>
	{#if !serverURL}
		<div class="cm-state">
			<MessageSquareText size={28} aria-hidden="true" />
			<p>{i18n(I18nKey.commentNotConfigured)}</p>
		</div>
	{:else}
		<CommentComposer
			{profile}
			{authUser}
			{draft}
			error={composerError}
			{isSending}
			loggingIn={isLoggingIn}
			{loginMode}
			onProfileChange={handleProfileChange}
			onDraftChange={(val) => (draft = val)}
			onLogin={() => void handleLogin()}
			onLogout={handleLogout}
			onSend={handleSendRoot}
			onError={(msg) => (composerError = msg)}
		/>

		<div class="cm-toolbar">
			<h3 class="cm-toolbar__count">
				{isLoading ? i18n(I18nKey.commentSection) : countLabel}
			</h3>
			<div class="cm-sort" role="group" aria-label="排序方式">
				{#each SORT_OPTIONS as opt (opt.value)}
					<button
						type="button"
						class="cm-sort__item"
						class:is-active={sortBy === opt.value}
						onclick={() => handleSortChange(opt.value)}
					>
						{i18n(opt.label)}
					</button>
				{/each}
			</div>
		</div>

		{#if isLoading}
			<div class="cm-skeleton" aria-busy="true">
				{#each [1, 2, 3] as idx (idx)}
					<div class="cm-skeleton__row">
						<div class="cm-skeleton__avatar"></div>
						<div class="cm-skeleton__copy">
							<div class="cm-skeleton__line cm-skeleton__line--short"></div>
							<div class="cm-skeleton__line"></div>
							<div class="cm-skeleton__line cm-skeleton__line--half"></div>
						</div>
					</div>
				{/each}
			</div>
		{:else if loadError}
			<div class="cm-state" role="alert">
				<AlertCircle size={26} aria-hidden="true" />
				<p>{loadError}</p>
				<button
					type="button"
					class="cm-state__action"
					onclick={() => void loadPage(1, false)}
				>
					<RotateCcw size={14} aria-hidden="true" />
					<span>{i18n(I18nKey.retry)}</span>
				</button>
			</div>
		{:else if items.length === 0}
			<div class="cm-state">
				<MessageSquareText size={26} aria-hidden="true" />
				<p>{i18n(I18nKey.cmEmptyState)}</p>
			</div>
		{:else}
			<div class="cm-list">
				{#each items as item (item.objectId)}
					<div class="cm-thread-item">
						<CommentItem
							node={item}
							serverURL={normalizedServerURL}
							{authUser}
							{profile}
							{likedIds}
							{activeReplyId}
							onToggleLike={(target) => void handleToggleLike(target)}
							onOpenReply={(id) => (activeReplyId = id)}
							onSubmitReply={handleSubmitReply}
							onEditSave={handleEditSave}
							onDelete={handleDelete}
							onChangeStatus={handleChangeStatus}
							onToggleSticky={handleToggleSticky}
							onRequestLogin={() => void handleLogin()}
						/>
					</div>
				{/each}
			</div>

			{#if hasMore}
				<button
					type="button"
					class="cm-load-more"
					onclick={() => void loadPage(page + 1, true)}
					disabled={isLoadingMore}
				>
					{#if isLoadingMore}
						<LoaderCircle class="is-spinning" size={15} aria-hidden="true" />
						<span>{i18n(I18nKey.cmLoadingMore)}</span>
					{:else}
						<ChevronDown size={15} aria-hidden="true" />
						<span>{i18n(I18nKey.cmLoadMore)}</span>
					{/if}
				</button>
			{/if}
		{/if}

		{#if postRssUrl && siteRssUrl}
			<footer class="cm-rss-bar" aria-label="RSS">
				<a
					class="cm-rss-link"
					href={postRssUrl}
					target="_blank"
					rel="noopener noreferrer"
				>
					<Rss size={13} aria-hidden="true" />
					<span>{i18n(I18nKey.cmSubPostComment)}</span>
				</a>
				<span class="cm-rss-sep" aria-hidden="true">·</span>
				<a
					class="cm-rss-link"
					href={siteRssUrl}
					target="_blank"
					rel="noopener noreferrer"
				>
					<Rss size={13} aria-hidden="true" />
					<span>{i18n(I18nKey.cmSubSiteComment)}</span>
				</a>
			</footer>
		{/if}
	{/if}
</div>
