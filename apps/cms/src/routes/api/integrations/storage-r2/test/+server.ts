import { error, json } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { getIntegration, getIntegrationSecret } from '#lib/server/integrations/registry.js';
import { requireUser } from '#lib/server/http.js';
import type { RequestHandler } from './$types';

const ACCOUNT_ID_RE = /^[a-f0-9]{16,64}$/i;
const BUCKET_NAME_RE = /^[a-z0-9][a-z0-9-]{1,62}$/;

function cleanEnvValue(val: unknown): string {
	if (typeof val !== 'string') return '';
	const trimmed = val.trim();
	return trimmed.startsWith('REPLACE_') ? '' : trimmed;
}

export const POST: RequestHandler = async (event) => {
	const user = requireUser(event);
	const startedAt = Date.now();
	const integration = await getIntegration(user.id, 'storage-r2');
	const envBindings = env as unknown as {
		FILES?: R2Bucket;
		CLOUDFLARE_ACCOUNT_ID?: string;
		R2_BUCKET_NAME?: string;
		R2_API_TOKEN?: string;
		CLOUDFLARE_API_TOKEN?: string;
	};

	// 1. Resolve API credentials (UI config/vault first, then .env fallback)
	const cfgAccountId = typeof integration?.config.accountId === 'string' ? integration.config.accountId.trim() : '';
	const cfgBucketName = typeof integration?.config.bucketName === 'string' ? integration.config.bucketName.trim() : '';
	const accountId = cfgAccountId || cleanEnvValue(envBindings.CLOUDFLARE_ACCOUNT_ID);
	const bucketName = cfgBucketName || cleanEnvValue(envBindings.R2_BUCKET_NAME);
	const vaultToken = await getIntegrationSecret(user.id, 'storage-r2', 'R2_API_TOKEN');
	const apiToken =
		vaultToken ||
		cleanEnvValue(envBindings.R2_API_TOKEN) ||
		cleanEnvValue(envBindings.CLOUDFLARE_API_TOKEN);

	const source: 'ui' | 'env' = vaultToken || cfgAccountId || cfgBucketName ? 'ui' : 'env';

	// If explicit API credentials are configured, test them against the Cloudflare R2 API.
	if (accountId && bucketName && apiToken) {
		if (!ACCOUNT_ID_RE.test(accountId)) {
			error(400, 'Invalid Cloudflare Account ID format.');
		}
		if (!BUCKET_NAME_RE.test(bucketName)) {
			error(400, 'Invalid R2 bucket name format.');
		}

		try {
			const res = await fetch(
				`https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/r2/buckets/${encodeURIComponent(bucketName)}`,
				{
					method: 'GET',
					headers: { authorization: `Bearer ${apiToken}` },
					signal: AbortSignal.timeout(5000)
				}
			);
			const latencyMs = Date.now() - startedAt;
			if (!res.ok) {
				const errBody = (await res.json().catch(() => null)) as { errors?: Array<{ message?: string }> } | null;
				const detail = errBody?.errors?.[0]?.message || `HTTP ${res.status}`;
				return json({
					ok: false,
					mode: 'api',
					source,
					bucketName,
					latencyMs,
					message: `Cloudflare R2 API error: ${detail}`
				});
			}
			return json({
				ok: true,
				mode: 'api',
				source,
				bucketName,
				latencyMs,
				message: `Connected to R2 bucket "${bucketName}" via ${source === 'ui' ? 'UI vault credentials' : '.env credentials'} (${latencyMs}ms).`
			});
		} catch (err) {
			return json({
				ok: false,
				mode: 'api',
				source,
				bucketName,
				latencyMs: Date.now() - startedAt,
				message: err instanceof Error ? err.message : 'Failed to reach Cloudflare R2 API.'
			});
		}
	}

	// 2. Fallback: verify native Worker FILES R2 binding (local or deployed).
	if (envBindings.FILES) {
		try {
			await envBindings.FILES.list({ limit: 1 });
			const latencyMs = Date.now() - startedAt;
			return json({
				ok: true,
				mode: 'binding',
				source: 'env',
				latencyMs,
				message: `Connected via Worker FILES R2 binding (${latencyMs}ms). Configure Account ID, Bucket Name, and R2 API Token above to test via REST API.`
			});
		} catch (err) {
			return json({
				ok: false,
				mode: 'binding',
				source: 'env',
				latencyMs: Date.now() - startedAt,
				message: err instanceof Error ? err.message : 'Worker FILES binding check failed.'
			});
		}
	}

	return json({
		ok: false,
		mode: 'none',
		source: 'env',
		latencyMs: Date.now() - startedAt,
		message: 'No R2 API credentials or Worker FILES binding found. Add Account ID, Bucket Name, and R2 API Token (or set them in .env).'
	});
};
