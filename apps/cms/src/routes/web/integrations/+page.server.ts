import { requireUser } from '#lib/server/http.js';
import { getYouTubeSettings } from '#lib/server/site-settings.js';
import { publicSiteOwnerEmail } from '#lib/server/public-owner.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const user = requireUser(event);
	event.setHeaders({ 'cache-control': 'private, no-store' });
	return {
		youtube: await getYouTubeSettings(user.id),
		canManage: user.email.toLowerCase() === publicSiteOwnerEmail()
	};
};
