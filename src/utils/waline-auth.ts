import type {
	GuestbookAuthUser,
	GuestbookProfile,
} from "@/types/guestbook-chat";

export const SHARED_PROFILE_STORAGE_KEY = "guestbook-chat-profile";
export const SHARED_AUTH_STORAGE_KEY = "guestbook-chat-auth";
const LEGACY_WALINE_USER_KEY = "WALINE_USER";
const LEGACY_WALINE_META_KEY = "WALINE_COMMENT_BOX_META";

export const AUTH_CHANGED_EVENT = "blog:waline-auth-changed";
export const PROFILE_CHANGED_EVENT = "blog:waline-profile-changed";

function isRecord(value: unknown): value is Record<string, unknown> {
	return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function parseAuthUser(raw: string | null): GuestbookAuthUser | null {
	if (!raw) return null;
	try {
		const parsed: unknown = JSON.parse(raw);
		if (!isRecord(parsed)) return null;
		const token = typeof parsed.token === "string" ? parsed.token.trim() : "";
		if (!token) return null;
		const displayName =
			typeof parsed.display_name === "string" ? parsed.display_name : "";
		const email = typeof parsed.email === "string" ? parsed.email : "";
		const url = typeof parsed.url === "string" ? parsed.url : "";
		const avatar = typeof parsed.avatar === "string" ? parsed.avatar : "";
		const objectId =
			typeof parsed.objectId === "number"
				? parsed.objectId
				: Number(parsed.objectId || 0);
		const type = parsed.type === "administrator" ? "administrator" : "guest";
		return {
			display_name: displayName,
			email,
			url,
			token,
			avatar,
			objectId: Number.isFinite(objectId) ? objectId : 0,
			type,
			remember: parsed.remember !== false,
		};
	} catch {
		return null;
	}
}

export function loadSharedAuthUser(): GuestbookAuthUser | null {
	if (typeof window === "undefined") return null;
	const candidates = [
		() => window.localStorage.getItem(SHARED_AUTH_STORAGE_KEY),
		() => window.sessionStorage.getItem(SHARED_AUTH_STORAGE_KEY),
		() => window.localStorage.getItem(LEGACY_WALINE_USER_KEY),
		() => window.sessionStorage.getItem(LEGACY_WALINE_USER_KEY),
	];
	for (const read of candidates) {
		try {
			const user = parseAuthUser(read());
			if (user) return user;
		} catch {
			// ignore storage errors
		}
	}
	return null;
}

export function saveSharedAuthUser(user: GuestbookAuthUser | null): void {
	if (typeof window === "undefined") return;
	try {
		if (!user) {
			window.localStorage.removeItem(SHARED_AUTH_STORAGE_KEY);
			window.sessionStorage.removeItem(SHARED_AUTH_STORAGE_KEY);
			window.localStorage.removeItem(LEGACY_WALINE_USER_KEY);
			window.sessionStorage.removeItem(LEGACY_WALINE_USER_KEY);
		} else {
			const serialized = JSON.stringify(user);
			if (user.remember === false) {
				window.sessionStorage.setItem(SHARED_AUTH_STORAGE_KEY, serialized);
				window.sessionStorage.setItem(LEGACY_WALINE_USER_KEY, serialized);
				window.localStorage.removeItem(SHARED_AUTH_STORAGE_KEY);
				window.localStorage.removeItem(LEGACY_WALINE_USER_KEY);
			} else {
				window.localStorage.setItem(SHARED_AUTH_STORAGE_KEY, serialized);
				window.localStorage.setItem(LEGACY_WALINE_USER_KEY, serialized);
				window.sessionStorage.removeItem(SHARED_AUTH_STORAGE_KEY);
				window.sessionStorage.removeItem(LEGACY_WALINE_USER_KEY);
			}
		}
	} catch {
		// ignore storage errors
	}
	window.dispatchEvent(new CustomEvent(AUTH_CHANGED_EVENT, { detail: user }));
}

export function loadSharedProfile(): GuestbookProfile {
	if (typeof window === "undefined") {
		return { nick: "", mail: "", link: "" };
	}
	try {
		const raw = window.localStorage.getItem(SHARED_PROFILE_STORAGE_KEY);
		if (raw) {
			const parsed: unknown = JSON.parse(raw);
			if (isRecord(parsed)) {
				return {
					nick: typeof parsed.nick === "string" ? parsed.nick : "",
					mail: typeof parsed.mail === "string" ? parsed.mail : "",
					link: typeof parsed.link === "string" ? parsed.link : "",
				};
			}
		}
		// 兼容旧版 @waline/client 存储的访客信息
		const legacyRaw = window.localStorage.getItem(LEGACY_WALINE_META_KEY);
		if (legacyRaw) {
			const legacy: unknown = JSON.parse(legacyRaw);
			if (isRecord(legacy)) {
				return {
					nick: typeof legacy.nick === "string" ? legacy.nick : "",
					mail: typeof legacy.mail === "string" ? legacy.mail : "",
					link: typeof legacy.link === "string" ? legacy.link : "",
				};
			}
		}
	} catch {
		// ignore storage errors
	}
	return { nick: "", mail: "", link: "" };
}

export function saveSharedProfile(profile: GuestbookProfile): void {
	if (typeof window === "undefined") return;
	const clean: GuestbookProfile = {
		nick: profile.nick.trim(),
		mail: profile.mail.trim(),
		link: profile.link.trim(),
	};
	try {
		window.localStorage.setItem(
			SHARED_PROFILE_STORAGE_KEY,
			JSON.stringify(clean),
		);
	} catch {
		// ignore storage errors
	}
	window.dispatchEvent(
		new CustomEvent(PROFILE_CHANGED_EVENT, { detail: clean }),
	);
}
