# Workbench Window 扩展（成员 5：C-06）

在 Pi 终端里输入 `/workbench`，启动一个本地轻量对话工作台：左侧管理会话，中间与当前 Pi 会话对话，右侧查看任务、进度、用量、仓库和摘要。页面只监听回环地址，用一次性令牌访问。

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

页面支持：

- 发送消息给当前会话；`Enter` 发送，`Shift+Enter` 换行。
- 新建、切换、重命名会话；会话列表来自当前目录的 Pi 会话文件。
- 切换模型和思考强度；只列出当前模型支持的思考档位。
- 输入 `@` 搜索并引用项目文件；发送时把文件内容作为 `<pi-file>` 块交给模型，聊天里只显示文件 chip。
- 任务、进度、用量、仓库、摘要五个上下文页签。
- 仓库管理：暂存/取消暂存、查看 diff、填写提交信息并提交，或让 Pi 审查暂存区。
- 浅色/深色主题切换，窄屏下会话列表和上下文面板变为抽屉。
- 危险操作确认仍由 Pi 终端弹出（B-01），网页不提供绕过确认的入口。

## 数据来源

| 区域 | 来源 | 说明 |
|---|---|---|
| 会话与消息 | `ctx.sessionManager.getBranch()`、`SessionManager.list(cwd)` | 当前分支消息与当前目录的历史会话 |
| 任务、进度、摘要 | C-01 / C-02 / C-04 扩展 | 启动时发 `workbench:tasks:request` 拉取快照，之后监听 `workbench:tasks:updated` |
| 用量 | 当前会话的 assistant 消息与上下文占用 | 窗口侧采集；C-03 扩展也在同一会话提供 `/usage` |
| 仓库 | `git status`、`git diff --stat HEAD`、`git log -3` | 非 Git 目录显示“不适用” |

任务扩展未加载时，任务、进度、摘要显示占位说明，聊天与其他区域照常工作。

## 接口

服务只监听 `127.0.0.1`，每次启动生成一次性令牌，页面与接口都要求 URL 中的 `token` 匹配。

- `GET /?token=<token>`：页面
- `GET /api/chat?token=<token>`：会话、消息、运行状态、模型/思考设置与上下文快照
- `POST /api/chat?token=<token>`：`send`（可带 `files`）、`new`、`switch`、`rename`、`set_model`、`set_thinking`、`abort`
- `GET /api/files?token=<token>&q=<query>`：项目文件搜索，最多 200 条
- `GET /api/git?token=<token>&path=<path>&staged=0|1`：文件 diff
- `POST /api/git?token=<token>`：`stage`、`unstage`、`commit`、`refresh`
- `GET /api/state?token=<token>`：只含上下文区域的快照 JSON
- 其他路径返回 404；不支持的方法返回 405；令牌不匹配返回 401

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

脚本会启动临时服务，检查无令牌 401、HTML 200、状态与聊天接口字段、POST 动作和 404。

3. 交互检查：

- `/workbench` 打开窗口；发送一条短消息，流式回复出现在中间区域。
- 新建对话后消息清空；切换回原对话后历史恢复；重命名后标题更新。
- 五个上下文页签可见；无数据的区域显示占位。
- 重复执行复用同一窗口；关闭浏览器窗口后 Pi 不受影响，可重新打开。
- `Ctrl+C` 退出 Pi 后本地端口不再监听。

## 限制

- 网页负责对话、模型/思考切换和仓库管理；删除、提权等危险操作仍在 Pi 终端确认，网页不提供确认按钮。
- 会话切换会重建 Pi 的扩展上下文，窗口会保持连接并在下一次轮询刷新。
- 文件引用最多 6 个、每个 64KB，总计 128KB；只读取当前项目内的文本文件，凭据文件和依赖目录会被拒绝。
- 仓库管理只做本地 `git add` / `git restore --staged` / `git commit`，不执行 push、PR 或强制操作。
- 用量与仓库状态为窗口侧采集；C-03 / C-05 的事件接口尚未接入窗口。
- 只支持 Windows 上的窗口截图扩展联动；聊天本身跨平台。
