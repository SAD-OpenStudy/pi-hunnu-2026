import type { SessionEntry } from "@earendil-works/pi-coding-agent";
import {
	type ModifiedFileRecord,
	type PersistedTasksState,
	type ProgressSnapshot,
	type StageProgressItem,
	TASK_STAGE_LABELS,
	TASK_STAGE_ORDER,
	type TaskHistoryEvent,
	type TaskItem,
	type TaskStage,
	type TaskSummarySnapshot,
	WORKBENCH_TASKS_ENTRY_TYPE,
	type WorkbenchTasksSnapshot,
} from "./contracts.ts";

const MAX_HISTORY_EVENTS = 200;

/** 统一路径分隔符，避免 Windows 反斜杠造成重复统计 */
export function normalizePath(filePath: string): string {
	return filePath.trim().replaceAll("\\", "/");
}

/** 创建空的初始状态 */
export function createInitialState(nowIso = new Date().toISOString()): PersistedTasksState {
	return {
		version: 1,
		startedAt: nowIso,
		updatedAt: nowIso,
		nextTaskId: 1,
		nextHistoryId: 1,
		currentStage: "init",
		tasks: [],
		history: [],
		modifiedFiles: [],
		artifacts: [],
	};
}

/** 深拷贝持久化状态，防止外部意外修改内部引用 */
export function cloneState(state: PersistedTasksState): PersistedTasksState {
	return {
		version: 1,
		startedAt: state.startedAt,
		updatedAt: state.updatedAt,
		nextTaskId: state.nextTaskId,
		nextHistoryId: state.nextHistoryId,
		currentStage: state.currentStage,
		tasks: state.tasks.map((task) => ({ ...task })),
		history: state.history.map((item) => ({ ...item })),
		modifiedFiles: state.modifiedFiles.map((file) => ({ ...file })),
		artifacts: [...state.artifacts],
	};
}

export interface StateMutationResult {
	state: PersistedTasksState;
	ok: boolean;
	message: string;
	task?: TaskItem;
}

function appendHistoryEvent(
	state: PersistedTasksState,
	event: Omit<TaskHistoryEvent, "id" | "timestamp">,
	nowIso: string,
): PersistedTasksState {
	const nextEvent: TaskHistoryEvent = {
		id: state.nextHistoryId,
		timestamp: nowIso,
		...event,
	};
	const history = [...state.history, nextEvent];
	if (history.length > MAX_HISTORY_EVENTS) {
		history.splice(0, history.length - MAX_HISTORY_EVENTS);
	}
	return {
		...state,
		updatedAt: nowIso,
		nextHistoryId: state.nextHistoryId + 1,
		history,
	};
}

function registerArtifactInPlace(artifacts: string[], artifactPath: string): string[] {
	const normalized = normalizePath(artifactPath);
	if (!normalized || artifacts.includes(normalized)) {
		return artifacts;
	}
	return [...artifacts, normalized];
}

/** 新增待办任务（C-01） */
export function addTask(
	prevState: PersistedTasksState,
	input: { title: string; stage?: TaskStage; artifact?: string },
	nowIso = new Date().toISOString(),
): StateMutationResult {
	const title = input.title.trim();
	if (!title) {
		return {
			state: prevState,
			ok: false,
			message: "任务标题不能为空",
		};
	}

	const next = cloneState(prevState);
	const stage = input.stage ?? next.currentStage;
	const artifact = input.artifact ? normalizePath(input.artifact) : undefined;
	const task: TaskItem = {
		id: next.nextTaskId,
		title,
		status: "pending",
		stage,
		verified: false,
		...(artifact ? { artifact } : {}),
		createdAt: nowIso,
		updatedAt: nowIso,
	};
	next.nextTaskId += 1;
	next.tasks.push(task);
	if (artifact) {
		next.artifacts = registerArtifactInPlace(next.artifacts, artifact);
	}

	const updated = appendHistoryEvent(
		next,
		{
			action: "task_add",
			taskId: task.id,
			stage,
			detail: `新增任务 #${task.id}「${task.title}」（阶段：${TASK_STAGE_LABELS[stage]}）`,
		},
		nowIso,
	);
	return {
		state: updated,
		ok: true,
		message: `已新增任务 #${task.id}：${task.title}`,
		task: { ...task },
	};
}

