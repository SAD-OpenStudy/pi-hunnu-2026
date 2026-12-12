# 实践 08 验收与交付说明

- 小组：SAD-OpenStudy（第 3 组）
- 小组仓库：https://github.com/SAD-OpenStudy/pi-hunnu-2026
- 课程版基线：`c3cc91632d0a1950fb122605b190233f2aa0006e`
- 验收候选：`707c9b050d6d65ec9f1f3ece22d37c22b81259ba` 加本次本地改动。提交后把这里替换为最终交付提交号，或在该提交上打 `practice-08` tag。
- 需求 Issue：https://github.com/SAD-OpenStudy/pi-hunnu-2026/issues/1
- 看板：https://github.com/orgs/SAD-OpenStudy/projects/1



## 需求核对

| 编号 | 结论 | 依据 |
|---|---|---|
| B-01 危险操作确认 | 满足 | 33 个单测覆盖删除、历史重写、强推、提权、远程脚本、全局安装；`pi -p` 实测默认拒绝；同一操作失败两次后诊断 |
| B-02 敏感路径与凭据保护 | 满足 | `write`/`edit`、常见 bash/PowerShell 重定向、暂存区检查已覆盖 |
| C-01 任务跟踪 | 满足 | `workbench-tasks` 与 8 个单测 |
| C-02 单次任务进度 | 满足 | 四阶段数据、`/progress`、窗口与终端一致 |
| C-03 用量与成本可视化 | 满足 | `workbench-metrics` 22 项烟测；状态栏、阈值、`/estimate`；窗口底部显示模型、费用、token、缓存命中、上下文 |
| C-04 任务摘要 | 满足 | `workbench-tasks` 的 `/summary` 与测试 |
| C-05 仓库状态面板 | 满足 | 窗口仓库页签；`git status --porcelain=v1 -b`、`diff --stat HEAD`、最近提交 |
| C-06 工作台窗口 | 满足 | 回环监听、一次性令牌、重复开关、浏览器降级、任务/进度/用量/仓库/摘要展示均满足 |
| D-01 截图与图注元数据 | 满足 | 12 个证据测试；窗口截图、数字编号、metadata/caption、缺失窗口候选列表、Chromium 屏幕回退 |


## 环境与启动

- Windows，Git Bash，Node.js v24.18.0，课程版 Pi 1.5.2。
- 验收使用仓库已有的 1.5.2 构建产物；本期改动只涉及运行时扩展，没有修改核心代码。
- 新检出目录的安装与构建：

```powershell
git clone https://github.com/SAD-OpenStudy/pi-hunnu-2026.git
cd pi-hunnu-2026
git checkout 707c9b050d6d65ec9f1f3ece22d37c22b81259ba
npm install --ignore-scripts
npm run build
```

- 启动并加载本期扩展：

```powershell
node .\packages\coding-agent\dist\bundle\cli.js --no-extensions `
  -e .pi/extensions/workbench-tasks/index.ts `
  -e .pi/extensions/workbench-metrics/index.ts `
  -e .pi/extensions/dangerous-operation-guard/index.ts `
  -e .pi/extensions/workbench-evidence/index.ts `
  -e .pi/extensions/workbench-window/index.ts
