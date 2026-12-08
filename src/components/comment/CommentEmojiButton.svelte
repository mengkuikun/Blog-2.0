<script lang="ts">
import { LoaderCircle, Smile } from "lucide-svelte";
import I18nKey from "@/i18n/i18nKey";
import { i18n } from "@/i18n/translation";
import type {
	GuestbookEmojiItem,
	GuestbookEmojiPack,
} from "@/types/guestbook-chat";
import { getCachedEmojiPacks } from "@/utils/comment-api";

interface Props {
	disabled?: boolean;
	align?: "left" | "right";
	onInsert: (snippet: string) => void;
}

let { disabled = false, align = "left", onInsert }: Props = $props();

let open = $state(false);
let loading = $state(false);
let errorText = $state("");
let packs = $state<GuestbookEmojiPack[]>([]);
let activePackIndex = $state(0);
let hostEl = $state<HTMLDivElement | null>(null);

const activePack = $derived(packs[activePackIndex] ?? null);

async function ensurePacks() {
	if (packs.length > 0 || loading) return;
	loading = true;
	errorText = "";
	try {
		packs = await getCachedEmojiPacks();
		activePackIndex = 0;
	} catch (err) {
		errorText =
			err instanceof Error ? err.message : i18n(I18nKey.gbLoadingEmoji);
	} finally {
		loading = false;
	}
}

function toggle() {
	if (disabled) return;
	open = !open;
	if (open) void ensurePacks();
}

function pick(item: GuestbookEmojiItem) {
	onInsert(`![${item.key}](${item.url})`);
	open = false;
}

function handlePointerdown(event: PointerEvent) {
	if (!open) return;
	const target = event.target;
	if (target instanceof Node && hostEl && !hostEl.contains(target)) {
		open = false;
	}
}

function handleKeydown(event: KeyboardEvent) {
	if (open && event.key === "Escape") {
		open = false;
	}
}
</script>

<svelte:window onpointerdown={handlePointerdown} onkeydown={handleKeydown} />

<div bind:this={hostEl} class="cm-emoji-host">
	<button
		type="button"
		class="cm-tool-btn"
		class:is-active={open}
		onclick={toggle}
		{disabled}
		aria-label={i18n(I18nKey.gbEmojiAria)}
		aria-expanded={open}
		title={i18n(I18nKey.emoji)}
	>
		<Smile size={17} aria-hidden="true" />
	</button>

	{#if open}
		<div
			class="cm-emoji-popover"
			class:cm-emoji-popover--right={align === "right"}
			role="dialog"
			aria-label={i18n(I18nKey.gbWalineEmojiAria)}
		>
			{#if loading}
				<div class="cm-emoji-state" role="status">
					<LoaderCircle class="is-spinning" size={16} aria-hidden="true" />
					<span>{i18n(I18nKey.gbLoadingEmoji)}</span>
				</div>
			{:else if errorText}
				<div class="cm-emoji-state" role="alert">
					<span>{errorText}</span>
					<button type="button" onclick={() => void ensurePacks()}>
						{i18n(I18nKey.retry)}
					</button>
				</div>
			{:else if activePack}
				<div
					class="cm-emoji-tabs"
					role="tablist"
					aria-label={i18n(I18nKey.gbEmojiPacksAria)}
				>
					{#each packs as pack, index}
						<button
							type="button"
							role="tab"
							aria-selected={activePackIndex === index}
							class:is-active={activePackIndex === index}
							onclick={() => (activePackIndex = index)}
							title={pack.name}
						>
							<img src={pack.icon} alt={pack.name} loading="lazy" />
						</button>
					{/each}
				</div>
				<div class="cm-emoji-grid">
					{#each activePack.items as item}
						<button
							type="button"
							onclick={() => pick(item)}
							aria-label={i18n(I18nKey.gbInsertEmojiAria).replace(
								"{key}",
								item.key,
							)}
							title={item.key}
						>
							<img src={item.url} alt={item.key} loading="lazy" />
						</button>
					{/each}
				</div>
			{/if}
		</div>
	{/if}
</div>
