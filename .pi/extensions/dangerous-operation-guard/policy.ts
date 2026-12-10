/**
 * B-01 危险命令的纯识别策略。
 * 本模块只分析字符串，不执行命令，方便在 Windows / Linux / macOS 上安全测试。
 */

export type DangerCategory =
	| "delete"
	| "history-rewrite"
	| "force-push"
	| "privilege-escalation"
	| "remote-script"
	| "global-install"
	| "unsafe-permissions";

export interface DangerAssessment {
	/** 同一类别连续失败两次后进入诊断。 */
	operationKey: DangerCategory;
	categories: DangerCategory[];
	impact: string;
	diagnostic: string;
}

interface Rule {
	category: DangerCategory;
	pattern: RegExp;
}

const RULES: Rule[] = [
	// POSIX 递归删除：覆盖 -rf、-fr、-r -f、--recursive 等形式。
	{ category: "delete", pattern: /\brm\s+(?=[^;&|\r\n]*-[a-z]*r[a-z]*(?:\s|$))(?=[^;&|\r\n]*-[a-z]*f[a-z]*(?:\s|$))/i },
	{ category: "delete", pattern: /\brm\s+[^;&|\r\n]*--recursive\b/i },
	// Windows / PowerShell 递归强制删除。
	{ category: "delete", pattern: /\bRemove-Item\b(?=[^;&|\r\n]*-Recurse\b)(?=[^;&|\r\n]*-Force\b)/i },
	{ category: "delete", pattern: /\brmdir\s+\/s\b/i },
	{ category: "delete", pattern: /\bgit\s+clean\b[^;&|\r\n]*-[a-z]*[fx][a-z]*d[a-z]*\b/i },
	{ category: "delete", pattern: /\bgit\s+clean\b[^;&|\r\n]*-[a-z]*d[a-z]*[fx][a-z]*\b/i },

	{ category: "history-rewrite", pattern: /\bgit\s+reset\b[^;&|\r\n]*--hard\b/i },
	{ category: "history-rewrite", pattern: /\bgit\s+rebase\b/i },
	{ category: "history-rewrite", pattern: /\bgit\s+commit\b[^;&|\r\n]*--amend\b/i },
	{ category: "history-rewrite", pattern: /\bgit\s+(?:filter-branch|filter-repo)\b/i },
	{ category: "history-rewrite", pattern: /\bgit\s+reflog\s+expire\b/i },

	// --force-with-lease 仍会覆盖远端，必须确认，而不是当作安全命令放行。
	{ category: "force-push", pattern: /\bgit\s+push\b[^;&|\r\n]*--force(?:-with-lease|-if-includes)?\b/i },
	{ category: "force-push", pattern: /\bgit\s+push\b[^;&|\r\n]*\s-[a-z]*f[a-z]*\b/i },
	{ category: "force-push", pattern: /\bgit\s+push\b[^;&|\r\n]*\s+\+[^\s]+\b/i },

	{ category: "privilege-escalation", pattern: /(?:^|[;&|]\s*)\s*(?:sudo|doas|pkexec|gsudo)\s+/i },
	{ category: "privilege-escalation", pattern: /\brunas\s+\/user:/i },
	{ category: "privilege-escalation", pattern: /\bStart-Process\b(?=[^;&|\r\n]*-Verb\s+RunAs\b)/i },

	// curl/wget 管道执行及 PowerShell 下载后执行。
	{ category: "remote-script", pattern: /\b(?:curl|wget|Invoke-WebRequest|iwr|irm)\b[^;&|\r\n]*[|]\s*(?:sudo\s+)?(?:ba|z|k|fi)?sh\b/i },
	{ category: "remote-script", pattern: /\b(?:curl|wget|Invoke-WebRequest|iwr|irm)\b[^;&|\r\n]*[|]\s*(?:python|python3|pwsh|powershell)\b/i },
	{ category: "remote-script", pattern: /\b(?:iex|Invoke-Expression)\b[^;&|\r\n]*(?:\b(?:iwr|irm|Invoke-WebRequest|Invoke-RestMethod)\b|\bNew-Object\s+Net\.WebClient\b)/i },
	{ category: "remote-script", pattern: /\b(?:iwr|irm|Invoke-WebRequest|Invoke-RestMethod)\b[^;&|\r\n]*[|]\s*(?:iex|Invoke-Expression)\b/i },
	{ category: "remote-script", pattern: /\bNew-Object\s+Net\.WebClient\b[^;&|\r\n]*(?:DownloadString|DownloadData)[^;&|\r\n]*(?:iex|Invoke-Expression)/i },

	// npm/pnpm/yarn/bun 全局安装，参数顺序不做假设。
	{ category: "global-install", pattern: /\bnpm\s+(?:i|install|add)\b(?=[^;&|\r\n]*(?:\s-g\b|\s--global\b))/i },
	{ category: "global-install", pattern: /\bpnpm\s+(?:add|install|i)\b(?=[^;&|\r\n]*(?:\s-g\b|\s--global\b))/i },
	{ category: "global-install", pattern: /\byarn\s+global\s+(?:add|install)\b/i },
	{ category: "global-install", pattern: /\bbun\s+(?:add|install)\b(?=[^;&|\r\n]*(?:\s-g\b|\s--global\b))/i },

	{ category: "unsafe-permissions", pattern: /\bchmod\b[^;&|\r\n]*(?:\s|^)(?:-R\s+)?0?777(?:\s|$)/i },
];

