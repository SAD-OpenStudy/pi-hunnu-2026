/**
 * Smoke test for the workbench server.
 *
 * Run from the repository root:
 *   node .\.pi\extensions\workbench-window\smoke.ts
 */

import assert from "node:assert/strict";
import { startWorkbenchServer, type WorkbenchState } from "./server.ts";

const state: WorkbenchState = {
	generatedAt: new Date().toISOString(),
	cwd: process.cwd(),
	usage: {
		model: "smoke-model",
		input: 100,
		output: 20,
		cost: 0.0012,
		contextTokens: 120,
		contextWindow: 1000,
		contextPercent: 12,
	},
	repo: {
		available: true,
		branch: "main",
		changes: [{ status: "M", path: "a.ts" }],
		diffStat: "1 file changed, 1 insertion(+)",
		recent: ["abc1234 init"],
	},
	tasks: {
		available: true,
		updatedAt: new Date().toISOString(),
		tasks: [{ id: 1, title: "smoke task", status: "done", stage: "summary", verified: true }],
		progress: {
			currentStage: "summary",
			currentStageLabel: "摘要",
			stageIndex: 2,
			totalTasks: 1,
			doneTasks: 1,
			inProgressTasks: 0,
			pendingTasks: 0,
			percent: 100,
			stages: [{ stage: "summary", label: "摘要", total: 1, done: 1, inProgress: 0, pending: 0, isCurrent: true, completed: true }],
			completedItems: ["smoke task"],
			gaps: [],
		},
		summary: {
			generatedAt: new Date().toISOString(),
			elapsedText: "1 分钟",
			currentStageLabel: "摘要",
			completedTasks: [],
			pendingTasks: [],
			artifacts: ["asset/s1.png"],
			unverifiedItems: [],
			markdown: "## smoke",
		},
	},
};

const handle = await startWorkbenchServer({
	pageHtml: "<!doctype html><html><head><title>smoke</title></head><body>ok</body></html>",
	getState: async () => state,
});

try {
	const base = handle.url.split("/?")[0];

	const unauthorized = await fetch(`${base}/`);
	assert.equal(unauthorized.status, 401, "missing token must be rejected");

	const page = await fetch(handle.url);
	assert.equal(page.status, 200);
	assert.match(await page.text(), /<title>smoke<\/title>/);

	const api = await fetch(`${base}/api/state?token=${handle.token}`);
	assert.equal(api.status, 200);
	const payload = (await api.json()) as WorkbenchState;
	assert.equal(payload.repo.branch, "main");
	assert.equal(payload.usage.input, 100);
	assert.equal(payload.tasks.progress?.percent, 100);

	const missing = await fetch(`${base}/missing?token=${handle.token}`);
	assert.equal(missing.status, 404);

	console.log("workbench smoke passed: 401 / 200 / JSON / 404");
} finally {
	await handle.close();
}
