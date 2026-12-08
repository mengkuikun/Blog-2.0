/**
 * Swup hover 预载时顺带预取目标页按页拆包的样式表。
 *
 * `page:preload` 触发时解析目标页 HTML head 中的同源 `/_astro/*.css`，
 * 以 `media="print"` 低优先级提前下载进浏览器缓存（对当前页屏幕渲染零影响），
 * 真正点击切页时 SwupHeadPlugin 替换正式样式表即可零等待命中缓存。
 */

const PREFETCHED_HREFS = new Set<string>();

function prefetchStylesheetsFromHtml(html: string): void {
	let doc: Document;
	try {
		doc = new DOMParser().parseFromString(html, "text/html");
	} catch {
		return;
	}

	doc
		.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"][href]')
		.forEach((link) => {
			const href = link.getAttribute("href");
			if (!href?.startsWith("/") || PREFETCHED_HREFS.has(href)) return;
			PREFETCHED_HREFS.add(href);

			if (
				document.head.querySelector(`link[rel="stylesheet"][href="${href}"]`)
			) {
				return;
			}

			const prefetchLink = document.createElement("link");
			prefetchLink.rel = "stylesheet";
			prefetchLink.href = href;
			prefetchLink.media = "print";
			prefetchLink.dataset.swupCssPrefetch = "";
			document.head.appendChild(prefetchLink);
		});
}

function tryInstall(): boolean {
	const swup = window.swup as
		| {
				preload?: unknown;
				hooks: {
					on: (
						name: string,
						handler: (visit: unknown, args: unknown) => void,
					) => void;
				};
		  }
		| undefined;

	if (!swup || typeof swup.preload !== "function") return false;

	swup.hooks.on("page:preload", (_visit, args) => {
		const payload = args as
			| { html?: string; page?: { html?: string } }
			| undefined;
		const html = payload?.html ?? payload?.page?.html;
		if (html) prefetchStylesheetsFromHtml(html);
	});
	return true;
}

export function installSwupCssPrefetch(): void {
	if (tryInstall()) return;

	let tries = 0;
	const drain = (): void => {
		if (!tryInstall()) return;
		document.removeEventListener("swup:enable", drain);
		document.removeEventListener("swup:any", drain);
	};
	document.addEventListener("swup:enable", drain);
	document.addEventListener("swup:any", drain);

	const poll = (): void => {
		if (tryInstall()) {
			document.removeEventListener("swup:enable", drain);
			document.removeEventListener("swup:any", drain);
			return;
		}
		if (tries++ < 120) requestAnimationFrame(poll);
	};
	requestAnimationFrame(poll);
}