/** 标记任务为进行中（C-01） */
export function startTask(
	prevState: PersistedTasksState,
	id: number,
	nowIso = new Date().toISOString(),
): StateMutationResult {
	const next = cloneState(prevState);
	const task = next.tasks.find((item) => item.id === id);
	if (!task) {
		return { state: prevState, ok: false, message: `未找到任务 #${id}` };
	}

	task.status = "in_progress";
	task.completedAt = undefined;
	task.updatedAt = nowIso;

	const updated = appendHistoryEvent(
		next,
		{
			action: "task_start",
			taskId: task.id,
			stage: task.stage,
			detail: `开始任务 #${task.id}「${task.title}」`,
		},
		nowIso,
	);
	return {
		state: updated,
		ok: true,
		message: `任务 #${task.id} 已标记为进行中`,
		task: { ...task },
	};
}

/** 标记任务为已完成，可顺带标记已验证或绑定产出物（C-01） */
export function completeTask(
	prevState: PersistedTasksState,
	id: number,
	options: { verified?: boolean; artifact?: string } = {},
	nowIso = new Date().toISOString(),
): StateMutationResult {
	const next = cloneState(prevState);
	const task = next.tasks.find((item) => item.id === id);
	if (!task) {
		return { state: prevState, ok: false, message: `未找到任务 #${id}` };
	}

	task.status = "done";
	task.completedAt = nowIso;
	task.updatedAt = nowIso;
	if (options.verified !== undefined) {
		task.verified = options.verified;
	}
	if (options.artifact) {
		const normalized = normalizePath(options.artifact);
		if (normalized) {
			task.artifact = normalized;
			next.artifacts = registerArtifactInPlace(next.artifacts, normalized);
		}
	}

	const updated = appendHistoryEvent(
		next,
		{
			action: "task_done",
			taskId: task.id,
			stage: task.stage,
			detail: `完成任务 #${task.id}「${task.title}」${task.verified ? "（已验证）" : "（待验证）"}`,
		},
		nowIso,
	);
	return {
		state: updated,
		ok: true,
		message: `任务 #${task.id} 已完成${task.verified ? "（已验证）" : "（待验证）"}`,
		task: { ...task },
	};
}

/** 重新打开已完成任务（C-01） */
export function reopenTask(
	prevState: PersistedTasksState,
	id: number,
	nowIso = new Date().toISOString(),
): StateMutationResult {
	const next = cloneState(prevState);
	const task = next.tasks.find((item) => item.id === id);
	if (!task) {
		return { state: prevState, ok: false, message: `未找到任务 #${id}` };
	}

	task.status = "pending";
	task.completedAt = undefined;
	task.verified = false;
	task.updatedAt = nowIso;

	const updated = appendHistoryEvent(
		next,
		{
			action: "task_reopen",
			taskId: task.id,
			stage: task.stage,
			detail: `重开任务 #${task.id}「${task.title}」`,
		},
		nowIso,
	);
	return {
		state: updated,
		ok: true,
		message: `任务 #${task.id} 已重新打开`,
		task: { ...task },
	};
}

