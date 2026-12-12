/**
 * Workbench window extension (C-06).
 *
 * `/workbench` starts a loopback HTTP server and opens a local chat workbench:
 * conversation list, transcript, composer, model/thinking controls, file
 * references, and a compact inspector for tasks, usage, repository state, and
 * the current task summary. Task/progress/summary data comes from the
 * C-01/C-02/C-04 extension through the shared event contract.
 */

import { spawn } from "node:child_process";
import { readdir, readFile, stat } from "node:fs/promises";
import { isAbsolute, relative, resolve } from "node:path";
import type { AssistantMessage, ToolResultMessage } from "@earendil-works/pi-ai";
import {
	SessionManager,
	type ExtensionAPI,
	type ExtensionCommandContext,
	type ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import { PAGE_HTML } from "./page.ts";
import { WORKBENCH_EVENTS } from "../workbench-tasks/contracts.ts";
import {
	type WorkbenchChatAction,
	type WorkbenchChatMessage,
	type WorkbenchChatStats,
	type WorkbenchChatView,
	type WorkbenchConversation,
	type WorkbenchFileOption,
	type WorkbenchGitAction,
	type WorkbenchGitDiffView,
	type WorkbenchModelOption,
	type WorkbenchProgressView,
	type WorkbenchRepoChange,
	type WorkbenchRepoView,
	type WorkbenchScreenshotView,
	type WorkbenchServerHandle,
	type WorkbenchSettingsView,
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
let commandContext: ExtensionCommandContext | undefined;
let currentPi: ExtensionAPI | undefined;
let tasksSnapshot: TasksSnapshot | undefined;
let liveMessage: WorkbenchChatMessage | undefined;
let liveToolName: string | undefined;
let waitingForUI = false;
let lastScreenshot: WorkbenchScreenshotView | undefined;
let conversationCache: { cwd: string; at: number; conversations: WorkbenchConversation[] } | undefined;
let repoCache: { cwd: string; at: number; repo: WorkbenchRepoView } | undefined;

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

function asScreenshot(value: unknown): WorkbenchScreenshotView | undefined {
	if (!isRecord(value)) return undefined;
	if (
		typeof value.number !== "number" ||
		typeof value.path !== "string" ||
		typeof value.windowTitle !== "string" ||
		typeof value.capturedAt !== "string" ||
		typeof value.command !== "string"
	) {
		return undefined;
	}
	return {
		number: value.number,
		windowTitle: value.windowTitle,
		path: value.path,
		capturedAt: value.capturedAt,
		command: value.command,
	};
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
	const status = line.slice(0, 2);
	let path = line.slice(3);
	const renameIndex = path.indexOf(" -> ");
	if (renameIndex >= 0) path = path.slice(renameIndex + 4);
	return { status, path };
}

async function collectRepo(pi: ExtensionAPI, cwd: string): Promise<WorkbenchRepoView> {
	const cached = repoCache;
	if (cached && cached.cwd === cwd && Date.now() - cached.at < 1500) return cached.repo;
	const status = await pi.exec("git", ["-c", "core.quotePath=false", "status", "--porcelain=v1", "-b"], {
		cwd,
		timeout: 5000,
	});
	if (status.code !== 0) {
		const repo: WorkbenchRepoView = {
			available: false,
			changes: [],
			diffStat: "",
			recent: [],
			reason: firstLine(status.stderr) || "当前目录不是 Git 仓库",
		};
		repoCache = { cwd, at: Date.now(), repo };
		return repo;
	}

	const lines = status.stdout.split(/\r?\n/).filter((line) => line.length > 0);
	const header = lines[0]?.startsWith("## ") ? (lines.shift() ?? "") : "";
	const branch = header.replace(/^##\s+/, "").split("...")[0] ?? "";
	const changes = lines.map(parseStatusLine);

	const [diff, log] = await Promise.all([
		pi.exec("git", ["-c", "core.quotePath=false", "diff", "--stat", "HEAD"], { cwd, timeout: 5000 }),
		pi.exec("git", ["log", "-3", "--oneline"], { cwd, timeout: 5000 }),
	]);

	const repo: WorkbenchRepoView = {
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
	repoCache = { cwd, at: Date.now(), repo };
	return repo;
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
		"工作台",
		`目录：${state.cwd}`,
		`任务：${taskLine}`,
		`进度：${progressLine}`,
		`用量：${state.usage.model}，${state.usage.input + state.usage.output} tokens，$${state.usage.cost.toFixed(3)}`,
		`仓库：${repoLine}`,
	].join("\n");
}

function contentText(content: string | readonly { type: string; text?: string }[]): string {
	if (typeof content === "string") return content;
	return content
		.filter((part) => part.type === "text")
		.map((part) => part.text ?? "")
		.join("\n")
		.trim();
}

const THINKING_LEVELS = ["off", "minimal", "low", "medium", "high", "xhigh", "max"] as const;
type ThinkingLevelName = (typeof THINKING_LEVELS)[number];

function buildSettings(ctx: ExtensionContext, pi: ExtensionAPI): WorkbenchSettingsView {
	const current = ctx.model;
	const models: WorkbenchModelOption[] = ctx.modelRegistry
		.getAvailable()
		.map((model) => ({
			provider: model.provider,
			id: model.id,
			name: model.name || model.id,
			reasoning: model.reasoning,
			contextWindow: model.contextWindow,
		}))
		.sort((a, b) => a.provider.localeCompare(b.provider) || a.name.localeCompare(b.name));
	return {
		model: current
			? { provider: current.provider, id: current.id, name: current.name || current.id }
			: { provider: "", id: "", name: "未选择模型" },
		models,
		thinkingLevel: ctx.thinkingLevel ?? "off",
		thinkingLevels: current && !current.reasoning
			? ["off"]
			: THINKING_LEVELS.filter(
					(level) => level === "off" || !current?.thinkingLevelMap || current.thinkingLevelMap[level] !== null,
				),
		commands: pi.getCommands().map((command) => ({ name: command.name, description: command.description ?? "" })),
	};
}

function buildStats(ctx: ExtensionContext): WorkbenchChatStats {
	let turns = 0;
	let steps = 0;
	let totalTokens = 0;
	let inputTokens = 0;
	let cacheRead = 0;
	let cost = 0;
	let tokensPerSecond: number | null = null;
	for (const entry of ctx.sessionManager.getBranch()) {
		if (entry.type === "message") {
			if (entry.message.role === "user") turns += 1;
			if (entry.message.role === "assistant") {
				steps += 1;
				const usage = entry.message.usage;
				totalTokens += usage.totalTokens;
				inputTokens += usage.input;
				cacheRead += usage.cacheRead;
				cost += usage.cost.total;
				if (entry.message.durationMs && usage.output > 0) {
					tokensPerSecond = usage.output / (entry.message.durationMs / 1000);
				}
			}
			if (entry.message.role === "toolResult") steps += 1;
		}
	}
	const context = ctx.getContextUsage();
	return {
		turns,
		steps,
		tokensPerSecond,
		totalTokens,
		cacheHitPercent: cacheRead > 0 ? (cacheRead / (cacheRead + inputTokens)) * 100 : null,
		contextPercent: context?.percent ?? null,
		cost,
	};
}

function imagesFromContent(content: string | readonly { type: string; data?: string; mimeType?: string }[]): string[] {
	if (typeof content === "string") return [];
	return content
		.filter((part) => part.type === "image" && part.data && part.mimeType)
		.map((part) => `data:${part.mimeType};base64,${part.data}`);
}

function extractFileBlocks(text: string): { text: string; files: string[] } {
	const files: string[] = [];
	const clean = text.replace(/<pi-file path="([^"]+)">\n[\s\S]*?\n<\/pi-file>\n?/g, (_match, path: string) => {
		files.push(path);
		return "";
	});
	return { text: clean.trim(), files };
}

