# workbench-metrics（#7 · C-03 用量 / C-05 仓库面板）

成员 4 的交付物：给小组版 Pi 增加用量可视化与仓库状态面板，并对外提供工作台用的只读数据。

## 怎么加载

```powershell
node .\packages\coding-agent\dist\bundle\cli.js -e .\.pi\extensions\workbench-metrics\index.ts
# 或全局安装的 pi
pi -e .\.pi\extensions\workbench-metrics\index.ts
```

## 命令

| 命令 | 作用 |
|---|---|
| `/usage` | 本次会话的 token（含缓存）、费用、上下文占用；到阈值时附提示 |
| `/repo` | 分支、改动条数与分类、diff 统计、最近 5 条提交；非 Git 目录显示「不适用」 |
| `/metrics` | 输出 JSON 快照，给工作台窗口和调试用 |

状态栏常驻一行：`模型 · 上下文百分比 · 费用`。

## 阈值提醒

默认上下文 75% 提醒、90% 严重提醒，同一档位只提示一次。演示时可用环境变量调小，不用真的把上下文塞满：

```powershell
$env:PI_METRICS_WARN_PERCENT = "0.5"
$env:PI_METRICS_CRITICAL_PERCENT = "0.6"
```

## 数据契约（给 C-06 窗口）

```ts
import { METRICS_EVENTS, type MetricsSnapshot } from "../workbench-metrics/contracts.ts";

// 启动时主动拉一次
pi.events.emit(METRICS_EVENTS.REQUEST, (snapshot: MetricsSnapshot) => { /* ... */ });

// 之后监听刷新
pi.events.on(METRICS_EVENTS.UPDATED, (snapshot) => { /* MetricsSnapshot */ });
```

`MetricsSnapshot` 结构：

```
{ version, updatedAt, cwd, usage: UsageSnapshot, repo: RepoSnapshot }
usage: { model, input, output, cacheRead, cacheWrite, totalTokens, cost,
         contextTokens, contextWindow, contextPercent, level, hint }
repo:  { available, reason?, branch?, changes[{code,label,path}],
         diffStat, recent[], staged, unstaged, untracked }
```

## 口径说明

`usage.totalTokens = input + output + cacheRead + cacheWrite`，与 `/session` 的 Total 一致；
工具结果消息里的 usage 也计入。

## 自测

```powershell
node .pi/extensions/workbench-metrics/smoke.ts
```
