const PRIVATE_KEY = /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----[\s\S]*?(?:-----END (?:[A-Z0-9]+ )*PRIVATE KEY-----|$)/g;
const PROVIDER_TOKEN = /\b(?:gh[pousr]_[a-z0-9]{36,255}|github_pat_[a-z0-9_]{60,255}|sk-[a-z0-9_-]{20,}|(?:AKIA|ASIA)[A-Z0-9]{16})\b/gi;
const CREDENTIAL_ASSIGNMENT =
	/(\b(?:[a-z0-9]+[_-])*(?:api[_-]?key|access[_-]?token|auth[_-]?token|client[_-]?secret|secret[_-]?access[_-]?key|password)["']?\s*[:=]\s*)(["']?)([a-z0-9_./+!=@%:~-]{16,})\2/gi;
const PLACEHOLDER = /^(?:example|sample|placeholder|your|replace|changeme|dummy|test)[_-]/i;
const REDACTED = "[已脱敏]";

export function isCredentialFile(name: string): boolean {
	const file = name.toLowerCase();
	if (/^\.env\.(?:example|sample|template)$/.test(file)) return false;
	return (
		/^\.env(?:\.|$)/.test(file) ||
		/^(?:auth\.json|\.git-credentials|\.netrc|\.npmrc|id_(?:rsa|dsa|ecdsa|ed25519))$/.test(file) ||
		/\.(?:key|pem|pfx|p12|ppk)$/.test(file)
	);
}

export function redactCredentials(text: string): string {
	return text
		.replace(PRIVATE_KEY, REDACTED)
		.replace(PROVIDER_TOKEN, REDACTED)
		.replace(CREDENTIAL_ASSIGNMENT, (match, prefix: string, quote: string, value: string) =>
			PLACEHOLDER.test(value) ? match : prefix + quote + REDACTED + quote,
		);
}
