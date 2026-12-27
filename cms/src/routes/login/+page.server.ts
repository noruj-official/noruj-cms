import { env } from 'cloudflare:workers';
import { DEV_PASSWORD, devAuthEnabled } from '#lib/server/auth.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ url }) => {
	// Email/password exists only for local development and tests; `dev` is null in production, so neither the form
	// nor the throwaway password is ever sent to a real visitor.
	const dev = devAuthEnabled()
		? {
				password: DEV_PASSWORD,
				emails: env.ALLOWED_EMAILS.split(',')
					.map((e) => e.trim())
					.filter(Boolean)
			}
		: null;
	return { dev, error: url.searchParams.get('error') };
};
