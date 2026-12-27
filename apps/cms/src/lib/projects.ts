import { z } from 'zod';

export const projectKeySchema = z
	.string()
	.trim()
	.transform((v) => v.toUpperCase())
	.refine((v) => /^[A-Z][A-Z0-9]{1,7}$/.test(v), 'Project key must be 2–8 uppercase letters/numbers starting with a letter');

export const sprintStatusSchema = z.enum(['planned', 'active', 'completed']);

export const createSprintSchema = z.object({
	pageId: z.string().trim().min(1),
	name: z.string().trim().min(1, 'Sprint name is required').max(80),
	goal: z.string().trim().max(300).default(''),
	startsAt: z.number().int().nullable().default(null),
	endsAt: z.number().int().nullable().default(null)
});

export type SprintStatus = z.infer<typeof sprintStatusSchema>;

export interface SprintView {
	id: string;
	pageId: string;
	name: string;
	goal: string;
	status: SprintStatus;
	startsAt: number | null;
	endsAt: number | null;
	createdAt: number;
}

export function formatIssueKey(projectKey: string, num: number): string {
	return `${projectKey.toUpperCase()}-${Math.max(1, Math.floor(num))}`;
}

export function parseIssueKey(raw: string): { projectKey: string; number: number } | null {
	const m = /^([A-Z][A-Z0-9]{1,7})-(\d+)$/.exec(raw.trim().toUpperCase());
	if (!m) return null;
	const number = Number(m[2]);
	if (!Number.isSafeInteger(number) || number < 1) return null;
	return { projectKey: m[1], number };
}