async function listProjectFiles(cwd: string, query: string): Promise<WorkbenchFileOption[]> {
	const root = resolve(cwd);
	const skipped = new Set([".git", "node_modules", "dist", "build", "coverage", ".next", ".venv", "target", "evidence"]);
	const found: WorkbenchFileOption[] = [];
	const needle = query.replace(/^@/, "").trim().toLowerCase();

	async function walk(directory: string, depth: number): Promise<void> {
		if (depth > 8 || found.length >= 200) return;
		let entries;
		try {
			entries = await readdir(directory, { withFileTypes: true });
		} catch {
			return;
		}
		entries.sort((a, b) => a.name.localeCompare(b.name));
		for (const entry of entries) {
			if (found.length >= 200) return;
			if (entry.isSymbolicLink()) continue;
			if (entry.isDirectory()) {
				if (!skipped.has(entry.name)) await walk(resolve(directory, entry.name), depth + 1);
				continue;
			}
			if (!entry.isFile()) continue;
			const path = relative(root, resolve(directory, entry.name)).split("\\").join("/");
			if (needle && !path.toLowerCase().includes(needle)) continue;
			found.push({ path, name: entry.name });
		}
	}

	await walk(root, 0);
	return found.sort((a, b) => a.path.length - b.path.length || a.path.localeCompare(b.path));
}