/** 更新任务验证状态（C-01 / C-04） */
export function verifyTask(
	prevState: PersistedTasksState,
	id: number,
	verified = true,
	nowIso = new Date().toISOString(),
): StateMutationResult {
	const next = cloneState(prevState);
	const task = next.tasks.find((item) => item.id === id);
	if (!task) {
		return { state: prevState, ok: false, message: `未找到任务 #${id}` };
	}

	task.verified = verified;
	task.updatedAt = nowIso;

	const updated = appendHistoryEvent(
		next,
		{
			action: "task_verify",
			taskId: task.id,
			stage: task.stage,
			detail: `任务 #${task.id}「${task.title}」验证状态设为：${verified ? "已验证" : "未验证"}`,
		},
		nowIso,
	);
	return {
		state: updated,
		ok: true,
		message: `任务 #${task.id} 已标记为${verified ? "已验证" : "未验证"}`,
		task: { ...task },
	};
}

/** 删除指定任务（C-01） */
export function removeTask(
	prevState: PersistedTasksState,
	id: number,
	nowIso = new Date().toISOString(),
): StateMutationResult {
	const next = cloneState(prevState);
	const index = next.tasks.findIndex((item) => item.id === id);
	if (index === -1) {
		return { state: prevState, ok: false, message: `未找到任务 #${id}` };
	}

	const [removed] = next.tasks.splice(index, 1);
	const updated = appendHistoryEvent(
		next,
		{
			action: "task_remove",
			taskId: removed.id,
			stage: removed.stage,
			detail: `删除任务 #${removed.id}「${removed.title}」`,
		},
		nowIso,
	);
	return {
		state: updated,
		ok: true,
		message: `已删除任务 #${removed.id}：${removed.title}`,
		task: { ...removed },
	};
}

/** 清空当前分支任务列表（C-01） */
export function clearTasks(prevState: PersistedTasksState, nowIso = new Date().toISOString()): StateMutationResult {
	const count = prevState.tasks.length;
	const next = cloneState(prevState);
	next.tasks = [];

	const updated = appendHistoryEvent(
		next,
		{
			action: "task_clear",
			detail: `清空任务列表（共移除 ${count} 条）`,
		},
		nowIso,
	);
	return {
		state: updated,
		ok: true,
		message: `已清空任务列表（共 ${count} 条）`,
	};
}

/** 设置当前所处工作阶段（C-02） */
export function setStage(
	prevState: PersistedTasksState,
	stage: TaskStage,
	nowIso = new Date().toISOString(),
): StateMutationResult {
	const next = cloneState(prevState);
	next.currentStage = stage;

	const updated = appendHistoryEvent(
		next,
		{
			action: "stage_set",
			stage,
			detail: `当前阶段切换为：${TASK_STAGE_LABELS[stage]}`,
		},
		nowIso,
	);
	return {
		state: updated,
		ok: true,
		message: `当前阶段已设为「${TASK_STAGE_LABELS[stage]}」`,
	};
}

/** 推进到下一工作阶段（C-02） */
export function advanceStage(prevState: PersistedTasksState, nowIso = new Date().toISOString()): StateMutationResult {
	const idx = TASK_STAGE_ORDER.indexOf(prevState.currentStage);
	if (idx === -1 || idx >= TASK_STAGE_ORDER.length - 1) {
		return {
			state: prevState,
			ok: false,
			message: `当前已处于最后阶段「${TASK_STAGE_LABELS[prevState.currentStage]}」`,
		};
	}
	return setStage(prevState, TASK_STAGE_ORDER[idx + 1], nowIso);
}

/** 记录成功修改的文件（C-04） */
export function recordModifiedFile(
	prevState: PersistedTasksState,
	filePath: string,
	toolName: string,
	nowIso = new Date().toISOString(),
): PersistedTasksState {
	const normalized = normalizePath(filePath);
	if (!normalized) return prevState;

	const next = cloneState(prevState);
	const existing = next.modifiedFiles.find((item) => item.path === normalized);
	if (existing) {
		existing.tool = toolName;
		existing.touchedAt = nowIso;
		next.updatedAt = nowIso;
		return next;
	}

	const record: ModifiedFileRecord = {
		path: normalized,
		tool: toolName,
		touchedAt: nowIso,
	};
	next.modifiedFiles.push(record);
	return appendHistoryEvent(
		next,
		{
			action: "file_modified",
			detail: `记录修改文件：${normalized}（${toolName}）`,
		},
		nowIso,
	);
}

