import { execFile } from "node:child_process";
import { copyFile, mkdir, mkdtemp, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { redactCredentials } from "./credentials.ts";

type CaptureFailure =
	| { status: "missing"; candidates: string[] }
	| { status: "ambiguous"; candidates: string[] }
	| { status: "failed"; reason: string };

type NativeCaptureResult = CaptureFailure | { status: "captured"; title: string };
type CaptureWindow = (title: string, destination: string, signal?: AbortSignal) => Promise<NativeCaptureResult>;

export interface ScreenshotEvidence {
	number: number;
	windowTitle: string;
	capturedAt: string;
	command: string;
	path: string;
	metadataPath: string;
	captionPath: string;
}

export type ScreenshotResult = CaptureFailure | { status: "captured"; evidence: ScreenshotEvidence };

const execFileAsync = promisify(execFile);
const helper = fileURLToPath(new URL("./capture-window.ps1", import.meta.url));

async function captureWindowsWindow(title: string, destination: string, signal?: AbortSignal): Promise<NativeCaptureResult> {
	if (process.platform !== "win32") return { status: "failed", reason: "窗口截图需要 Windows 桌面会话。" };
	const powershell = join(process.env.SystemRoot || "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
	const { stdout } = await execFileAsync(powershell, ["-NoProfile", "-NonInteractive", "-File", helper], {
		encoding: "utf8",
		windowsHide: true,
		timeout: 20_000,
		signal,
		env: { ...process.env, PI_WORKBENCH_SHOT_TITLE: title, PI_WORKBENCH_SHOT_IMAGE: destination },
	});
	return JSON.parse(stdout) as NativeCaptureResult;
}

async function reserveFigure(root: string): Promise<{ number: number; directory: string }> {
	await mkdir(root, { recursive: true });
	const entries = await readdir(root);
	const previous = entries.reduce((largest, entry) => {
		const match = /^shot-(\d+)$/.exec(entry);
		return match ? Math.max(largest, Number(match[1])) : largest;
	}, 0);
	for (let number = previous + 1; ; number += 1) {
		const directory = join(root, "shot-" + String(number).padStart(3, "0"));
		try {
			await mkdir(directory);
			return { number, directory };
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
		}
	}
}

export async function captureEvidence(
	cwd: string,
	input: { title: string; command?: string },
	signal?: AbortSignal,
	captureWindow: CaptureWindow = captureWindowsWindow,
): Promise<ScreenshotResult> {
	const title = input.title.trim();
	if (!title) return { status: "failed", reason: "请输入窗口标题。" };
	const temporary = await mkdtemp(join(tmpdir(), "pi-workbench-shot-"));
	try {
		const source = join(temporary, "capture.png");
		const captured = await captureWindow(title, source, signal);
		if (captured.status === "missing" || captured.status === "ambiguous") {
			return { ...captured, candidates: captured.candidates.map(redactCredentials) };
		}
		if (captured.status === "failed") return { ...captured, reason: redactCredentials(captured.reason) };
		if ((await stat(source)).size === 0) return { status: "failed", reason: "窗口未生成图像。" };
		const capturedAt = new Date().toISOString();
		const root = join(cwd, "evidence", "screenshots");
		const { number, directory } = await reserveFigure(root);
		const evidence: ScreenshotEvidence = {
			number,
			windowTitle: redactCredentials(captured.title),
			capturedAt,
			command: redactCredentials(input.command?.trim() || "/shot " + title),
			path: relative(cwd, join(directory, "image.png")).split(sep).join("/"),
			metadataPath: relative(cwd, join(directory, "metadata.json")).split(sep).join("/"),
			captionPath: relative(cwd, join(directory, "caption.md")).split(sep).join("/"),
		};
		try {
			await copyFile(source, join(cwd, evidence.path));
			await writeFile(join(cwd, evidence.metadataPath), JSON.stringify(evidence, null, 2) + "\n", "utf8");
			await writeFile(
				join(cwd, evidence.captionPath),
				[
					"# 图 " + number + " · " + evidence.windowTitle,
					"",
					"- 截图时间：" + evidence.capturedAt,
					"- 对应命令：" + evidence.command.replace(/\s+/g, " "),
					"",
				].join("\n"),
				"utf8",
			);
		} catch (error) {
			await rm(directory, { recursive: true, force: true });
			throw error;
		}
		return { status: "captured", evidence };
	} catch (error) {
		if (signal?.aborted) return { status: "failed", reason: "截图已取消。" };
		const reason = error instanceof Error ? error.message : String(error);
		return { status: "failed", reason: redactCredentials(reason) };
	} finally {
		await rm(temporary, { recursive: true, force: true });
	}
}
