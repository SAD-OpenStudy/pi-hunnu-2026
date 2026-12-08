/**
 * Workbench Tasks Extension（成员 3：C-01 任务跟踪、C-02 单次任务进度、C-04 任务摘要）
 *
 * 通过 Pi 扩展接口实现，不改动课程版 Pi 核心代码。
 * - 斜杠命令：/tasks、/progress、/summary
 * - 模型工具：workbench_task
 * - 扩展事件总线：workbench:tasks:updated / workbench:tasks:request / workbench:screenshot:captured
 */

import { StringEnum } from "@earendil-works/pi-ai";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { Box, Text } from "@earendil-works/pi-tui";
import { Type } from "typebox";
import {
	parseTaskStage,
	type PersistedTasksState,
	WORKBENCH_EVENTS,
	WORKBENCH_TASKS_ENTRY_TYPE,
	type WorkbenchTasksSnapshot,
} from "./contracts.ts";
import {
	addArtifact,
	addTask,
	advanceStage,
	buildWorkbenchSnapshot,
	clearTasks,
	cloneState,
	completeTask,
	createInitialState,
	formatHistoryMarkdown,
	formatProgressMarkdown,
	formatStartupSummaryLine,
	formatTasksMarkdown,
	reconstructStateFromBranch,
	recordModifiedFile,
	removeTask,
	reopenTask,
	setStage,
	startTask,
	verifyTask,
} from "./store.ts";

export { WORKBENCH_EVENTS, WORKBENCH_TASKS_ENTRY_TYPE } from "./contracts.ts";

const OUTPUT_MESSAGE_TYPE = "workbench-tasks-output";
const STATUS_KEY = "workbench-tasks";

const WorkbenchTaskParams = Type.Object({
	action: StringEnum([
		"list",
		"add",
		"start",
		"done",
		"reopen",
		"verify",
		"remove",
		"clear",
		"set_stage",
		"advance_stage",
		"progress",
		"add_artifact",
		"summary",
		"history",
	] as const),
	title: Type.Optional(Type.String({ description: "任务标题（用于 add）" })),
	id: Type.Optional(Type.Number({ description: "任务编号（用于 start/done/reopen/verify/remove）" })),
	stage: Type.Optional(Type.String({ description: "工作阶段：init/execute/summary/deliver 或中文名" })),
	verified: Type.Optional(Type.Boolean({ description: "是否已验证（用于 done/verify）" })),
	artifact: Type.Optional(Type.String({ description: "产出物路径（用于 add/done/add_artifact）" })),
});

const TASKS_HELP = [
	"### /tasks 用法",
	"- `/tasks` 或 `/tasks list`：查看当前分支任务列表",
	"- `/tasks add <标题> [--stage <初始化|执行取证|摘要|交付>]`：新增任务",
	"- `/tasks start <编号>`：标记任务为进行中",
	"- `/tasks done <编号> [--verified] [--artifact <路径>]`：标记任务完成",
	"- `/tasks verify <编号>`：将任务标记为已验证",
	"- `/tasks reopen <编号>`：重新打开任务",
	"- `/tasks rm <编号>`：删除任务",
	"- `/tasks history`：查看当前分支任务变更回溯",
	"- `/tasks clear`：清空当前分支任务列表",
].join("\n");

const PROGRESS_HELP = [
	"### /progress 用法",
	"- `/progress`：查看四阶段进度、已完成项与缺口",
	"- `/progress stage <初始化|执行取证|摘要|交付>`：切换当前阶段",
	"- `/progress next`：推进到下一阶段",
].join("\n");

const SUMMARY_HELP = [
	"### /summary 用法",
	"- `/summary`：生成当前任务的阶段、耗时、改动文件、产出物与未验证项摘要",
	"- `/summary artifact <路径>`：手动登记一份产出物路径",
].join("\n");