function safeProjectPath(cwd: string, input: string): string {
	const root = resolve(cwd);
	const target = resolve(root, input);
	const rel = relative(root, target);
	if (!rel || rel.startsWith("..") || isAbsolute(rel)) throw new Error("文件必须位于当前项目内");
	const segments = rel.split(/[\\/]/).map((segment) => segment.toLowerCase());
	if (segments.some((segment) => [".git", "node_modules", ".ssh", ".gnupg", ".env", "auth.json"].includes(segment))) {
		throw new Error("不引用凭据或依赖目录中的文件");
	}
	return rel.split("\\").join("/");
}

async function readFileReference(
	cwd: string,
	input: string,
): Promise<{ path: string; content: string }> {
	const path = safeProjectPath(cwd, input);
	const info = await stat(resolve(cwd, path));
	if (!info.isFile()) throw new Error(`${path} 不是文件`);
	if (info.size > 64 * 1024) throw new Error(`${path} 超过 64KB`);
	const buffer = await readFile(resolve(cwd, path));
	if (buffer.includes(0)) throw new Error(`${path} 不是文本文件`);
	return { path, content: buffer.toString("utf8") };
}

function fileContext(files: { path: string; content: string }[]): string {
	return files.map((file) => `<pi-file path="${file.path}">\n${file.content}\n</pi-file>`).join("\n\n") + "\n\n";
}

function truncate(text: string, limit: number): string {
	const compact = text.replace(/\s+/g, " ").trim();
	return compact.length > limit ? compact.slice(0, limit - 1) + "…" : compact;
}

function toolNames(message: AssistantMessage): string[] {
	const names: string[] = [];
	for (const part of message.content) {
		if (part.type === "toolCall") names.push(part.name);
	}
	return names;
}

function buildMessages(ctx: ExtensionContext): WorkbenchChatMessage[] {
	const messages: WorkbenchChatMessage[] = [];
	const pendingImages: string[] = [];
	let lastUserMessage: WorkbenchChatMessage | undefined;

	function readImageEntry(data: unknown): string[] {
		if (!data || typeof data !== "object") return [];
		const images = (data as { images?: unknown }).images;
		if (!Array.isArray(images)) return [];
		return images.filter((image): image is string => typeof image === "string" && image.startsWith("data:image/"));
	}

	for (const entry of ctx.sessionManager.getBranch()) {
		if (entry.type === "custom" && entry.customType === "workbench:user-images") {
			const images = readImageEntry(entry.data);
			if (!images.length) continue;
			if (lastUserMessage) lastUserMessage.images = images;
			else pendingImages.push(...images);
			continue;
		}
		if (entry.type === "message") {
			const message = entry.message;
			if (message.role === "user") {
				const parsed = extractFileBlocks(contentText(message.content));
				const images = [...pendingImages.splice(0), ...imagesFromContent(message.content)];
				if (parsed.text || parsed.files.length || images.length) {
					const chatMessage: WorkbenchChatMessage = {
						id: entry.id,
						role: "user",
						text: parsed.text,
						timestamp: entry.timestamp,
						files: parsed.files.length ? parsed.files : undefined,
						images: images.length ? images : undefined,
					};
					messages.push(chatMessage);
					lastUserMessage = chatMessage;
				}
				continue;
			}
			if (message.role === "assistant") {
				const text = contentText(message.content);
				const calls = toolNames(message).filter((name) => !name.startsWith("workbench"));
				if (text || calls.length) {
					messages.push({
						id: entry.id,
						role: "assistant",
						text,
						timestamp: entry.timestamp,
						toolCalls: calls.length ? calls : undefined,
					});
				}
				continue;
			}
			if (message.role === "toolResult") {
				const result: ToolResultMessage = message;
				if (result.toolName.startsWith("workbench")) continue;
				const text = contentText(result.content);
				const images = imagesFromContent(result.content);
				messages.push({
					id: entry.id,
					role: "tool",
					text: truncate(text || (result.isError ? "工具执行失败" : "工具执行完成"), 1200),
					timestamp: entry.timestamp,
					toolName: result.toolName,
					images: images.length ? images : undefined,
					isError: result.isError,
				});
			}
			continue;
		}
		if (entry.type === "custom_message" && entry.display) {
			// Task/screenshot extension notices are shown in the inspector, not
			// as chat turns. Keep the transcript focused on user and model text.
			continue;
		}
	}
	if (liveMessage && !messages.some((message) => message.id === liveMessage?.id)) {
		messages.push(liveMessage);
	}
	return messages.slice(-120);
}

