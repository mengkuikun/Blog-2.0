const fs = require("node:fs");
const path = require("node:path");

const FRIENDS_DIR_REL = "src/content/friends";
const STATUS_JSON_REL = "public/friends-status.json";
const DOWN_THRESHOLD = 4; // 连续 4 周不可达触发告警
const ALERT_LABEL = "友链失联";

function getBeijingDate() {
	const now = new Date(Date.now() + 8 * 3600 * 1000);
	return now.toISOString().slice(0, 10);
}

function readFriendField(raw, key) {
	const m = raw.match(new RegExp(`^${key}:\\s*(.+)$`, "m"));
	return m ? m[1].trim().replace(/^["']|["']$/g, "") : "";
}

async function ensureAlertLabel(github, owner, repo) {
	try {
		await github.rest.issues.getLabel({ owner, repo, name: ALERT_LABEL });
	} catch (e) {
		if (e.status === 404) {
			await github.rest.issues
				.createLabel({ owner, repo, name: ALERT_LABEL, color: "d93f0b" })
				.catch(() => {});
		}
	}
}

module.exports = async function notifyTombstones({ github, context }) {
	const repoRoot = process.env.GITHUB_WORKSPACE || process.cwd();
	const statusPath = path.join(repoRoot, STATUS_JSON_REL);
	const friendsDir = path.join(repoRoot, FRIENDS_DIR_REL);

	if (!fs.existsSync(statusPath) || !fs.existsSync(friendsDir)) {
		console.log("缺少 friends-status.json 或 friends 目录，跳过墓碑告警检查。");
		return;
	}

	const statusData = JSON.parse(fs.readFileSync(statusPath, "utf8"));
	const sites = statusData?.sites || {};
	const files = fs.readdirSync(friendsDir).filter((f) => f.endsWith(".md"));

	const candidates = [];
	for (const file of files) {
		const raw = fs.readFileSync(path.join(friendsDir, file), "utf8");
		const enabled = readFriendField(raw, "enabled");
		if (enabled === "false") continue;

		const siteurl = readFriendField(raw, "siteurl");
		const title = readFriendField(raw, "title") || file.replace(/\.md$/, "");
		const avatar = readFriendField(raw, "imgurl");
		const info = sites[siteurl];
		const downCount = Number(info?.consecutiveDown || 0);

		if (info?.status === "down" && downCount >= DOWN_THRESHOLD) {
			candidates.push({ file, title, siteurl, avatar, downCount });
		}
	}

	if (candidates.length === 0) {
		console.log("当前无连续失联超过 4 周的友链。");
		return;
	}

	const { owner, repo } = context.repo;
	await ensureAlertLabel(github, owner, repo);

	// 查询已打开的失联提醒 Issue，避免每周重复提醒同一站点
	const openIssuesRes = await github.rest.issues.listForRepo({
		owner,
		repo,
		state: "open",
		labels: ALERT_LABEL,
		per_page: 100,
	});
	const existingBodies = openIssuesRes.data
		.filter((it) => !it.pull_request)
		.map((it) => it.body || "");

	const today = getBeijingDate();
	for (const item of candidates) {
		const marker = `<!-- friend-file: ${item.file} -->`;
		if (existingBodies.some((b) => b.includes(marker))) {
			console.log(`跳过已存在提醒 Issue 的站点：${item.title}`);
			continue;
		}

		const body = [
			marker,
			`@${owner} 友链站点 **${item.title}**（${item.siteurl}）已连续 **${item.downCount} 次**（周度检测）无法访问。`,
			"",
			"### 站点信息",
			`- **原文件**：\`${FRIENDS_DIR_REL}/${item.file}\``,
			`- **站点名**：${item.title}`,
			`- **站点链接**：${item.siteurl}`,
			`- **头像链接**：${item.avatar || "无"}`,
			"",
			"### 预览将生成的墓碑记录",
			"```yaml",
			`title: "${item.title.replace(/"/g, '\\"')}"`,
			item.avatar ? `avatar: "${item.avatar}"` : "",
			`note: "长期无法访问（连续失联 ${item.downCount} 周），于 ${today} 迁入友链墓碑"`,
			"```",
			"",
			"---",
			"### 请确认如何处理：",
			"- **确认迁入「🪵 友链墓碑」**：直接在本 Issue 下回复 **`同意`** 或 **`/墓碑`**（仅限站长本人操作），机器人将自动移入 `src/content/tombstones/` 并删除原友链；",
			"- **暂不下线（临时故障/继续观察）**：直接 **Close（关闭）** 本 Issue 即可，不会修改任何文件。",
		]
			.filter((line) => line !== "")
			.join("\n");

		await github.rest.issues.create({
			owner,
			repo,
			title: `[友链失联提醒] ${item.title}（已连续失联 ${item.downCount} 周）`,
			body,
			labels: [ALERT_LABEL],
		});
		console.log(`已创建失联提醒 Issue：${item.title}`);
	}
};