/** 登记产出物路径（报告、截图、日志等）（C-04） */
export function addArtifact(
	prevState: PersistedTasksState,
	artifactPath: string,
	nowIso = new Date().toISOString(),
): StateMutationResult {
	const normalized = normalizePath(artifactPath);
	if (!normalized) {
		return { state: prevState, ok: false, message: "产出物路径不能为空" };
	}

	const next = cloneState(prevState);
	if (next.artifacts.includes(normalized)) {
		return { state: prevState, ok: true, message: `产出物已登记：${normalized}` };
	}

	next.artifacts.push(normalized);
	const updated = appendHistoryEvent(
		next,
		{
			action: "artifact_added",
			detail: `登记产出物：${normalized}`,
		},
		nowIso,
	);
	return {
		state: updated,
		ok: true,
		message: `已登记产出物：${normalized}`,
	};
}

/** 格式化耗时为易读文本 */
export function formatDuration(elapsedMs: number): string {
	const safeMs = Math.max(0, Math.floor(elapsedMs));
	const totalSeconds = Math.floor(safeMs / 1000);
	if (totalSeconds < 1) return "< 1s";

	const hours = Math.floor(totalSeconds / 3600);
	const minutes = Math.floor((totalSeconds % 3600) / 60);
	const seconds = totalSeconds % 60;

	if (hours > 0) {
		return `${hours}h ${String(minutes).padStart(2, "0")}m ${String(seconds).padStart(2, "0")}s`;
	}
	if (minutes > 0) {
		return `${minutes}m ${seconds}s`;
	}
	return `${seconds}s`;
}

/** 计算四阶段任务进度（C-02） */
export function computeProgress(state: PersistedTasksState): ProgressSnapshot {
	const currentIndex = Math.max(0, TASK_STAGE_ORDER.indexOf(state.currentStage));

	const stages: StageProgressItem[] = TASK_STAGE_ORDER.map((stage, idx) => {
		const stageTasks = state.tasks.filter((task) => task.stage === stage);
		const done = stageTasks.filter((task) => task.status === "done").length;
		const inProgress = stageTasks.filter((task) => task.status === "in_progress").length;
		const pending = stageTasks.filter((task) => task.status === "pending").length;
		const total = stageTasks.length;
		const completed = total > 0 ? done === total : idx < currentIndex;

		return {
			stage,
			label: TASK_STAGE_LABELS[stage],
			total,
			done,
			inProgress,
			pending,
			isCurrent: stage === state.currentStage,
			completed,
		};
	});

	const totalTasks = state.tasks.length;
	const doneTasks = state.tasks.filter((task) => task.status === "done").length;
	const inProgressTasks = state.tasks.filter((task) => task.status === "in_progress").length;
	const pendingTasks = state.tasks.filter((task) => task.status === "pending").length;

	const percent =
		totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : Math.round((currentIndex / (TASK_STAGE_ORDER.length - 1)) * 100);

	const completedItems = state.tasks
		.filter((task) => task.status === "done")
		.map((task) => `#${task.id} ${task.title}${task.verified ? "（已验证）" : ""}`);

	const gaps: string[] = [];
	for (const task of state.tasks) {
		if (task.status !== "done") {
			gaps.push(`#${task.id} ${task.title}（${task.status === "in_progress" ? "进行中" : "待处理"}）`);
		} else if (!task.verified) {
			gaps.push(`#${task.id} ${task.title}（已完成但未验证）`);
		}
	}

	return {
		currentStage: state.currentStage,
		currentStageLabel: TASK_STAGE_LABELS[state.currentStage],
		stageIndex: currentIndex + 1,
		totalTasks,
		doneTasks,
		inProgressTasks,
		pendingTasks,
		percent,
		stages,
		completedItems,
		gaps,
	};
}

