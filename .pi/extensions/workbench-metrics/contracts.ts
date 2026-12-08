/**
 * 成员 4：#7 用量可视化（C-03）与仓库状态面板（C-05）
 * 共享只读数据契约。窗口扩展（C-06）可直接 import 本文件。
 */

/** 上下文占用的三档状态 */
export type UsageLevel = "ok" | "warn" | "critical";

/** 阈值可以用环境变量临时改小，便于演示；默认 75% / 90% */
function envPercent(name: string, fallback: number): number {
	const value = Number(process.env[name]);
	return Number.isFinite(value) && value > 0 && value <= 100 ? value : fallback;
}

/** 达到这个百分比开始提示压缩或降档 */
export const CONTEXT_WARN_PERCENT = envPercent("PI_METRICS_WARN_PERCENT", 75);

/** 达到这个百分比按严重提示处理 */
export const CONTEXT_CRITICAL_PERCENT = envPercent("PI_METRICS_CRITICAL_PERCENT", 90);

/** 用量快照（C-03） */
export interface UsageSnapshot {
	model: string;
	/** 输入 token（未计缓存） */
	input: number;
	output: number;
	cacheRead: number;
	cacheWrite: number;
	/** 与 /session 的 Total 一致：input + output + cacheRead + cacheWrite */
	totalTokens: number;
	cost: number;
	contextTokens: number | null;
	contextWindow: number;
	contextPercent: number | null;
	level: UsageLevel;
	/** 阈值提示文案，ok 时为空 */
	hint: string;
}

/** 单条工作区改动（C-05） */
export interface RepoChange {
	/** 原始两步状态码，例如 "M "、" M"、"??" */
	code: string;
	/** 中文说明，例如「已暂存修改」 */
	label: string;
	path: string;
}

/** 仓库状态快照（C-05） */
export interface RepoSnapshot {
	available: boolean;
	/** 不可用时的原因，例如「当前目录不是 Git 仓库」 */
	reason?: string;
	branch?: string;
	changes: RepoChange[];
	/** git diff --stat HEAD 的输出，含暂存与未暂存 */
	diffStat: string;
	recent: string[];
	staged: number;
	unstaged: number;
	untracked: number;
}

/** 工作台统一快照 */
export interface MetricsSnapshot {
	version: 1;
	updatedAt: string;
	cwd: string;
	usage: UsageSnapshot;
	repo: RepoSnapshot;
}

/** 扩展间事件名 */
export const METRICS_EVENTS = {
	/** 快照刷新后广播 MetricsSnapshot */
	UPDATED: "workbench:metrics:updated",
	/** 其他扩展主动拉取，载荷为 (snapshot: MetricsSnapshot) => void */
	REQUEST: "workbench:metrics:request",
} as const;

/** 把上下文百分比换算成状态档位 */
export function contextLevel(percent: number | null): UsageLevel {
	if (percent === null) return "ok";
	if (percent >= CONTEXT_CRITICAL_PERCENT) return "critical";
	if (percent >= CONTEXT_WARN_PERCENT) return "warn";
	return "ok";
}

/** 阈值提示文案 */
export function usageHint(level: UsageLevel, percent: number | null): string {
	if (level === "critical") {
		return `上下文已用 ${percent}%，建议立即 /compact 压缩，或切换到上下文更大的模型`;
	}
	if (level === "warn") {
		return `上下文已用 ${percent}%，建议准备压缩或降档到更便宜的模型`;
	}
	return "";
}
