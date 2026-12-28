import { requireUser } from '#lib/server/http.js';
import { STRIPE_PAYMENTS_REFERENCE_MANIFEST } from '#lib/server/integrations/builtins.js';
import { listIntegrations } from '#lib/server/integrations/registry.js';
import { publicSiteOwnerEmail } from '#lib/server/public-owner.js';
import { getYouTubeSettings } from '#lib/server/site-settings.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const user = requireUser(event);
	event.setHeaders({ 'cache-control': 'private, no-store' });
	const [integrations, youtube] = await Promise.all([
		listIntegrations(user.id),
		getYouTubeSettings(user.id)
	]);
	return {
		integrations,
		referenceManifests: [STRIPE_PAYMENTS_REFERENCE_MANIFEST],
		youtube,
		canManage: user.email.toLowerCase() === publicSiteOwnerEmail()
	};
};