function currentSessionName(ctx: ExtensionContext): string {
	const name = ctx.sessionManager.getSessionName();
	if (name) return name;
	for (const entry of [...ctx.sessionManager.getBranch()].reverse()) {
		if (entry.type !== "message" || entry.message.role !== "user") continue;
		const text = extractFileBlocks(contentText(entry.message.content)).text;
		if (text) return truncate(firstLine(text), 40);
	}
	return "新对话";
}

async function listConversations(ctx: ExtensionContext): Promise<WorkbenchConversation[]> {
	const cached = conversationCache;
	if (cached && cached.cwd === ctx.cwd && Date.now() - cached.at < 2500) return cached.conversations;
	const currentPath = ctx.sessionManager.getSessionFile();
	const currentId = ctx.sessionManager.getSessionId();
	let infos: Awaited<ReturnType<typeof SessionManager.list>> = [];
	try {
		infos = await SessionManager.list(ctx.cwd);
	} catch {
		infos = [];
	}
	const conversations: WorkbenchConversation[] = infos.slice(0, 40).map((info) => ({
		id: info.id,
		path: info.path,
		name: info.name || truncate(firstLine(extractFileBlocks(info.firstMessage).text), 40) || "新对话",
		preview: truncate(firstLine(extractFileBlocks(info.firstMessage).text), 80),
		updatedAt: info.modified.toISOString(),
		messageCount: info.messageCount,
		current: info.path === currentPath,
	}));
	if (!conversations.some((conversation) => conversation.current)) {
		conversations.unshift({
			id: currentId,
			path: currentPath ?? "",
			name: currentSessionName(ctx),
			preview: "",
			updatedAt: new Date().toISOString(),
			messageCount: messagesCount(ctx),
			current: true,
		});
	}
	conversationCache = { cwd: ctx.cwd, at: Date.now(), conversations };
	return conversations;
}

function messagesCount(ctx: ExtensionContext): number {
	return ctx.sessionManager.getBranch().filter((entry) => entry.type === "message").length;
}

async function buildChat(pi: ExtensionAPI, ctx: ExtensionContext): Promise<WorkbenchChatView> {
	const [state, conversations] = await Promise.all([buildState(pi, ctx), listConversations(ctx)]);
	const current = conversations.find((conversation) => conversation.current);
	return {
		generatedAt: new Date().toISOString(),
		current: {
			id: ctx.sessionManager.getSessionId(),
			name: current?.name ?? currentSessionName(ctx),
			path: ctx.sessionManager.getSessionFile(),
		},
		conversations,
		messages: buildMessages(ctx),
		busy: !ctx.isIdle(),
		status: waitingForUI ? "等待终端确认" : liveToolName ? `执行 ${liveToolName}` : ctx.isIdle() ? "空闲" : "思考中",
		settings: buildSettings(ctx, pi),
		stats: buildStats(ctx),
		lastScreenshot,
		state,
	};
}

async function gitOutput(
	pi: ExtensionAPI,
	cwd: string,
	args: string[],
): Promise<{ code: number; stdout: string; stderr: string }> {
	const result = await pi.exec("git", ["-c", "core.quotePath=false", ...args], { cwd, timeout: 15000 });
	return result;
}

async function getGitDiff(pi: ExtensionAPI, cwd: string, path: string, staged: boolean): Promise<WorkbenchGitDiffView> {
	const safePath = safeProjectPath(cwd, path);
	const args = ["diff", ...(staged ? ["--cached"] : []), "--", safePath];
	const result = await gitOutput(pi, cwd, args);
	if (result.code !== 0) return { path: safePath, staged, diff: "", error: result.stderr.trim() || "git diff 失败" };
	if (result.stdout.trim()) return { path: safePath, staged, diff: result.stdout.trim() };
	const status = await gitOutput(pi, cwd, ["status", "--porcelain=v1", "--", safePath]);
	if (status.stdout.startsWith("??")) {
		try {
			const content = await readFile(resolve(cwd, safePath), "utf8");
			const lines = content.split(/\r?\n/);
			const body = lines.map((line) => "+" + line).join("\n");
			return {
				path: safePath,
				staged,
				diff: `diff --git a/${safePath} b/${safePath}\nnew file\n--- /dev/null\n+++ b/${safePath}\n@@ -0,0 +1,${lines.length} @@\n${body}`,
			};
		} catch {
			return { path: safePath, staged, diff: "", error: "无法读取未跟踪文件" };
		}
	}
	return { path: safePath, staged, diff: "" };
}

