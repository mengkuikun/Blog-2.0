<script lang="ts">
import { ImagePlus, LoaderCircle } from "lucide-svelte";
import { commentConfig } from "@/config/commentConfig";
import I18nKey from "@/i18n/i18nKey";
import { i18n } from "@/i18n/translation";
import {
	uploadGuestbookImage,
	WALINE_INLINE_IMAGE_SIZE_LIMIT,
} from "@/utils/guestbook-chat";

interface Props {
	disabled?: boolean;
	onInsert: (snippet: string) => void;
	onError: (message: string) => void;
	onBusyChange?: (busy: boolean) => void;
}

let { disabled = false, onInsert, onError, onBusyChange }: Props = $props();

const MAX_REMOTE_IMAGE_SIZE = 5 * 1024 * 1024;
const imageUploadURL = commentConfig.waline?.imageUploadURL ?? "";
const maxImageSize = imageUploadURL
	? MAX_REMOTE_IMAGE_SIZE
	: WALINE_INLINE_IMAGE_SIZE_LIMIT;
const supportedTypes = new Set([
	"image/png",
	"image/jpeg",
	"image/gif",
	"image/webp",
]);

let fileInput = $state<HTMLInputElement | null>(null);
let uploading = $state(false);

function openPicker() {
	if (disabled || uploading) return;
	fileInput?.click();
}

async function handleSelect(event: Event) {
	const input = event.currentTarget as HTMLInputElement;
	const file = input.files?.[0];
	input.value = "";
	if (!file) return;

	if (!supportedTypes.has(file.type)) {
		onError("仅支持 PNG / JPG / GIF / WebP 格式图片");
		return;
	}
	if (file.size > maxImageSize) {
		onError(
			imageUploadURL
				? "图片体积不能超过 5 MB"
				: "Waline 原生图片不能超过 128 KB",
		);
		return;
	}

	uploading = true;
	onBusyChange?.(true);
	onError("");
	try {
		const url = await uploadGuestbookImage(file, imageUploadURL);
		const alt =
			file.name.replace(/\.[^.]+$/u, "").replace(/[[\]]/gu, "") || "图片";
		onInsert(`![${alt}](${url})`);
	} catch (err) {
		onError(err instanceof Error ? err.message : "图片上传失败，请稍后重试");
	} finally {
		uploading = false;
		onBusyChange?.(false);
	}
}
</script>

<button
	type="button"
	class="cm-tool-btn"
	onclick={openPicker}
	disabled={disabled || uploading}
	aria-label={i18n(I18nKey.gbUploadImageAria)}
	title={i18n(I18nKey.image)}
>
	{#if uploading}
		<LoaderCircle class="is-spinning" size={17} aria-hidden="true" />
	{:else}
		<ImagePlus size={17} aria-hidden="true" />
	{/if}
</button>

<input
	bind:this={fileInput}
	class="cm-sr-file"
	type="file"
	accept="image/png,image/jpeg,image/gif,image/webp"
	onchange={handleSelect}
	tabindex="-1"
	aria-hidden="true"
/>
