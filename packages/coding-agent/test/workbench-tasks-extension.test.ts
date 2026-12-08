import { describe, expect, it, vi } from "vitest";
import { parseTaskStage, type WorkbenchTasksSnapshot } from "../../../.pi/extensions/workbench-tasks/contracts.ts";
import workbenchTasksExtension, {
	WORKBENCH_EVENTS,
	WORKBENCH_TASKS_ENTRY_TYPE,
} from "../../../.pi/extensions/workbench-tasks/index.ts";
import {
	buildTaskSummary,
	createInitialState,
	formatDuration,
	normalizePath,
	reconstructStateFromBranch,
} from "../../../.pi/extensions/workbench-tasks/store.ts";
import type { ExtensionAPI, ExtensionContext } from "../src/core/extensions/index.ts";
import type { SessionEntry } from "../src/core/session-manager.ts";

type CommandHandler = (args: string, ctx: ExtensionContext) => Promise<void> | void;
type EventHandler = (event: any, ctx: ExtensionContext) => Promise<void> | void;

interface ToolDefinitionMock {
	name: string;
	execute: (
		toolCallId: string,
		params: Record<string, unknown>,
		signal?: AbortSignal,
		onUpdate?: unknown,
		ctx?: ExtensionContext,
	) => Promise<{ content: Array<{ type: string; text: string }>; details: Record<string, unknown> }>;
}

function createHarness(options: { hasUI?: boolean; initialBranch?: SessionEntry[] } = {}) {
	const commands = new Map<string, CommandHandler>();
	const handlers = new Map<string, EventHandler[]>();
	const eventBusListeners = new Map<string, Array<(data: unknown) => void>>();
	const tools = new Map<string, ToolDefinitionMock>();
	const messageRenderers = new Map<string, unknown>();

	let branchEntries: SessionEntry[] = [...(options.initialBranch ?? [])];
	let entryCounter = 1;
	const sentMessages: Array<{ customType: string; content: string; details?: unknown }> = [];
	const emittedEvents: Array<{ event: string; data: unknown }> = [];

	const appendEntry = vi.fn<ExtensionAPI["appendEntry"]>((customType, data) => {
		branchEntries.push({
			type: "custom",
			id: `entry-${entryCounter++}`,
			parentId: null,
			timestamp: new Date().toISOString(),
			customType,
			data,
		} as SessionEntry);
	});

	const sendMessage = vi.fn<ExtensionAPI["sendMessage"]>((message) => {
		sentMessages.push({
			customType: message.customType,
			content: typeof message.content === "string" ? message.content : "",
			details: message.details,
		});
	});

	const api = {
		on(event: string, handler: EventHandler) {
			const list = handlers.get(event) ?? [];
			list.push(handler);
			handlers.set(event, list);
			return () => {};
		},
		registerCommand(name: string, command: { handler: CommandHandler }) {
			commands.set(name, command.handler);
		},
		registerTool(tool: ToolDefinitionMock) {
			tools.set(tool.name, tool);
		},
		registerMessageRenderer(customType: string, renderer: unknown) {
			messageRenderers.set(customType, renderer);
		},
		appendEntry,
		sendMessage,
		events: {
			on(event: string, listener: (data: unknown) => void) {
				const list = eventBusListeners.get(event) ?? [];
				list.push(listener);
				eventBusListeners.set(event, list);
				return () => {};
			},
			emit(event: string, data: unknown) {
				emittedEvents.push({ event, data });
				for (const listener of eventBusListeners.get(event) ?? []) {
					listener(data);
				}
			},
		},
	} as unknown as ExtensionAPI;

	workbenchTasksExtension(api);

	const setStatus = vi.fn();
	const notify = vi.fn();

	const ctx = {
		hasUI: options.hasUI ?? true,
		ui: {
			setStatus,
			notify,
			theme: {
				fg: (_name: string, text: string) => text,
				bg: (_name: string, text: string) => text,
				bold: (text: string) => text,
			},
		},
		sessionManager: {
			getBranch: () => branchEntries,
		},
	} as unknown as ExtensionContext;

	async function triggerEvent(eventName: string, payload: Record<string, unknown> = {}) {
		for (const handler of handlers.get(eventName) ?? []) {
			await handler({ type: eventName, ...payload }, ctx);
		}
	}

	async function runCommand(name: string, args = "") {
		const handler = commands.get(name);
		if (!handler) throw new Error(`Missing command: /${name}`);
		await handler(args, ctx);
	}

	async function runTool(params: Record<string, unknown>) {
		const tool = tools.get("workbench_task");
		if (!tool) throw new Error("Missing workbench_task tool");
		return tool.execute(`call-${entryCounter++}`, params, undefined, undefined, ctx);
	}

	function setBranch(entries: SessionEntry[]) {
		branchEntries = [...entries];
	}

	function getBranch(): SessionEntry[] {
		return [...branchEntries];
	}

	function latestSnapshot(): WorkbenchTasksSnapshot | undefined {
		for (let i = emittedEvents.length - 1; i >= 0; i--) {
			if (emittedEvents[i].event === WORKBENCH_EVENTS.TASKS_UPDATED) {
				return emittedEvents[i].data as WorkbenchTasksSnapshot;
			}
		}
		return undefined;
	}

	return {
		appendEntry,
		api,
		ctx,
		emittedEvents,
		getBranch,
		latestSnapshot,
		messageRenderers,
		notify,
		runCommand,
		runTool,
		sendMessage,
		sentMessages,
		setBranch,
		setStatus,
		triggerEvent,
	};
}

