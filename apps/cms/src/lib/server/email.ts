import { getIntegration, getIntegrationSecret, safeIntegrationFetch } from './integrations/registry.js';

export type SendAlertEmailResult =
	| { ok: true; id: string | null }
	| { ok: false; reason: string };

/**
 * Sends a notification email through the user's configured Resend integration.
 * Uses the AES-GCM encrypted secret vault (`RESEND_API_KEY`) and outbound host allowlist.
 */
export async function sendResendAlertEmail(
	userId: string,
	input: { subject: string; text: string; html?: string }
): Promise<SendAlertEmailResult> {
	const integration = await getIntegration(userId, 'resend');
	if (!integration || !integration.enabled) {
		return { ok: false, reason: 'Resend integration is not enabled.' };
	}

	const apiKey = await getIntegrationSecret(userId, 'resend', 'RESEND_API_KEY');
	if (!apiKey) {
		return { ok: false, reason: 'RESEND_API_KEY is not configured.' };
	}

	const fromEmail = typeof integration.config.fromEmail === 'string' ? integration.config.fromEmail.trim() : '';
	const recipientEmail =
		typeof integration.config.recipientEmail === 'string' ? integration.config.recipientEmail.trim() : '';
	if (!fromEmail || !recipientEmail) {
		return { ok: false, reason: 'Configure both From email and Recipient email in Integrations → Resend.' };
	}

	try {
		const res = await safeIntegrationFetch(userId, 'resend', 'https://api.resend.com/emails', {
			method: 'POST',
			headers: {
				authorization: `Bearer ${apiKey}`,
				'content-type': 'application/json'
			},
			body: JSON.stringify({
				from: fromEmail,
				to: [recipientEmail],
				subject: input.subject.slice(0, 200),
				text: input.text,
				...(input.html ? { html: input.html } : {})
			})
		});

		if (!res.ok) {
			const detail = await res.text().catch(() => '');
			return { ok: false, reason: `Resend HTTP ${res.status}${detail ? `: ${detail.slice(0, 200)}` : ''}` };
		}

		const body = (await res.json().catch(() => null)) as { id?: string } | null;
		return { ok: true, id: body?.id ?? null };
	} catch (err) {
		return { ok: false, reason: err instanceof Error ? err.message : 'Failed to send email via Resend.' };
	}
}
