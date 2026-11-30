#!/usr/bin/env node
// Idempotent seed of the default demo account. Re-running never overwrites an
// existing user's password.
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import postgres from 'postgres';
import { hashPassword } from '../src/lib/server/auth/password.js';
import { getDatabaseUrl, loadEnvFile } from './db-init.js';

export const DEFAULT_SEED_USER = {
	email: 'demo@singuage.app',
	password: 'SinguageDemo123!',
	username: 'demo'
};

/** Resolve seed credentials from the environment (defaults when unset). */
export function getSeedUser(env = process.env) {
	return {
		// Must match the login route's normalization or the account can't sign in.
		email: (env.SEED_USER_EMAIL || DEFAULT_SEED_USER.email).trim().toLowerCase(),
		password: env.SEED_USER_PASSWORD || DEFAULT_SEED_USER.password,
		username: (env.SEED_USER_USERNAME || DEFAULT_SEED_USER.username).trim()
	};
}

/**
 * Insert the demo user only if the email is not already present.
 * @param {any} sql postgres.js client
 * @param {{ email: string, password: string, username: string }} [seedUser]
 * @returns {Promise<{ created: boolean, id?: string }>}
 */
export async function seedDatabase(sql, seedUser = getSeedUser()) {
	const inserted = await sql`
		INSERT INTO "users" ("email", "username", "password_hash", "display_name")
		VALUES (${seedUser.email}, ${seedUser.username}, ${hashPassword(seedUser.password)}, ${seedUser.username})
		ON CONFLICT DO NOTHING
		RETURNING "id"
	`;

	if (inserted.length === 0) {
		return { created: false };
	}

	const id = inserted[0].id;
	await sql`
		INSERT INTO "user_preferences" ("user_id")
		VALUES (${id})
		ON CONFLICT ("user_id") DO NOTHING
	`;

	return { created: true, id };
}

async function main() {
	loadEnvFile();

	const seedUser = getSeedUser();
	const sql = postgres(getDatabaseUrl(), { max: 1, onnotice: () => {} });

	try {
		const result = await seedDatabase(sql, seedUser);
		if (result.created) {
			console.log('✅ Seeded demo account');
			console.log(`   email:    ${seedUser.email}`);
			console.log(`   password: ${seedUser.password}`);
			console.log(`   username: ${seedUser.username}`);
		} else {
			console.log(`ℹ️  Demo account already exists (${seedUser.email}); password left untouched`);
		}
	} finally {
		await sql.end();
	}
}

const invokedDirectly =
	process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (invokedDirectly) {
	main().catch((error) => {
		console.error('❌ Database seed failed:', error.message);
		process.exit(1);
	});
}
