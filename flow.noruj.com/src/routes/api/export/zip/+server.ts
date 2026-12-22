import { json } from '@sveltejs/kit';
import { requireUser } from '#lib/server/http.js';
import { everythingResponse, planEverything } from '#lib/server/zip-export.js';
import type { RequestHandler } from './$types';

// GET /api/export/zip          -> "Download everything": a STORE-only ZIP with one .md per document, one .csv per database
//                                 and, in files/, the images the documents use (trashed pages are left out)
// GET /api/export/zip?check=1  -> { files, pages, images, bytes }: what the download would hold, without sending it
// 413 { message } when it would hold more than 1,000 files or 50 MB (nothing is sent then); 401 when signed out.
export const GET: RequestHandler = async (event) => {
	const user = requireUser(event);
	const plan = await planEverything(user.id);
	if (event.url.searchParams.get('check') === '1') {
		return json({ files: plan.files, pages: plan.pages.length, images: plan.images.length, bytes: plan.bytes }, { headers: { 'Cache-Control': 'no-store' } });
	}
	return everythingResponse(user.id, plan);
};
