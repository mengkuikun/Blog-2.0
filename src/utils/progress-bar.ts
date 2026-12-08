/**
 * 切页进度条：WAAPI 驱动 transform / opacity，动画跑在合成线程。
 *
 * 原实现通过切 CSS 类 + void progressBar.offsetWidth 强制同步重排并用 width 动画，
 * 在切页最忙时重算整棵布局树。改为 WAAPI + transform: scaleX 后全程合成线程执行。
 */

const GROW_DURATION = 8000;
const FINISH_DURATION = 500;
const FINISH_FILL_RATIO = 0.4;
const GROW_TARGET = 0.95;

function getBar(): HTMLElement | null {
	return document.getElementById("progress-bar");
}

function resolveDuration(duration: number): number {
	return window.matchMedia("(prefers-reduced-motion: reduce)").matches
		? 0
		: duration;
}

function clearAnimations(bar: HTMLElement, commit: boolean): void {
	for (const animation of bar.getAnimations()) {
		if (commit) {
			try {
				animation.commitStyles();
			} catch {
				// 动画已结束或元素不可渲染时直接 cancel
			}
		}
		animation.cancel();
	}
}

export function startProgressBar(): void {
	const bar = getBar();
	if (!bar) return;

	clearAnimations(bar, false);
	bar.style.removeProperty("transform");
	bar.style.removeProperty("opacity");

	bar.animate(
		[
			{ transform: "scaleX(0)", opacity: 1 },
			{ transform: `scaleX(${GROW_TARGET})`, opacity: 1 },
		],
		{
			duration: resolveDuration(GROW_DURATION),
			easing: "cubic-bezier(0.1, 0.05, 0.1, 1)",
			fill: "forwards",
		},
	);
}

export function finishProgressBar(): void {
	const bar = getBar();
	if (!bar) return;

	clearAnimations(bar, true);

	bar.animate(
		[
			{ opacity: 1, offset: 0 },
			{ transform: "scaleX(1)", opacity: 1, offset: FINISH_FILL_RATIO },
			{ transform: "scaleX(1)", opacity: 0, offset: 1 },
		],
		{
			duration: resolveDuration(FINISH_DURATION),
			easing: "ease-out",
			fill: "forwards",
		},
	);
}
