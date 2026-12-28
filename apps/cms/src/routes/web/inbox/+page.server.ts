import { error, redirect } from '@sveltejs/kit';
import { publicSiteOwnerEmail } from '#lib/server/public-owner.js';
import type { PageServerLoad } from './$types';

// Legacy /web/inbox now redirects to the unified Forms engine (/web/forms).
// Auth & owner checks remain enforced for security/isolation.
export const load: PageServerLoad = async ({ locals }) => {
	if (!locals.user) error(401, 'unauthorized');
	if (locals.user.email.toLowerCase() !== publicSiteOwnerEmail()) {
		error(403, 'Only the site owner can access the contact inbox');
	}
	redirect(302, '/web/forms');
};
