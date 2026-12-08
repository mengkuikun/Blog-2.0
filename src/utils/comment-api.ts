import {
	addComment,
	deleteComment,
	getComment,
	login as loginWithWaline,
	updateComment,
	type WalineChildComment,
	type WalineComment,
	type WalineRootComment,
} from "@waline/api";
import { marked } from "marked";
import { commentConfig } from "@/config/commentConfig";
import type {
	CommentAuthUser,
	CommentNode,
	CommentPageResult,
	CommentProfile,
	CommentSortBy,
	CommentStatus,
} from "@/types/comment";
import type { GuestbookEmojiPack } from "@/types/guestbook-chat";
import {
	getGuestbookErrorMessage,
	htmlToMarkdown,
	loadGuestbookEmojiPacks,
	normalizeGuestbookTimestamp,
} from "@/utils/guestbook-chat";

const LIKED_STORAGE_KEY = "blog-waline-liked-ids";
const SAFE_IMAGE_SOURCE =
	/^(?:https?:\/\/|data:image\/(?:png|jpeg|gif|webp);base64,)/iu;
const MAX_INLINE_IMAGE_LENGTH = 180_000;
const ALLOWED_TAGS = new Set([
	"p",
	"br",
	"a",
	"img",
	"strong",
	"b",
	"em",
	"i",
	"del",
	"s",
	"code",
	"pre",
	"blockquote",
	"ul",
	"ol",
	"li",
]);
const ALLOWED_ATTRS: Record<string, Set<string>> = {
	a: new Set(["href", "title"]),
	img: new Set(["src", "alt", "title", "class"]),
};

let cachedEmojiPacksPromise: Promise<GuestbookEmojiPack[]> | null = null;

export function getWalineServerURL(): string {
	return (commentConfig.waline?.serverURL ?? "").replace(/\/+$/u, "");
}

export function getWalineLang(): string {
	return commentConfig.waline?.lang ?? "zh-CN";
}

export function getWalineLoginMode(): "enable" | "force" | "disable" {
	return commentConfig.waline?.login ?? "enable";
}

export function getCachedEmojiPacks(): Promise<GuestbookEmojiPack[]> {
	const sources = commentConfig.waline?.emoji ?? [];
	if (!cachedEmojiPacksPromise) {
		cachedEmojiPacksPromise = loadGuestbookEmojiPacks(sources).catch((err) => {
			cachedEmojiPacksPromise = null;
			throw err;
		});
	}
	return cachedEmojiPacksPromise;
}

function normalizeLink(value: string | null | undefined): string | undefined {
	if (!value) return undefined;
	try {
		const url = new URL(value);
		return url.protocol === "http:" || url.protocol === "https:"
			? url.href
			: undefined;
	} catch {
		return undefined;
	}
}

function isWalineEmojiSrc(src: string): boolean {
	if (!SAFE_IMAGE_SOURCE.test(src) || src.length > MAX_INLINE_IMAGE_LENGTH) {
		return false;
	}
	try {
		const u = new URL(src, window.location.origin);
		return decodeURIComponent(u.pathname).includes("/@waline/emojis");
	} catch {
		return false;
	}
}

