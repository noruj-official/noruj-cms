// Version history: shared constants and types (server storage in src/lib/server/versions.ts, UI in
// src/lib/components/page/VersionHistory.svelte).

/** At most one automatic snapshot per page per this long. */
export const SNAPSHOT_INTERVAL_MS = 5 * 60 * 1000;
/** The newest this-many snapshots of a page are kept. */
export const MAX_VERSIONS_PER_PAGE = 30;

/** auto = taken by the server while saving, manual = "Save version", restore = the state replaced by a restore. */
export type VersionReason = 'auto' | 'manual' | 'restore';

export type VersionSummary = {
	id: string;
	page_id: string;
	title: string;
	created_at: number;
	/** Bytes of the stored document. */
	size: number;
	reason: VersionReason;
	/** First heading, else the first words. */
	preview: string;
};

export type Version = VersionSummary & { content: unknown };
