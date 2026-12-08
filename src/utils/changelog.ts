import type { CollectionEntry } from "astro:content";

export type ChangelogType =
	| "feat"
	| "perf"
	| "refactor"
	| "style"
	| "fix"
	| "chore";

export type ChangelogRawEntry =
	| CollectionEntry<"changelog">
	| CollectionEntry<"upstreamChangelog">;

export interface ChangelogEntry {
	id: string;
	title: string;
	date: string;
	summary: string;
	detail: string;
	pages: string[];
	type: ChangelogType;
	version?: string;
	rawDate?: Date;
	rawEntry?: ChangelogRawEntry;
}

export interface PageMeta {
	label: string;
	url?: string;
}

export const PAGE_META: Record<string, PageMeta> = {
	home: { label: "首页", url: "/" },
	archive: { label: "归档", url: "/archive/" },
	posts: { label: "文章", url: "/posts/" },
	categories: { label: "分类", url: "/categories/" },
	friends: { label: "友链", url: "/friends/" },
	guestbook: { label: "留言", url: "/guestbook/" },
	about: { label: "关于", url: "/about/" },
	changelog: { label: "更新日志", url: "/changelog/" },
	site: { label: "全站" },
	feat: { label: "新功能" },
	perf: { label: "优化" },
	refactor: { label: "重构" },
	style: { label: "样式" },
	fix: { label: "修复" },
	chore: { label: "维护" },
};

const VALID_TYPES: readonly ChangelogType[] = [
	"feat",
	"perf",
	"refactor",
	"style",
	"fix",
	"chore",
];

const LEGACY_TYPE_MAP: Record<string, ChangelogType> = {
	feature: "feat",
	improvement: "perf",
	removal: "chore",
};

function normalizeType(raw: string | undefined): ChangelogType {
	const v = (raw ?? "").trim().toLowerCase();
	if ((VALID_TYPES as readonly string[]).includes(v)) {
		return v as ChangelogType;
	}
	return LEGACY_TYPE_MAP[v] ?? "feat";
}

export function changelogEntriesFromCollection(
	entries: ChangelogRawEntry[],
): ChangelogEntry[] {
	return entries
		.sort((a, b) => {
			const diff = b.data.date.getTime() - a.data.date.getTime();
			if (diff !== 0) return diff;
			if (b.data.time && a.data.time) {
				return b.data.time.localeCompare(a.data.time);
			}
			if (b.data.version && a.data.version) {
				return b.data.version.localeCompare(a.data.version, undefined, {
					numeric: true,
				});
			}
			return b.id.localeCompare(a.id);
		})
		.map((e) => {
			const raw = e.body ?? "";
			const detail = raw.trim();
			const normalizedType = normalizeType(e.data.type);
			return {
				id: e.id,
				title: e.data.description || e.data.version || e.id,
				date: e.data.date.toISOString().slice(0, 10),
				summary: e.data.description || "",
				detail: detail || e.data.description || "",
				pages: [normalizedType],
				type: normalizedType,
				version: e.data.version,
				rawDate: e.data.date,
				rawEntry: e,
			} satisfies ChangelogEntry;
		});
}

export interface ChangelogLink {
	target: number;
	sharedPages: string[];
}

export function buildChangelogLinks(
	entries: ChangelogEntry[],
): Map<number, ChangelogLink[]> {
	const links = new Map<number, ChangelogLink[]>();
	const MAX_PER_CARD = 6;
	const canLink = (a: number, b: number) =>
		(links.get(a)?.length ?? 0) < MAX_PER_CARD &&
		(links.get(b)?.length ?? 0) < MAX_PER_CARD;
	for (let i = 0; i < entries.length; i++) {
		for (let j = i + 1; j < entries.length; j++) {
			if (!canLink(i, j)) continue;
			const sharedPages = entries[i].pages.filter((page) =>
				entries[j].pages.includes(page),
			);
			if (sharedPages.length === 0) continue;
			if (!links.has(i)) links.set(i, []);
			if (!links.has(j)) links.set(j, []);
			links.get(i)?.push({ target: j, sharedPages });
			links.get(j)?.push({ target: i, sharedPages });
			if (
				(links.get(i)?.length ?? 0) >= MAX_PER_CARD &&
				(links.get(j)?.length ?? 0) >= MAX_PER_CARD
			) {
				let bothFull = true;
				for (let k = 0; k < entries.length; k++)
					if ((links.get(k)?.length ?? 0) < MAX_PER_CARD) bothFull = false;
				if (bothFull) break;
			}
		}
	}
	return links;
}
