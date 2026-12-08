/**
 * 顶部导航共享下拉面板控制器。
 *
 * 交互模型：整条导航共享一个下拉面板（[data-navbar-dropdown-panel]），
 * 悬停在带子菜单的导航项上时，面板平滑滑到该项下方并切换到对应内容页，
 * 箭头对准当前触发项中心，箱体自适应内容宽高并带有缓动过渡。
 * 滑到无子菜单的导航项或移出导航栏时平滑收起。
 */

export interface NavbarItemMetric {
	left: number;
	top: number;
	width: number;
	height: number;
}

interface PanelElements {
	panel: HTMLElement;
	box: HTMLElement;
	arrow: HTMLElement;
	pages: Map<number, HTMLElement>;
	containers: Map<
		number,
		{ container: HTMLElement; trigger: HTMLElement | null }
	>;
}

interface PageSize {
	width: number;
	height: number;
}

/** 键盘 Enter/ArrowDown 打开后的「钉住」态：悬停不再抢占，Escape/外点/导航才收起 */
let pinnedIndex: number | null = null;
let delegationInitialized = false;
let cachedElements: PanelElements | null = null;
const pageSizeCache = new Map<number, PageSize>();
let activeOpenIndex: number | null = null;
let openRafId = 0;
let openToken = 0;

function parseIndex(raw: string | undefined): number | null {
	if (raw === undefined) return null;
	const index = Number.parseInt(raw, 10);
	return Number.isInteger(index) ? index : null;
}

function getPanelElements(): PanelElements | null {
	if (cachedElements && document.contains(cachedElements.panel)) {
		return cachedElements;
	}
	const panel = document.querySelector<HTMLElement>(
		"[data-navbar-dropdown-panel]",
	);
	if (!panel) {
		cachedElements = null;
		return null;
	}
	const box = panel.querySelector<HTMLElement>(".navbar-dropdown-box");
	const arrow = panel.querySelector<HTMLElement>(".navbar-dropdown-arrow");
	if (!box || !arrow) {
		cachedElements = null;
		return null;
	}

	const pages = new Map<number, HTMLElement>();
	panel
		.querySelectorAll<HTMLElement>("[data-dropdown-page]")
		.forEach((page) => {
			const index = parseIndex(page.dataset.dropdownPage);
			if (index !== null) pages.set(index, page);
		});

	const containers = new Map<
		number,
		{ container: HTMLElement; trigger: HTMLElement | null }
	>();
	document
		.querySelectorAll<HTMLElement>("[data-dropdown]")
		.forEach((container) => {
			const index = parseIndex(container.dataset.dropdownIndex);
			if (index !== null) {
				containers.set(index, {
					container,
					trigger: container.querySelector<HTMLElement>(
						"[data-dropdown-trigger]",
					),
				});
			}
		});

	cachedElements = { panel, box, arrow, pages, containers };
	return cachedElements;
}

export function invalidateNavbarDropdownCache(): void {
	pageSizeCache.clear();
}

function getItemIndex(item: HTMLElement): number | null {
	return parseIndex(item.dataset.dropdownIndex);
}

/**
 * 批量读取并缓存所有内容页的真实宽高（在写入任何样式类之前集中读，消除读写交替回流）。
 */
function ensurePageSize(
	elements: PanelElements,
	index: number,
	page: HTMLElement,
): PageSize {
	const cached = pageSizeCache.get(index);
	if (cached && cached.width > 0 && cached.height > 0) return cached;

	for (const [pageIdx, pageEl] of elements.pages) {
		const width = pageEl.offsetWidth;
		const height = pageEl.offsetHeight;
		if (width > 0 && height > 0) {
			pageSizeCache.set(pageIdx, { width, height });
		}
	}
	return (
		pageSizeCache.get(index) ?? {
			width: page.offsetWidth,
			height: page.offsetHeight,
		}
	);
}

/**
 * 面板定位：优先使用调用方透传的缓存坐标与缓存页宽高，实现悬停滑过零布局读取；
 * 位移通过 CSS 变量驱动纯 GPU transform 合成。
 */
