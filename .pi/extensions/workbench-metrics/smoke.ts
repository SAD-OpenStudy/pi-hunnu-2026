/**
 * 成员 4：#7 自测脚本（不依赖 Pi，直接 node 运行）
 *
 *   node .pi/extensions/workbench-metrics/smoke.ts
 */

import { CONTEXT_CRITICAL_PERCENT, CONTEXT_WARN_PERCENT, contextLevel, usageHint } from "./contracts.ts";
import { countRounds, formatEstimate, formatRepo, formatStatusLine, formatUsage, parsePorcelain, parseLog, statusText, unavailableRepo } from "./metrics.ts";

let passed = 0;
function check(name: string, actual: unknown, expected: unknown): void {
	const ok = JSON.stringify(actual) === JSON.stringify(expected);
	if (!ok) {
		console.error(`✗ ${name}\n  期望 ${JSON.stringify(expected)}\n  实际 ${JSON.stringify(actual)}`);
		process.exit(1);
	}
	passed += 1;
}

// 1. 阈值档位
check("39% 为正常", contextLevel(39), "ok");
check(`${CONTEXT_WARN_PERCENT}% 进入提醒`, contextLevel(CONTEXT_WARN_PERCENT), "warn");
check(`${CONTEXT_CRITICAL_PERCENT}% 进入严重`, contextLevel(CONTEXT_CRITICAL_PERCENT), "critical");
check("未知百分比不报警", contextLevel(null), "ok");
check("warn 有提示文案", usageHint("warn", 80).includes("80%"), true);
check("ok 无提示文案", usageHint("ok", 10), "");

// 2. 解析 git status（含中文路径，已关闭转义后的形态）
const porcelain = [
	"## feat/workbench-metrics...origin/main [ahead 1]",
	"M  packages/coding-agent/src/core/agent-session.ts",
	" M practice-06-requirements.md",
	"A  中文说明.md",
	"?? 临时笔记.md",
].join("\n");
const parsed = parsePorcelain(porcelain);
check("分支名", parsed.branch, "feat/workbench-metrics");
check("改动条数", parsed.changes.length, 4);
check("中文路径保留", parsed.changes[2]?.path, "中文说明.md");
check("计数：已暂存 2 / 未暂存 1 / 未跟踪 1", [parsed.staged, parsed.unstaged, parsed.untracked], [2, 1, 1]);
check("状态码翻译", statusText("A "), "已暂存新增");
check("未跟踪翻译", statusText("??"), "未跟踪");

// 3. 非 Git 目录
const repo = unavailableRepo("fatal: not a git repository");
check("非 Git 标记为不可用", repo.available, false);
check("非 Git 显示不适用", formatRepo(repo).startsWith("仓库状态不适用"), true);

// 4. 最近提交解析
check("提交行去空行", parseLog("a1b2c3d 第一条\n\ne4f5g6h 第二条\n"), ["a1b2c3d 第一条", "e4f5g6h 第二条"]);

// 5. 格式化不报错
const usage = {
	model: "deepseek-v4-pro",
	input: 1200,
	output: 300,
	cacheRead: 500,
	cacheWrite: 100,
	totalTokens: 2100,
	cost: 0.0123,
	contextTokens: 2100,
	contextWindow: 100000,
	contextPercent: 2.1,
	level: "ok" as const,
	hint: "",
};
check("用量含合计", formatUsage(usage).includes("2,100"), true);
check("状态栏三段", formatStatusLine(usage), "deepseek-v4-pro · 上下文 2.1% · $0.012");

// 6. 长任务预估
const entries = [
	{ type: "message", message: { role: "assistant", usage: {} } },
	{ type: "message", message: { role: "user" } },
	{ type: "message", message: { role: "assistant", usage: {} } },
	{ type: "message", message: { role: "assistant" } },
];
check("轮次只算带 usage 的助手消息", countRounds(entries), 2);
check("没有轮次时给提示", formatEstimate(0, usage, 10).startsWith("还没有可用的轮次数据"), true);
const estimate = formatEstimate(2, { ...usage, totalTokens: 14300, cost: 0.001, contextTokens: 14300 }, 10);
check("预估含轮次", estimate.includes("已跑 2 轮"), true);
check("预估含区间", estimate.includes("tokens，$0.0035 ~ $0.0065"), true);
check("预估含剩余轮次", estimate.includes("剩余上下文约够"), true);

console.log(`workbench-metrics smoke passed: ${passed} checks`);