export function sanitizeCommentHtml(rawHtml: string): string {
	if (!rawHtml) return "";
	if (typeof DOMParser === "undefined") return rawHtml;

	const doc = new DOMParser().parseFromString(rawHtml, "text/html");
	const elements = Array.from(doc.body.querySelectorAll("*"));

	for (const el of elements) {
		const tag = el.tagName.toLowerCase();
		if (!ALLOWED_TAGS.has(tag)) {
			if (["script", "style", "iframe", "object", "embed"].includes(tag)) {
				el.remove();
				continue;
			}
			el.replaceWith(...Array.from(el.childNodes));
			continue;
		}

		const allowed = ALLOWED_ATTRS[tag] ?? new Set<string>();
		for (const attr of Array.from(el.attributes)) {
			if (!allowed.has(attr.name.toLowerCase())) {
				el.removeAttribute(attr.name);
			}
		}

		if (tag === "a") {
			const href = el.getAttribute("href") || "";
			try {
				const u = new URL(href, window.location.origin);
				if (u.protocol !== "http:" && u.protocol !== "https:") {
					el.removeAttribute("href");
				}
			} catch {
				el.removeAttribute("href");
			}
			el.setAttribute("target", "_blank");
			el.setAttribute("rel", "nofollow noopener noreferrer");
		}

		if (tag === "img") {
			const src = el.getAttribute("src") || "";
			if (
				!SAFE_IMAGE_SOURCE.test(src) ||
				src.length > MAX_INLINE_IMAGE_LENGTH
			) {
				el.remove();
				continue;
			}
			const existingClass = el.getAttribute("class") || "";
			el.removeAttribute("class");
			if (
				isWalineEmojiSrc(src) ||
				existingClass.includes("wl-emoji") ||
				existingClass.includes("cm-emoji")
			) {
				el.classList.add("cm-emoji");
			} else {
				el.classList.add("cm-image");
			}
			el.setAttribute("loading", "lazy");
			el.setAttribute("decoding", "async");
			el.setAttribute("referrerpolicy", "no-referrer");
		}
	}

	return doc.body.innerHTML;
}

export function renderCommentMarkdown(raw: string): string {
	const trimmed = raw.trim();
	if (!trimmed) return "";
	const rendered = marked.parse(trimmed, {
		async: false,
		breaks: true,
		gfm: true,
	});
	return sanitizeCommentHtml(String(rendered));
}

function normalizeStatus(status?: string): CommentStatus {
	if (status === "waiting" || status === "spam") return status;
	return "approved";
}

function parseStickyFlag(value: unknown): boolean {
	if (typeof value === "boolean") return value;
	if (typeof value === "number") return value > 0;
	if (typeof value === "string") {
		const trimmed = value.trim().toLowerCase();
		return trimmed === "true" || (trimmed !== "" && Number(trimmed) > 0);
	}
	return false;
}

function normalizeSingleComment(
	raw: WalineRootComment | WalineChildComment,
): CommentNode {
	const childMeta = raw as WalineChildComment;
	const rootMeta = raw as WalineRootComment;
	const replyToNick =
		childMeta.reply_user?.nick ||
		(typeof childMeta.at === "string" ? childMeta.at : undefined);
	const html = sanitizeCommentHtml(raw.comment || "");
	const orig = (raw.orig || "").trim() || htmlToMarkdown(raw.comment || "");

	return {
		objectId: raw.objectId,
		pid: typeof childMeta.pid === "number" ? childMeta.pid : undefined,
		rid: typeof childMeta.rid === "number" ? childMeta.rid : undefined,
		replyToNick,
		createdAt: normalizeGuestbookTimestamp(raw.time),
		html,
		orig,
		likes: typeof raw.like === "number" ? raw.like : 0,
		sticky: parseStickyFlag(rootMeta.sticky),
		status: normalizeStatus(raw.status),
		author: {
			nick: raw.nick || "匿名访客",
			avatar: raw.avatar || "",
			link: normalizeLink(raw.link),
			addr: raw.addr || undefined,
			browser: raw.browser || undefined,
			os: raw.os || undefined,
			label: raw.label || undefined,
			isAdmin: raw.type === "administrator",
			userId: raw.user_id,
		},
		children: [],
	};
}

/**
 * 将 Waline 扁平的 root.children 按 pid 还原为真正的多级树结构，
 * 以便渲染逐级缩进的圆角 L 形分支连线与可折叠子楼层。
 */
function buildCommentTree(rootRaw: WalineRootComment): CommentNode {
	const root = normalizeSingleComment(rootRaw);
	const flatChildren = Array.isArray(rootRaw.children)
		? rootRaw.children
				.map((c) => normalizeSingleComment(c))
				.sort((a, b) => a.createdAt - b.createdAt)
		: [];

	if (flatChildren.length === 0) return root;

	const nodeMap = new Map<number, CommentNode>();
	nodeMap.set(root.objectId, root);
	for (const child of flatChildren) {
		nodeMap.set(child.objectId, child);
	}

	for (const child of flatChildren) {
		const parent =
			child.pid && child.pid !== child.objectId
				? nodeMap.get(child.pid)
				: undefined;
		if (parent) {
			parent.children.push(child);
		} else {
			root.children.push(child);
		}
	}

	return root;
}

