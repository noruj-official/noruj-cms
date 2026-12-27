import { dev } from "$app/env";
import * as privateEnv from "$app/env/private";
import { error, json } from "@sveltejs/kit";
import { z } from "zod";
import { contactInputSchema } from "#lib/shared/schemas";
import type { RequestHandler } from "./$types";

const proxySchema = contactInputSchema.extend({
	website: z.string().max(200).optional().default(""),
});

function getFlowBaseUrl(): string {
	const raw =
		(privateEnv as Record<string, string | undefined>).FLOW_API_URL ||
		(dev ? "http://localhost:5173" : "http://localhost:5173");
	return raw.replace(/\/+$/, "");
}

export const POST: RequestHandler = async ({ request }) => {
	const raw = await request.text();
	if (raw.length > 8_000) {
		error(413, "Message payload is too large.");
	}
	let body: unknown;
	try {
		body = JSON.parse(raw);
	} catch {
		error(400, "Invalid JSON body.");
	}

	const parsed = proxySchema.safeParse(body);
	if (!parsed.success) {
		error(400, parsed.error.issues[0]?.message || "Please check your message fields.");
	}

	let res: Response;
	try {
		res = await fetch(`${getFlowBaseUrl()}/api/public/contact`, {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify(parsed.data),
			signal: AbortSignal.timeout(5_000),
		});
	} catch {
		error(502, "Could not deliver message right now. Please try again later.");
	}

	if (!res.ok) {
		const errBody = (await res.json().catch(() => null)) as { message?: string } | null;
		error(res.status >= 400 && res.status < 500 ? res.status : 502, errBody?.message || "Could not send message.");
	}

	return json({ ok: true }, { status: 201 });
};