function applyPanelPosition(
	elements: PanelElements,
	left: number,
	itemWidth: number,
	size: PageSize,
): void {
	elements.panel.style.setProperty("--dropdown-x", `${left}px`);
	elements.arrow.style.setProperty(
		"--arrow-x",
		`calc(${itemWidth / 2}px - 0.375rem)`,
	);
	elements.box.style.width = `${size.width}px`;
	elements.box.style.height = `${size.height}px`;
}

function readItemCoords(
	item: HTMLElement,
	metric?: NavbarItemMetric,
): { left: number; width: number } | null {
	if (metric) {
		return { left: metric.left, width: metric.width };
	}
	const navContainer = item.parentElement;
	if (!navContainer) return null;
	const navRect = navContainer.getBoundingClientRect();
	const rect = item.getBoundingClientRect();
	return { left: rect.left - navRect.left, width: rect.width };
}

function freezePanelTransitions(elements: PanelElements): void {
	elements.panel.style.transition = "none";
	elements.arrow.style.transition = "none";
	elements.box.style.transition = "none";
}

function unfreezePanelTransitions(elements: PanelElements): void {
	elements.panel.style.transition = "";
	elements.arrow.style.transition = "";
	elements.box.style.transition = "";
}

function syncTriggerStates(
	elements: PanelElements,
	activeIndex: number | null,
): void {
	if (activeOpenIndex === activeIndex) return;
	if (activeOpenIndex !== null) {
		const prev = elements.containers.get(activeOpenIndex);
		if (prev) {
			prev.container.classList.remove("is-dropdown-open");
			prev.trigger?.setAttribute("aria-expanded", "false");
		}
	}
	if (activeIndex !== null) {
		const next = elements.containers.get(activeIndex);
		if (next) {
			next.container.classList.add("is-dropdown-open");
			next.trigger?.setAttribute("aria-expanded", "true");
		}
	}
	activeOpenIndex = activeIndex;
}

function activatePage(
	elements: PanelElements,
	index: number,
): HTMLElement | null {
	const page = elements.pages.get(index);
	if (!page) return null;
	elements.pages.forEach((p) => {
		p.classList.toggle("is-active", p === page);
	});
	return page;
}

function openForItem(
	item: HTMLElement,
	index: number,
	metric?: NavbarItemMetric,
): void {
	const elements = getPanelElements();
	if (!elements) return;
	const targetPage = elements.pages.get(index);
	if (!targetPage) return;

	// 严格遵循“先集中读，后集中写”：在修改任何 class 前拿完坐标与页尺寸
	const coords = readItemCoords(item, metric);
	if (!coords) return;
	const size = ensurePageSize(elements, index, targetPage);

	if (openRafId) {
		cancelAnimationFrame(openRafId);
		openRafId = 0;
	}
	openToken += 1;
	const currentToken = openToken;

	activatePage(elements, index);

	const wasOpen = elements.panel.classList.contains("is-open");
	if (!wasOpen) {
		// 收起态打开：先冻结过渡并落位，下一帧再解冻过渡并加 is-open 淡入，
		// 既避免从上次旧位置闪过，又彻底消除 void offsetWidth 同步强制回流
		freezePanelTransitions(elements);
		applyPanelPosition(elements, coords.left, coords.width, size);
		openRafId = requestAnimationFrame(() => {
			openRafId = 0;
			if (currentToken !== openToken) return;
			unfreezePanelTransitions(elements);
			elements.panel.classList.add("is-open");
		});
	} else {
		unfreezePanelTransitions(elements);
		applyPanelPosition(elements, coords.left, coords.width, size);
	}
	syncTriggerStates(elements, index);
}

export function closeNavbarDropdownPanel(): void {
	pinnedIndex = null;
	openToken += 1;
	if (openRafId) {
		cancelAnimationFrame(openRafId);
		openRafId = 0;
	}
	const elements = getPanelElements();
	if (!elements) return;
	unfreezePanelTransitions(elements);
	elements.panel.classList.remove("is-open");
	elements.pages.forEach((inactivePage) => {
		inactivePage.classList.remove("is-active");
	});
	syncTriggerStates(elements, null);
}

/**
 * 悬停驱动的面板同步：item 传 null 表示鼠标已离开导航行。
 */
