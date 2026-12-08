import type {
	GuestbookAuthUser,
	GuestbookProfile,
} from "@/types/guestbook-chat";

export type CommentStatus = "approved" | "waiting" | "spam";
export type CommentSortBy = "insertedAt_desc" | "insertedAt_asc" | "like_desc";

export type CommentProfile = GuestbookProfile;
export type CommentAuthUser = GuestbookAuthUser;

export interface CommentAuthor {
	nick: string;
	avatar: string;
	link?: string;
	addr?: string;
	browser?: string;
	os?: string;
	label?: string;
	isAdmin: boolean;
	userId?: number;
}

export interface CommentNode {
	objectId: number;
	pid?: number;
	rid?: number;
	replyToNick?: string;
	createdAt: number;
	html: string;
	orig: string;
	likes: number;
	sticky: boolean;
	status: CommentStatus;
	author: CommentAuthor;
	children: CommentNode[];
}

export interface CommentPageResult {
	count: number;
	page: number;
	totalPages: number;
	items: CommentNode[];
}
