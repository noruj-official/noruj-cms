import { z } from "zod";

const serverEnvSchema = z.object({
	PUBLIC_BASE_URL: z.string().url().default("https://www.noruj.com"),
	PUBLIC_TURNSTILE_SITE_KEY: z.string().optional(),
	TURNSTILE_SECRET_KEY: z.string().optional(),
	YOUTUBE_API_KEY: z.string().optional(),
	IMAGEKIT_PUBLIC_KEY: z.string().optional(),
	IMAGEKIT_PRIVATE_KEY: z.string().optional(),
	IMAGEKIT_URL_ENDPOINT: z.string().optional(),
	GOOGLE_CLIENT_ID: z.string().optional(),
	GOOGLE_CLIENT_SECRET: z.string().optional(),
	ADMIN_EMAIL: z.string().email().optional(),
	BETTER_AUTH_SECRET: z.string().optional(),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

export function parseEnv(raw: object | undefined): ServerEnv {
	const cleaned: Record<string, unknown> = {};
	if (raw) {
		for (const [key, value] of Object.entries(raw)) {
			if (typeof value === "string" && value.trim() !== "") {
				cleaned[key] = value.trim();
			}
		}
	}
	return serverEnvSchema.parse(cleaned);
}