export function countDescendantReplies(node: CommentNode): number {
	let total = 0;
	for (const child of node.children) {
		total += 1 + countDescendantReplies(child);
	}
	return total;
}

export function insertReplyIntoTree(
	roots: CommentNode[],
	rootId: number,
	pid: number,
	reply: CommentNode,
): CommentNode[] {
	let inserted = false;

	function attach(node: CommentNode): CommentNode {
		if (node.objectId === pid) {
			inserted = true;
			return { ...node, children: [...node.children, reply] };
		}
		if (node.children.length === 0) return node;
		const nextChildren = node.children.map(attach);
		return nextChildren.some((c, i) => c !== node.children[i])
			? { ...node, children: nextChildren }
			: node;
	}

	return roots.map((root) => {
		if (root.objectId !== rootId) return root;
		const nextRoot = attach(root);
		if (!inserted) {
			return { ...nextRoot, children: [...nextRoot.children, reply] };
		}
		return nextRoot;
	});
}

export async function fetchCommentsPage(options: {
	path: string;
	page: number;
	pageSize?: number;
	sortBy: CommentSortBy;
	token?: string;
	signal?: AbortSignal;
}): Promise<CommentPageResult> {
	const serverURL = getWalineServerURL();
	if (!serverURL) {
		throw new Error("未配置 Waline 评论服务地址");
	}
	const res = await getComment({
		serverURL,
		lang: getWalineLang(),
		path: options.path,
		page: options.page,
		pageSize: options.pageSize ?? 10,
		sortBy: options.sortBy,
		token: options.token,
		signal: options.signal,
	});
	return {
		count: typeof res.count === "number" ? res.count : res.data.length,
		page: typeof res.page === "number" ? res.page : options.page,
		totalPages: typeof res.totalPages === "number" ? res.totalPages : 1,
		items: Array.isArray(res.data) ? res.data.map(buildCommentTree) : [],
	};
}

export async function submitComment(options: {
	path: string;
	content: string;
	profile: CommentProfile;
	authUser: CommentAuthUser | null;
	pid?: number;
	rid?: number;
	at?: string;
}): Promise<CommentNode> {
	const serverURL = getWalineServerURL();
	if (!serverURL) throw new Error("未配置 Waline 评论服务地址");
	const nick = options.authUser?.display_name || options.profile.nick.trim();
	const mail = options.authUser?.email || options.profile.mail.trim();
	const link = options.authUser?.url || options.profile.link.trim();

	const res = await addComment({
		serverURL,
		lang: getWalineLang(),
		token: options.authUser?.token,
		comment: {
			nick,
			mail: mail || undefined,
			link: link || undefined,
			comment: options.content,
			ua: navigator.userAgent,
			url: options.path,
			...(options.pid ? { pid: options.pid } : {}),
			...(options.rid ? { rid: options.rid } : {}),
			...(options.at ? { at: options.at } : {}),
		},
	});
	if (res.errmsg || !res.data) {
		throw new Error(res.errmsg || "发表评论失败，请稍后重试");
	}
	return buildCommentTree(res.data as WalineRootComment);
}

export async function toggleLikeComment(options: {
	objectId: number;
	like: boolean;
	token?: string;
}): Promise<WalineComment | null> {
	const serverURL = getWalineServerURL();
	if (!serverURL) return null;
	const res = await updateComment({
		serverURL,
		lang: getWalineLang(),
		token: options.token || "",
		objectId: options.objectId,
		comment: { like: options.like },
	});
	if (res.errmsg) throw new Error(res.errmsg);
	return res.data ?? null;
}

