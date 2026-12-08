# Workbench Tasks 扩展使用与数据契约说明（成员 3：C-01 / C-02 / C-04）

- 对应需求：[#1](https://github.com/SAD-OpenStudy/pi-hunnu-2026/issues/1)（`docs/practice-06-requirements.md` 第三节成员 3 分工）
- 扩展位置：`.pi/extensions/workbench-tasks/`
  - `contracts.ts`：共享只读快照类型、四阶段常量与事件总线名称
  - `store.ts`：无副作用的状态变更、分支历史重建、进度与摘要计算及终端格式化
  - `index.ts`：Pi 扩展入口（斜杠命令、自定义工具、`tool_result` 与 `session_tree` 钩子）
- 单元测试：`packages/coding-agent/test/workbench-tasks-extension.test.ts`

---

## 一、使用课程版 Pi 源码启动与加载

本模块完全基于 Pi 扩展接口实现，不修改课程版 Pi 核心代码。在已构建的仓库根目录执行：

```powershell
# 查看扩展命令是否正常加载（RPC 自检示例）
node .\packages\coding-agent\dist\bundle\cli.js --mode rpc --no-session -e .\.pi\extensions\workbench-tasks\index.ts

# 交互模式加载本扩展
node .\packages\coding-agent\dist\bundle\cli.js -e .\.pi\extensions\workbench-tasks\index.ts
```

> 说明：扩展放在 `.pi/extensions/workbench-tasks/` 下；在项目已受信任的会话中也可直接自动发现并通过 `/reload` 热重载。

---

## 二、斜杠命令与模型工具速查

### 1. 斜杠命令

| 命令 | 说明 | 对应需求 |
|---|---|---|
| `/tasks` 或 `/tasks list` | 查看当前会话分支的任务列表 | C-01 |
| `/tasks add <标题> [--stage <阶段>]` | 新增任务（阶段支持 `初始化` / `执行取证` / `摘要` / `交付`） | C-01 |
| `/tasks start <编号>` | 将任务标记为进行中 | C-01 |
| `/tasks done <编号> [--verified] [--artifact <路径>]` | 完成任务，可选直接标记已验证和绑定产出物 | C-01 |
| `/tasks verify <编号>` | 将已完成任务标记为已验证 | C-01 / C-04 |
| `/tasks reopen <编号>` / `/tasks rm <编号>` | 重新打开或删除任务 | C-01 |
| `/tasks history` / `/tasks clear` | 查看操作回溯记录 / 清空当前分支任务 | C-01 |
| `/progress` | 查看四阶段进度、已完成项与缺口 | C-02 |
| `/progress stage <阶段>` / `/progress next` | 切换当前阶段 / 推进到下一阶段 | C-02 |
| `/summary` | 生成当前任务摘要（阶段、耗时、改动文件、产出物、未验证项） | C-04 |
| `/summary artifact <路径>` | 手动登记产出物路径 | C-04 |

### 2. 模型工具 `workbench_task`

注册工具名 `workbench_task`，供模型在自主执行阶段更新与查询任务：
- 支持 `action`：`list`、`add`、`start`、`done`、`reopen`、`verify`、`remove`、`clear`、`set_stage`、`advance_stage`、`progress`、`add_artifact`、`summary`、`history`。
- 所有写操作同时写入 `pi.appendEntry("workbench-tasks:state", state)` 与工具结果 `details.state`，保证使用 `/tree` 切换会话分支时状态自动还原。

---

## 三、与工作台其他成员的协作契约

为避免工作台服务端（成员 4）和前端（成员 5）重复计算状态，本扩展通过 `pi.events` 对外暴露统一只读快照 `WorkbenchTasksSnapshot`：

1. **订阅更新**：监听 `"workbench:tasks:updated"`，每次状态变更、工具改写文件、切换分支或回合结束都会收到最新 `WorkbenchTasksSnapshot`。
2. **主动拉取**：发射 `"workbench:tasks:request"`，传入 `{ reply: (snapshot) => { ... } }`（或直接传回调函数）即可同步拿到当前快照。
3. **联动截图落盘（成员 2 / D-01）**：截图工具落盘后发射 `"workbench:screenshot:captured"`（载荷 `{ path: "..." }`），本扩展会自动把截图路径登记进 `summary.artifacts`。

核心快照字段如下（完整类型定义见 `.pi/extensions/workbench-tasks/contracts.ts`）：

```ts
interface WorkbenchTasksSnapshot {
	version: 1;
	updatedAt: string;
	tasks: TaskItem[];
	history: TaskHistoryEvent[];
	progress: {
		currentStage: "init" | "execute" | "summary" | "deliver";
		currentStageLabel: string;
		stageIndex: number; // 1..4
		totalTasks: number;
		doneTasks: number;
		percent: number;
		stages: StageProgressItem[];
		completedItems: string[];
		gaps: string[];
	};
	summary: {
		elapsedMs: number;
		elapsedText: string;
		modifiedFiles: Array<{ path: string; tool: string; touchedAt: string }>;
		artifacts: string[];
		unverifiedItems: string[];
		markdown: string;
	};
}
```

---

## 四、本地测试与交叉评审复验命令

评审同学检出本分支后，可在仓库根目录执行以下离线命令验证（无需连接模型 API）：

```powershell
# 1. 运行本模块单元测试
Push-Location packages\coding-agent
node ..\..\node_modules\vitest\vitest.mjs run test\workbench-tasks-extension.test.ts
Pop-Location

# 2. 检查相对导入规范与 Biome 格式/静态检查
node scripts\check-ts-relative-imports.mjs
node node_modules/@biomejs/biome/bin/biome check .pi\extensions\workbench-tasks\contracts.ts .pi\extensions\workbench-tasks\store.ts .pi\extensions\workbench-tasks\index.ts packages\coding-agent\test\workbench-tasks-extension.test.ts

# 3. 验证原版 CLI 回归与扩展 RPC 加载（如未构建可先在根目录跑 npm.cmd run build:offline）
node packages\coding-agent\dist\bundle\cli.js --version
```
