import { env } from 'cloudflare:workers';

// Select one publisher deterministically. A more recent edit by a different
// workspace user must never change the public content or the API key in use.
export function publicSiteOwnerEmail(
	bindings: { ADMIN_EMAIL?: string; ALLOWED_EMAILS?: string } = env
): string {
	const allowed = (bindings.ALLOWED_EMAILS ?? '').toLowerCase().split(',').map((email) => email.trim()).filter(Boolean);
	const admin = bindings.ADMIN_EMAIL?.trim().toLowerCase();
	if (admin) return allowed.includes(admin) ? admin : '';
	return allowed[0] ?? '';
}