export async function updateCommentContent(options: {
	objectId: number;
	content: string;
	token: string;
}): Promise<CommentNode> {
	const serverURL = getWalineServerURL();
	const res = await updateComment({
		serverURL,
		lang: getWalineLang(),
		token: options.token,
		objectId: options.objectId,
		comment: { comment: options.content },
	});
	if (res.errmsg || !res.data) {
		throw new Error(res.errmsg || "保存编辑失败");
	}
	return buildCommentTree(res.data as WalineRootComment);
}

export async function updateCommentStatus(options: {
	objectId: number;
	status: CommentStatus;
	token: string;
}): Promise<void> {
	const serverURL = getWalineServerURL();
	const res = await updateComment({
		serverURL,
		lang: getWalineLang(),
		token: options.token,
		objectId: options.objectId,
		comment: { status: options.status },
	});
	if (res.errmsg) throw new Error(res.errmsg);
}

export async function updateCommentSticky(options: {
	objectId: number;
	sticky: boolean;
	token: string;
}): Promise<void> {
	const serverURL = getWalineServerURL();
	const res = await updateComment({
		serverURL,
		lang: getWalineLang(),
		token: options.token,
		objectId: options.objectId,
		comment: { sticky: options.sticky ? 1 : 0 },
	});
	if (res.errmsg) throw new Error(res.errmsg);
}

export async function removeComment(options: {
	objectId: number;
	token: string;
}): Promise<void> {
	const serverURL = getWalineServerURL();
	const res = await deleteComment({
		serverURL,
		lang: getWalineLang(),
		token: options.token,
		objectId: options.objectId,
	});
	if (res.errmsg) throw new Error(res.errmsg);
}

export async function triggerWalineLogin(): Promise<CommentAuthUser> {
	const serverURL = getWalineServerURL();
	if (!serverURL) throw new Error("未配置 Waline 评论服务地址");
	return await loginWithWaline({
		serverURL,
		lang: getWalineLang(),
	});
}

export function loadLikedCommentIds(): Set<number> {
	if (typeof window === "undefined") return new Set();
	try {
		const raw = window.localStorage.getItem(LIKED_STORAGE_KEY);
		if (!raw) return new Set();
		const parsed: unknown = JSON.parse(raw);
		if (!Array.isArray(parsed)) return new Set();
		return new Set(
			parsed
				.map((id) => Number(id))
				.filter((id) => Number.isFinite(id) && id > 0),
		);
	} catch {
		return new Set();
	}
}

export function saveLikedCommentIds(ids: Set<number>): void {
	if (typeof window === "undefined") return;
	try {
		window.localStorage.setItem(
			LIKED_STORAGE_KEY,
			JSON.stringify(Array.from(ids)),
		);
	} catch {
		// ignore
	}
}

export function formatCommentRelativeTime(ts: number): string {
	const diff = Date.now() - ts;
	if (diff < 60_000) return "刚刚";
	const mins = Math.floor(diff / 60_000);
	if (mins < 60) return `${mins} 分钟前`;
	const hours = Math.floor(mins / 60);
	if (hours < 24) return `${hours} 小时前`;
	const days = Math.floor(hours / 24);
	if (days < 30) return `${days} 天前`;
	const d = new Date(ts);
	const y = d.getFullYear();
	const m = String(d.getMonth() + 1).padStart(2, "0");
	const day = String(d.getDate()).padStart(2, "0");
	return y === new Date().getFullYear() ? `${m}-${day}` : `${y}-${m}-${day}`;
}

export function formatCommentFullTime(ts: number): string {
	const d = new Date(ts);
	const pad = (n: number) => String(n).padStart(2, "0");
	return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function formatSiteHost(url?: string): string {
	if (!url) return "";
	try {
		return new URL(url).hostname.replace(/^www\./u, "");
	} catch {
		return url;
	}
}

export function getCommentErrorMessage(error: unknown): string {
	if (error instanceof DOMException && error.name === "AbortError") return "";
	if (error instanceof Error && error.message) {
		const mapped = getGuestbookErrorMessage(error);
		if (mapped !== "留言服务暂时不可用，请稍后重试") return mapped;
		return error.message;
	}
	return "评论服务暂时不可用，请稍后重试";
}
