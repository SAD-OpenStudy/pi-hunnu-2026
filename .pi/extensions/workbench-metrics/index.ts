/**
 * 成员 4：#7 用量可视化（C-03）与仓库状态面板（C-05）
 *
 * 通过 Pi 扩展接口实现，不改课程版核心代码。
 * - 斜杠命令：/usage 用量、/repo 仓库、/metrics JSON 快照
 * - 状态栏常驻：模型 · 上下文百分比 · 费用
 * - 阈值提醒：上下文到 75% / 90% 时各提示一次
 * - 事件总线：workbench:metrics:updated / workbench:metrics:request（供工作台窗口 C-06 使用）
 */

import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { METRICS_EVENTS, type MetricsSnapshot, type UsageLevel } from "./contracts.ts";
import { buildSnapshot, clearRepoCache, countRounds, formatEstimate, formatRepo, formatStatusLine, formatUsage } from "./metrics.ts";

const STATUS_KEY = "workbench-metrics";

let latest: MetricsSnapshot | undefined;
/** 上一次提示过的档位，避免每轮重复弹窗 */
let lastLevel: UsageLevel = "ok";

/** 采集快照、刷新状态栏、广播给其他扩展 */
async function refresh(pi: ExtensionAPI, ctx: ExtensionContext): Promise<MetricsSnapshot> {
	const snapshot = await buildSnapshot(pi, ctx);
	latest = snapshot;
	ctx.ui.setStatus(STATUS_KEY, formatStatusLine(snapshot.usage));
	return snapshot;
}

/** 阈值提醒：同一档位只提示一次，回到正常后重新计 */
function remind(ctx: ExtensionContext, level: UsageLevel, hint: string): void {
	if (level === "ok") {
		lastLevel = "ok";
		return;
	}
	if (level === lastLevel) return;
	lastLevel = level;
	ctx.ui.notify(hint, level === "critical" ? "error" : "warning");
}

export default function workbenchMetricsExtension(pi: ExtensionAPI): void {
	// 其他扩展（工作台窗口）主动拉取当前快照
	pi.events.on(METRICS_EVENTS.REQUEST, (reply: unknown) => {
		if (typeof reply === "function" && latest) (reply as (snapshot: MetricsSnapshot) => void)(latest);
	});

	// 每轮结束刷新，并检查是否该提醒
	pi.on("turn_end", async (_event, ctx) => {
		const snapshot = await refresh(pi, ctx);
		remind(ctx, snapshot.usage.level, snapshot.usage.hint);
		pi.events.emit(METRICS_EVENTS.UPDATED, snapshot);
	});

	pi.registerCommand("usage", {
		description: "查看本次会话的用量、上下文占用和费用（C-03）",
		handler: async (_args, ctx) => {
			const snapshot = await refresh(pi, ctx);
			ctx.ui.notify(formatUsage(snapshot.usage), snapshot.usage.level === "ok" ? "info" : "warning");
		},
	});

	pi.registerCommand("repo", {
		description: "查看当前仓库的分支、改动和最近提交（C-05）",
		handler: async (_args, ctx) => {
			clearRepoCache();
			const snapshot = await refresh(pi, ctx);
			ctx.ui.notify(formatRepo(snapshot.repo), "info");
		},
	});

	pi.registerCommand("estimate", {
		description: "长任务预估：按当前平均消耗，估算再跑 N 轮的 token 和费用",
		handler: async (args, ctx) => {
			const planned = Number((args ?? "").trim()) || 10;
			const snapshot = await refresh(pi, ctx);
			const rounds = countRounds(ctx.sessionManager.getBranch());
			ctx.ui.notify(formatEstimate(rounds, snapshot.usage, planned), "info");
		},
	});

	pi.registerCommand("metrics", {
		description: "输出工作台用的 JSON 快照（调试用）",
		handler: async (_args, ctx) => {
			clearRepoCache();
			const snapshot = await refresh(pi, ctx);
			ctx.ui.notify(JSON.stringify(snapshot, null, 2), "info");
		},
	});
}
