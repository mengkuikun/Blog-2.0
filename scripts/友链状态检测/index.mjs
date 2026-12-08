/* 友链状态检测：逐个 fetch 友链 siteurl 测响应时间，输出 public/friends-status.json
   同时累计每个站点连续 down 的次数（consecutiveDown），供失联墓碑告警脚本读取。
   用法：node scripts/友链状态检测/index.mjs   （结果提交回仓库由 Action 完成） */

import fs from "node:fs";
import path from "node:path";

const FRIENDS_DIR = path.join(import.meta.dirname, "../../src/content/friends");
const OUT_PATH = path.join(import.meta.dirname, "../../public/friends-status.json");

// 解析 frontmatter 的 siteurl 与 enabled（不引入 gray-matter，简单正则即可）
function readSiteurls() {
	const sites = [];
	for (const f of fs.readdirSync(FRIENDS_DIR).filter((x) => x.endsWith(".md"))) {
		const raw = fs.readFileSync(path.join(FRIENDS_DIR, f), "utf8");
		const enabledMatch = raw.match(/^enabled:\s*(.+)$/m);
		if (enabledMatch && enabledMatch[1].trim() === "false") continue;
		const m = raw.match(/^siteurl:\s*(.+)$/m);
		if (m) sites.push(m[1].trim().replace(/^["']|["']$/g, ""));
	}
	return sites;
}

// 读取上一次检测结果（用于累加连续 down 次数）
function readPrevSites() {
	try {
		if (!fs.existsSync(OUT_PATH)) return {};
		const prev = JSON.parse(fs.readFileSync(OUT_PATH, "utf8"));
		return prev?.sites && typeof prev.sites === "object" ? prev.sites : {};
	} catch {
		return {};
	}
}

// 分档阈值（ms）
const FAST = 800;
const SLOW = 3000;
const TIMEOUT = 8000;

async function check(url) {
	const start = performance.now();
	try {
		const res = await fetch(url, {
			method: "HEAD",
			redirect: "follow",
			signal: AbortSignal.timeout(TIMEOUT),
		});
		if (!res.ok) throw new Error(`HTTP ${res.status}`);
		const ms = Math.round(performance.now() - start);
		return { status: ms < FAST ? "fast" : ms < SLOW ? "ok" : "slow", ms };
	} catch {
		// HEAD 失败（部分站点不支持）→ 退化 GET
		try {
			const start2 = performance.now();
			const res = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(TIMEOUT) });
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			const ms = Math.round(performance.now() - start2);
			return { status: ms < FAST ? "fast" : ms < SLOW ? "ok" : "slow", ms };
		} catch {
			return { status: "down", ms: null };
		}
	}
}

const sites = readSiteurls();
const prevSites = readPrevSites();
const out = { timestamp: new Date().toISOString(), sites: {} };

for (const url of sites) {
	const result = await check(url);
	const prevDown = Number(prevSites[url]?.consecutiveDown || 0);
	const consecutiveDown = result.status === "down" ? prevDown + 1 : 0;
	out.sites[url] = { ...result, consecutiveDown };
	console.log(
		`${result.status.padEnd(5)} ${String(result.ms ?? "-").padStart(6)}ms  down=${consecutiveDown}  ${url}`,
	);
}

fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
fs.writeFileSync(OUT_PATH, `${JSON.stringify(out, null, 2)}\n`);
console.log(`\n已写入 ${OUT_PATH}（${sites.length} 个站点）`);
