#!/usr/bin/env node

import { execFileSync } from "node:child_process";
import { isCredentialFile, redactCredentials } from "../.pi/extensions/workbench-evidence/credentials.ts";

function git(args) {
	return execFileSync("git", args, { maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });
}

function asText(blob) {
	if (blob[0] === 0xff && blob[1] === 0xfe) return new TextDecoder("utf-16le").decode(blob);
	if (blob[0] === 0xfe && blob[1] === 0xff) return new TextDecoder("utf-16be").decode(blob);
	return blob.includes(0) ? undefined : blob.toString("utf8");
}

try {
	const stagedPaths = git(["diff", "--cached", "--name-only", "--no-renames", "--diff-filter=AMT", "-z", "--"])
		.toString("utf8")
		.split("\0")
		.filter(Boolean);
	const blocked = [];
	for (const path of stagedPaths) {
		const displayPath = JSON.stringify(redactCredentials(path));
		if (path.split("/").some(isCredentialFile)) {
			blocked.push(displayPath + ": 凭据文件");
			continue;
		}
		// Submodule entries have mode 160000 and no staged file blob.
		const listing = git(["--literal-pathspecs", "ls-files", "--stage", "-z", "--", path]).toString("utf8");
		if (listing.startsWith("160000 ")) continue;
		const text = asText(git(["cat-file", "blob", ":" + path]));
		if (text !== undefined && redactCredentials(text) !== text) {
			blocked.push(displayPath + ": 暂存内容中有疑似凭据");
		}
	}
	if (blocked.length > 0) {
		console.error(["B-02 阻止提交", ...blocked.map((item) => "- " + item)].join("\n"));
		process.exitCode = 1;
	}
} catch {
	console.error("B-02 无法检查暂存区，已停止提交。");
	process.exitCode = 1;
}
