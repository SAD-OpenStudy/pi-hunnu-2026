/**
 * Workbench window extension (C-06).
 *
 * `/workbench` starts a loopback HTTP server, opens the system browser, and
 * shows a read-only view of tasks, progress, usage, repository state and the
 * current task summary. Task/progress/summary data comes from the C-01/C-02/C-04
 * extension through the shared event contract; usage and repository data are
 * collected here until C-03/C-05 provide their own provider.
 */

import { spawn } from "node:child_process";
import type { AssistantMessage } from "@earendil-works/pi-ai";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { PAGE_HTML } from "./page.ts";
import {
	type WorkbenchProgressView,
	type WorkbenchRepoChange,
	type WorkbenchRepoView,
	type WorkbenchServerHandle,
	type WorkbenchState,
	type WorkbenchSummaryView,
	type WorkbenchTaskView,
	type WorkbenchTasksView,
	type WorkbenchUsageView,
	startWorkbenchServer,
} from "./server.ts";

const TASKS_UPDATED_EVENT = "workbench:tasks:updated";
const TASKS_REQUEST_EVENT = "workbench:tasks:request";

interface TasksSnapshot {
	version: number;
	updatedAt: string;
	tasks: WorkbenchTaskView[];
	progress: WorkbenchProgressView;
	summary: WorkbenchSummaryView;
}

let server: WorkbenchServerHandle | undefined;
let activeContext: ExtensionContext | undefined;
let tasksSnapshot: TasksSnapshot | undefined;

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Validates the event payload boundary with the C-01/C-02/C-04 extension.
 * The cast is safe after the version and container checks above.
 */
function asSnapshot(value: unknown): TasksSnapshot | undefined {
	if (!isRecord(value) || value.version !== 1) return undefined;
	if (!Array.isArray(value.tasks) || !isRecord(value.progress) || !isRecord(value.summary)) return undefined;
	return value as unknown as TasksSnapshot;
}

