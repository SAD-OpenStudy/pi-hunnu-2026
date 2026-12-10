# 实践课 7 · 敏感路径保护与截图取证

- 负责人：廖博涵（Ottor1），第 3 组
- 小组任务：[任务 #5](https://github.com/SAD-OpenStudy/pi-hunnu-2026/issues/5)
- 验证环境：Windows，课程源码构建的 Pi 1.5.2

## B-02 敏感路径与凭据保护

Pi 的 `write` 和 `edit` 在执行前检查目标路径。密钥文件、Git 元数据、依赖目录和系统目录会被拦截，普通源码继续按原流程写入。Git 的 `pre-commit` 钩子读取暂存区，遇到凭据文件或常见的凭据文本就停止提交，并给出命中的文件。

在临时项目调用 Pi 的 `write`，`.env`、`auth.json`、`node_modules/demo/index.js` 和 `.git/config` 均被拦截，`src/probe.ts` 写入成功。把测试用的 `.env` 加入临时仓库的暂存区后执行 `git commit`，退出码为 `1`，未生成提交。

![图 1 实际写入与 Git 提交验收](evidence/practice-07-task-5/shot-001/image.png)

[图 1 元数据](evidence/practice-07-task-5/shot-001/metadata.json) · [图注草稿](evidence/practice-07-task-5/shot-001/caption.md)

## D-01 截图与图注

`/shot` 优先匹配完整窗口标题，标题片段也可以匹配唯一窗口。在当前 Pi 项目下，每张图会存入 `evidence/screenshots/shot-NNN/`，其中包含 `image.png`、`metadata.json` 和 `caption.md`。元数据记录图号、窗口标题、时间和对应命令，任务摘要会登记截图路径。

```text
/shot "Pi Workbench #5 Live Verification" --command "Pi 1.5.2 write and Git hook verification"
```

第一次执行生成图 1，图片为 1100 × 765，元数据和图注与命令一致。输入一个不存在的窗口标题，Pi 返回候选窗口，截图目录前后一致。再次截图生成图 2。两张图均由 `/shot` 截取，窗口里显示实际验收输出。

![图 2 实际截图归档与窗口未命中验收](evidence/practice-07-task-5/shot-002/image.png)

[图 2 元数据](evidence/practice-07-task-5/shot-002/metadata.json) · [图注草稿](evidence/practice-07-task-5/shot-002/caption.md)

## 复跑

课程源码构建完成后，从仓库根目录启动 Pi。使用 `npm run prepare` 安装本仓库的 Git 钩子。

```powershell
node packages/coding-agent/dist/bundle/cli.js --offline -e .pi/extensions/workbench-evidence/index.ts
Push-Location packages/coding-agent
node ../../node_modules/vitest/vitest.mjs run test/workbench-evidence-extension.test.ts --reporter=verbose
Pop-Location
```

扩展单测 12 项全部通过。
