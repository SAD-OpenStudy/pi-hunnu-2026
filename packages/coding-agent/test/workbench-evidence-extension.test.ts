import { execFileSync, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { commandWriteTargets } from "../../../.pi/extensions/workbench-evidence/command-paths.ts";
import { redactCredentials } from "../../../.pi/extensions/workbench-evidence/credentials.ts";
import { captureEvidence } from "../../../.pi/extensions/workbench-evidence/screenshot.ts";
import { protectedWriteReason } from "../../../.pi/extensions/workbench-evidence/sensitive-paths.ts";

const scratchDirectories: string[] = [];
const stagedCheck = fileURLToPath(new URL("../../../scripts/check-workbench-staged.mjs", import.meta.url));

async function scratch() {
	const directory = await mkdtemp(join(tmpdir(), "pi-workbench-evidence-test-"));
	scratchDirectories.push(directory);
	return directory;
}

function git(cwd: string, ...args: string[]) {
	return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

function checkStaged(cwd: string) {
	return spawnSync(process.execPath, [stagedCheck], { cwd, encoding: "utf8" });
}

afterEach(async () => {
	await Promise.all(scratchDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});

describe("B-02 write protection", () => {
	it.each([
		[".env", "凭据文件或密钥目录"],
		["secrets/auth.json", "凭据文件或密钥目录"],
		[".git/config", "版本库元数据"],
		["project/node_modules/pkg/index.js", "依赖目录"],
	])("blocks %s", async (path, rule) => {
		expect(await protectedWriteReason(path, await scratch())).toBe(rule);
	});

	it("allows source files and example configuration", async () => {
		const cwd = await scratch();
		expect(await protectedWriteReason("src/new-feature.ts", cwd)).toBeUndefined();
		expect(await protectedWriteReason(".env.example", cwd)).toBeUndefined();
	});

	it("blocks filesystem aliases to a protected directory", async () => {
		const cwd = await scratch();
		const dependencies = join(cwd, "node_modules");
		await mkdir(dependencies);
		await symlink(dependencies, join(cwd, "alias"), process.platform === "win32" ? "junction" : "dir");
		expect(await protectedWriteReason("alias/new/file.ts", cwd)).toBe("依赖目录");
	});

	it("blocks the system directory using the platform's path rules", async () => {
		const target =
			process.platform === "win32" ? join(process.env.SystemRoot || "C:\\Windows", "probe.txt") : "/etc/probe";
		expect(await protectedWriteReason(target, await scratch())).toBe("系统目录");
	});

	it("redacts recognizable credentials in displayed text", () => {
		const fixture = `ghp_${"a".repeat(36)}`;
		expect(redactCredentials(`result: ${fixture}`)).toBe("result: [已脱敏]");
		expect(redactCredentials('API_KEY="your_example_key_change_me"')).toBe('API_KEY="your_example_key_change_me"');
	});
});

describe("B-02 command writes", () => {
	it.each([
		["echo test > .env", "bash", ".env"],
		["printf test >> secrets/auth.json", "bash", "secrets/auth.json"],
		["echo test | tee .env", "bash", ".env"],
		["Set-Content -Path .env -Value test", "powershell", ".env"],
		["Out-File -FilePath .git/config", "powershell", ".git/config"],
		["Copy-Item source -Destination node_modules/pkg/index.js", "powershell", "node_modules/pkg/index.js"],
		["New-Item -Path .ssh/key -ItemType File", "powershell", ".ssh/key"],
	])("finds protected target in %s", (command, toolName, target) => {
		expect(commandWriteTargets(command, toolName)).toContain(target);
	});

	it("keeps ordinary output and null targets out of the check", () => {
		expect(commandWriteTargets("echo test > build.log", "bash")).toEqual(["build.log"]);
		expect(commandWriteTargets("echo test > NUL", "bash")).toEqual([]);
		expect(commandWriteTargets("echo test 2>&1", "bash")).toEqual([]);
	});
});

describe("B-02 staged files", () => {
	it("blocks a staged credential filename and accepts ordinary files", async () => {
		const cwd = await scratch();
		git(cwd, "init", "-q");
		await writeFile(join(cwd, ".env"), "FIXTURE=course-test\n");
		git(cwd, "add", "-f", "--", ".env");
		const denied = checkStaged(cwd);
		expect(denied.status).toBe(1);
		expect(denied.stderr).toContain('".env": 凭据文件');
		git(cwd, "rm", "--cached", "--", ".env");
		await writeFile(join(cwd, "ordinary file.ts"), "export const counter = 1;\n");
		git(cwd, "add", "--", "ordinary file.ts");
		expect(checkStaged(cwd).status).toBe(0);
	});

	it("checks the staged blob and reports the filename without exposing the secret", async () => {
		const cwd = await scratch();
		git(cwd, "init", "-q");
		const fixture = `ghp_${"a".repeat(36)}`;
		const config = join(cwd, "config.txt");
		await writeFile(config, Buffer.from(`\uFEFFVALUE=${fixture}\n`, "utf16le"));
		git(cwd, "add", "--", "config.txt");
		await writeFile(config, "VALUE=removed-from-working-tree\n");
		const denied = checkStaged(cwd);
		expect(denied.status).toBe(1);
		expect(denied.stderr).toContain('"config.txt": 暂存内容中有疑似凭据');
		expect(denied.stderr).not.toContain(fixture);
	});
});

describe("D-01 screenshot archive", () => {
	it("writes no archive entries when the window does not exist", async () => {
		const cwd = await scratch();
		const result = await captureEvidence(cwd, { title: "missing" }, undefined, async () => ({
			status: "missing",
			candidates: ["Pi Workbench"],
		}));
		expect(result).toEqual({ status: "missing", candidates: ["Pi Workbench"] });
		expect(existsSync(join(cwd, "evidence"))).toBe(false);
	});

	it("numbers concurrent captures and writes their metadata and caption", async () => {
		const cwd = await scratch();
		const png = Buffer.from(
			"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aH6cAAAAASUVORK5CYII=",
			"base64",
		);
		const results = await Promise.all(
			["Pi One", "Pi Two"].map((title) =>
				captureEvidence(cwd, { title, command: "pi --version" }, undefined, async (_, destination) => {
					await writeFile(destination, png);
					return { status: "captured", title };
				}),
			),
		);
		const numbers: number[] = [];
		for (const result of results) {
			expect(result.status).toBe("captured");
			if (result.status !== "captured") throw new Error("Capture failed");
			const figure = result.evidence;
			numbers.push(figure.number);
			expect(await readFile(join(cwd, figure.path))).toEqual(png);
			expect(JSON.parse(await readFile(join(cwd, figure.metadataPath), "utf8"))).toEqual(figure);
			expect(await readFile(join(cwd, figure.captionPath), "utf8")).toContain("对应命令：pi --version");
		}
		expect(numbers.sort()).toEqual([1, 2]);
	});
});
