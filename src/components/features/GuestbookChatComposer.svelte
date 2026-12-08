<script lang="ts">
import {
	ArrowUp,
	ChevronDown,
	ImagePlus,
	LoaderCircle,
	LogIn,
	LogOut,
	Reply,
	RotateCcw,
	Smile,
	TriangleAlert,
	UserRound,
	X,
} from "lucide-svelte";
import type { Snippet } from "svelte";
import { tick } from "svelte";
import { commentConfig } from "@/config/commentConfig";
import I18nKey from "@/i18n/i18nKey";
import { i18n } from "@/i18n/translation";
import type {
	GuestbookAuthUser,
	GuestbookChatMessage,
	GuestbookEmojiItem,
	GuestbookEmojiPack,
	GuestbookImageAttachment,
	GuestbookProfile,
} from "@/types/guestbook-chat";
import { getCachedEmojiPacks } from "@/utils/comment-api";
import {
	getGuestbookInitials,
	uploadGuestbookImage,
	WALINE_INLINE_IMAGE_SIZE_LIMIT,
} from "@/utils/guestbook-chat";

interface Props {
	profile: GuestbookProfile;
	authUser: GuestbookAuthUser | null;
	draft: string;
	replyTarget: GuestbookChatMessage | null;
	composerError: string;
	isOffline: boolean;
	isSending: boolean;
	loggingIn: boolean;
	loginMode: "enable" | "force" | "disable";
	onProfileChange: (profile: GuestbookProfile) => void;
	onDraftChange: (draft: string) => void;
	onReplyCancel: () => void;
	onLogin: () => void;
	onLogout: () => void;
	onSend: (
		content: string,
		attachment?: GuestbookImageAttachment,
	) => Promise<boolean>;
	onToolError: (message: string) => void;
	children?: Snippet;
}

let {
	profile,
	authUser,
	draft,
	replyTarget,
	composerError,
	isOffline,
	isSending,
	loggingIn,
	loginMode,
	onProfileChange,
	onDraftChange,
	onReplyCancel,
	onLogin,
	onLogout,
	onSend,
	onToolError,
	children,
}: Props = $props();

const MAX_DRAFT_LENGTH = 300;
const MAX_REMOTE_IMAGE_SIZE = 5 * 1024 * 1024;
const imageUploadURL = commentConfig.waline?.imageUploadURL ?? "";
const maxImageSize = imageUploadURL
	? MAX_REMOTE_IMAGE_SIZE
	: WALINE_INLINE_IMAGE_SIZE_LIMIT;
const supportedImageTypes = new Set([
	"image/png",
	"image/jpeg",
	"image/gif",
	"image/webp",
]);

let textarea = $state<HTMLTextAreaElement | null>(null);
let emojiTrigger = $state<HTMLButtonElement | null>(null);
let emojiPanel = $state<HTMLDivElement | null>(null);
let imageInput = $state<HTMLInputElement | null>(null);
let profileNickInput = $state<HTMLInputElement | null>(null);
let showEmojiPicker = $state(false);
let showProfileCard = $state(false);
let isComposing = $state(false);
let isLoadingEmojis = $state(false);
let isUploadingImage = $state(false);
let pendingImage = $state<GuestbookImageAttachment | null>(null);
let emojiError = $state("");
let emojiPacks = $state<GuestbookEmojiPack[]>([]);
let activeEmojiPackIndex = $state(0);
let profileDraft = $state<GuestbookProfile>({ nick: "", mail: "", link: "" });
let profileError = $state("");
let saveTimer: number | null = null;

$effect(() => {
	profileDraft = {
		nick: profile.nick,
		mail: profile.mail,
		link: profile.link,
	};
});

const inputDisabled = $derived(
	isOffline || (loginMode === "force" && !authUser),
);
const authName = $derived(authUser?.display_name || i18n(I18nKey.gbVisitor));
const activeEmojiPack = $derived(emojiPacks[activeEmojiPackIndex] ?? null);
const hasGuestProfile = $derived(profileDraft.nick.trim().length >= 2);
const identityLabel = $derived(
	authUser
		? authName
		: hasGuestProfile
			? profileDraft.nick.trim()
			: i18n(I18nKey.gbNotLoggedIn),
);
const identityHint = $derived(
	authUser
		? authUser.type === "administrator"
			? i18n(I18nKey.gbAdminRole)
			: i18n(I18nKey.gbLoggedIn)
		: hasGuestProfile
			? profileDraft.mail.trim() || i18n(I18nKey.cmProfileSyncedHint)
			: i18n(I18nKey.cmProfileFillHint),
);
const identityAvatar = $derived(authUser?.avatar || "");
const identityInitials = $derived(
	getGuestbookInitials(authUser ? authName : profileDraft.nick || "访"),
);

