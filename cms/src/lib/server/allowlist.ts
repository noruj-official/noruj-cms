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