function errorMessage(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

function firstLine(text: string): string {
	return (
		text
			.split(/\r?\n/)
			.map((line) => line.trim())
			.find((line) => line.length > 0) ?? ""
	);
}

function collectUsage(ctx: ExtensionContext): WorkbenchUsageView {
	let input = 0;
	let output = 0;
	let cost = 0;
	for (const entry of ctx.sessionManager.getBranch()) {
		if (entry.type !== "message" || entry.message.role !== "assistant") continue;
		const message: AssistantMessage = entry.message;
		input += message.usage.input;
		output += message.usage.output;
		cost += message.usage.cost.total;
	}
	const context = ctx.getContextUsage();
	return {
		model: ctx.model?.id ?? "未选择模型",
		input,
		output,
		cost,
		contextTokens: context?.tokens ?? null,
		contextWindow: context?.contextWindow ?? 0,
		contextPercent: context?.percent ?? null,
	};
}

function parseStatusLine(line: string): WorkbenchRepoChange {
	const status = line.slice(0, 2).trim() || "??";
	let path = line.slice(3);
	const renameIndex = path.indexOf(" -> ");
	if (renameIndex >= 0) path = path.slice(renameIndex + 4);
	return { status, path };
}

async function collectRepo(pi: ExtensionAPI, cwd: string): Promise<WorkbenchRepoView> {
	const status = await pi.exec("git", ["-c", "core.quotePath=false", "status", "--porcelain=v1", "-b"], {
		cwd,
		timeout: 5000,
	});
	if (status.code !== 0) {
		return {
			available: false,
			changes: [],
			diffStat: "",
			recent: [],
			reason: firstLine(status.stderr) || "当前目录不是 Git 仓库",
		};
	}

	const lines = status.stdout.split(/\r?\n/).filter((line) => line.length > 0);
	const header = lines[0]?.startsWith("## ") ? (lines.shift() ?? "") : "";
	const branch = header.replace(/^##\s+/, "").split("...")[0] ?? "";
	const changes = lines.map(parseStatusLine);

	const [diff, log] = await Promise.all([
		pi.exec("git", ["-c", "core.quotePath=false", "diff", "--stat", "HEAD"], { cwd, timeout: 5000 }),
		pi.exec("git", ["log", "-3", "--oneline"], { cwd, timeout: 5000 }),
	]);

	return {
		available: true,
		branch,
		changes,
		diffStat: diff.code === 0 ? diff.stdout.trim() : "",
		recent:
			log.code === 0
				? log.stdout
						.split(/\r?\n/)
						.map((line) => line.trim())
						.filter((line) => line.length > 0)
				: [],
	};
}

function toTasksView(snapshot: TasksSnapshot | undefined): WorkbenchTasksView {
	if (!snapshot) {
		return {
			available: false,
			note: "任务扩展尚未加载（C-01 / C-02 / C-04）",
			tasks: [],
			progress: null,
			summary: null,
		};
	}
	return {
		available: true,
		tasks: snapshot.tasks,
		progress: snapshot.progress,
		summary: snapshot.summary,
		updatedAt: snapshot.updatedAt,
	};
}

async function buildState(pi: ExtensionAPI, ctx: ExtensionContext): Promise<WorkbenchState> {
	const repo = await collectRepo(pi, ctx.cwd);
	return {
		generatedAt: new Date().toISOString(),
		cwd: ctx.cwd,
		usage: collectUsage(ctx),
		repo,
		tasks: toTasksView(tasksSnapshot),
	};
}

function formatStateText(state: WorkbenchState): string {
	const progress = state.tasks.progress;
	const taskLine = state.tasks.available
		? `${state.tasks.tasks.length} 项，${progress?.doneTasks ?? 0} 项完成`
		: (state.tasks.note ?? "任务数据未接入");
	const progressLine = progress ? `${progress.currentStageLabel} ${progress.percent}%` : "进度数据未接入";
	const repoLine = state.repo.available
		? `${state.repo.branch ?? "—"}，${state.repo.changes.length} 处改动`
		: (state.repo.reason ?? "仓库状态不可用");
	return [
		"工作台（只读）",
		`目录：${state.cwd}`,
		`任务：${taskLine}`,
		`进度：${progressLine}`,
		`用量：${state.usage.model}，${state.usage.input + state.usage.output} tokens，$${state.usage.cost.toFixed(3)}`,
		`仓库：${repoLine}`,
	].join("\n");
}

function openBrowser(url: string): Promise<boolean> {
	return new Promise((resolve) => {
		const windows = process.platform === "win32";
		const command = windows ? "cmd" : process.platform === "darwin" ? "open" : "xdg-open";
		const args = windows ? ["/c", "start", "", url] : [url];
		let settled = false;
		const finish = (value: boolean): void => {
			if (settled) return;
			settled = true;
			resolve(value);
		};

		try {
			const child = spawn(command, args, { stdio: "ignore", detached: true, windowsHide: true });
			child.once("error", () => finish(false));
			child.once("exit", (code) => finish(code === 0));
			child.unref();
		} catch {
			finish(false);
			return;
		}

		setTimeout(() => finish(false), 2500).unref();
	});
}

async function stopServer(): Promise<void> {
	const current = server;
	server = undefined;
	if (current) await current.close();
}

async function ensureServer(pi: ExtensionAPI, ctx: ExtensionContext): Promise<string> {
	activeContext = ctx;
	if (server) return server.url;
	server = await startWorkbenchServer({
		pageHtml: PAGE_HTML,
		getState: async () => {
			const current = activeContext;
			if (!current) throw new Error("会话上下文不可用");
			return buildState(pi, current);
		},
	});
	return server.url;
}

export default function workbenchWindowExtension(pi: ExtensionAPI): void {
	pi.events.on(TASKS_UPDATED_EVENT, (payload) => {
		const snapshot = asSnapshot(payload);
		if (snapshot) tasksSnapshot = snapshot;
	});

	pi.on("session_start", async () => {
		tasksSnapshot = undefined;
		await stopServer();
		pi.events.emit(TASKS_REQUEST_EVENT, (snapshot: unknown) => {
			const parsed = asSnapshot(snapshot);
			if (parsed) tasksSnapshot = parsed;
		});
	});

	pi.on("session_shutdown", async () => {
		activeContext = undefined;
		await stopServer();
	});

	pi.registerCommand("workbench", {
		description: "打开本地工作台窗口（只读）",
		handler: async (args, ctx) => {
			const action = (args ?? "").trim();
			if (action === "stop") {
				activeContext = ctx;
				await stopServer();
				ctx.ui.notify("工作台窗口已关闭", "info");
				return;
			}
			if (action.length > 0 && action !== "open") {
				ctx.ui.notify("用法：/workbench 打开窗口，/workbench stop 关闭服务", "info");
				return;
			}

			try {
				const url = await ensureServer(pi, ctx);
				const opened = await openBrowser(url);
				if (opened) {
					ctx.ui.notify(`工作台窗口：${url}`, "info");
					return;
				}
				const state = await buildState(pi, ctx);
				ctx.ui.notify(`浏览器未能自动打开，请手动访问：${url}\n\n${formatStateText(state)}`, "warning");
			} catch (error) {
				ctx.ui.notify(`工作台启动失败：${errorMessage(error)}`, "error");
			}
		},
	});
}
