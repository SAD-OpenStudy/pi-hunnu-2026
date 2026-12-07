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

export interface WorkbenchServerHandle {
	url: string;
	token: string;
	close(): Promise<void>;
}

export interface WorkbenchServerOptions {
	getState(): Promise<WorkbenchState>;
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

function errorMessage(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

async function handleRequest(
	req: IncomingMessage,
	res: ServerResponse,
	options: WorkbenchServerOptions,
	token: string,
): Promise<void> {
	if (req.method !== "GET") {
		sendText(res, 405, "method not allowed");
		return;
	}

	const url = new URL(req.url ?? "/", "http://127.0.0.1");
	if (url.searchParams.get("token") !== token) {
		sendText(res, 401, "unauthorized");
		return;
	}

	if (url.pathname === "/") {
		res.writeHead(200, { ...COMMON_HEADERS, "Content-Type": "text/html; charset=utf-8" });
		res.end(options.pageHtml);
		return;
	}

	if (url.pathname === "/api/state") {
		try {
			sendJson(res, 200, await options.getState());
		} catch (error) {
			sendJson(res, 500, { error: errorMessage(error) });
		}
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
