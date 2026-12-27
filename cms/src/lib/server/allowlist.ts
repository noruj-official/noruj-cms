/**
 * Who may use this instance. Exact, case-insensitive email match against a comma separated list.
 * Fail closed: an empty/missing list allows nobody. (No wildcards on purpose: `*@gmail.com` would be everyone.)
 */
export function isAllowedEmail(list: string | undefined, email: string | null | undefined): boolean {
	if (!email) return false;
	const allowed = (list ?? '')
		.split(',')
		.map((s) => s.trim().toLowerCase())
		.filter(Boolean);
	return allowed.includes(email.trim().toLowerCase());
}

/**
 * Who may authorize and invoke the owner-only MCP server.
 * Always requires `email` to pass `ALLOWED_EMAILS`.
 * When `ADMIN_EMAIL` is configured, additionally requires an exact, case-insensitive match with `ADMIN_EMAIL`.
 */
export function isMcpOwnerEmail(
	adminEmail: string | undefined,
	allowedEmails: string | undefined,
	email: string | null | undefined
): boolean {
	if (!email) return false;
	if (!isAllowedEmail(allowedEmails, email)) return false;
	const normalizedAdmin = (adminEmail ?? '').trim().toLowerCase();
	if (!normalizedAdmin) return true;
	return email.trim().toLowerCase() === normalizedAdmin;
}
