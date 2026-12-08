<script lang="ts">
import {
	ArrowUp,
	ChevronDown,
	Eye,
	EyeOff,
	LoaderCircle,
	LogIn,
	LogOut,
	RotateCcw,
	TriangleAlert,
	UserRound,
	X,
} from "lucide-svelte";
import { tick } from "svelte";
import I18nKey from "@/i18n/i18nKey";
import { i18n } from "@/i18n/translation";
import type { CommentAuthUser, CommentProfile } from "@/types/comment";
import { renderCommentMarkdown } from "@/utils/comment-api";
import { getGuestbookTextLength } from "@/utils/guestbook-chat";
import CommentEmojiButton from "./CommentEmojiButton.svelte";
import CommentImageButton from "./CommentImageButton.svelte";

interface Props {
	profile: CommentProfile;
	authUser: CommentAuthUser | null;
	draft: string;
	error: string;
	isSending: boolean;
	loggingIn: boolean;
	loginMode: "enable" | "force" | "disable";
	onProfileChange: (profile: CommentProfile) => void;
	onDraftChange: (draft: string) => void;
	onLogin: () => void;
	onLogout: () => void;
	onSend: () => Promise<boolean>;
	onError: (message: string) => void;
}

let {
	profile,
	authUser,
	draft,
	error,
	isSending,
	loggingIn,
	loginMode,
	onProfileChange,
	onDraftChange,
	onLogin,
	onLogout,
	onSend,
	onError,
}: Props = $props();

const MAX_LENGTH = 300;

let textarea = $state<HTMLTextAreaElement | null>(null);
let nickInput = $state<HTMLInputElement | null>(null);
let showPreview = $state(false);
let isProfileOpen = $state(false);
let uploading = $state(false);
let profileError = $state("");
let profileDraft = $state<CommentProfile>({ nick: "", mail: "", link: "" });
let saveTimer: number | null = null;

$effect(() => {
	profileDraft = {
		nick: profile.nick,
		mail: profile.mail,
		link: profile.link,
	};
});

const textLength = $derived(getGuestbookTextLength(draft));
const isOverLimit = $derived(textLength > MAX_LENGTH);
const hasProfileNick = $derived(profileDraft.nick.trim().length >= 2);
const identityAvatar = $derived(authUser?.avatar || "");
const identityName = $derived(
	authUser?.display_name ||
		(hasProfileNick ? profileDraft.nick.trim() : i18n(I18nKey.gbNotLoggedIn)),
);
const identityHint = $derived(
	authUser
		? authUser.type === "administrator"
			? i18n(I18nKey.gbAdminRole)
			: i18n(I18nKey.gbLoggedIn)
		: hasProfileNick
			? profileDraft.mail.trim() || i18n(I18nKey.cmProfileSyncedHint)
			: i18n(I18nKey.cmProfileFillHint),
);
const previewHtml = $derived(showPreview ? renderCommentMarkdown(draft) : "");
const inputDisabled = $derived(loginMode === "force" && !authUser);
const canSend = $derived(
	!isSending &&
		!uploading &&
		!inputDisabled &&
		!isOverLimit &&
		draft.trim().length > 0,
);

function validateProfile(next: CommentProfile): string {
	const nick = next.nick.trim();
	const mail = next.mail.trim();
	const link = next.link.trim();
	if (nick && nick.length < 2) {
		return i18n(I18nKey.gbNicknameMinLength).replace("{min}", "2");
	}
	if (mail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(mail)) {
		return i18n(I18nKey.gbEmailInvalid);
	}
	if (link) {
		try {
			const u = new URL(link);
			if (u.protocol !== "http:" && u.protocol !== "https:") {
				return i18n(I18nKey.gbLinkProtocolInvalid);
			}
		} catch {
			return i18n(I18nKey.gbLinkInvalid);
		}
	}
	return "";
}

function flushProfileSave() {
	if (saveTimer !== null) {
		window.clearTimeout(saveTimer);
		saveTimer = null;
	}
	const next: CommentProfile = {
		nick: profileDraft.nick.trim(),
		mail: profileDraft.mail.trim(),
		link: profileDraft.link.trim(),
	};
	profileError = validateProfile(next);
	if (!profileError) {
		onProfileChange(next);
	}
}

function scheduleProfileSave() {
	if (saveTimer !== null) window.clearTimeout(saveTimer);
	saveTimer = window.setTimeout(flushProfileSave, 260);
}

function resetProfile() {
	profileDraft = { nick: "", mail: "", link: "" };
	profileError = "";
	onProfileChange({ nick: "", mail: "", link: "" });
}

