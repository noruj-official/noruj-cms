import { betterAuth } from 'better-auth';
import { env } from 'cloudflare:workers';
import { isAllowedEmail } from './allowlist';

/** Shown on the local login page and used by the test suite. Only ever offered when devAuthEnabled(). */
export const DEV_PASSWORD = 'correct-horse-battery-staple';

/** True only for local development/tests. Never set DEV_AUTH in production. */
export const devAuthEnabled = (): boolean => env.DEV_AUTH === '1' && env.BETTER_AUTH_URL.startsWith('http://localhost');

/**
 * Built per request: Workers bindings (D1, secrets) only exist inside a request context.
 * Google is the only production sign-in method. Email/password is enabled solely when DEV_AUTH=1 on localhost so
 * automated tests can sign in without a real Google account.
 */
export function createAuth() {
	const secure = env.BETTER_AUTH_URL.startsWith('https://');
	return betterAuth({
		appName: env.APP_NAME,
		baseURL: env.BETTER_AUTH_URL,
		secret: env.BETTER_AUTH_SECRET,
		database: env.DB,
		trustedOrigins: [env.BETTER_AUTH_URL],

		socialProviders: {
			google: {
				clientId: env.GOOGLE_CLIENT_ID,
				clientSecret: env.GOOGLE_CLIENT_SECRET,
				prompt: 'select_account'
			}
		},
		emailAndPassword: { enabled: devAuthEnabled(), minPasswordLength: 12 },

		session: {
			expiresIn: 60 * 60 * 24 * 30, // 30 days
			updateAge: 60 * 60 * 24 // roll the expiry forward at most once a day
		},
		advanced: {
			useSecureCookies: secure,
			defaultCookieAttributes: { httpOnly: true, sameSite: 'lax', secure }
		},

		databaseHooks: {
			user: {
				create: {
					// Block account creation for anyone who is not allow-listed (and, outside dev, require a verified email).
					before: async (user) => {
						const allowed = isAllowedEmail(env.ALLOWED_EMAILS, user.email);
						const verified = devAuthEnabled() || user.emailVerified === true;
						if (!allowed || !verified) return false;
					}
				}
			}
		}
	});
}
