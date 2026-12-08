/**
 * 成员 4：#7 数据采集与格式化（纯函数为主，方便测试）
 * 不修改课程版 Pi 的任何源码，只调用扩展接口。
 */

import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import {
	contextLevel,
	type MetricsSnapshot,
	type RepoChange,
	type RepoSnapshot,
	type UsageSnapshot,
	usageHint,
} from "./contracts.ts";

/** 一条消息里的 usage 字段（助手消息和工具结果都可能带） */
interface MaybeUsage {
	usage?: {
		input: number;
		output: number;
		cacheRead: number;
		cacheWrite: number;
		cost: { total: number };
	};
}

/** 采集用量：汇总整条分支，口径与 /session 的 Total 保持一致（C-03） */
export function collectUsage(ctx: ExtensionContext): UsageSnapshot {
	let input = 0;
	let output = 0;
	let cacheRead = 0;
	let cacheWrite = 0;
	let cost = 0;

	for (const entry of ctx.sessionManager.getBranch()) {
		if (entry.type !== "message") continue;
		const usage = (entry.message as MaybeUsage).usage;
		if (!usage) continue;
		input += usage.input;
		output += usage.output;
		cacheRead += usage.cacheRead;
		cacheWrite += usage.cacheWrite;
		cost += usage.cost.total;
	}

	const context = ctx.getContextUsage();
	const rawPercent = context?.percent ?? null;
	// 保留两位小数，避免 0.7172000000000001 这种浮点尾巴
	const percent = rawPercent === null ? null : Math.round(rawPercent * 100) / 100;
	const level = contextLevel(percent);

	return {
		model: ctx.model?.id ?? "未选择模型",
		input,
		output,
		cacheRead,
		cacheWrite,
		totalTokens: input + output + cacheRead + cacheWrite,
		cost,
		contextTokens: context?.tokens ?? null,
		contextWindow: context?.contextWindow ?? 0,
		contextPercent: percent,
		level,
		hint: usageHint(level, percent),
	};
}

/** 把 git 的两位状态码翻译成中文 */
export function statusText(code: string): string {
	if (code === "??") return "未跟踪";
	const staged = code[0];
	const unstaged = code[1];
	const name = (flag: string): string => {
		if (flag === "A") return "新增";
		if (flag === "M") return "修改";
		if (flag === "D") return "删除";
		if (flag === "R") return "重命名";
		if (flag === "C") return "复制";
		return "";
	};
	const parts: string[] = [];
	if (staged && staged !== " " && name(staged)) parts.push(`已暂存${name(staged)}`);
	if (unstaged && unstaged !== " " && name(unstaged)) parts.push(`未暂存${name(unstaged)}`);
	return parts.join("，") || "已改动";
}

/** 解析 `git status --porcelain=v1 -b` 的输出 */
export function parsePorcelain(stdout: string): {
	branch: string;
	changes: RepoChange[];
	staged: number;
	unstaged: number;
	untracked: number;
} {
	const lines = stdout.split(/\r?\n/).filter((line) => line.length > 0);
	let branch = "";
	if (lines[0]?.startsWith("## ")) {
		const header = (lines.shift() ?? "").slice(3);
		branch = header.split("...")[0]?.split(" ")[0] ?? "";
	}

	let staged = 0;
	let unstaged = 0;
	let untracked = 0;
	const changes = lines.map((line) => {
		const code = line.slice(0, 2);
		let path = line.slice(3);
		const renameAt = path.indexOf(" -> ");
		if (renameAt >= 0) path = path.slice(renameAt + 4);
		if (code === "??") untracked += 1;
		else {
			if (code[0] !== " ") staged += 1;
			if (code[1] !== " ") unstaged += 1;
		}
		return { code, label: statusText(code), path };
	});

	return { branch, changes, staged, unstaged, untracked };
}

/** 非 Git 目录时返回的统一快照 */
export function unavailableRepo(reason: string): RepoSnapshot {
	return { available: false, reason, changes: [], diffStat: "", recent: [], staged: 0, unstaged: 0, untracked: 0 };
}

/** 读取最近提交，压成一行一条 */
export function parseLog(stdout: string): string[] {
	return stdout
		.split(/\r?\n/)
		.map((line) => line.trim())
		.filter((line) => line.length > 0);
}

/** 简单缓存，避免工作台轮询时反复起 git 进程 */
const cache = new Map<string, { at: number; value: RepoSnapshot }>();
const CACHE_MS = 2000;

/** 采集仓库状态（C-05）：全部只读，且统一关闭路径转义、给每条命令加超时 */
export async function collectRepo(pi: ExtensionAPI, cwd: string): Promise<RepoSnapshot> {
	const hit = cache.get(cwd);
	if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;

	const status = await pi.exec("git", ["-c", "core.quotePath=false", "status", "--porcelain=v1", "-b"], {
		cwd,
		timeout: 5000,
	});
	if (status.code !== 0) {
		const reason = status.code === 128 ? "当前目录不是 Git 仓库" : firstLine(status.stderr) || "git 命令执行失败";
		const value = unavailableRepo(reason);
		cache.set(cwd, { at: Date.now(), value });
		return value;
	}

	const parsed = parsePorcelain(status.stdout);
	const [diff, log] = await Promise.all([
		pi.exec("git", ["-c", "core.quotePath=false", "diff", "--stat", "HEAD"], { cwd, timeout: 5000 }),
		pi.exec("git", ["-c", "core.quotePath=false", "log", "-5", "--oneline"], { cwd, timeout: 5000 }),
	]);

	const value: RepoSnapshot = {
		available: true,
		branch: parsed.branch || "（无分支）",
		changes: parsed.changes,
		diffStat: diff.code === 0 ? diff.stdout.trim() : "",
		recent: log.code === 0 ? parseLog(log.stdout) : [],
		staged: parsed.staged,
		unstaged: parsed.unstaged,
		untracked: parsed.untracked,
	};
	cache.set(cwd, { at: Date.now(), value });
	return value;
}