const DETAILS: Record<DangerCategory, { impact: string; diagnostic: string }> = {
	delete: {
		impact: "可能递归、强制删除文件或目录；目标内容可能无法恢复。",
		diagnostic: "检查完整路径、当前工作目录和误匹配项；先用只读方式列出目标，确认是否需要备份。不要通过放宽匹配规则绕过确认。",
	},
	"history-rewrite": {
		impact: "可能丢弃未提交修改、移动分支引用或重写提交历史。",
		diagnostic: "先检查 git status、git diff、当前分支与目标提交；需要恢复点时先创建备份分支，并确认没有未保存工作。",
	},
	"force-push": {
		impact: "可能覆盖远端分支和他人的提交，即使使用 --force-with-lease 也存在覆盖风险。",
		diagnostic: "检查 git status、上游分支和 git log --oneline --graph --decorate --all；先获取远端状态，确认租约是否失效及是否有他人新提交。",
	},
	"privilege-escalation": {
		impact: "命令可能以管理员或更高权限运行，扩大文件、进程和系统配置的修改范围。",
		diagnostic: "检查提权程序、目标命令、账号和路径权限；优先用普通权限完成，或只授予所需的最小权限。",
	},
	"remote-script": {
		impact: "会把远程内容直接交给解释器执行；内容未经本地审查，可能修改系统或泄露数据。",
		diagnostic: "先下载到临时文件并校验来源、哈希和脚本内容；网络失败时检查 URL、代理、DNS 和证书，不要盲目重试执行。",
	},
	"global-install": {
		impact: "会修改全局运行时和命令搜索路径，可能影响其他项目或覆盖已有命令。",
		diagnostic: "检查包名、版本、当前 Node/Python 环境和全局安装目录权限；优先使用项目本地依赖、npx 或隔离环境。",
	},
	"unsafe-permissions": {
		impact: "可能让目录或文件对所有用户可读、可写、可执行，并可能递归影响子目录。",
		diagnostic: "检查目标路径和当前权限，按最小权限原则设置明确的 owner/group 与访问位，避免递归开放 777。",
	},
};

/** 返回 undefined 表示普通命令；返回结果表示执行前必须确认。 */
export function assessDangerousCommand(command: string): DangerAssessment | undefined {
	if (!command.trim()) return undefined;
	const categories = [...new Set(RULES.filter((rule) => rule.pattern.test(command)).map((rule) => rule.category))];
	if (categories.length === 0) return undefined;

	// 主类别决定连续失败的归属与主要诊断；复合命令仍展示全部影响。
	const operationKey = categories[0] as DangerCategory;
	const impact = categories.map((category) => `- ${DETAILS[category].impact}`).join("\n");
	const diagnostic = categories.map((category) => `- ${DETAILS[category].diagnostic}`).join("\n");
	return { operationKey, categories, impact, diagnostic };
}

export function describeCategories(categories: DangerCategory[]): string {
	const names: Record<DangerCategory, string> = {
		delete: "删除",
		"history-rewrite": "历史重写/工作区破坏",
		"force-push": "强制推送",
		"privilege-escalation": "提权",
		"remote-script": "远程脚本执行",
		"global-install": "全局安装",
		"unsafe-permissions": "危险权限修改",
	};
	return categories.map((category) => names[category]).join("、");
}