function resizeTextarea() {
	if (!textarea) return;
	textarea.style.height = "auto";
	textarea.style.height = `${Math.min(Math.max(textarea.scrollHeight, 84), 260)}px`;
}

function handleInput(event: Event) {
	const el = event.currentTarget as HTMLTextAreaElement;
	onDraftChange(el.value);
	if (error) onError("");
	resizeTextarea();
}

function insertSnippet(snippet: string) {
	if (!textarea) {
		onDraftChange(draft ? `${draft} ${snippet}` : snippet);
		return;
	}
	const start = textarea.selectionStart ?? draft.length;
	const end = textarea.selectionEnd ?? draft.length;
	const next = `${draft.slice(0, start)}${snippet}${draft.slice(end)}`;
	onDraftChange(next);
	void tick().then(() => {
		if (!textarea) return;
		const pos = start + snippet.length;
		textarea.focus();
		textarea.setSelectionRange(pos, pos);
		resizeTextarea();
	});
}

async function toggleProfilePanel() {
	isProfileOpen = !isProfileOpen;
	if (isProfileOpen && !authUser) {
		await tick();
		nickInput?.focus();
	}
}

async function handleSubmit() {
	if (!canSend) return;
	flushProfileSave();
	if (!authUser) {
		if (profileDraft.nick.trim().length < 2) {
			isProfileOpen = true;
			profileError = i18n(I18nKey.gbNicknameMinLength).replace("{min}", "2");
			await tick();
			nickInput?.focus();
			return;
		}
		if (profileError) {
			isProfileOpen = true;
			return;
		}
	}
	const ok = await onSend();
	if (ok) {
		showPreview = false;
		if (textarea) textarea.style.height = "";
	}
}

function handleKeydown(event: KeyboardEvent) {
	if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
		event.preventDefault();
		void handleSubmit();
	}
}
</script>

