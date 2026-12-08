const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const FRIENDS_DIR_REL = "src/content/friends";
const TOMBSTONES_DIR_REL = "src/content/tombstones";

function getBeijingDate() {
	const now = new Date(Date.now() + 8 * 3600 * 1000);
	return now.toISOString().slice(0, 10);
}

function readFriendField(raw, key) {
	const m = raw.match(new RegExp(`^${key}:\\s*(.+)$`, "m"));
	return m ? m[1].trim().replace(/^["']|["']$/g, "") : "";
}

function runGit(args, cwd) {
	const res = spawnSync("git", args, { cwd, stdio: "inherit" });
	if (res.status !== 0) {
		throw new Error(`git ${args.join(" ")} 失败，退出码 ${res.status}`);
	}
}

module.exports = async function processTombstoneConfirm({ github, context }) {
	const issue = context.payload.issue;
	const comment = context.payload.comment;
	if (!issue || !comment || issue.state === "closed") return;

	const { owner, repo } = context.repo;
	const issueNumber = issue.number;
	const title = issue.title || "";
	if (!title.startsWith("[友链失联提醒]")) return;

	// 严格权限校验：仅允许仓库所有者本人批准迁入墓碑
	const commenter = comment.user?.login;
	if (!commenter || commenter !== owner || comment.user?.type === "Bot") {
		return;
	}

	const reply = (comment.body || "").trim();
	if (!/^(同意|确认|\/tombstone|\/墓碑)$/i.test(reply)) {
		return;
	}

	const markerMatch = (issue.body || "").match(/<!--\s*friend-file:\s*([^\s>]+)\s*-->/);
	if (!markerMatch) {
		await github.rest.issues.createComment({
			owner,
			repo,
			issue_number: issueNumber,
			body: "❌ 未能在 Issue 正文中找到目标友链文件标记，请手动操作。",
		});
		return;
	}

	const safeFileName = path.basename(markerMatch[1].trim());
	if (!safeFileName.endsWith(".md")) return;

	const repoRoot = process.env.GITHUB_WORKSPACE || process.cwd();
	const srcPath = path.join(repoRoot, FRIENDS_DIR_REL, safeFileName);
	if (!fs.existsSync(srcPath)) {
		await github.rest.issues.createComment({
			owner,
			repo,
			issue_number: issueNumber,
			body: `⚠️ 原友链文件 \`${FRIENDS_DIR_REL}/${safeFileName}\` 已不存在，可能已被手动移除。`,
		});
		await github.rest.issues.update({
			owner,
			repo,
			issue_number: issueNumber,
			state: "closed",
			state_reason: "completed",
		});
		return;
	}

	const raw = fs.readFileSync(srcPath, "utf8");
	const siteTitle = readFriendField(raw, "title") || safeFileName.replace(/\.md$/, "");
	const avatar = readFriendField(raw, "imgurl");
	const today = getBeijingDate();
	const yamlEscape = (s) => `"${String(s).replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;

	const tombstoneLines = [
		"---",
		`title: ${yamlEscape(siteTitle)}`,
		avatar ? `avatar: ${avatar}` : null,
		`note: ${yamlEscape(`长期无法访问，于 ${today} 经站长确认迁入友链墓碑`)}`,
		"---",
		"",
	].filter((l) => l !== null);

	const tombstonesDir = path.join(repoRoot, TOMBSTONES_DIR_REL);
	fs.mkdirSync(tombstonesDir, { recursive: true });
	const destPath = path.join(tombstonesDir, safeFileName);

	fs.writeFileSync(destPath, tombstoneLines.join("\n"), "utf8");
	fs.unlinkSync(srcPath);

	runGit(["config", "user.name", "github-actions[bot]"], repoRoot);
	runGit(["config", "user.email", "41898282+github-actions[bot]@users.noreply.github.com"], repoRoot);
	runGit(["add", FRIENDS_DIR_REL, TOMBSTONES_DIR_REL], repoRoot);

	const hasDiff = spawnSync("git", ["diff", "--cached", "--quiet"], { cwd: repoRoot }).status !== 0;
	if (hasDiff) {
		runGit(["commit", "-m", `chore(friends): 经站长确认将 ${siteTitle} 迁入友链墓碑`], repoRoot);
		runGit(["pull", "--rebase", "origin", "main"], repoRoot);
		runGit(["push", "origin", "HEAD:main"], repoRoot);
	}

	await github.rest.issues.createComment({
		owner,
		repo,
		issue_number: issueNumber,
		body: `🪵 已根据你的确认将 **${siteTitle}** 迁入「友链墓碑」（\`${TOMBSTONES_DIR_REL}/${safeFileName}\`），原友链文件已移除。`,
	});
	await github.rest.issues.update({
		owner,
		repo,
		issue_number: issueNumber,
		state: "closed",
		state_reason: "completed",
	});
};