describe("workbench-tasks extension (C-01, C-02, C-04)", () => {
	it("initializes cleanly on an empty session and renders 暂无 for empty lists", async () => {
		const h = createHarness({ hasUI: true });
		await h.triggerEvent("session_start", { reason: "startup" });

		expect(h.setStatus).toHaveBeenCalledWith("workbench-tasks", "任务 0/0 | 阶段:初始化(0%) | 未验证:0");

		await h.runCommand("tasks");
		await h.runCommand("progress");
		await h.runCommand("summary");

		expect(h.sentMessages).toHaveLength(3);
		expect(h.sentMessages[0].content).toContain("暂无");
		expect(h.sentMessages[1].content).toContain("当前：初始化 1/4 | 完成度 0%");
		expect(h.sentMessages[1].content).toContain("暂无");
		expect(h.sentMessages[2].content).toContain("**改过的文件**\n- 暂无");
		expect(h.sentMessages[2].content).toContain("**产出物**\n- 暂无");
		expect(h.sentMessages[2].content).toContain("**未验证项 / 缺口**\n- 暂无");
		expect(h.messageRenderers.has("workbench-tasks-output")).toBe(true);
	});

	it("runs safely in -p headless mode (hasUI: false) without calling interactive UI", async () => {
		const h = createHarness({ hasUI: false });
		await h.triggerEvent("session_start", { reason: "startup" });

		await h.runCommand("tasks", "add 无界面模式测试");
		await h.runCommand("progress", "next");
		const toolRes = await h.runTool({ action: "summary" });

		expect(h.setStatus).not.toHaveBeenCalled();
		expect(h.notify).not.toHaveBeenCalled();
		expect(h.sentMessages).toHaveLength(2);
		expect(toolRes.content[0].text).toContain("当前阶段：执行取证");
	});

	it("supports full C-01 task lifecycle and handles invalid inputs gracefully", async () => {
		const h = createHarness();
		await h.triggerEvent("session_start", { reason: "startup" });

		await h.runCommand("tasks", "add 编写测试 --stage 执行取证");
		await h.runCommand("tasks", "start 1");
		await h.runCommand("tasks", "done 1");

		let snap = h.latestSnapshot();
		expect(snap?.tasks).toHaveLength(1);
		expect(snap?.tasks[0].status).toBe("done");
		expect(snap?.tasks[0].verified).toBe(false);
		expect(snap?.summary.unverifiedItems).toEqual(["#1 编写测试（未验证）"]);

		await h.runCommand("tasks", "verify 1");
		snap = h.latestSnapshot();
		expect(snap?.tasks[0].verified).toBe(true);
		expect(snap?.summary.unverifiedItems).toEqual([]);

		await h.runCommand("tasks", "reopen 1");
		snap = h.latestSnapshot();
		expect(snap?.tasks[0].status).toBe("pending");
		expect(snap?.tasks[0].verified).toBe(false);

		await h.runCommand("tasks", "add 待删除任务");
		await h.runCommand("tasks", "rm 2");
		snap = h.latestSnapshot();
		expect(snap?.tasks.map((t) => t.id)).toEqual([1]);

		// Edge cases: empty title & nonexistent task id
		await h.runCommand("tasks", "add   ");
		await h.runCommand("tasks", "done 999");
		expect(h.notify).toHaveBeenCalledWith("任务标题不能为空", "warning");
		expect(h.notify).toHaveBeenCalledWith("未找到任务 #999", "warning");

		await h.runCommand("tasks", "history");
		expect(h.sentMessages.at(-1)?.content).toContain("新增任务 #1「编写测试」");
		expect(h.sentMessages.at(-1)?.content).toContain("删除任务 #2");

		await h.runCommand("tasks", "clear");
		expect(h.latestSnapshot()?.tasks).toEqual([]);
	});

	it("reconstructs distinct task and stage states when switching branches via session_tree", async () => {
		const h = createHarness();
		await h.triggerEvent("session_start", { reason: "startup" });

		// Branch A: 1 task in execute stage
		await h.runCommand("tasks", "add 分支A任务");
		await h.runCommand("progress", "stage 执行取证");
		const branchA = h.getBranch();

		// Branch B: fresh branch with 2 tasks in deliver stage
		h.setBranch([]);
		await h.triggerEvent("session_tree", { newLeafId: "leaf-empty", oldLeafId: "leaf-a" });
		expect(h.latestSnapshot()?.tasks).toEqual([]);
		expect(h.latestSnapshot()?.progress.currentStage).toBe("init");

		await h.runTool({ action: "add", title: "分支B任务1", stage: "summary" });
		await h.runTool({ action: "add", title: "分支B任务2", stage: "deliver" });
		await h.runTool({ action: "set_stage", stage: "deliver" });
		const branchB = h.getBranch();

		// Switch back to Branch A
		h.setBranch(branchA);
		await h.triggerEvent("session_tree", { newLeafId: "leaf-a", oldLeafId: "leaf-b" });
		expect(h.latestSnapshot()?.tasks.map((t) => t.title)).toEqual(["分支A任务"]);
		expect(h.latestSnapshot()?.progress.currentStage).toBe("execute");

		// Switch forward to Branch B
		h.setBranch(branchB);
		await h.triggerEvent("session_tree", { newLeafId: "leaf-b", oldLeafId: "leaf-a" });
		expect(h.latestSnapshot()?.tasks.map((t) => t.title)).toEqual(["分支B任务1", "分支B任务2"]);
		expect(h.latestSnapshot()?.progress.currentStage).toBe("deliver");
	});

	it("also reconstructs state from workbench_task toolResult details when custom entry is absent", () => {
		const base = createInitialState("2026-12-07T08:00:00.000Z");
		base.tasks.push({
			id: 1,
			title: "来自toolResult的任务",
			status: "done",
			stage: "summary",
			verified: true,
			createdAt: "2026-12-07T08:00:00.000Z",
			updatedAt: "2026-12-07T08:05:00.000Z",
			completedAt: "2026-12-07T08:05:00.000Z",
		});
		base.currentStage = "summary";

		const entries = [
			{
				type: "message",
				id: "m1",
				parentId: null,
				timestamp: "2026-12-07T08:05:00.000Z",
				message: {
					role: "toolResult",
					toolCallId: "tc-1",
					toolName: "workbench_task",
					content: [{ type: "text", text: "ok" }],
					details: { state: base },
					isError: false,
					timestamp: Date.now(),
				},
			},
		] as unknown as SessionEntry[];

		const restored = reconstructStateFromBranch(entries);
		expect(restored.currentStage).toBe("summary");
		expect(restored.tasks).toHaveLength(1);
		expect(restored.tasks[0].title).toBe("来自toolResult的任务");
		expect(reconstructStateFromBranch([]).history).toEqual([]);
		expect(WORKBENCH_TASKS_ENTRY_TYPE).toBe("workbench-tasks:state");
	});

	it("tracks C-02 four-stage progress, completed items, gaps, and final-stage boundary", async () => {
		expect(parseTaskStage("INIT")).toBe("init");
		expect(parseTaskStage("执行取证")).toBe("execute");
		expect(parseTaskStage("摘要")).toBe("summary");
		expect(parseTaskStage("deliver")).toBe("deliver");
		expect(parseTaskStage("unknown")).toBeUndefined();

		const h = createHarness();
		await h.triggerEvent("session_start", { reason: "startup" });

		await h.runTool({ action: "add", title: "环境检查", stage: "init" });
		await h.runTool({ action: "done", id: 1, verified: true });
		await h.runTool({ action: "add", title: "运行实测", stage: "execute" });
		await h.runTool({ action: "done", id: 2, verified: false });
		await h.runTool({ action: "add", title: "整理报告", stage: "summary" });

		await h.runCommand("progress", "next"); // init -> execute
		await h.runCommand("progress", "next"); // execute -> summary
		await h.runCommand("progress", "next"); // summary -> deliver
		const boundary = await h.runTool({ action: "advance_stage" });
		expect(boundary.content[0].text).toContain("当前已处于最后阶段「交付」");

		const snap = h.latestSnapshot()!;
		expect(snap.progress.currentStage).toBe("deliver");
		expect(snap.progress.doneTasks).toBe(2);
		expect(snap.progress.totalTasks).toBe(3);
		expect(snap.progress.percent).toBe(67);
		expect(snap.progress.completedItems).toEqual(["#1 环境检查（已验证）", "#2 运行实测"]);
		expect(snap.progress.gaps).toEqual(["#2 运行实测（已完成但未验证）", "#3 整理报告（待处理）"]);
	});

	it("tracks C-04 modified files (Windows path normalization), ignores failed tools, and collects artifacts", async () => {
		const h = createHarness();
		await h.triggerEvent("session_start", { reason: "startup" });

		// Failed write must be ignored; read must be ignored
		await h.triggerEvent("tool_result", {
			toolName: "write",
			isError: true,
			input: { path: "bad/ignored.ts" },
		});
		await h.triggerEvent("tool_result", {
			toolName: "read",
			isError: false,
			input: { path: "README.md" },
		});

		// Windows backslash & forward slash pointing to same file should deduplicate
		await h.triggerEvent("tool_result", {
			toolName: "write",
			isError: false,
			input: { path: "docs\\report.md" },
		});
		await h.triggerEvent("tool_result", {
			toolName: "edit",
			isError: false,
			input: { path: "docs/report.md" },
		});

		// Manual artifact + screenshot event from Member 2 (D-01)
		await h.runCommand("summary", "artifact dist\\bundle\\cli.js");
		h.api.events.emit(WORKBENCH_EVENTS.SCREENSHOT_CAPTURED, {
			path: "07pi-agent\\evidence\\shot-01.png",
		});

		await h.runCommand("summary");
		const snap = h.latestSnapshot()!;
		expect(snap.summary.modifiedFiles).toHaveLength(1);
		expect(snap.summary.modifiedFiles[0].path).toBe("docs/report.md");
		expect(snap.summary.modifiedFiles[0].tool).toBe("edit");
		expect(snap.summary.artifacts).toEqual(["dist/bundle/cli.js", "07pi-agent/evidence/shot-01.png"]);
		expect(h.sentMessages.at(-1)?.content).toBe(snap.summary.markdown);
	});

	it("formats duration reliably and serves identical read-only snapshots over pi.events", async () => {
		expect(normalizePath(" a\\b\\c.md ")).toBe("a/b/c.md");
		expect(formatDuration(500)).toBe("< 1s");
		expect(formatDuration(45_000)).toBe("45s");
		expect(formatDuration(192_000)).toBe("3m 12s");
		expect(formatDuration(3_902_000)).toBe("1h 05m 02s");

		const state = createInitialState("2026-12-07T08:00:00.000Z");
		const summary = buildTaskSummary(state, "2026-12-07T08:03:12.000Z");
		expect(summary.elapsedText).toBe("3m 12s");

		const h = createHarness();
		await h.triggerEvent("session_start", { reason: "startup" });
		await h.runCommand("tasks", "add 验证数据总线一致性");

		let repliedSnapshot: WorkbenchTasksSnapshot | undefined;
		h.api.events.emit(WORKBENCH_EVENTS.REQUEST_SNAPSHOT, {
			reply: (snap: WorkbenchTasksSnapshot) => {
				repliedSnapshot = snap;
			},
		});

		expect(repliedSnapshot).toBeDefined();
		expect(repliedSnapshot?.tasks).toHaveLength(1);
		expect(repliedSnapshot?.tasks[0].title).toBe("验证数据总线一致性");

		await h.runCommand("summary");
		expect(h.sentMessages.at(-1)?.content).toBe(
			(h.sentMessages.at(-1)?.details as WorkbenchTasksSnapshot).summary.markdown,
		);
	});
});