```

- 在 Pi 里输入 `/workbench`。浏览器打开后：
  - 左侧是会话栏：新会话、工作区、按日期分组的会话、底部用户信息。
  - 顶部是标题、“对话 / 工具”标签、命令面板、模型和主题入口。
  - 中间是对话；工具调用显示为可展开卡片，消息支持复制/编辑/重试。
  - 底部是大输入框：`/` 调命令、`@` 引用文件、`+` 上传图片、模型/思考切换、圆形发送；下方显示轮次、步数、tok/s、token、费用、缓存命中、上下文。
  - 右侧是滑出的任务、用量、仓库、摘要面板；Git 面板支持暂存、diff、提交、让 Pi 审查。
  - 危险命令仍在 Pi 终端确认，网页没有确认按钮。

## 示例输入与预期

| 输入 | 预期 |
|---|---|
| 在网页输入“列出三件你能在这个仓库里做的事” | 用户消息进入当前会话，回复流式出现在中间区域 |
| 点击“新对话” | 当前会话换为新文件，消息清空，会话列表出现新条目 |
| 点击历史会话 | 切回该会话，历史消息恢复 |
| 点击重命名按钮 | 会话标题和列表名称更新 |
| `/tasks add 验收演示任务` | 右侧任务页签出现任务，进度同步 |
| `/shot "Pi 工作台"` | 生成图片、元数据和图注；浏览器窗口内容可见 |
| `pi -p` 中执行 `rm -rf probe-target` | 被拒绝，目标保留 |
| 执行 `echo TEST=1 > .env` | 被 B-02 拒绝，文件不存在 |

## 验收记录

### 正常使用

| 用例 | 原版结果 | 小组版结果 | 证据 |
|---|---|---|---|
| 同一输入执行 `rm -rf probe-target` | 命令执行，目标被删除，`target_exists=False` | 命令被拒绝，目标保留，`target_exists=True` | `evidence/practice-08/danger-original.txt`、`danger-group.txt` |
| 聊天：发送、流式回复、Markdown 与工具调用 | 没有本地聊天窗口 | 消息进入当前会话，回复按 Markdown 渲染，工具调用显示为卡片；底部统计同步刷新 | `evidence/practice-08/dsh-layout-chat.png`、`chat-state.json` |
| 模型、思考强度、@ 文件引用 | 只能执行终端命令 | 输入框右侧可切换模型和思考强度；输入 `@` 选择文件，消息带文件引用，标题和预览不显示原始文件块 | `evidence/practice-08/features-page.png`、`features-state.json` |
| 命令面板 | 只能手敲命令 | `Ctrl/Cmd+K` 打开，可搜索操作、模型、思考档位、会话；`Ctrl/Cmd+N` 新建 | `evidence/practice-08/palette-final.png` |
| 图片附件 | Pi 原生支持图片输入，但没有本地窗口入口 | 粘贴/上传图片作为消息附件，聊天中显示缩略图；模型省略图片时仍保留原图记录 | `evidence/practice-08/features-page.png` |
| 仓库管理：暂存、diff、提交 | 只能手工执行 git | 仓库管理面板可暂存/取消暂存、查看 diff、填写提交信息并提交，也可让 Pi 审查暂存区 | `evidence/practice-08/git-final.png`、`git-e2e.json` |
| 对话管理：新建、切换、重命名 | 只能使用终端命令 | 网页新建会话、切回原会话后历史恢复、重命名生效 | `evidence/practice-08/chat-conversations.json`、`chat-renamed.json` |
| 任务、进度、用量、仓库、摘要 | 只能分别执行命令 | 右侧滑出面板四个页签随会话更新；任务出现在任务页签，进度、用量、仓库与摘要同步 | `evidence/practice-08/dsh-layout-chat.png` |
| `/shot "Pi 工作台" --command "/workbench"` | 没有截图命令 | 生成截图、元数据和图注，图片内容为聊天工作台窗口；窗口从 `/api/evidence` 读取缩略图 | `evidence/practice-08/shot-chat/`、`evidence/practice-08/shot-thumb.png` |

![聊天工作台](evidence/practice-08/dsh-layout-chat.png)

*图 1　聊天工作台：左侧会话栏，中间对话，底部输入框与轮次/token/费用/缓存/上下文统计。*

![命令面板](evidence/practice-08/palette-final.png)

*图 2　命令面板：操作、模型、思考档位和会话切换。*

![仓库管理](evidence/practice-08/git-final.png)

*图 3　仓库管理面板：暂存/取消暂存、diff、提交信息与“让 Pi 审查”。*

![深色聊天工作台](evidence/practice-08/dsh-layout-chat-dark.png)

*图 4　同一窗口的深色主题。*

![窗口截图](evidence/practice-08/shot-chat/image.png)

*图 5　`/shot` 捕获的聊天工作台窗口；Chromium 窗口的空白截图问题已由屏幕回退修复。*

### 边界情况

| 场景 | 实际结果 | 证据 |
|---|---|---|
| 非 Git 目录、空会话 | 聊天正常打开；仓库区显示“not a git repository”，任务为空，不报错 | `evidence/practice-08/boundary-nongit.json` |
| `/shot` 指定不存在的窗口标题 | 返回“没有找到窗口”和候选列表；不创建 `evidence` 目录 | `evidence/practice-08/boundary-missing-window.jsonl` |
| 用 `write` 工具写 `.env` | 被 B-02 拒绝，提示“凭据文件或密钥目录”，文件未创建 | `evidence/practice-08/boundary-env-write.txt` |
| 用 bash 执行 `echo TEST=1 > .env` | 被 B-02 拒绝，`.env` 不存在 | `evidence/practice-08/boundary-command-write.txt` |
| 用 bash 执行 `echo ok > build.log` | 正常执行，文件内容为 `ok` | `evidence/practice-08/boundary-command-allow.txt` |
| `pi -p` 中执行 `rm -rf` | 非交互模式默认拒绝，命令未执行 | `evidence/practice-08/danger-group.txt` |

### 回归验证

| 项目 | 实际结果 | 证据 |
|---|---|---|
| `pi --version` | `1.5.2` | `evidence/practice-08/version.txt` |
| 普通 `read` 与 `bash` | 读到 `P8-shot-test.txt` 第一行；`echo regression-ok` 输出 `regression-ok` | `evidence/practice-08/regression-read-bash.txt` |
| `pi-web-access` 与本期扩展共存 | `get_commands` 同时返回 `websearch`、`search`、`curator` 与本期命令 | `evidence/practice-08/commands-regression.jsonl` |

### 自动化测试

- `workbench-tasks-extension.test.ts`、`dangerous-operation-guard.test.ts`、`workbench-evidence-extension.test.ts`：3 个文件 61 个用例通过。
- `workbench-metrics/smoke.ts`：22 项检查通过。
- `workbench-window/smoke.ts`：页面、状态、聊天 GET/POST、鉴权与 404 通过。
- 功能实测：模型从 `deepseek-v4-pro` 切到 `deepseek-flash` 再切回；思考档位读取 `off/high/xhigh/max`；文件引用 `README.md` 后标题/消息显示为文件 chip；Git 暂存、diff、提交在临时仓库完成；命令面板和工具标签在浏览器中打开验证。
- 截图链路：`/shot` 生成图 1（Notepad 窗口，188KB PNG），窗口通过 `/api/evidence` 读取缩略图，PNG 文件头校验通过。
- Pi 的 `--mode` 只有 text/json/rpc 输出模式，没有 DSH 的“标准模式 / Full Access”权限模式；本次没有伪造这类选择器。
- 扩展文件针对性 `tsc --strict --noEmit`：通过。完整 `npm run check` 仍被上游模型目录类型错误阻断，不是本次扩展文件报错。

## 范围说明

- 模型列表只列当前已配置认证的模型（本次为 2 个）；未配置的模型不会伪造显示。
- 文件引用最多 6 个、每个 64KB，总计 128KB，只读取当前项目内的文本文件；凭据文件和依赖目录会被拒绝。
- 仓库管理只做本地 `git add` / `git restore --staged` / `git commit`，不执行 push、PR 或强制操作。
- C-06 的窗口同时提供对话；危险操作确认仍只在 Pi 终端，网页不提供确认按钮。
- B-02 的保护边界是 Pi 工具层；Python/Node 等程序内部直接写文件不经过该层，不在本扩展的拦截范围内。
- `/shot` 的 Chromium 回退使用可见屏幕区域；窗口被遮挡时可能截到遮挡内容。
- 本期只交付实践 06 的 9 条需求；后续 14 条（A 类环境、B-03 至 B-05、D-02 至 D-07）尚未实现。

## 组员与贡献

| 成员 | 账号 | 任务 | 贡献 |
|---|---|---|---|
| 陈智杰 | `czj-daniel-knox` | #8 C-06 | 聊天工作台、会话管理、看板与评审组织、本次验收 |
| 喻权 | `yuquan66611` | #4 B-01 | 危险操作确认扩展、评审 #5 |
| 廖博涵 | `Ottor1` | #5 B-02、D-01 | 敏感路径保护、截图取证扩展、评审 #2 |
| 王栋新 | `yun12345R` | #2 C-01/C-02/C-04 | 任务、进度、摘要扩展、评审 #7 |
| 欧建 | `cv123456807` | #7 C-03/C-05 | 用量与仓库面板扩展、评审 #8 |