function tokenizeArgs(raw: string): string[] {
	const tokens: string[] = [];
	let current = "";
	let quote: '"' | "'" | undefined;

	for (const ch of raw.trim()) {
		if (quote) {
			if (ch === quote) {
				quote = undefined;
			} else {
				current += ch;
			}
			continue;
		}
		if (ch === '"' || ch === "'") {
			quote = ch;
			continue;
		}
		if (/\s/.test(ch)) {
			if (current.length > 0) {
				tokens.push(current);
				current = "";
			}
			continue;
		}
		current += ch;
	}

	if (current.length > 0) {
		tokens.push(current);
	}
	return tokens;
}

function parseTaskId(token: string | undefined): number | undefined {
	if (!token) return undefined;
	const cleaned = token.startsWith("#") ? token.slice(1) : token;
	const parsed = Number.parseInt(cleaned, 10);
	if (!Number.isFinite(parsed) || parsed <= 0 || String(parsed) !== cleaned) {
		return undefined;
	}
	return parsed;
}

/** 扩展入口函数 */
export default function workbenchTasksExtension(pi: ExtensionAPI) {
	let state: PersistedTasksState = createInitialState();

	const getSnapshot = (nowIso = new Date().toISOString()): WorkbenchTasksSnapshot =>
		buildWorkbenchSnapshot(state, nowIso);

	const updateUI = (ctx: ExtensionContext, snapshot: WorkbenchTasksSnapshot, notifyText?: string, level: "info" | "warning" | "error" = "info") => {
		if (!ctx.hasUI) return;
		const summaryText = formatStartupSummaryLine(snapshot);
		const colored = ctx.ui.theme ? ctx.ui.theme.fg("muted", summaryText) : summaryText;
		ctx.ui.setStatus(STATUS_KEY, colored);
		if (notifyText) {
			ctx.ui.notify(notifyText, level);
		}
	};

	const emitSnapshot = (snapshot: WorkbenchTasksSnapshot) => {
		pi.events.emit(WORKBENCH_EVENTS.TASKS_UPDATED, snapshot);
	};

	const commitState = (nextState: PersistedTasksState, ctx?: ExtensionContext, notifyText?: string): WorkbenchTasksSnapshot => {
		state = nextState;
		pi.appendEntry(WORKBENCH_TASKS_ENTRY_TYPE, cloneState(state));
		const snapshot = getSnapshot(state.updatedAt);
		emitSnapshot(snapshot);
		if (ctx) {
			updateUI(ctx, snapshot, notifyText);
		}
		return snapshot;
	};

	const sendTerminalBlock = (ctx: ExtensionContext, markdown: string, snapshot: WorkbenchTasksSnapshot) => {
		if (!ctx.hasUI) {
			// -p 或无交互模式下仍发送自定义消息记录，但不依赖交互弹窗
			pi.sendMessage(
				{
					customType: OUTPUT_MESSAGE_TYPE,
					content: markdown,
					display: true,
					details: snapshot,
				},
				{ triggerTurn: false },
			);
			return;
		}

		pi.sendMessage(
			{
				customType: OUTPUT_MESSAGE_TYPE,
				content: markdown,
				display: true,
				details: snapshot,
			},
			{ triggerTurn: false },
		);
	};

	const syncFromBranch = (ctx: ExtensionContext) => {
		const entries = ctx.sessionManager.getBranch();
		state = reconstructStateFromBranch(entries);
		const snapshot = getSnapshot();
		emitSnapshot(snapshot);
		updateUI(ctx, snapshot);
	};

	pi.registerMessageRenderer(OUTPUT_MESSAGE_TYPE, (message, { outputPad }, theme) => {
		const content = typeof message.content === "string" ? message.content : "";
		const box = new Box(outputPad, 1, (text) => theme.bg("customMessageBg", text));
		box.addChild(new Text(content, 0, 0));
		return box;
	});

	pi.on("session_start", async (_event, ctx) => {
		syncFromBranch(ctx);
	});

	pi.on("session_tree", async (_event, ctx) => {
		syncFromBranch(ctx);
	});

	pi.on("agent_settled", async (_event, ctx) => {
		const snapshot = getSnapshot();
		emitSnapshot(snapshot);
		updateUI(ctx, snapshot);
	});

	pi.on("tool_result", async (event, ctx) => {
		if (event.isError) return;
		if (event.toolName !== "write" && event.toolName !== "edit") return;

		const rawPath = event.input?.path;
		if (typeof rawPath !== "string" || !rawPath.trim()) return;

		const nextState = recordModifiedFile(state, rawPath, event.toolName);
		if (nextState !== state) {
			commitState(nextState, ctx);
		}
	});

	// 供工作台服务端/前端按需拉取最新只读快照
	pi.events.on(WORKBENCH_EVENTS.REQUEST_SNAPSHOT, (payload) => {
		const snapshot = getSnapshot();
		if (typeof payload === "function") {
			(payload as (snap: WorkbenchTasksSnapshot) => void)(snapshot);
			return;
		}
		if (payload && typeof payload === "object" && "reply" in payload) {
			const reply = (payload as { reply?: unknown }).reply;
			if (typeof reply === "function") {
				(reply as (snap: WorkbenchTasksSnapshot) => void)(snapshot);
			}
		}
	});

	// 联动成员 2（D-01）：截图落盘后自动登记为本次会话产出物
	pi.events.on(WORKBENCH_EVENTS.SCREENSHOT_CAPTURED, (payload) => {
		if (!payload || typeof payload !== "object") return;
		const data = payload as { path?: unknown; filePath?: unknown };
		const candidate = typeof data.path === "string" ? data.path : typeof data.filePath === "string" ? data.filePath : "";
		if (!candidate.trim()) return;

		const result = addArtifact(state, candidate);
		if (result.ok && result.state !== state) {
			commitState(result.state);
		}
	});

	// 注册可供模型调用的 workbench_task 工具
	pi.registerTool({
		name: "workbench_task",
		label: "Workbench Task",
		description:
			"Manage session tasks (C-01), 4-stage progress (C-02: init/execute/summary/deliver), and task summary (C-04).",
		parameters: WorkbenchTaskParams,

		async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
			const nowIso = new Date().toISOString();

			switch (params.action) {
				case "list": {
					const snapshot = getSnapshot(nowIso);
					return {
						content: [{ type: "text", text: formatTasksMarkdown(snapshot) }],
						details: { action: "list", state: cloneState(state), snapshot },
					};
				}

				case "add": {
					const stage = params.stage ? parseTaskStage(params.stage) : undefined;
					if (params.stage && !stage) {
						return {
							content: [{ type: "text", text: `无效阶段：${params.stage}，请使用 init/execute/summary/deliver` }],
							details: { action: "add", error: `无效阶段：${params.stage}`, state: cloneState(state) },
						};
					}
					const result = addTask(state, { title: params.title ?? "", stage, artifact: params.artifact }, nowIso);
					if (!result.ok) {
						return {
							content: [{ type: "text", text: result.message }],
							details: { action: "add", error: result.message, state: cloneState(state) },
						};
					}
					const snapshot = commitState(result.state, ctx);
					return {
						content: [{ type: "text", text: `${result.message}\n\n${formatTasksMarkdown(snapshot)}` }],
						details: { action: "add", state: cloneState(state), snapshot },
					};
				}

				case "start": {
					if (params.id === undefined) {
						return {
							content: [{ type: "text", text: "缺少任务编号 id" }],
							details: { action: "start", error: "缺少任务编号 id", state: cloneState(state) },
						};
					}
					const result = startTask(state, params.id, nowIso);
					if (!result.ok) {
						return {
							content: [{ type: "text", text: result.message }],
							details: { action: "start", error: result.message, state: cloneState(state) },
						};
					}
					const snapshot = commitState(result.state, ctx);
					return {
						content: [{ type: "text", text: result.message }],
						details: { action: "start", state: cloneState(state), snapshot },
					};
				}

				case "done": {
					if (params.id === undefined) {
						return {
							content: [{ type: "text", text: "缺少任务编号 id" }],
							details: { action: "done", error: "缺少任务编号 id", state: cloneState(state) },
						};
					}
					const result = completeTask(
						state,
						params.id,
						{ verified: params.verified, artifact: params.artifact },
						nowIso,
					);
					if (!result.ok) {
						return {
							content: [{ type: "text", text: result.message }],
							details: { action: "done", error: result.message, state: cloneState(state) },
						};
					}
					const snapshot = commitState(result.state, ctx);
					return {
						content: [{ type: "text", text: `${result.message}\n\n${formatProgressMarkdown(snapshot)}` }],
						details: { action: "done", state: cloneState(state), snapshot },
					};
				}

				case "reopen": {
					if (params.id === undefined) {
						return {
							content: [{ type: "text", text: "缺少任务编号 id" }],
							details: { action: "reopen", error: "缺少任务编号 id", state: cloneState(state) },
						};
					}
					const result = reopenTask(state, params.id, nowIso);
					if (!result.ok) {
						return {
							content: [{ type: "text", text: result.message }],
							details: { action: "reopen", error: result.message, state: cloneState(state) },
						};
					}
					const snapshot = commitState(result.state, ctx);
					return {
						content: [{ type: "text", text: result.message }],
						details: { action: "reopen", state: cloneState(state), snapshot },
					};
				}

				case "verify": {
					if (params.id === undefined) {
						return {
							content: [{ type: "text", text: "缺少任务编号 id" }],
							details: { action: "verify", error: "缺少任务编号 id", state: cloneState(state) },
						};
					}
					const result = verifyTask(state, params.id, params.verified ?? true, nowIso);
					if (!result.ok) {
						return {
							content: [{ type: "text", text: result.message }],
							details: { action: "verify", error: result.message, state: cloneState(state) },
						};
					}
					const snapshot = commitState(result.state, ctx);
					return {
						content: [{ type: "text", text: result.message }],
						details: { action: "verify", state: cloneState(state), snapshot },
					};
				}

				case "remove": {
					if (params.id === undefined) {
						return {
							content: [{ type: "text", text: "缺少任务编号 id" }],
							details: { action: "remove", error: "缺少任务编号 id", state: cloneState(state) },
						};
					}
					const result = removeTask(state, params.id, nowIso);
					if (!result.ok) {
						return {
							content: [{ type: "text", text: result.message }],
							details: { action: "remove", error: result.message, state: cloneState(state) },
						};
					}
					const snapshot = commitState(result.state, ctx);
					return {
						content: [{ type: "text", text: result.message }],
						details: { action: "remove", state: cloneState(state), snapshot },
					};
				}

				case "clear": {
					const result = clearTasks(state, nowIso);
					const snapshot = commitState(result.state, ctx);
					return {
						content: [{ type: "text", text: result.message }],
						details: { action: "clear", state: cloneState(state), snapshot },
					};
				}

				case "set_stage": {
					const stage = parseTaskStage(params.stage);
					if (!stage) {
						return {
							content: [{ type: "text", text: `无效阶段：${params.stage ?? ""}，请使用初始化/执行取证/摘要/交付` }],
							details: { action: "set_stage", error: "无效阶段", state: cloneState(state) },
						};
					}
					const result = setStage(state, stage, nowIso);
					const snapshot = commitState(result.state, ctx);
					return {
						content: [{ type: "text", text: `${result.message}\n\n${formatProgressMarkdown(snapshot)}` }],
						details: { action: "set_stage", state: cloneState(state), snapshot },
					};
				}

				case "advance_stage": {
					const result = advanceStage(state, nowIso);
					if (!result.ok) {
						const snapshot = getSnapshot(nowIso);
						return {
							content: [{ type: "text", text: result.message }],
							details: { action: "advance_stage", state: cloneState(state), snapshot },
						};
					}
					const snapshot = commitState(result.state, ctx);
					return {
						content: [{ type: "text", text: `${result.message}\n\n${formatProgressMarkdown(snapshot)}` }],
						details: { action: "advance_stage", state: cloneState(state), snapshot },
					};
				}

				case "progress": {
					const snapshot = getSnapshot(nowIso);
					return {
						content: [{ type: "text", text: formatProgressMarkdown(snapshot) }],
						details: { action: "progress", state: cloneState(state), snapshot },
					};
				}

				case "add_artifact": {
					const result = addArtifact(state, params.artifact ?? "", nowIso);
					if (!result.ok) {
						return {
							content: [{ type: "text", text: result.message }],
							details: { action: "add_artifact", error: result.message, state: cloneState(state) },
						};
					}
					const snapshot = result.state !== state ? commitState(result.state, ctx) : getSnapshot(nowIso);
					return {
						content: [{ type: "text", text: result.message }],
						details: { action: "add_artifact", state: cloneState(state), snapshot },
					};
				}

				case "summary": {
					const snapshot = getSnapshot(nowIso);
					return {
						content: [{ type: "text", text: snapshot.summary.markdown }],
						details: { action: "summary", state: cloneState(state), snapshot },
					};
				}

				case "history": {
					const snapshot = getSnapshot(nowIso);
					return {
						content: [{ type: "text", text: formatHistoryMarkdown(snapshot) }],
						details: { action: "history", state: cloneState(state), snapshot },
					};
				}

				default: {
					return {
						content: [{ type: "text", text: `未知操作：${String(params.action)}` }],
						details: { action: String(params.action), error: "未知操作", state: cloneState(state) },
					};
				}
			}
		},

		renderCall(args, theme) {
			let label = theme.fg("toolTitle", theme.bold("workbench_task ")) + theme.fg("muted", String(args.action ?? ""));
			if (args.id !== undefined) label += ` ${theme.fg("accent", `#${args.id}`)}`;
			if (args.title) label += ` ${theme.fg("dim", `"${args.title}"`)}`;
			if (args.stage) label += ` ${theme.fg("dim", `[${args.stage}]`)}`;
			return new Text(label, 0, 0);
		},

		renderResult(result, _options, theme) {
			const details = result.details as { error?: string; snapshot?: WorkbenchTasksSnapshot } | undefined;
			if (details?.error) {
				return new Text(theme.fg("error", details.error), 0, 0);
			}
			const first = result.content[0];
			const text = first?.type === "text" ? first.text : "";
			const preview = text.split("\n")[0] ?? "";
			return new Text(theme.fg("muted", preview), 0, 0);
		},
	});

	// 注册 /tasks 斜杠命令（C-01）
	pi.registerCommand("tasks", {
		description: "管理当前会话待办任务与分支回溯（/tasks help 查看子命令）",
		handler: async (args, ctx) => {
			const tokens = tokenizeArgs(args);
			const sub = (tokens[0] ?? "list").toLowerCase();

			if (sub === "help" || sub === "-h" || sub === "--help") {
				sendTerminalBlock(ctx, TASKS_HELP, getSnapshot());
				return;
			}

			if (sub === "list" || sub === "ls") {
				const snapshot = getSnapshot();
				sendTerminalBlock(ctx, formatTasksMarkdown(snapshot), snapshot);
				return;
			}

			if (sub === "history" || sub === "log") {
				const snapshot = getSnapshot();
				sendTerminalBlock(ctx, formatHistoryMarkdown(snapshot), snapshot);
				return;
			}

			if (sub === "clear") {
				const result = clearTasks(state);
				const snapshot = commitState(result.state, ctx, result.message);
				sendTerminalBlock(ctx, `${result.message}\n\n${formatTasksMarkdown(snapshot)}`, snapshot);
				return;
			}

			if (sub === "add") {
				let stageArg: string | undefined;
				const titleParts: string[] = [];
				for (let i = 1; i < tokens.length; i++) {
					if ((tokens[i] === "--stage" || tokens[i] === "-s") && i + 1 < tokens.length) {
						stageArg = tokens[i + 1];
						i++;
						continue;
					}
					titleParts.push(tokens[i]);
				}
				const parsedStage = stageArg ? parseTaskStage(stageArg) : undefined;
				if (stageArg && !parsedStage) {
					updateUI(ctx, getSnapshot(), `无效阶段：${stageArg}`, "warning");
					sendTerminalBlock(ctx, `无效阶段：\`${stageArg}\`（可选：初始化 / 执行取证 / 摘要 / 交付）`, getSnapshot());
					return;
				}
				const result = addTask(state, { title: titleParts.join(" "), stage: parsedStage });
				if (!result.ok) {
					updateUI(ctx, getSnapshot(), result.message, "warning");
					sendTerminalBlock(ctx, `${result.message}\n\n${TASKS_HELP}`, getSnapshot());
					return;
				}
				const snapshot = commitState(result.state, ctx, result.message);
				sendTerminalBlock(ctx, `${result.message}\n\n${formatTasksMarkdown(snapshot)}`, snapshot);
				return;
			}

			if (sub === "start" || sub === "reopen" || sub === "verify" || sub === "rm" || sub === "remove") {
				const id = parseTaskId(tokens[1]);
				if (id === undefined) {
					const msg = `请提供有效的正整数任务编号，例如 \`/tasks ${sub} 1\``;
					updateUI(ctx, getSnapshot(), msg, "warning");
					sendTerminalBlock(ctx, msg, getSnapshot());
					return;
				}
				const result =
					sub === "start"
						? startTask(state, id)
						: sub === "reopen"
							? reopenTask(state, id)
							: sub === "verify"
								? verifyTask(state, id, true)
								: removeTask(state, id);

				if (!result.ok) {
					updateUI(ctx, getSnapshot(), result.message, "warning");
					sendTerminalBlock(ctx, result.message, getSnapshot());
					return;
				}
				const snapshot = commitState(result.state, ctx, result.message);
				sendTerminalBlock(ctx, `${result.message}\n\n${formatTasksMarkdown(snapshot)}`, snapshot);
				return;
			}

			if (sub === "done") {
				const id = parseTaskId(tokens[1]);
				if (id === undefined) {
					const msg = "请提供有效的正整数任务编号，例如 `/tasks done 1 --verified`";
					updateUI(ctx, getSnapshot(), msg, "warning");
					sendTerminalBlock(ctx, msg, getSnapshot());
					return;
				}
				let verified = false;
				let artifact: string | undefined;
				for (let i = 2; i < tokens.length; i++) {
					if (tokens[i] === "--verified" || tokens[i] === "-v") {
						verified = true;
					} else if ((tokens[i] === "--artifact" || tokens[i] === "-a") && i + 1 < tokens.length) {
						artifact = tokens[i + 1];
						i++;
					}
				}
				const result = completeTask(state, id, { verified, artifact });
				if (!result.ok) {
					updateUI(ctx, getSnapshot(), result.message, "warning");
					sendTerminalBlock(ctx, result.message, getSnapshot());
					return;
				}
				const snapshot = commitState(result.state, ctx, result.message);
				sendTerminalBlock(ctx, `${result.message}\n\n${formatTasksMarkdown(snapshot)}`, snapshot);
				return;
			}

			// 默认将未知子参数视为快速新增任务标题（防止用户直接输入 /tasks 写报告）
			const fallbackAdd = addTask(state, { title: args.trim() });
			if (!fallbackAdd.ok) {
				sendTerminalBlock(ctx, TASKS_HELP, getSnapshot());
				return;
			}
			const snapshot = commitState(fallbackAdd.state, ctx, fallbackAdd.message);
			sendTerminalBlock(ctx, `${fallbackAdd.message}\n\n${formatTasksMarkdown(snapshot)}`, snapshot);
		},
	});

	// 注册 /progress 斜杠命令（C-02）
	pi.registerCommand("progress", {
		description: "查看或切换单次作业的四阶段任务进度（初始化/执行取证/摘要/交付）",
		handler: async (args, ctx) => {
			const tokens = tokenizeArgs(args);
			const sub = (tokens[0] ?? "show").toLowerCase();

			if (sub === "help" || sub === "-h" || sub === "--help") {
				sendTerminalBlock(ctx, PROGRESS_HELP, getSnapshot());
				return;
			}

			if (sub === "show" || sub === "") {
				const snapshot = getSnapshot();
				sendTerminalBlock(ctx, formatProgressMarkdown(snapshot), snapshot);
				return;
			}

			if (sub === "next") {
				const result = advanceStage(state);
				if (!result.ok) {
					const snapshot = getSnapshot();
					updateUI(ctx, snapshot, result.message, "info");
					sendTerminalBlock(ctx, `${result.message}\n\n${formatProgressMarkdown(snapshot)}`, snapshot);
					return;
				}
				const snapshot = commitState(result.state, ctx, result.message);
				sendTerminalBlock(ctx, `${result.message}\n\n${formatProgressMarkdown(snapshot)}`, snapshot);
				return;
			}

			if (sub === "stage" || sub === "set") {
				const target = parseTaskStage(tokens[1]);
				if (!target) {
					const msg = "阶段无效，请指定：`初始化` / `执行取证` / `摘要` / `交付`";
					updateUI(ctx, getSnapshot(), msg, "warning");
					sendTerminalBlock(ctx, msg, getSnapshot());
					return;
				}
				const result = setStage(state, target);
				const snapshot = commitState(result.state, ctx, result.message);
				sendTerminalBlock(ctx, `${result.message}\n\n${formatProgressMarkdown(snapshot)}`, snapshot);
				return;
			}

			const directStage = parseTaskStage(sub);
			if (directStage) {
				const result = setStage(state, directStage);
				const snapshot = commitState(result.state, ctx, result.message);
				sendTerminalBlock(ctx, `${result.message}\n\n${formatProgressMarkdown(snapshot)}`, snapshot);
				return;
			}

			sendTerminalBlock(ctx, PROGRESS_HELP, getSnapshot());
		},
	});

	// 注册 /summary 斜杠命令（C-04）
	pi.registerCommand("summary", {
		description: "生成当前任务摘要（改过的文件、产出物、耗时、未验证项）",
		handler: async (args, ctx) => {
			const tokens = tokenizeArgs(args);
			const sub = (tokens[0] ?? "show").toLowerCase();

			if (sub === "help" || sub === "-h" || sub === "--help") {
				sendTerminalBlock(ctx, SUMMARY_HELP, getSnapshot());
				return;
			}

			if (sub === "artifact" || sub === "add-artifact") {
				const targetPath = tokens.slice(1).join(" ");
				const result = addArtifact(state, targetPath);
				if (!result.ok) {
					updateUI(ctx, getSnapshot(), result.message, "warning");
					sendTerminalBlock(ctx, result.message, getSnapshot());
					return;
				}
				const snapshot = result.state !== state ? commitState(result.state, ctx, result.message) : getSnapshot();
				sendTerminalBlock(ctx, `${result.message}\n\n${snapshot.summary.markdown}`, snapshot);
				return;
			}

			const snapshot = getSnapshot();
			sendTerminalBlock(ctx, snapshot.summary.markdown, snapshot);
		},
	});
}
