/**
 * B-01 危险操作确认扩展
 *
 * - bash / powershell 工具执行前识别危险命令。
 * - 交互模式展示完整命令与影响，仅“允许执行一次”放行。
 * - pi -p 等无交互界面场景默认拒绝。
 * - 同一危险类别实际执行连续失败两次后，输出诊断建议，不自动重试。
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { assessDangerousCommand, describeCategories } from "./policy.ts";

const DIAGNOSTIC_MESSAGE_TYPE = "dangerous-operation-diagnostic";
const ALLOW_ONCE = "允许执行一次";
const DENY = "拒绝（推荐）";

function commandFromInput(input: Record<string, unknown>): string {
	return typeof input.command === "string" ? input.command : "";
}

function nonInteractiveReason(command: string, impact: string): string {
	return [
		"已拒绝危险操作：当前没有交互确认界面（例如 pi -p），按安全策略默认不执行。",
		`完整命令：${command}`,
		`影响：\n${impact}`,
		"如需执行，请在交互模式下重新提交，并由用户明确选择“允许执行一次”。",
	].join("\n");
}

export default function dangerousOperationGuard(pi: ExtensionAPI) {
	const pending = new Map<string, ReturnType<typeof assessDangerousCommand>>();
	const consecutiveFailures = new Map<string, number>();

	pi.on("tool_call", async (event, ctx) => {
		if (event.toolName !== "bash" && event.toolName !== "powershell") return undefined;
		const command = commandFromInput(event.input);
		const assessment = assessDangerousCommand(command);
		if (!assessment) return undefined;

		pending.set(event.toolCallId, assessment);

		if (!ctx.hasUI) {
			pending.delete(event.toolCallId);
			return { block: true, reason: nonInteractiveReason(command, assessment.impact) };
		}

		const choice = await ctx.ui.select(
			[
				`⚠️ 危险操作确认：${describeCategories(assessment.categories)}`,
				"",
				"完整命令（未省略任何参数）：",
				command,
				"",
				"影响：",
				assessment.impact,
				"",
				"默认拒绝；允许仅对本次调用生效。",
			].join("\n"),
			[DENY, ALLOW_ONCE],
		);

		if (choice !== ALLOW_ONCE) {
			pending.delete(event.toolCallId);
			consecutiveFailures.delete(assessment.operationKey);
			return {
				block: true,
				reason: `用户已拒绝，命令未执行。\n完整命令：${command}\n影响：\n${assessment.impact}`,
			};
		}

		return undefined;
	});

	pi.on("tool_result", async (event, ctx) => {
		if (event.toolName !== "bash" && event.toolName !== "powershell") return undefined;
		const assessment = pending.get(event.toolCallId);
		if (!assessment) return undefined;
		pending.delete(event.toolCallId);

		if (!event.isError) {
			consecutiveFailures.delete(assessment.operationKey);
			return undefined;
		}

		const failures = (consecutiveFailures.get(assessment.operationKey) ?? 0) + 1;
		consecutiveFailures.set(assessment.operationKey, failures);
		if (failures < 2) return undefined;

		// 已进入诊断的同一类别不重复刷屏；成功后或用户拒绝时重置。
		if (failures === 2) {
			const command = commandFromInput(event.input);
			const diagnostic = [
				"危险操作已连续失败两次，停止自动重试并转入诊断。",
				`类别：${describeCategories(assessment.categories)}`,
				`最近命令：${command}`,
				"建议：",
				assessment.diagnostic,
				"请根据上一条工具错误定位原因；本扩展不会自动放宽规则或代替用户确认。",
			].join("\n");

			pi.sendMessage(
				{
					customType: DIAGNOSTIC_MESSAGE_TYPE,
					content: diagnostic,
					display: true,
					details: {
						operationKey: assessment.operationKey,
						consecutiveFailures: failures,
						command,
					},
				},
				{ triggerTurn: false },
			);
			if (ctx.hasUI) ctx.ui.notify("危险操作连续失败两次，已转入诊断", "warning");
		}
		return undefined;
	});

	// 新会话不继承上次执行状态，避免旧失败计数影响新任务。
	pi.on("session_start", async () => {
		pending.clear();
		consecutiveFailures.clear();
	});
}