/** 生成结构化任务摘要与 Markdown 文本（C-04） */
export function buildTaskSummary(state: PersistedTasksState, nowIso = new Date().toISOString()): TaskSummarySnapshot {
	const startedMs = Date.parse(state.startedAt);
	const nowMs = Date.parse(nowIso);
	const elapsedMs = Number.isFinite(startedMs) && Number.isFinite(nowMs) ? Math.max(0, nowMs - startedMs) : 0;
	const elapsedText = formatDuration(elapsedMs);

	const completedTasks = state.tasks.filter((task) => task.status === "done").map((task) => ({ ...task }));
	const pendingTasks = state.tasks.filter((task) => task.status !== "done").map((task) => ({ ...task }));
	const modifiedFiles = state.modifiedFiles.map((file) => ({ ...file }));
	const artifacts = [...state.artifacts];

	const unverifiedItems: string[] = [];
	for (const task of state.tasks) {
		if (task.status !== "done") {
			unverifiedItems.push(`#${task.id} ${task.title}（未完成）`);
		} else if (!task.verified) {
			unverifiedItems.push(`#${task.id} ${task.title}（未验证）`);
		}
	}

	const lines: string[] = [
		"### 任务摘要",
		`- 当前阶段：${TASK_STAGE_LABELS[state.currentStage]}`,
		`- 会话耗时：${elapsedText}`,
		`- 任务完成：${completedTasks.length}/${state.tasks.length}`,
		"",
		"**改过的文件**",
		...(modifiedFiles.length > 0 ? modifiedFiles.map((file) => `- \`${file.path}\`（${file.tool}）`) : ["- 暂无"]),
		"",
		"**产出物**",
		...(artifacts.length > 0 ? artifacts.map((item) => `- \`${item}\``) : ["- 暂无"]),
		"",
		"**未验证项 / 缺口**",
		...(unverifiedItems.length > 0 ? unverifiedItems.map((item) => `- ${item}`) : ["- 暂无"]),
	];

	return {
		generatedAt: nowIso,
		startedAt: state.startedAt,
		elapsedMs,
		elapsedText,
		currentStage: state.currentStage,
		currentStageLabel: TASK_STAGE_LABELS[state.currentStage],
		completedTasks,
		pendingTasks,
		modifiedFiles,
		artifacts,
		unverifiedItems,
		markdown: lines.join("\n"),
	};
}

/** 构造统一只读快照 */
export function buildWorkbenchSnapshot(
	state: PersistedTasksState,
	nowIso = new Date().toISOString(),
): WorkbenchTasksSnapshot {
	const cloned = cloneState(state);
	return {
		version: 1,
		updatedAt: nowIso,
		tasks: cloned.tasks,
		history: cloned.history,
		progress: computeProgress(cloned),
		summary: buildTaskSummary(cloned, nowIso),
	};
}

function isPersistedTasksState(value: unknown): value is PersistedTasksState {
	if (!value || typeof value !== "object") return false;
	const candidate = value as Partial<PersistedTasksState>;
	return (
		candidate.version === 1 &&
		Array.isArray(candidate.tasks) &&
		Array.isArray(candidate.history) &&
		Array.isArray(candidate.modifiedFiles) &&
		Array.isArray(candidate.artifacts) &&
		typeof candidate.currentStage === "string"
	);
}

/**
 * 从当前分支条目序列重建任务与进度状态（C-01 分支一致性）
 * 同时兼容 custom entry 与 workbench_task toolResult 两种持久化记录
 */