async function toggleProfileCard() {
	showProfileCard = !showProfileCard;
	profileError = "";
	if (showProfileCard && !authUser) {
		await tick();
		profileNickInput?.focus();
	}
}

function validateGuestProfile(nextProfile: GuestbookProfile): string {
	if (nextProfile.nick && nextProfile.nick.length < 2) {
		return i18n(I18nKey.gbNicknameMinLength).replace("{min}", "2");
	}
	if (
		nextProfile.mail &&
		!/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(nextProfile.mail)
	) {
		return i18n(I18nKey.gbEmailInvalid);
	}
	if (nextProfile.link) {
		try {
			const website = new URL(nextProfile.link);
			if (website.protocol !== "http:" && website.protocol !== "https:") {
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
	const nextProfile: GuestbookProfile = {
		nick: profileDraft.nick.trim(),
		mail: profileDraft.mail.trim(),
		link: profileDraft.link.trim(),
	};
	profileError = validateGuestProfile(nextProfile);
	if (!profileError) {
		onProfileChange(nextProfile);
		onToolError("");
	}
}

function scheduleProfileSave() {
	if (saveTimer !== null) window.clearTimeout(saveTimer);
	saveTimer = window.setTimeout(flushProfileSave, 260);
}

function resetGuestProfile() {
	profileDraft = { nick: "", mail: "", link: "" };
	profileError = "";
	onProfileChange({ nick: "", mail: "", link: "" });
}

function handleLoginClick() {
	showProfileCard = false;
	onLogin();
}

function handleLogoutClick() {
	showProfileCard = false;
	onLogout();
}

function resizeTextarea() {
	if (!textarea) return;
	textarea.style.height = "auto";
	textarea.style.height = `${Math.min(Math.max(textarea.scrollHeight, 64), 168)}px`;
}

function handleInput(event: Event) {
	onDraftChange((event.currentTarget as HTMLTextAreaElement).value);
	resizeTextarea();
}

function handleKeydown(event: KeyboardEvent) {
	if (
		event.key !== "Enter" ||
		event.shiftKey ||
		event.isComposing ||
		isComposing ||
		isUploadingImage
	) {
		return;
	}
	event.preventDefault();
	void submitMessage();
}

function handleWindowKeydown(event: KeyboardEvent) {
	if (event.key === "Escape") {
		showEmojiPicker = false;
		showProfileCard = false;
	}
}

function handleWindowPointerdown(event: PointerEvent) {
	const target = event.target;
	if (!(target instanceof Node)) return;
	if (emojiTrigger?.contains(target) || emojiPanel?.contains(target)) return;
	showEmojiPicker = false;
}

function insertContent(content: string): boolean {
	if (!textarea) {
		const nextDraft = `${draft}${content}`;
		if (nextDraft.length > MAX_DRAFT_LENGTH) {
			onToolError(
				i18n(I18nKey.gbMsgMaxLength).replace("{max}", String(MAX_DRAFT_LENGTH)),
			);
			return false;
		}
		onDraftChange(nextDraft);
		return true;
	}

	const start = textarea.selectionStart;
	const end = textarea.selectionEnd;
	const nextDraft = `${draft.slice(0, start)}${content}${draft.slice(end)}`;
	if (nextDraft.length > MAX_DRAFT_LENGTH) {
		onToolError(
			i18n(I18nKey.gbMsgMaxLength).replace("{max}", String(MAX_DRAFT_LENGTH)),
		);
		return false;
	}
	onDraftChange(nextDraft);
	void tick().then(() => {
		if (!textarea) return;
		textarea.focus();
		textarea.setSelectionRange(start + content.length, start + content.length);
		resizeTextarea();
	});
	return true;
}

async function loadEmojis() {
	if (isLoadingEmojis) return;
	isLoadingEmojis = true;
	emojiError = "";
	try {
		emojiPacks = await getCachedEmojiPacks();
		activeEmojiPackIndex = 0;
	} catch (error) {
		emojiError =
			error instanceof Error ? error.message : i18n(I18nKey.gbEmojiLoadFailed);
	} finally {
		isLoadingEmojis = false;
	}
}

function toggleEmojiPicker() {
	showEmojiPicker = !showEmojiPicker;
	if (showEmojiPicker && emojiPacks.length === 0) void loadEmojis();
}

function insertEmoji(emoji: GuestbookEmojiItem) {
	if (insertContent(`:${emoji.key}:`)) showEmojiPicker = false;
}

function serializeEmojiShortcodes(content: string): string {
	const emojiByKey = new Map(
		emojiPacks.flatMap((pack) =>
			pack.items.map((emoji) => [emoji.key, emoji.url] as const),
		),
	);
	return content.replace(/:([A-Za-z0-9_-]+):/gu, (shortcode, key: string) => {
		const url = emojiByKey.get(key);
		return url
			? `![${key}](${url} "${i18n(I18nKey.gbEmojiImageTitle)}")`
			: shortcode;
	});
}

function openImagePicker() {
	showEmojiPicker = false;
	imageInput?.click();
}

async function submitMessage() {
	flushProfileSave();
	if (!authUser && loginMode !== "force" && !hasGuestProfile) {
		showProfileCard = true;
		profileError = i18n(I18nKey.gbNicknameMinLength).replace("{min}", "2");
		onToolError(
			loginMode === "disable"
				? i18n(I18nKey.gbGuestProfileRequiredDisabled)
				: i18n(I18nKey.gbGuestProfileRequired),
		);
		await tick();
		profileNickInput?.focus();
		return;
	}
	if (!authUser && profileError) {
		showProfileCard = true;
		return;
	}
	const accepted = await onSend(
		serializeEmojiShortcodes(draft.trim()),
		pendingImage ?? undefined,
	);
	if (accepted) {
		pendingImage = null;
		if (textarea) textarea.style.height = "";
	}
}

async function handleImageSelection(event: Event) {
	const input = event.currentTarget as HTMLInputElement;
	const file = input.files?.[0];
	input.value = "";
	if (!file) return;
	if (!supportedImageTypes.has(file.type)) {
		onToolError(i18n(I18nKey.gbImageTypeUnsupported));
		return;
	}
	if (file.size > maxImageSize) {
		onToolError(
			imageUploadURL
				? i18n(I18nKey.gbImageTooLarge)
				: i18n(I18nKey.gbImageTooLargeInline),
		);
		return;
	}

	isUploadingImage = true;
	onToolError("");
	try {
		const url = await uploadGuestbookImage(file, imageUploadURL);
		const name = file.name
			.replace(/\.[^.]+$/u, "")
			.replace(/[[\]]/gu, "")
			.trim();
		pendingImage = { name: name || i18n(I18nKey.image), url };
	} catch (error) {
		onToolError(
			error instanceof Error
				? error.message
				: i18n(I18nKey.gbImageUploadFailed),
		);
	} finally {
		isUploadingImage = false;
	}
}
</script>

<svelte:window
	onkeydown={handleWindowKeydown}
	onpointerdown={handleWindowPointerdown}
/>

<div class="guestbook-composer-host">
	<!-- 上方零重叠贴合的毛玻璃叠层身份背板（与评论区下挂叠层条上下呼应） -->
	<div class="guestbook-composer__backplate" class:is-open={showProfileCard}>
		<div class="guestbook-composer__backplate-bar">
			<button
				type="button"
				class="guestbook-composer__identity-trigger"
				onclick={() => void toggleProfileCard()}
				aria-expanded={showProfileCard}
				aria-controls="guestbook-profile-card"
				title={i18n(I18nKey.gbGuestProfile)}
			>
				<span class="guestbook-composer__identity-mark" aria-hidden="true">
					{#if identityAvatar}
						<img
							src={identityAvatar}
							alt=""
							loading="lazy"
							referrerpolicy="no-referrer"
							onerror={(event) =>
								((event.currentTarget as HTMLImageElement).style.display = "none")}
						/>
					{:else if hasGuestProfile || authUser}
						<span>{identityInitials}</span>
					{:else}
						<UserRound size={12} />
					{/if}
				</span>
				<span class="guestbook-composer__identity-name">{identityLabel}</span>
				{#if authUser?.type === "administrator"}
					<span class="guestbook-composer__identity-role">
						{i18n(I18nKey.gbAdminRole)}
					</span>
				{/if}
				<span class="guestbook-composer__identity-state">{identityHint}</span>
				<ChevronDown
					class={showProfileCard
						? "guestbook-composer__identity-chevron is-open"
						: "guestbook-composer__identity-chevron"}
					size={14}
					aria-hidden="true"
				/>
			</button>

			{#if showProfileCard && !authUser && (profileDraft.nick || profileDraft.mail || profileDraft.link)}
				<button
					type="button"
					class="guestbook-composer__backplate-reset"
					onclick={resetGuestProfile}
					aria-label={i18n(I18nKey.cmResetProfile)}
					title={i18n(I18nKey.cmResetProfile)}
				>
					<RotateCcw size={13} aria-hidden="true" />
				</button>
			{/if}
		</div>

		<div
			id="guestbook-profile-card"
			class="guestbook-composer__backplate-panel"
			aria-hidden={!showProfileCard}
		>
			<div class="guestbook-composer__backplate-inner">
				{#if authUser}
					<div class="guestbook-composer__signed-bar">
						<span>
							{authUser.type === "administrator"
								? i18n(I18nKey.gbAdminRole)
								: i18n(I18nKey.gbLoggedIn)} · {authName}
						</span>
						<button
							type="button"
							class="guestbook-composer__profile-logout"
							onclick={handleLogoutClick}
						>
							<LogOut size={13} aria-hidden="true" />
							<span>{i18n(I18nKey.logout)}</span>
						</button>
					</div>
				{:else if loginMode === "force"}
					<div class="guestbook-composer__signed-bar">
						<span>{i18n(I18nKey.gbPlaceholderRequireLogin)}</span>
						<button
							type="button"
							class="guestbook-composer__profile-login"
							onclick={handleLoginClick}
							disabled={loggingIn}
						>
							<LogIn size={13} aria-hidden="true" />
							<span>{loggingIn ? i18n(I18nKey.gbLoggingIn) : i18n(I18nKey.login)}</span>
						</button>
					</div>
				{:else}
					<div class="guestbook-composer__profile-grid">
						<label>
							<span>{i18n(I18nKey.gbNickname)}</span>
							<input
								bind:this={profileNickInput}
								bind:value={profileDraft.nick}
								oninput={scheduleProfileSave}
								onblur={flushProfileSave}
								maxlength="30"
								autocomplete="nickname"
								placeholder={i18n(I18nKey.gbNicknamePlaceholder)}
							/>
						</label>
						<label>
							<span>{i18n(I18nKey.gbEmail)}</span>
							<input
								bind:value={profileDraft.mail}
								oninput={scheduleProfileSave}
								onblur={flushProfileSave}
								maxlength="100"
								type="email"
								autocomplete="email"
								placeholder={i18n(I18nKey.gbEmailPlaceholder)}
							/>
						</label>
						<label>
							<span>{i18n(I18nKey.gbLink)}</span>
							<input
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
						<p class="guestbook-profile-modal__error" role="alert">{profileError}</p>
					{/if}
					{#if loginMode === "enable"}
						<div class="guestbook-composer__profile-foot">
							<span class="guestbook-composer__profile-sync">
								{i18n(I18nKey.cmAuthSyncNote)}
							</span>
							<button
								type="button"
								class="guestbook-composer__profile-login"
								onclick={handleLoginClick}
								disabled={loggingIn}
							>
								<LogIn size={13} aria-hidden="true" />
								<span>{loggingIn ? i18n(I18nKey.gbLoggingIn) : i18n(I18nKey.gbAccountLogin)}</span>
							</button>
						</div>
					{/if}
				{/if}
			</div>
		</div>
	</div>

	<!-- 前方主输入卡：完整保留 30px 高透毛玻璃模糊效果 -->
	<footer class="guestbook-composer">
		{#if replyTarget}
			<div class="guestbook-composer__reply">
				<span class="guestbook-composer__reply-icon" aria-hidden="true">
					<Reply size={15} />
				</span>
				<div>
					<span>{i18n(I18nKey.gbComposerReplyTo).replace("{nick}", replyTarget.nick)}</span>
					<small>{replyTarget.body.slice(0, 80)}</small>
				</div>
				<button
					type="button"
					onclick={onReplyCancel}
					aria-label={i18n(I18nKey.gbCancelQuote)}
					title={i18n(I18nKey.gbCancelQuote)}
				>
					<X size={16} aria-hidden="true" />
				</button>
			</div>
		{/if}

		<div class="guestbook-composer__editor">
			<textarea
				bind:this={textarea}
				value={draft}
				oninput={handleInput}
				onkeydown={handleKeydown}
				oncompositionstart={() => (isComposing = true)}
				oncompositionend={() => (isComposing = false)}
				rows="2"
				maxlength="300"
				placeholder={loginMode === "force" && !authUser
					? i18n(I18nKey.gbPlaceholderRequireLogin)
					: i18n(I18nKey.gbPlaceholder)}
				aria-label={i18n(I18nKey.gbComposerAria)}
				disabled={inputDisabled}
			></textarea>

			{#if pendingImage}
				<div class="guestbook-composer__image-preview">
					<img src={pendingImage.url} alt={pendingImage.name} />
					<span>{pendingImage.name}</span>
					<button
						type="button"
						onclick={() => (pendingImage = null)}
						aria-label={i18n(I18nKey.gbRemoveImageAria)}
						title={i18n(I18nKey.gbRemoveImageTitle)}
					>
						<X size={15} aria-hidden="true" />
					</button>
				</div>
			{/if}

			<div class="guestbook-composer__footer">
				<div class="guestbook-composer__tools">
					<button
						bind:this={emojiTrigger}
						type="button"
						class:is-active={showEmojiPicker}
						onclick={toggleEmojiPicker}
						aria-label={i18n(I18nKey.gbEmojiAria)}
						aria-expanded={showEmojiPicker}
						aria-controls="guestbook-emoji-picker"
						title={i18n(I18nKey.emoji)}
						disabled={inputDisabled}
					>
						<Smile size={19} aria-hidden="true" />
					</button>
					<button
						type="button"
						onclick={openImagePicker}
						aria-label={i18n(I18nKey.gbUploadImageAria)}
						title={i18n(I18nKey.image)}
						disabled={inputDisabled || isUploadingImage}
					>
						{#if isUploadingImage}
							<LoaderCircle class="is-spinning" size={19} aria-hidden="true" />
						{:else}
							<ImagePlus size={19} aria-hidden="true" />
						{/if}
					</button>
					<input
						bind:this={imageInput}
						class="guestbook-composer__file-input"
						type="file"
						accept="image/png,image/jpeg,image/gif,image/webp"
						onchange={handleImageSelection}
						tabindex="-1"
						aria-hidden="true"
					/>
					{@render children?.()}
				</div>

				<div class="guestbook-composer__actions">
					<span class="guestbook-composer__count">
						{i18n(I18nKey.gbCharCount)
							.replace("{count}", String(draft.length))
							.replace("{max}", String(MAX_DRAFT_LENGTH))}
					</span>

					<button
						class="guestbook-composer__send"
						type="button"
						onclick={() => void submitMessage()}
						disabled={inputDisabled || isSending || isUploadingImage}
						aria-busy={isSending}
						aria-label={i18n(I18nKey.send)}
						title={i18n(I18nKey.send)}
					>
						{#if isSending}
							<LoaderCircle class="is-spinning" size={17} aria-hidden="true" />
						{:else}
							<ArrowUp size={17} aria-hidden="true" />
						{/if}
					</button>
				</div>
			</div>

			{#if showEmojiPicker}
				<div
					bind:this={emojiPanel}
					id="guestbook-emoji-picker"
					class="guestbook-composer__emojis"
					role="dialog"
					aria-label={i18n(I18nKey.gbWalineEmojiAria)}
				>
					{#if isLoadingEmojis}
						<div class="guestbook-composer__emoji-state" role="status">
							<LoaderCircle class="is-spinning" size={18} aria-hidden="true" />{i18n(I18nKey.gbLoadingEmoji)}
						</div>
					{:else if emojiError}
						<div class="guestbook-composer__emoji-state" role="alert">
							<span>{emojiError}</span>
							<button type="button" onclick={() => void loadEmojis()}>{i18n(I18nKey.retry)}</button>
						</div>
					{:else if activeEmojiPack}
						<div class="guestbook-composer__emoji-tabs" role="tablist" aria-label={i18n(I18nKey.gbEmojiPacksAria)}>
							{#each emojiPacks as pack, index}
								<button
									type="button"
									role="tab"
									aria-selected={activeEmojiPackIndex === index}
									class:is-active={activeEmojiPackIndex === index}
									onclick={() => (activeEmojiPackIndex = index)}
									title={pack.name}
								>
									<img src={pack.icon} alt={pack.name} loading="lazy" />
								</button>
							{/each}
						</div>
						<div class="guestbook-composer__emoji-grid">
							{#each activeEmojiPack.items as emoji}
								<button
									type="button"
									onclick={() => insertEmoji(emoji)}
									aria-label={i18n(I18nKey.gbInsertEmojiAria).replace(
										"{key}",
										emoji.key,
									)}
									title={emoji.key}
								>
									<img src={emoji.url} alt="" loading="lazy" />
								</button>
							{/each}
						</div>
					{/if}
				</div>
			{/if}
		</div>

		{#if composerError}
			<div class="guestbook-composer__error" role="alert">
				<TriangleAlert size={16} aria-hidden="true" />
				<span>{composerError}</span>
				<button
					type="button"
					onclick={() => onToolError("")}
					aria-label={i18n(I18nKey.gbCloseTip)}
					title={i18n(I18nKey.gbCloseTip)}
				>
					<X size={15} aria-hidden="true" />
				</button>
			</div>
		{/if}
	</footer>
</div>
