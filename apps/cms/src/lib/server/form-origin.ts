// Mirrors SvelteKit's production preflight-free form check, including binary
// forms and hyperlink pings. The separate cookie-authenticated check in the
// request hook also rejects foreign origins for JSON and other payloads.
const FORM_TYPES = new Set([
	'',
	'application/x-www-form-urlencoded',
	'multipart/form-data',
	'application/x-sveltekit-formdata',
	'text/plain',
	'text/ping'
]);

export function isForbiddenForm(request: Request): boolean {
	if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method)) return false;
	const type = request.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase() ?? '';
	if (!FORM_TYPES.has(type)) return false;

	const url = new URL(request.url);
	if (request.headers.get('origin') === url.origin) return false;

	// OAuth clients exchange codes and revoke tokens server-to-server without
	// Origin. These two endpoints never use the browser session for authority.
	return !(
		request.method === 'POST' &&
		type === 'application/x-www-form-urlencoded' &&
		(url.pathname === '/api/mcp/oauth/token' || url.pathname === '/api/mcp/oauth/revoke')
	);
}
