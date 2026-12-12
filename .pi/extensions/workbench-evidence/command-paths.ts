/**
 * Extracts filesystem targets that a shell command writes to.
 *
 * This covers common redirections and PowerShell write cmdlets. It is a
 * conservative parser, not a shell interpreter: when a target cannot be
 * resolved, the caller's path check decides the outcome.
 */

function unquote(value: string): string {
	return value.trim().replace(/^(["'])([\s\S]*)\1$/, "$2");
}

function optionValue(args: string, names: string[]): string | undefined {
	const pattern = new RegExp(
		`(?:^|\\s)-(?:${names.join("|")})\\s+(?:"([^"]*)"|'([^']*)'|([^\\s;|]+))`,
		"i",
	);
	const match = pattern.exec(args);
	if (!match) return undefined;
	return match[1] ?? match[2] ?? match[3];
}

function positional(args: string, position: "first" | "last"): string | undefined {
	const tokens = args.match(/"[^"]*"|'[^']*'|[^\s;|]+/g) ?? [];
	const values = tokens.filter((token) => !token.startsWith("-"));
	if (!values.length) return undefined;
	return unquote(position === "first" ? values[0] : values[values.length - 1]);
}

function cmdletTargets(
	command: string,
	cmdlet: string,
	options: string[],
	position: "first" | "last",
): string[] {
	const targets: string[] = [];
	const pattern = new RegExp(`\\b${cmdlet}\\b([^\\r\\n;|]*)`, "gi");
	for (const match of command.matchAll(pattern)) {
		const args = match[1] ?? "";
		const target = optionValue(args, options) ?? positional(args, position);
		if (target) targets.push(target);
	}
	return targets;
}

function redirectionTargets(command: string): string[] {
	const targets: string[] = [];
	const pattern = /(?:^|[\s;&|])(?:\d*>>?|&>)\s*(?:"([^"]*)"|'([^']*)'|([^\s;&|]+))/g;
	for (const match of command.matchAll(pattern)) {
		const target = (match[1] ?? match[2] ?? match[3] ?? "").trim();
		if (target) targets.push(target);
	}
	return targets;
}

function usableTarget(target: string): boolean {
	if (!target) return false;
	if (target.startsWith("&") || target.startsWith("$")) return false;
	const normalized = target.replace(/\//g, "\\").toLowerCase();
	return normalized !== "nul" && normalized !== "\\dev\\null";
}

export function commandWriteTargets(command: string, toolName: string): string[] {
	const targets = redirectionTargets(command);
	if (toolName === "powershell") {
		targets.push(
			...cmdletTargets(command, "Set-Content", ["Path", "LiteralPath", "FilePath"], "first"),
			...cmdletTargets(command, "Add-Content", ["Path", "LiteralPath", "FilePath"], "first"),
			...cmdletTargets(command, "Out-File", ["FilePath", "Path", "LiteralPath"], "first"),
			...cmdletTargets(command, "Tee-Object", ["FilePath"], "first"),
			...cmdletTargets(command, "New-Item", ["Path", "LiteralPath"], "first"),
			...cmdletTargets(command, "Copy-Item", ["Destination"], "last"),
			...cmdletTargets(command, "Move-Item", ["Destination"], "last"),
		);
	} else {
		targets.push(...cmdletTargets(command, "tee", [], "first"));
	}
	return [...new Set(targets.map(unquote).filter(usableTarget))];
}
