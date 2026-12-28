import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { env } from 'cloudflare:workers';
import { runAiChat } from './ai.js';

vi.mock('cloudflare:workers', () => ({
	env: { ALLOWED_EMAILS: 'owner@example.test', OPENROUTER_API_KEY: undefined }
}));

const mockGetSecret = vi.fn<() => Promise<string | undefined>>();
vi.mock('./integrations/registry.js', () => ({
	getIntegrationSecret: (...args: unknown[]) => mockGetSecret(...(args as []))
}));

let savedApiKey = '';

beforeEach(() => {
	savedApiKey = '';
	mockGetSecret.mockReset().mockResolvedValue(undefined);
	Object.assign(env, {
		OPENROUTER_API_KEY: undefined,
		DB: {
			prepare(sql: string) {
				return {
					bind() {
						return {
							async first() {
								if (sql.includes('INSERT INTO ai_rate_limits')) return { count: 1 };
								if (sql.includes('FROM ai_settings')) {
									return {
										provider: 'openrouter',
										model: 'openai/gpt-4o-mini',
										base_url: '',
										api_key: savedApiKey,
										system_prompt: '',
										temperature: 0.3,
										rag_enabled: 0,
										rag_top_k: 4
									};
								}
								return null;
							},
							async run() {
								return {};
							}
						};
					}
				};
			}
		}
	});
});

afterEach(() => vi.unstubAllGlobals());

function captureAuthHeader() {
	const seen: string[] = [];
	vi.stubGlobal(
		'fetch',
		vi.fn(async (_url, init) => {
			const headers = new Headers(init?.headers);
			seen.push(headers.get('authorization') ?? '');
			return new Response(JSON.stringify({ choices: [{ message: { content: 'ok' } }] }), {
				status: 200,
				headers: { 'content-type': 'application/json' }
			});
		})
	);
	return seen;
}

describe('OpenRouter key precedence and rotation', () => {
	it('prefers saved AI settings key over vault and env', async () => {
		savedApiKey = 'sk-settings';
		mockGetSecret.mockResolvedValue('sk-vault');
		Object.assign(env, { OPENROUTER_API_KEY: 'sk-env' });
		const seen = captureAuthHeader();

		await runAiChat('owner', { prompt: 'hi' });
		expect(seen).toEqual(['Bearer sk-settings']);
	});

	it('falls back to integration vault key over env', async () => {
		mockGetSecret.mockResolvedValue('sk-vault');
		Object.assign(env, { OPENROUTER_API_KEY: 'sk-env' });
		const seen = captureAuthHeader();

		await runAiChat('owner', { prompt: 'hi' });
		expect(seen).toEqual(['Bearer sk-vault']);
	});

	it('falls back to env OPENROUTER_API_KEY when settings and vault are empty', async () => {
		Object.assign(env, { OPENROUTER_API_KEY: 'sk-env' });
		const seen = captureAuthHeader();

		await runAiChat('owner', { prompt: 'hi' });
		expect(seen).toEqual(['Bearer sk-env']);
	});

	it('picks up rotated vault keys on the next call without stale caching', async () => {
		mockGetSecret.mockResolvedValueOnce('sk-vault-v1').mockResolvedValueOnce('sk-vault-v2');
		const seen = captureAuthHeader();

		await runAiChat('owner', { prompt: 'first' });
		await runAiChat('owner', { prompt: 'second' });
		expect(seen).toEqual(['Bearer sk-vault-v1', 'Bearer sk-vault-v2']);
	});

	it('throws 503 when no key is configured in any source', async () => {
		await expect(runAiChat('owner', { prompt: 'hi' })).rejects.toMatchObject({ status: 503 });
	});
});
