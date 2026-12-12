/**
 * Workbench window server.
 *
 * Serves one read-only HTML page and one JSON snapshot endpoint on loopback.
 * This module has no Pi imports so it can be started by a small smoke test.
 */

import { randomBytes } from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

export type WorkbenchTaskStatus = "pending" | "in_progress" | "done";

export interface WorkbenchTaskView {
	id: number;
	title: string;
	status: WorkbenchTaskStatus;
	stage: string;
	verified: boolean;
	artifact?: string;
}

export interface WorkbenchStageView {
	stage: string;
	label: string;
	total: number;
	done: number;
	inProgress: number;
	pending: number;
	isCurrent: boolean;
	completed: boolean;
}

export interface WorkbenchProgressView {
	currentStage: string;
	currentStageLabel: string;
	stageIndex: number;
	totalTasks: number;
	doneTasks: number;
	inProgressTasks: number;
	pendingTasks: number;
	percent: number;
	stages: WorkbenchStageView[];
	completedItems: string[];
	gaps: string[];
}

export interface WorkbenchSummaryView {
	generatedAt: string;
	elapsedText: string;
	currentStageLabel: string;
	completedTasks: WorkbenchTaskView[];
	pendingTasks: WorkbenchTaskView[];
	artifacts: string[];
	unverifiedItems: string[];
	markdown: string;
}

export interface WorkbenchTasksView {
	available: boolean;
	note?: string;
	tasks: WorkbenchTaskView[];
	progress: WorkbenchProgressView | null;
	summary: WorkbenchSummaryView | null;
	updatedAt?: string;
}

export interface WorkbenchUsageView {
	model: string;
	input: number;
	output: number;
	cost: number;
	contextTokens: number | null;
	contextWindow: number;
	contextPercent: number | null;
}

export interface WorkbenchRepoChange {
	status: string;
	path: string;
}

export interface WorkbenchRepoView {
	available: boolean;
	branch?: string;
	changes: WorkbenchRepoChange[];
	diffStat: string;
	recent: string[];
	reason?: string;
}

export interface WorkbenchState {
	generatedAt: string;
	cwd: string;
	usage: WorkbenchUsageView;
	repo: WorkbenchRepoView;
	tasks: WorkbenchTasksView;
}

export interface WorkbenchChatMessage {
	id: string;
	role: "user" | "assistant" | "tool" | "system";
	text: string;
	timestamp?: string;
	toolName?: string;
	toolCalls?: string[];
	files?: string[];
	images?: string[];
	isError?: boolean;
	streaming?: boolean;
}

export interface WorkbenchModelOption {
	provider: string;
	id: string;
	name: string;
	reasoning: boolean;
	contextWindow: number;
}

export interface WorkbenchSettingsView {
	model: {
		provider: string;
		id: string;
		name: string;
	};
	models: WorkbenchModelOption[];
	thinkingLevel: string;
	thinkingLevels: string[];
	commands: { name: string; description: string }[];
}

export interface WorkbenchChatStats {
	turns: number;
	steps: number;
	tokensPerSecond: number | null;
	totalTokens: number;
	cacheHitPercent: number | null;
	contextPercent: number | null;
	cost: number;
}

export interface WorkbenchScreenshotView {
	number: number;
	windowTitle: string;
	path: string;
	capturedAt: string;
	command: string;
}

export interface WorkbenchFileOption {
	path: string;
	name: string;
}

export interface WorkbenchGitDiffView {
	path: string;
	staged: boolean;
	diff: string;
	error?: string;
}

export type WorkbenchGitAction =
	| { action: "stage"; path: string }
	| { action: "unstage"; path: string }
	| { action: "commit"; message: string }
	| { action: "refresh" };

export interface WorkbenchConversation {
	id: string;
	path: string;
	name: string;
	preview: string;
	updatedAt: string;
	messageCount: number;
	current: boolean;
}

export interface WorkbenchChatView {
	generatedAt: string;
	current: {
		id: string;
		name: string;
		path?: string;
	};
	conversations: WorkbenchConversation[];
	messages: WorkbenchChatMessage[];
	busy: boolean;
	status: string;
	settings: WorkbenchSettingsView;
	stats: WorkbenchChatStats;
	lastScreenshot?: WorkbenchScreenshotView;
	state: WorkbenchState;
}

export type WorkbenchChatAction =
	| { action: "send"; text: string; files?: string[]; images?: { data: string; mimeType: string }[] }
	| { action: "new" }
	| { action: "switch"; path: string }
	| { action: "rename"; name: string }
	| { action: "set_model"; provider: string; id: string }
	| { action: "set_thinking"; level: string }
	| { action: "abort" };