async function handleGitAction(pi: ExtensionAPI, cwd: string, action: WorkbenchGitAction): Promise<void> {
	if (action.action === "refresh") return;
	if (action.action === "commit") {
		const message = action.message.trim();
		if (!message) throw new Error("提交信息不能为空");
		const staged = await gitOutput(pi, cwd, ["diff", "--cached", "--quiet"]);
		if (staged.code === 0) throw new Error("暂存区没有改动");
		if (staged.code !== 1) throw new Error(staged.stderr.trim() || "无法检查暂存区");
		const result = await gitOutput(pi, cwd, ["commit", "-m", message]);
		if (result.code !== 0) throw new Error(result.stderr.trim() || result.stdout.trim() || "提交失败");
		repoCache = undefined;
		return;
	}
	const path = safeProjectPath(cwd, action.path);
	if (action.action === "stage") {
		const result = await gitOutput(pi, cwd, ["add", "--", path]);
		if (result.code !== 0) throw new Error(result.stderr.trim() || "暂存失败");
	} else {
		const result = await gitOutput(pi, cwd, ["restore", "--staged", "--", path]);
		if (result.code !== 0) {
			const fallback = await gitOutput(pi, cwd, ["rm", "--cached", "--", path]);
			if (fallback.code !== 0) throw new Error(fallback.stderr.trim() || "取消暂存失败");
		}
	}
	repoCache = undefined;
}

