import type { PageSummary } from '#lib/schemas.js';

/** A page the user opened, newest first (GET /api/recents). */
export type RecentPage = PageSummary & { opened_at: number };
