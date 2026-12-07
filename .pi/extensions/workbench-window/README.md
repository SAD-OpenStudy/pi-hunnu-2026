# Workbench Window 扩展（成员 5：C-06）

在 Pi 终端里输入 `/workbench`，启动一个只读的本地工作台窗口，展示任务、进度、用量、仓库和摘要五个区域。

- 扩展入口：`.pi/extensions/workbench-window/index.ts`
- 页面与接口：`page.ts`、`server.ts`
- 不修改 Pi 核心代码，全部走扩展接口

## 使用

在仓库根目录加载扩展：

```powershell
node .\packages\coding-agent\dist\bundle\cli.js -e .\.pi\extensions\workbench-window\index.ts
```

进入交互模式后：

- `/workbench`：启动服务并打开系统浏览器；重复执行复用同一个窗口。
- `/workbench stop`：关闭本地服务，Pi 继续工作。
- 浏览器打不开时，命令会输出可复制的本机地址和一份终端文本摘要。

## 数据来源

| 区域 | 来源 | 说明 |
|---|---|---|
| 任务、进度、摘要 | C-01 / C-02 / C-04 扩展 | 启动时发 `workbench:tasks:request` 拉取快照，之后监听 `workbench:tasks:updated` |
| 用量 | 当前会话的 assistant 消息与上下文占用 | C-03 接口落地后可替换为统一数据源 |
| 仓库 | `git status`、`git diff --stat`、`git log -3` | 非 Git 目录显示“不适用” |

任务扩展未加载时，三个区域显示占位说明，其余区域照常工作。

## 接口

服务只监听 `127.0.0.1`，每次启动生成一次性令牌，页面与接口都要求 URL 中的 `token` 匹配。

- `GET /?token=<token>`：只读页面
- `GET /api/state?token=<token>`：当前快照 JSON
- 其他路径返回 404；非 GET 返回 405；令牌不匹配返回 401

页面不引用外部脚本、样式或图片，离线可用。

## 验证

1. 确认命令已注册（RPC 模式）：

```powershell
'{"id":"1","type":"get_commands"}' | node .\packages\coding-agent\dist\bundle\cli.js --mode rpc --no-session -e .\.pi\extensions\workbench-window\index.ts
```

输出中应包含 `workbench` 命令。

2. 服务与鉴权烟测：

```powershell
node .\.pi\extensions\workbench-window\smoke.ts
```

脚本会启动临时服务，检查无令牌 401、HTML 200、状态接口字段完整，并关闭服务。

3. 交互检查：

- `/workbench` 打开窗口，五个区域可见；无数据的区域显示占位。
- 重复执行复用同一窗口；关闭浏览器窗口后 Pi 不受影响，可重新打开。
- `Ctrl+C` 退出 Pi 后本地端口不再监听。

## 限制

- 首期只读，不在窗口里确认危险操作或修改任务。
- 窗口只服务当前 Pi 会话；会话切换后需要重新打开。
- 用量与仓库状态为窗口侧临时采集，等 C-03 / C-05 提供统一数据接口后切换。