async function handleChatAction(pi: ExtensionAPI, action: WorkbenchChatAction): Promise<void> {
	const ctx = activeContext;
	if (!ctx) throw new Error("会话上下文不可用");
	if (action.action === "send") {
		const text = action.text.trim();
		if (!text) throw new Error("消息不能为空");
		let content = text;
		if (action.files?.length) {
			const references = await Promise.all(
				action.files.slice(0, 6).map((file) => readFileReference(ctx.cwd, file)),
			);
			const totalBytes = references.reduce((total, file) => total + Buffer.byteLength(file.content, "utf8"), 0);
			if (totalBytes > 128 * 1024) throw new Error("文件引用总大小超过 128KB");
			content = fileContext(references) + text;
		}
		const options = ctx.isIdle()
			? { expandPromptTemplates: true }
			: { expandPromptTemplates: true, deliverAs: "followUp" as const };
		if (action.images?.length) {
			pi.sendUserMessage(
				[
					{ type: "text", text: content },
					...action.images.map((image) => ({ type: "image" as const, data: image.data, mimeType: image.mimeType })),
				],
				options,
			);
			// Keep the uploaded image visible even when the provider replaces it
			// with an "image omitted" placeholder in the model transcript.
			pi.appendEntry("workbench:user-images", {
				images: action.images.map((image) => `data:${image.mimeType};base64,${image.data}`),
			});
		} else {
			pi.sendUserMessage(content, options);
		}
		return;
	}
	if (action.action === "set_model") {
		const model = ctx.modelRegistry.find(action.provider, action.id);
		if (!model) throw new Error("找不到该模型");
		const selected = await pi.setModel(model);
		if (!selected) throw new Error("该模型未配置可用的认证");
		return;
	}
	if (action.action === "set_thinking") {
		if (!THINKING_LEVELS.includes(action.level as ThinkingLevelName)) throw new Error("不支持的思考强度");
		pi.setThinkingLevel(action.level as ThinkingLevelName);
		return;
	}
	if (action.action === "abort") {
		ctx.abort();
		return;
	}
	if (action.action === "rename") {
		pi.setSessionName(action.name);
		conversationCache = undefined;
		return;
	}
	const command = commandContext;
	if (!command) throw new Error("会话控制不可用，请重新运行 /workbench");
	const bind = (next: ExtensionCommandContext): void => {
		commandContext = next;
		liveMessage = undefined;
		conversationCache = undefined;
	};
	if (action.action === "new") {
		const result = await command.newSession({ withSession: async (next) => bind(next) });
		if (result.cancelled) throw new Error("新建会话被取消");
		return;
	}
	const result = await command.switchSession(action.path, { withSession: async (next) => bind(next) });
	if (result.cancelled) throw new Error("切换会话被取消");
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

async function ensureServer(pi: ExtensionAPI, ctx: ExtensionCommandContext): Promise<string> {
	activeContext = ctx;
	commandContext = ctx;
	if (server) return server.url;
	server = await startWorkbenchServer({
		pageHtml: PAGE_HTML,
		getState: async () => {
			const current = activeContext;
			const api = currentPi;
			if (!current || !api) throw new Error("会话上下文不可用");
			return buildState(api, current);
		},
		getChat: async () => {
			const current = activeContext;
			const api = currentPi;
			if (!current || !api) throw new Error("会话上下文不可用");
			return buildChat(api, current);
		},
		onChatAction: async (action) => {
			if (!currentPi) throw new Error("会话上下文不可用");
			return handleChatAction(currentPi, action);
		},
		getFiles: async (query) => {
			const current = activeContext;
			if (!current) throw new Error("会话上下文不可用");
			return listProjectFiles(current.cwd, query);
		},
		getGitDiff: async (path, staged) => {
			const current = activeContext;
			const api = currentPi;
			if (!current || !api) throw new Error("会话上下文不可用");
			return getGitDiff(api, current.cwd, path, staged);
		},
		onGitAction: async (action) => {
			const current = activeContext;
			const api = currentPi;
			if (!current || !api) throw new Error("会话上下文不可用");
			if (!current.isIdle()) throw new Error("Pi 正在运行，结束当前任务后再修改 Git 状态");
			return handleGitAction(api, current.cwd, action);
		},
		getEvidence: async (path) => {
			const current = activeContext;
			if (!current) throw new Error("会话上下文不可用");
			const safePath = safeProjectPath(current.cwd, path);
			const type = /\.png$/i.test(safePath)
				? "image/png"
				: /\.jpe?g$/i.test(safePath)
					? "image/jpeg"
					: /\.webp$/i.test(safePath)
						? "image/webp"
						: undefined;
			if (!type) throw new Error("只允许读取图片证据");
			return { contentType: type, data: await readFile(resolve(current.cwd, safePath)) };
		},
	});
	return server.url;
}

export default function workbenchWindowExtension(pi: ExtensionAPI): void {
	currentPi = pi;
	pi.events.on(TASKS_UPDATED_EVENT, (payload) => {
		const snapshot = asSnapshot(payload);
		if (snapshot) tasksSnapshot = snapshot;
	});

	pi.events.on(WORKBENCH_EVENTS.SCREENSHOT_CAPTURED, (payload) => {
		const screenshot = asScreenshot(payload);
		if (screenshot) lastScreenshot = screenshot;
	});

	pi.on("session_start", async (_event, ctx) => {
		activeContext = ctx;
		tasksSnapshot = undefined;
		liveMessage = undefined;
		liveToolName = undefined;
		conversationCache = undefined;
		repoCache = undefined;
		pi.events.emit(TASKS_REQUEST_EVENT, (snapshot: unknown) => {
			const parsed = asSnapshot(snapshot);
			if (parsed) tasksSnapshot = parsed;
		});
	});

	pi.on("session_shutdown", async (event) => {
		if (event.reason !== "quit" && event.reason !== "reload") return;
		activeContext = undefined;
		commandContext = undefined;
		await stopServer();
	});

	pi.on("message_start", (event) => {
		if (event.message.role === "assistant") liveMessage = undefined;
	});

	pi.on("message_update", (event) => {
		if (event.message.role !== "assistant") return;
		liveMessage = {
			id: "live",
			role: "assistant",
			text: contentText(event.message.content),
			toolCalls: toolNames(event.message),
			timestamp: new Date().toISOString(),
			streaming: true,
		};
	});

	pi.on("message_end", (event) => {
		if (event.message.role === "assistant") liveMessage = undefined;
	});

	pi.on("tool_execution_start", (event) => {
		liveToolName = event.toolName;
	});

	pi.on("tool_execution_end", () => {
		liveToolName = undefined;
	});

	pi.on("ui_prompt_start", () => {
		waitingForUI = true;
	});

	pi.on("ui_prompt_end", () => {
		waitingForUI = false;
	});

	pi.on("agent_end", () => {
		liveMessage = undefined;
		liveToolName = undefined;
		waitingForUI = false;
	});

	pi.registerCommand("workbench", {
		description: "打开本地工作台窗口（对话、任务与用量）",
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
				if (process.env.PI_WORKBENCH_NO_BROWSER === "1") {
					ctx.ui.notify(`工作台窗口：${url}`, "info");
					return;
				}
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
