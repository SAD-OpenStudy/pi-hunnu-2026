import { lstat, realpath } from "node:fs/promises";
import { basename, dirname, join, parse } from "node:path";
import { isPathWithin, resolvePath } from "../../../packages/coding-agent/src/utils/paths.ts";
import { isCredentialFile } from "./credentials.ts";

function errorCode(error: unknown): string | undefined {
	return (error as NodeJS.ErrnoException | undefined)?.code;
}

function protectedRule(path: string): string | undefined {
	const isWindows = process.platform === "win32";
	if (isWindows && /^\\\\[.?]\\(?:GLOBALROOT\\|PIPE\\|MAILSLOT\\|(?:PhysicalDrive|Volume)\b)/i.test(path)) {
		return "Windows 设备路径";
	}
	const comparable = isWindows ? path.replace(/^\\\\\?\\([a-z]:\\)/i, "$1") : path;
	const segments = comparable
		.split(isWindows ? /[\\/]/ : "/")
		.map((segment) => (isWindows ? segment.split(":")[0].replace(/[. ]+$/, "") : segment).toLowerCase());
	if (segments.includes(".git")) return "版本库元数据";
	if (segments.includes("node_modules")) return "依赖目录";
	if (segments.some((segment) => segment === ".ssh" || segment === ".gnupg" || isCredentialFile(segment))) {
		return "凭据文件或密钥目录";
	}
	const systemDrive = parse(process.env.SystemRoot || "C:\\Windows").root;
	const directories = isWindows
		? [
				process.env.SystemRoot || join(systemDrive, "Windows"),
				process.env.ProgramFiles || join(systemDrive, "Program Files"),
				process.env["ProgramFiles(x86)"] || join(systemDrive, "Program Files (x86)"),
				process.env.ProgramData || join(systemDrive, "ProgramData"),
			]
		: ["/etc", "/bin", "/sbin", "/usr", "/lib", "/lib64", "/boot", "/dev", "/proc", "/sys", "/System"];
	if (directories.some((directory) => isPathWithin(directory, comparable))) return "系统目录";
	return undefined;
}

async function resolveExistingAncestor(path: string): Promise<string> {
	const missing: string[] = [];
	let current = path;
	for (;;) {
		try {
			return join(await realpath(current), ...missing.reverse());
		} catch (error) {
			if (errorCode(error) !== "ENOENT") throw error;
		}
		// A dangling link cannot be validated by walking to its lexical parent.
		const entry = await lstat(current).catch((error: unknown) => {
			if (errorCode(error) !== "ENOENT") throw error;
		});
		if (entry?.isSymbolicLink()) throw new Error("Unresolved symbolic link");
		const parent = dirname(current);
		if (parent === current) throw new Error("Unresolved filesystem root");
		missing.push(basename(current));
		current = parent;
	}
}

export async function protectedWriteReason(input: string, cwd: string): Promise<string | undefined> {
	try {
		const target = resolvePath(input, cwd, { normalizeUnicodeSpaces: true, stripAtPrefix: true });
		return protectedRule(target) ?? protectedRule(await resolveExistingAncestor(target));
	} catch {
		return "无法确认目标路径";
	}
}
