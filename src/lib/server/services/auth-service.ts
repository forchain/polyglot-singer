import { Lucia } from 'lucia';
import { DrizzlePostgreSQLAdapter } from '@lucia-auth/adapter-drizzle';
import { db, schema } from '$lib/server/database/connection.js';
import { env as privateEnv } from '$env/dynamic/private';
import { env as publicEnv } from '$env/dynamic/public';
import { dev } from '$app/environment';

// Drizzle adapter sends Dates through drizzle's column mapping; the postgres.js
// adapter passed raw Date objects to sql.unsafe, which postgres@3 rejects.
const adapter = new DrizzlePostgreSQLAdapter(db, schema.sessions, schema.users);

// SvelteKit strips PUBLIC_* from the private dynamic env, so read the public one.
const appUrl = publicEnv.PUBLIC_APP_URL || privateEnv.ORIGIN;
const secure = appUrl ? appUrl.startsWith('https://') : !dev;

// Initialize Lucia
export const lucia = new Lucia(adapter, {
	sessionCookie: {
		name: 'singuage_session',
		attributes: {
			// Secure only when actually served over HTTPS (e.g. behind Coolify).
			secure
		}
	},
	getUserAttributes: (attributes) => {
		return {
			username: attributes.username,
			email: attributes.email,
			displayName: attributes.display_name,
			createdAt: attributes.created_at
		};
	}
});

// Type declarations for Lucia
declare module 'lucia' {
	interface Register {
		Lucia: typeof lucia;
		DatabaseUserAttributes: {
			username: string;
			email: string;
			display_name: string | null;
			created_at: Date;
		};
	}
}
