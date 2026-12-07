/**
 * 成员 3（C-01 / C-02 / C-04）共享只读数据契约与事件常量
 * 供本地工作台后端接口（成员 4）与前端展示（成员 5）直接复用
 */

/** 单次任务流转的四个标准阶段（C-02） */
export type TaskStage = "init" | "execute" | "summary" | "deliver";

/** 四个阶段的标准顺序 */
export const TASK_STAGE_ORDER: readonly TaskStage[] = ["init", "execute", "summary", "deliver"] as const;

/** 四个阶段的中文展示名称 */
export const TASK_STAGE_LABELS: Record<TaskStage, string> = {
	init: "初始化",
	execute: "执行取证",
	summary: "摘要",
	deliver: "交付",
};

/** 单个待办事项的状态（C-01） */
export type TaskStatus = "pending" | "in_progress" | "done";

/** 单个待办事项 */
export interface TaskItem {
	id: number;
	title: string;
	status: TaskStatus;
	stage: TaskStage;
	verified: boolean;
	artifact?: string;
	createdAt: string;
	updatedAt: string;
	completedAt?: string;
}

/** 任务状态变更回溯事件（C-01） */
export interface TaskHistoryEvent {
	id: number;
	timestamp: string;
	action:
		| "task_add"
		| "task_start"
		| "task_done"
		| "task_reopen"
		| "task_verify"
		| "task_remove"
		| "task_clear"
		| "stage_set"
		| "file_modified"
		| "artifact_added";
	detail: string;
	taskId?: number;
	stage?: TaskStage;
}

/** 本次会话中被写/改工具触达的文件记录（C-04） */
export interface ModifiedFileRecord {
	path: string;
	tool: string;
	touchedAt: string;
}

/** 单阶段进度明细（C-02） */
export interface StageProgressItem {
	stage: TaskStage;
	label: string;
	total: number;
	done: number;
	inProgress: number;
	pending: number;
	isCurrent: boolean;
	completed: boolean;
}

/** 四阶段整体进度快照（C-02） */
export interface ProgressSnapshot {
	currentStage: TaskStage;
	currentStageLabel: string;
	stageIndex: number;
	totalTasks: number;
	doneTasks: number;
	inProgressTasks: number;
	pendingTasks: number;
	percent: number;
	stages: StageProgressItem[];
	completedItems: string[];
	gaps: string[];
}

/** 任务总结与交付摘要快照（C-04） */
export interface TaskSummarySnapshot {
	generatedAt: string;
	startedAt: string;
	elapsedMs: number;
	elapsedText: string;
	currentStage: TaskStage;
	currentStageLabel: string;
	completedTasks: TaskItem[];
	pendingTasks: TaskItem[];
	modifiedFiles: ModifiedFileRecord[];
	artifacts: string[];
	unverifiedItems: string[];
	markdown: string;
}

/** 面向终端与工作台统一消费的只读快照 */
export interface WorkbenchTasksSnapshot {
	version: 1;
	updatedAt: string;
	tasks: TaskItem[];
	history: TaskHistoryEvent[];
	progress: ProgressSnapshot;
	summary: TaskSummarySnapshot;
}

/** 持久化在 Pi 会话分支中的自定义条目数据 */
export interface PersistedTasksState {
	version: 1;
	startedAt: string;
	updatedAt: string;
	nextTaskId: number;
	nextHistoryId: number;
	currentStage: TaskStage;
	tasks: TaskItem[];
	history: TaskHistoryEvent[];
	modifiedFiles: ModifiedFileRecord[];
	artifacts: string[];
}

/** Pi 会话自定义条目的 customType */
export const WORKBENCH_TASKS_ENTRY_TYPE = "workbench-tasks:state";

/** 扩展间通过 pi.events 通信的事件名 */
export const WORKBENCH_EVENTS = {
	/** 任务/进度/摘要变化时广播 WorkbenchTasksSnapshot */
	TASKS_UPDATED: "workbench:tasks:updated",
	/** 其他扩展主动拉取最新快照，载荷可传 { reply?: (snapshot) => void } 或回调函数 */
	REQUEST_SNAPSHOT: "workbench:tasks:request",
	/** 成员 2（D-01）截图落盘后发射，载荷包含 path/filePath */
	SCREENSHOT_CAPTURED: "workbench:screenshot:captured",
} as const;

const STAGE_ALIASES: Record<string, TaskStage> = {
	init: "init",
	初始化: "init",
	execute: "execute",
	执行: "execute",
	执行取证: "execute",
	summary: "summary",
	摘要: "summary",
	deliver: "deliver",
	交付: "deliver",
};

/**
 * 解析阶段名称（支持中英文与大小写）
 */
export function parseTaskStage(input?: string): TaskStage | undefined {
	if (!input) return undefined;
	const key = input.trim().toLowerCase();
	return STAGE_ALIASES[key];
}