export function reconstructStateFromBranch(
	entries: readonly SessionEntry[],
	fallbackNowIso = new Date().toISOString(),
): PersistedTasksState {
	const firstTimestamp = entries.length > 0 && entries[0]?.timestamp ? entries[0].timestamp : fallbackNowIso;
	let reconstructed = createInitialState(firstTimestamp);

	for (const entry of entries) {
		if (entry.type === "custom" && entry.customType === WORKBENCH_TASKS_ENTRY_TYPE && isPersistedTasksState(entry.data)) {
			reconstructed = cloneState(entry.data);
			continue;
		}
		if (entry.type === "message" && entry.message.role === "toolResult" && entry.message.toolName === "workbench_task") {
			const details = entry.message.details as { state?: unknown } | undefined;
			if (details && isPersistedTasksState(details.state)) {
				reconstructed = cloneState(details.state);
			}
		}
	}

	return reconstructed;
}

/** 生成启动摘要与底栏短状态文本 */
export function formatStartupSummaryLine(snapshot: WorkbenchTasksSnapshot): string {
	const { progress, summary } = snapshot;
	const unverifiedCount = summary.unverifiedItems.length;
	return `任务 ${progress.doneTasks}/${progress.totalTasks} | 阶段:${progress.currentStageLabel}(${progress.percent}%) | 未验证:${unverifiedCount}`;
}

/** 格式化任务列表输出 */
export function formatTasksMarkdown(snapshot: WorkbenchTasksSnapshot): string {
	if (snapshot.tasks.length === 0) {
		return `### 当前任务列表（阶段：${snapshot.progress.currentStageLabel}）\n- 暂无`;
	}

	const statusIcon: Record<TaskItem["status"], string> = {
		pending: "○ 待处理",
		in_progress: "◐ 进行中",
		done: "✓ 已完成",
	};

	const lines = [
		`### 当前任务列表（已完成 ${snapshot.progress.doneTasks}/${snapshot.progress.totalTasks} | 阶段：${snapshot.progress.currentStageLabel}）`,
	];
	for (const task of snapshot.tasks) {
		const verifyTag = task.status === "done" ? (task.verified ? " [已验证]" : " [待验证]") : "";
		const artifactTag = task.artifact ? ` -> \`${task.artifact}\`` : "";
		lines.push(
			`- #${task.id} ${statusIcon[task.status]} | [${TASK_STAGE_LABELS[task.stage]}] ${task.title}${verifyTag}${artifactTag}`,
		);
	}
	return lines.join("\n");
}

/** 格式化四阶段进度输出 */
export function formatProgressMarkdown(snapshot: WorkbenchTasksSnapshot): string {
	const { progress } = snapshot;
	const lines = [
		`### 单次任务进度（当前：${progress.currentStageLabel} ${progress.stageIndex}/4 | 完成度 ${progress.percent}%）`,
		"",
		"**四阶段状态**",
	];

	for (const stage of progress.stages) {
		const mark = stage.isCurrent ? "▶" : stage.completed ? "✓" : "○";
		const countText = stage.total > 0 ? `${stage.done}/${stage.total} 项` : "暂无任务";
		lines.push(`- ${mark} ${stage.label}：${countText}${stage.isCurrent ? "（当前）" : ""}`);
	}

	lines.push("", "**已完成项**");
	lines.push(...(progress.completedItems.length > 0 ? progress.completedItems.map((item) => `- ${item}`) : ["- 暂无"]));

	lines.push("", "**缺口 / 待处理**");
	lines.push(...(progress.gaps.length > 0 ? progress.gaps.map((item) => `- ${item}`) : ["- 暂无"]));

	return lines.join("\n");
}

/** 格式化任务操作回溯记录 */
export function formatHistoryMarkdown(snapshot: WorkbenchTasksSnapshot, limit = 15): string {
	if (snapshot.history.length === 0) {
		return "### 任务操作回溯\n- 暂无";
	}
	const recent = snapshot.history.slice(-Math.max(1, limit));
	const lines = [`### 任务操作回溯（最近 ${recent.length}/${snapshot.history.length} 条）`];
	for (const item of recent) {
		lines.push(`- [${item.timestamp}] ${item.detail}`);
	}
	return lines.join("\n");
}