export interface WorkbenchServerHandle {
	url: string;
	token: string;
	close(): Promise<void>;
}

export interface WorkbenchServerOptions {
	getState(): Promise<WorkbenchState>;
	getChat?(): Promise<WorkbenchChatView>;
	onChatAction?(action: WorkbenchChatAction): Promise<void>;
	getFiles?(query: string): Promise<WorkbenchFileOption[]>;
	getGitDiff?(path: string, staged: boolean): Promise<WorkbenchGitDiffView>;
	onGitAction?(action: WorkbenchGitAction): Promise<void>;
	getEvidence?(path: string): Promise<{ contentType: string; data: Buffer }>;
	pageHtml: string;
	host?: string;
	port?: number;
}

const COMMON_HEADERS = {
	"Cache-Control": "no-store",
	"X-Content-Type-Options": "nosniff",
	"Referrer-Policy": "no-referrer",
	"Content-Security-Policy":
		"default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'",
} as const;

function sendText(res: ServerResponse, status: number, text: string): void {
	res.writeHead(status, { ...COMMON_HEADERS, "Content-Type": "text/plain; charset=utf-8" });
	res.end(text);
}

function sendJson(res: ServerResponse, status: number, value: unknown): void {
	res.writeHead(status, { ...COMMON_HEADERS, "Content-Type": "application/json; charset=utf-8" });
	res.end(JSON.stringify(value));
}

function sendBinary(res: ServerResponse, status: number, contentType: string, data: Buffer): void {
	res.writeHead(status, { ...COMMON_HEADERS, "Content-Type": contentType });
	res.end(data);
}

function errorMessage(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
	const chunks: Buffer[] = [];
	let size = 0;
	for await (const chunk of req) {
		const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
		size += buffer.length;
		if (size > 8 * 1024 * 1024) throw new Error("请求体过大");
		chunks.push(buffer);
	}
	if (!size) return {};
	const parsed: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"));
	if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("请求体必须是 JSON 对象");
	return parsed as Record<string, unknown>;
}

function parseChatAction(value: Record<string, unknown>): WorkbenchChatAction | undefined {
	if (value.action === "send" && typeof value.text === "string" && value.text.trim()) {
		const files = Array.isArray(value.files)
			? value.files.filter((file): file is string => typeof file === "string" && file.trim().length > 0)
			: undefined;
		const images = Array.isArray(value.images)
			? value.images
					.filter(
						(image): image is { data: string; mimeType: string } =>
							!!image &&
							typeof image === "object" &&
							typeof (image as { data?: unknown }).data === "string" &&
							typeof (image as { mimeType?: unknown }).mimeType === "string",
					)
					.slice(0, 4)
			: undefined;
		if (images?.length) return { action: "send", text: value.text, images, files: files?.length ? files : undefined };
		return files?.length ? { action: "send", text: value.text, files } : { action: "send", text: value.text };
	}
	if (value.action === "new") return { action: "new" };
	if (value.action === "abort") return { action: "abort" };
	if (value.action === "switch" && typeof value.path === "string" && value.path.trim()) {
		return { action: "switch", path: value.path };
	}
	if (value.action === "rename" && typeof value.name === "string" && value.name.trim()) {
		return { action: "rename", name: value.name.trim() };
	}
	if (
		value.action === "set_model" &&
		typeof value.provider === "string" &&
		value.provider.trim() &&
		typeof value.id === "string" &&
		value.id.trim()
	) {
		return { action: "set_model", provider: value.provider, id: value.id };
	}
	if (value.action === "set_thinking" && typeof value.level === "string" && value.level.trim()) {
		return { action: "set_thinking", level: value.level };
	}
	return undefined;
}

function parseGitAction(value: Record<string, unknown>): WorkbenchGitAction | undefined {
	if (value.action === "refresh") return { action: "refresh" };
	if ((value.action === "stage" || value.action === "unstage") && typeof value.path === "string" && value.path.trim()) {
		return { action: value.action, path: value.path };
	}
	if (value.action === "commit" && typeof value.message === "string" && value.message.trim()) {
		return { action: "commit", message: value.message.trim() };
	}
	return undefined;
}