export function syncNavbarDropdownOnHover(
	item: HTMLElement | null,
	metric?: NavbarItemMetric,
): void {
	if (pinnedIndex !== null) return;
	const elements = getPanelElements();
	if (!elements) return;
	if (!item) {
		closeNavbarDropdownPanel();
		return;
	}
	const index = getItemIndex(item);
	if (index === null || !elements.pages.has(index)) {
		closeNavbarDropdownPanel();
		return;
	}
	openForItem(item, index, metric);
}

/** 键盘打开（钉住）：Enter / ArrowDown 在触发器上触发 */
export function openNavbarDropdownPinned(item: HTMLElement): void {
	const index = getItemIndex(item);
	if (index === null) return;
	pinnedIndex = index;
	openForItem(item, index);
}

export function isNavbarDropdownPinned(): boolean {
	return pinnedIndex !== null;
}

/** 窗口/布局尺寸变化后，让打开中的面板重新对齐当前导航项 */
export function repositionNavbarDropdown(metric?: NavbarItemMetric): void {
	if (pinnedIndex !== null) return;
	const elements = getPanelElements();
	if (!elements?.panel.classList.contains("is-open")) return;
	const index = activeOpenIndex;
	if (index === null) return;
	const entry = elements.containers.get(index);
	const page = elements.pages.get(index);
	if (!entry || !page) return;
	const coords = readItemCoords(entry.container, metric);
	if (!coords) return;
	const size = ensurePageSize(elements, index, page);
	applyPanelPosition(elements, coords.left, coords.width, size);
}

/**
 * 点击 / 键盘的文档级委托。面板在 Swup 容器之外且导航栏常驻。
 */
export function initNavbarDropdownDelegation(): void {
	if (delegationInitialized) return;
	delegationInitialized = true;

	document.addEventListener("keydown", (event: KeyboardEvent) => {
		const target = event.target as HTMLElement | null;
		const trigger = target?.closest?.(
			"[data-dropdown-trigger]",
		) as HTMLElement | null;

		if (event.key === "Escape") {
			if (pinnedIndex === null) return;
			const index = pinnedIndex;
			closeNavbarDropdownPanel();
			const container = document.querySelector<HTMLElement>(
				`[data-dropdown-index="${index}"] [data-dropdown-trigger]`,
			);
			container?.focus();
			return;
		}

		if (trigger) {
			const container = trigger.closest<HTMLElement>("[data-dropdown]");
			if (!container) return;
			const index = getItemIndex(container);
			if (index === null) return;

			if (event.key === "Enter" || event.key === " ") {
				event.preventDefault();
				if (pinnedIndex === index) {
					closeNavbarDropdownPanel();
				} else {
					openNavbarDropdownPinned(container);
				}
			} else if (event.key === "ArrowDown") {
				event.preventDefault();
				openNavbarDropdownPinned(container);
				const firstItem = document.querySelector<HTMLElement>(
					`[data-dropdown-page="${index}"] .dropdown-item`,
				);
				firstItem?.focus();
			}
		}
	});

	document.addEventListener("click", (event: MouseEvent) => {
		const target = event.target as HTMLElement | null;
		const navContainer = document.querySelector<HTMLElement>(
			"[data-navbar-nav] .navbar-nav",
		);
		if (navContainer && !navContainer.contains(target)) {
			closeNavbarDropdownPanel();
		}

		if (target?.closest(".dropdown-item")) {
			closeNavbarDropdownPanel();
			(document.activeElement as HTMLElement | null)?.blur?.();
			return;
		}

		const trigger = target?.closest<HTMLElement>("[data-dropdown-trigger]");
		if (trigger) {
			// 鼠标点击触发按钮后主动脱焦，避免留存原生 :focus 导致箭头无法随鼠标离开复位
			trigger.blur();
		}
	});

	// Swup 导航 / 页面切换时重置并关闭
	document.addEventListener("swup:visit:start", () => {
		closeNavbarDropdownPanel();
	});
	document.addEventListener("swup:content:replaced", () => {
		closeNavbarDropdownPanel();
	});
	window.addEventListener("pageshow", () => {
		closeNavbarDropdownPanel();
	});
}
