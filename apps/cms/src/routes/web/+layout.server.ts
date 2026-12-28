import { ensureWebProject } from '#lib/server/web-project.js';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async ({ locals }) => {
	if (!locals.user) {
		return { webProjectId: null as string | null };
	}
	try {
		const res = await ensureWebProject(locals.user.id);
		return { webProjectId: res.projectId ?? null };
	} catch (err) {
		console.error('[web/+layout] ensureWebProject failed:', err);
		return { webProjectId: null as string | null };
	}
};