async function handleRequest(
	req: IncomingMessage,
	res: ServerResponse,
	options: WorkbenchServerOptions,
	token: string,
): Promise<void> {
	const url = new URL(req.url ?? "/", "http://127.0.0.1");
	if (url.searchParams.get("token") !== token) {
		sendText(res, 401, "unauthorized");
		return;
	}

	if (req.method === "GET" && url.pathname === "/") {
		res.writeHead(200, { ...COMMON_HEADERS, "Content-Type": "text/html; charset=utf-8" });
		res.end(options.pageHtml);
		return;
	}

	if (req.method === "GET" && url.pathname === "/api/state") {
		try {
			sendJson(res, 200, await options.getState());
		} catch (error) {
			sendJson(res, 500, { error: errorMessage(error) });
		}
		return;
	}

	if (url.pathname === "/api/chat") {
		if (!options.getChat || !options.onChatAction) {
			sendText(res, 404, "not found");
			return;
		}
		if (req.method === "GET") {
			try {
				sendJson(res, 200, await options.getChat());
			} catch (error) {
				sendJson(res, 500, { error: errorMessage(error) });
			}
			return;
		}
		if (req.method === "POST") {
			try {
				const action = parseChatAction(await readJsonBody(req));
				if (!action) {
					sendJson(res, 400, { error: "不支持的操作" });
					return;
				}
				await options.onChatAction(action);
				sendJson(res, 200, { ok: true });
			} catch (error) {
				sendJson(res, 400, { error: errorMessage(error) });
			}
			return;
		}
		sendText(res, 405, "method not allowed");
		return;
	}

	if (req.method === "GET" && url.pathname === "/api/evidence") {
		if (!options.getEvidence) {
			sendText(res, 404, "not found");
			return;
		}
		const path = url.searchParams.get("path");
		if (!path) {
			sendText(res, 400, "missing path");
			return;
		}
		try {
			const evidence = await options.getEvidence(path);
			sendBinary(res, 200, evidence.contentType, evidence.data);
		} catch (error) {
			sendJson(res, 404, { error: errorMessage(error) });
		}
		return;
	}

	if (req.method === "GET" && url.pathname === "/api/files") {
		if (!options.getFiles) {
			sendText(res, 404, "not found");
			return;
		}
		try {
			sendJson(res, 200, { files: await options.getFiles(url.searchParams.get("q") ?? "") });
		} catch (error) {
			sendJson(res, 500, { error: errorMessage(error) });
		}
		return;
	}

	if (url.pathname === "/api/git") {
		if (!options.getGitDiff || !options.onGitAction) {
			sendText(res, 404, "not found");
			return;
		}
		if (req.method === "GET") {
			const path = url.searchParams.get("path");
			if (!path) {
				sendJson(res, 400, { error: "缺少 path" });
				return;
			}
			try {
				sendJson(res, 200, await options.getGitDiff(path, url.searchParams.get("staged") === "1"));
			} catch (error) {
				sendJson(res, 500, { error: errorMessage(error) });
			}
			return;
		}
		if (req.method === "POST") {
			try {
				const action = parseGitAction(await readJsonBody(req));
				if (!action) {
					sendJson(res, 400, { error: "不支持的 Git 操作" });
					return;
				}
				await options.onGitAction(action);
				sendJson(res, 200, { ok: true });
			} catch (error) {
				sendJson(res, 400, { error: errorMessage(error) });
			}
			return;
		}
		sendText(res, 405, "method not allowed");
		return;
	}

	if (req.method !== "GET") {
		sendText(res, 405, "method not allowed");
		return;
	}

	if (url.pathname === "/favicon.ico") {
		res.writeHead(204, COMMON_HEADERS);
		res.end();
		return;
	}

	sendText(res, 404, "not found");
}

function listen(server: Server, host: string, port: number): Promise<void> {
	return new Promise((resolve, reject) => {
		const onError = (error: Error): void => {
			server.off("error", onError);
			reject(error);
		};
		server.once("error", onError);
		server.listen(port, host, () => {
			server.off("error", onError);
			resolve();
		});
	});
}

function closeServer(server: Server): Promise<void> {
	return new Promise((resolve) => {
		server.close(() => resolve());
		server.closeAllConnections();
	});
}

/**
 * Starts the loopback server and returns its tokenized URL.
 * The caller owns the handle and must close it when the session ends.
 */
export async function startWorkbenchServer(options: WorkbenchServerOptions): Promise<WorkbenchServerHandle> {
	const host = options.host ?? "127.0.0.1";
	const token = randomBytes(16).toString("hex");
	const server = createServer((req, res) => {
		void handleRequest(req, res, options, token);
	});

	await listen(server, host, options.port ?? 0);
	const address = server.address();
	if (!address || typeof address === "string") {
		await closeServer(server);
		throw new Error("工作台服务未能获取监听端口");
	}

	return {
		url: `http://${host}:${address.port}/?token=${token}`,
		token,
		close: () => closeServer(server),
	};
}
