import { createAuthClient } from 'better-auth/svelte';

// Same-origin: talks to /api/auth/* on whatever host serves the app.
export const authClient = createAuthClient();
