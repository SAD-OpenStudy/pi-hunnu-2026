# 实践课 7 · 任务 #2 验证记录

- 复核人：Ottor1
- 验证任务：[任务跟踪、四阶段进度与任务摘要 #2](https://github.com/SAD-OpenStudy/pi-hunnu-2026/issues/2)
- 验证版本：[`6ac4e39`](https://github.com/SAD-OpenStudy/pi-hunnu-2026/commit/6ac4e39067e817bdb686284d14329a3dfca430f0)
- 验证环境：Windows，课程版 Pi 1.5.2

## 通过的用例

| 验收项 | 操作 | 实测结果 |
| --- | --- | --- |
| 任务跟踪 | 在 RPC 会话运行 `/tasks`，再运行 `/tasks add "复核任务跟踪" --stage execute`、`/tasks start 1` 和 `/tasks done 1 --artifact review-note.md` | 空任务列表显示「暂无」。任务 #1 依次显示为待处理、进行中、已完成。 |
| 会话分支回溯 | 用 Pi SDK 的 `navigateTree` 在两个会话分支间切换 | 分支 A 恢复「公共任务」「分支A任务」，当前阶段为「执行取证」。分支 B 恢复「公共任务」「分支B任务」，当前阶段为「交付」。 |
| 四阶段进度 | 从初始化阶段运行 `/progress next`，完成任务后运行 `/progress` | 列出初始化、执行取证、摘要、交付四个阶段。当前为「执行取证 2/4」，任务完成度为 100%。 |
| 任务摘要 | 完成任务后运行 `/summary`，再运行 `/tasks verify 1` 和 `/summary` | 摘要显示任务完成 `1/1`、登记的产出物 `review-note.md` 和任务 #1 的未验证状态。标记已验证后，未验证项为空。 |

在 `packages/coding-agent` 下复跑扩展单测，结果为 `8 passed (8)`，退出码为 `0`。

```powershell
node ../../node_modules/vitest/vitest.mjs run test/workbench-tasks-extension.test.ts --reporter=verbose
```