<div class="cm-composer">
	<div class="cm-composer__card" class:is-previewing={showPreview}>
		{#if showPreview}
			<div class="cm-composer__preview cm-content">
				{#if previewHtml}
					<div>{@html previewHtml}</div>
				{:else}
					<p class="cm-composer__preview-empty">{i18n(I18nKey.cmPreviewEmpty)}</p>
				{/if}
			</div>
		{/if}

		<textarea
			bind:this={textarea}
			class="cm-composer__input"
			class:is-hidden={showPreview}
			value={draft}
			oninput={handleInput}
			onkeydown={handleKeydown}
			rows="3"
			disabled={inputDisabled || isSending}
			placeholder={inputDisabled
				? i18n(I18nKey.gbLoginRequiredPlaceholder)
				: i18n(I18nKey.cmPlaceholder)}
			aria-label={i18n(I18nKey.cmPlaceholder)}
		></textarea>

		<div class="cm-composer__bar">
			<div class="cm-composer__tools">
				<CommentImageButton
					disabled={inputDisabled || isSending}
					onInsert={insertSnippet}
					{onError}
					onBusyChange={(busy) => (uploading = busy)}
				/>
				<CommentEmojiButton
					disabled={inputDisabled || isSending}
					onInsert={insertSnippet}
				/>
				<button
					type="button"
					class="cm-tool-btn"
					class:is-active={showPreview}
					onclick={() => (showPreview = !showPreview)}
					aria-pressed={showPreview}
					aria-label={showPreview
						? i18n(I18nKey.cmPreviewBack)
						: i18n(I18nKey.cmPreview)}
					title={showPreview
						? i18n(I18nKey.cmPreviewBack)
						: i18n(I18nKey.cmPreview)}
				>
					{#if showPreview}
						<EyeOff size={17} aria-hidden="true" />
					{:else}
						<Eye size={17} aria-hidden="true" />
					{/if}
				</button>
			</div>

			<div class="cm-composer__actions">
				<span class="cm-composer__count" class:is-over={isOverLimit}>
					{textLength}/{MAX_LENGTH}
				</span>
				<button
					type="button"
					class="cm-composer__send"
					onclick={() => void handleSubmit()}
					disabled={!canSend}
					aria-busy={isSending}
					aria-label={i18n(I18nKey.send)}
					title={i18n(I18nKey.send)}
				>
					{#if isSending}
						<LoaderCircle class="is-spinning" size={16} aria-hidden="true" />
					{:else}
						<ArrowUp size={16} aria-hidden="true" />
					{/if}
					<span>{i18n(I18nKey.send)}</span>
				</button>
			</div>
		</div>
	</div>

	<!-- 下挂叠层身份条：默认单行，点击平滑展开 3 列表单（兼容 FriendApply 填表） -->
	<div class="cm-composer__stack" class:is-open={isProfileOpen}>
		<div class="cm-composer__stack-bar">
			<button
				type="button"
				class="cm-composer__identity"
				onclick={() => void toggleProfilePanel()}
				aria-expanded={isProfileOpen}
				aria-controls="cm-profile-panel"
			>
				<span class="cm-composer__identity-mark" aria-hidden="true">
					<UserRound size={13} />
					{#if identityAvatar}
						<img
							src={identityAvatar}
							alt=""
							loading="lazy"
							referrerpolicy="no-referrer"
							onerror={(event) =>
								((event.currentTarget as HTMLImageElement).style.display = "none")}
						/>
					{/if}
				</span>
				<span class="cm-composer__identity-name">{identityName}</span>
				{#if authUser?.type === "administrator"}
					<span class="cm-badge cm-badge--role">{i18n(I18nKey.gbAdmin)}</span>
				{/if}
				<span class="cm-composer__identity-hint">{identityHint}</span>
				<ChevronDown
					class={isProfileOpen
						? "cm-composer__chevron is-open"
						: "cm-composer__chevron"}
					size={15}
					aria-hidden="true"
				/>
			</button>

			{#if isProfileOpen && !authUser && (profileDraft.nick || profileDraft.mail || profileDraft.link)}
				<button
					type="button"
					class="cm-composer__reset"
					onclick={resetProfile}
					aria-label={i18n(I18nKey.cmResetProfile)}
					title={i18n(I18nKey.cmResetProfile)}
				>
					<RotateCcw size={14} aria-hidden="true" />
				</button>
			{/if}
		</div>

		<div id="cm-profile-panel" class="cm-composer__panel" aria-hidden={!isProfileOpen}>
			<div class="cm-composer__panel-inner">
				{#if authUser}
					<div class="cm-composer__signed">
						<span>
							{authUser.type === "administrator"
								? i18n(I18nKey.gbAdminRole)
								: i18n(I18nKey.gbLoggedIn)} · {authUser.display_name}
						</span>
						<button type="button" class="cm-composer__logout" onclick={onLogout}>
							<LogOut size={14} aria-hidden="true" />
							<span>{i18n(I18nKey.logout)}</span>
						</button>
					</div>
				{:else}
					<div class="cm-composer__fields">
						<label class="cm-composer__field">
							<span>{i18n(I18nKey.gbNickname)}</span>
							<input
								bind:this={nickInput}
								name="nick"
								bind:value={profileDraft.nick}
								oninput={scheduleProfileSave}
								onblur={flushProfileSave}
								maxlength="30"
								autocomplete="nickname"
								placeholder={i18n(I18nKey.gbNicknamePlaceholder)}
							/>
						</label>
						<label class="cm-composer__field">
							<span>{i18n(I18nKey.gbEmail)}</span>
							<input
								name="mail"
								bind:value={profileDraft.mail}
								oninput={scheduleProfileSave}
								onblur={flushProfileSave}
								maxlength="100"
								type="email"
								autocomplete="email"
								placeholder={i18n(I18nKey.gbEmailPlaceholder)}
							/>
						</label>
						<label class="cm-composer__field">
							<span>{i18n(I18nKey.gbLink)}</span>
							<input
								name="link"
								bind:value={profileDraft.link}
								oninput={scheduleProfileSave}
								onblur={flushProfileSave}
								maxlength="200"
								type="url"
								autocomplete="url"
								placeholder={i18n(I18nKey.gbOptional)}
							/>
						</label>
					</div>
					{#if profileError}
						<p class="cm-composer__panel-error" role="alert">{profileError}</p>
					{/if}
					{#if loginMode !== "disable"}
						<div class="cm-composer__login-row">
							<span class="cm-composer__sync-note">{i18n(I18nKey.cmAuthSyncNote)}</span>
							<button
								type="button"
								class="cm-composer__login-btn"
								onclick={onLogin}
								disabled={loggingIn}
							>
								{#if loggingIn}
									<LoaderCircle class="is-spinning" size={14} aria-hidden="true" />
									<span>{i18n(I18nKey.gbLoggingIn)}</span>
								{:else}
									<LogIn size={14} aria-hidden="true" />
									<span>{i18n(I18nKey.gbAccountLogin)}</span>
								{/if}
							</button>
						</div>
					{/if}
				{/if}
			</div>
		</div>
	</div>

	{#if error}
		<div class="cm-composer__error" role="alert">
			<TriangleAlert size={15} aria-hidden="true" />
			<span>{error}</span>
			<button
				type="button"
				onclick={() => onError("")}
				aria-label={i18n(I18nKey.gbCloseTip)}
			>
				<X size={14} aria-hidden="true" />
			</button>
		</div>
	{/if}
</div>
