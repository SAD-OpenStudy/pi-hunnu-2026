import {
	type ExtensionAPI,
	isEditToolResult,
	isToolCallEventType,
} from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { WORKBENCH_EVENTS } from "../workbench-tasks/contracts.ts";
import { commandWriteTargets } from "./command-paths.ts";
import { redactCredentials } from "./credentials.ts";
import { captureEvidence, type ScreenshotResult } from "./screenshot.ts";
import { protectedWriteReason } from "./sensitive-paths.ts";

const USAGE = '用法 /shot "窗口标题" --command "对应命令"';

function commandFromInput(input: Record<string, unknown>): string {
	return typeof input.command === "string" ? input.command : "";
}

function unquote(value: string): string {
	const text = value.trim();
	return text.replace(/^(["'])([\s\S]*)\1$/, "$2");
}

function outputFor(result: ScreenshotResult): string {
	if (result.status === "failed") return "截图失败：" + result.reason;
	if (result.status === "missing" || result.status === "ambiguous") {
		const heading = result.status === "missing" ? "没有找到窗口。" : "匹配到多个窗口，请使用完整标题。";
		return [heading, "候选窗口", ...result.candidates.map((name) => "- " + name)].join("\n");
	}
	const { evidence } = result;
	return [
		"图 " + evidence.number + " · " + evidence.windowTitle,
		"截图 " + evidence.path,
		"元数据 " + evidence.metadataPath,
		"图注草稿 " + evidence.captionPath,
	].join("\n");
}

export default function workbenchEvidence(pi: ExtensionAPI) {
	pi.on("tool_call", async (event, ctx) => {
		if (isToolCallEventType("write", event) || isToolCallEventType("edit", event)) {
			const rule = await protectedWriteReason(event.input.path, ctx.cwd);
			if (!rule) return;
			const target = redactCredentials(event.input.path);
			const reason = "B-02 已拒绝写入 " + target + "（" + rule + "）。请使用普通源码路径或配置示例。";
			if (ctx.hasUI) ctx.ui.notify(reason, "warning");
			return { block: true, reason };
		}
		if (event.toolName !== "bash" && event.toolName !== "powershell") return;
		const command = commandFromInput(event.input);
		if (!command) return;
		for (const candidate of commandWriteTargets(command, event.toolName)) {
			const rule = await protectedWriteReason(candidate, ctx.cwd);
			if (!rule) continue;
			const target = redactCredentials(candidate);
			const reason =
				"B-02 已拒绝写入 " + target + "（" + rule + "，命令写入）。请改用普通源码路径或配置示例。";
			if (ctx.hasUI) ctx.ui.notify(reason, "warning");
			return { block: true, reason };
		}
	});

	pi.on("tool_result", (event) => {
		let changed = false;
		const content = event.content.map((part) => {
			if (part.type !== "text") return part;
			const text = redactCredentials(part.text);
			if (text !== part.text) changed = true;
			return { ...part, text };
		});
		if (isEditToolResult(event) && event.details) {
			const diff = redactCredentials(event.details.diff);
			if (diff !== event.details.diff) return { content, details: { ...event.details, diff } };
		}
		if (changed) return { content };
	});

	const capture = async (cwd: string, input: { title: string; command?: string }, signal?: AbortSignal) => {
		const result = await captureEvidence(cwd, input, signal);
		if (result.status === "captured") pi.events.emit(WORKBENCH_EVENTS.SCREENSHOT_CAPTURED, result.evidence);
		return result;
	};

	pi.registerCommand("shot", {
		description: "按 Windows 窗口标题截图，保存图号、元数据和图注草稿",
		handler: async (args, ctx) => {
			const option = /\s+--command(?:\s+|$)/.exec(args);
			let title = unquote(option ? args.slice(0, option.index) : args);
			const command = option ? unquote(args.slice(option.index + option[0].length)) : undefined;
			if (!title && ctx.hasUI) title = (await ctx.ui.input("请输入窗口标题"))?.trim() ?? "";
			if (!title) {
				pi.sendMessage({ customType: "workbench-shot-output", content: USAGE, display: true });
				return;
			}
			const result = await capture(ctx.cwd, { title, command });
			pi.sendMessage({
				customType: "workbench-shot-output",
				content: outputFor(result),
				details: result,
				display: true,
			});
		},
	});

	pi.registerTool({
		name: "workbench_screenshot",
		label: "窗口截图",
		description: "Capture a named visible Windows window into the current project's screenshot archive.",
		parameters: Type.Object({
			title: Type.String({ description: "完整窗口标题或唯一的标题片段" }),
			command: Type.Optional(Type.String({ description: "截图所对应的命令，仅登记到图注中" })),
		}),
		async execute(_id, input, signal, _onUpdate, ctx) {
			const result = await capture(ctx.cwd, input, signal);
			return { content: [{ type: "text", text: outputFor(result) }], details: result };
		},
	});
}