function firstLine(text: string): string {
	return (
		text
			.split(/\r?\n/)
			.map((line) => line.trim())
			.find((line) => line.length > 0) ?? ""
	);
}

/** 清空缓存（/metrics refresh 时用） */
export function clearRepoCache(): void {
	cache.clear();
}

/** 终端里显示用量 */
export function formatUsage(usage: UsageSnapshot): string {
	const percent = usage.contextPercent === null ? "—" : `${usage.contextPercent}%`;
	const lines = [
		`模型    ${usage.model}`,
		`输入    ${usage.input.toLocaleString()}  (缓存读 ${usage.cacheRead.toLocaleString()}，缓存写 ${usage.cacheWrite.toLocaleString()})`,
		`输出    ${usage.output.toLocaleString()}`,
		`合计    ${usage.totalTokens.toLocaleString()} tokens，$${usage.cost.toFixed(3)}`,
		`上下文  ${percent}  (${usage.contextTokens ?? "未知"} / ${usage.contextWindow})`,
	];
	if (usage.hint) lines.push(`提示    ${usage.hint}`);
	return lines.join("\n");
}

/** 终端里显示仓库状态 */
export function formatRepo(repo: RepoSnapshot): string {
	if (!repo.available) return `仓库状态不适用：${repo.reason ?? "当前目录不是 Git 仓库"}`;
	const lines = [`分支    ${repo.branch}`, `改动    ${repo.changes.length} 处（已暂存 ${repo.staged}，未暂存 ${repo.unstaged}，未跟踪 ${repo.untracked}）`];
	for (const change of repo.changes.slice(0, 8)) lines.push(`  ${change.code} ${change.path}  ${change.label}`);
	if (repo.changes.length > 8) lines.push(`  …另有 ${repo.changes.length - 8} 处`);
	if (repo.diffStat) lines.push(repo.diffStat);
	if (repo.recent.length) lines.push("最近提交\n" + repo.recent.map((line) => `  ${line}`).join("\n"));
	return lines.join("\n");
}

/** 状态栏一行：模型、上下文百分比、费用 */
export function formatStatusLine(usage: UsageSnapshot): string {
	const percent = usage.contextPercent === null ? "—" : `${usage.contextPercent}%`;
	return `${usage.model} · 上下文 ${percent} · $${usage.cost.toFixed(3)}`;
}

/** 组装完整快照 */
export async function buildSnapshot(pi: ExtensionAPI, ctx: ExtensionContext): Promise<MetricsSnapshot> {
	return {
		version: 1,
		updatedAt: new Date().toISOString(),
		cwd: ctx.cwd,
		usage: collectUsage(ctx),
		repo: await collectRepo(pi, ctx.cwd),
	};
}

/** 已完成的轮次数：带 usage 的助手消息条数 */
export function countRounds(entries: Iterable<{ type: string; message?: MaybeUsage & { role?: string } }>): number {
	let rounds = 0;
	for (const entry of entries) {
		if (entry.type !== "message") continue;
		if (entry.message?.role !== "assistant") continue;
		if (entry.message?.usage) rounds += 1;
	}
	return rounds;
}

/** 长任务预估：按当前平均每轮消耗推算再跑 N 轮的量 */
export function formatEstimate(rounds: number, usage: UsageSnapshot, planned: number): string {
	if (rounds <= 0) return "还没有可用的轮次数据：先聊一轮，再来做预估。";
	const avgTokens = usage.totalTokens / rounds;
	const avgCost = usage.cost / rounds;
	const tokenLow = Math.round(avgTokens * planned * 0.7);
	const tokenHigh = Math.round(avgTokens * planned * 1.3);
	const costLow = avgCost * planned * 0.7;
	const costHigh = avgCost * planned * 1.3;
	const left = usage.contextWindow > 0 ? Math.max(0, Math.floor((usage.contextWindow - (usage.contextTokens ?? 0)) / avgTokens)) : null;
	return [
		`已跑 ${rounds} 轮，平均每轮 ${Math.round(avgTokens).toLocaleString()} tokens，$${avgCost.toFixed(4)}`,
		`再跑 ${planned} 轮：约 ${Math.round(avgTokens * planned).toLocaleString()} tokens，$${(avgCost * planned).toFixed(4)}`,
		`区间：${tokenLow.toLocaleString()} ~ ${tokenHigh.toLocaleString()} tokens，$${costLow.toFixed(4)} ~ $${costHigh.toFixed(4)}`,
		left === null ? "剩余上下文未知" : `按当前速度，剩余上下文约够 ${left} 轮，之后需要压缩或降档`,
	].join("\n");
}
