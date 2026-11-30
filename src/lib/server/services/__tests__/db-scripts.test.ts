import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { Lucia } from 'lucia';
import { DrizzlePostgreSQLAdapter } from '@lucia-auth/adapter-drizzle';
import * as schema from '../../database/schema.js';
import {
	INIT_STATEMENTS,
	DEFAULT_DATABASE_URL,
	getDatabaseUrl,
	initDatabase,
	initDatabaseWithRetry,
	loadEnvFile
} from '../../../../../scripts/db-init.js';
import {
	DEFAULT_SEED_USER,
	getSeedUser,
	seedDatabase
} from '../../../../../scripts/db-seed.js';

const TABLES = [
	'users',
	'sessions',
	'lyrics',
	'learning_progress',
	'user_preferences',
	'analyzed_lyrics',
	'word_grammar_analysis',
	'recordings'
];

describe('db-init', () => {
	it('creates every schema table idempotently', () => {
		for (const table of TABLES) {
			const match = INIT_STATEMENTS.find((statement) =>
				statement.includes(`CREATE TABLE IF NOT EXISTS "${table}"`)
			);
			expect(match, `missing CREATE TABLE for ${table}`).toBeDefined();
		}
	});

	it('adds password_hash and other late columns idempotently', () => {
		expect(INIT_STATEMENTS).toContain(
			'ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "password_hash" text'
		);
		expect(
			INIT_STATEMENTS.some((s) => s.includes('ADD COLUMN IF NOT EXISTS "default_voices"'))
		).toBe(true);
		expect(
			INIT_STATEMENTS.some((s) => s.includes('ADD COLUMN IF NOT EXISTS "is_public"'))
		).toBe(true);
	});

	it('guards foreign keys against duplicates', () => {
		const fkStatements = INIT_STATEMENTS.filter((s) => s.includes('ADD CONSTRAINT'));
		expect(fkStatements.length).toBeGreaterThan(0);
		for (const statement of fkStatements) {
			expect(statement).toContain('duplicate_object');
		}
	});

	it('executes every statement through the provided client', async () => {
		const unsafe = vi.fn().mockResolvedValue([]);
		await initDatabase({ unsafe } as unknown as postgres.Sql);

		expect(unsafe).toHaveBeenCalledTimes(INIT_STATEMENTS.length);
	});

	it('retries a failing connection until it succeeds', async () => {
		const unsafe = vi
			.fn()
			.mockRejectedValueOnce(new Error('ECONNREFUSED'))
			.mockRejectedValueOnce(new Error('ECONNREFUSED'))
			.mockResolvedValue([]);
		const end = vi.fn().mockResolvedValue(undefined);
		const createClient = vi.fn(() => ({ unsafe, end }));

		await initDatabaseWithRetry(createClient as never, { attempts: 5, delayMs: 0 });

		expect(createClient).toHaveBeenCalledTimes(3);
		expect(end).toHaveBeenCalledTimes(3);
	});

	it('gives up after the configured number of attempts', async () => {
		const unsafe = vi.fn().mockRejectedValue(new Error('ECONNREFUSED'));
		const end = vi.fn().mockResolvedValue(undefined);
		const createClient = vi.fn(() => ({ unsafe, end }));

		await expect(
			initDatabaseWithRetry(createClient as never, { attempts: 3, delayMs: 0 })
		).rejects.toThrow('ECONNREFUSED');
		expect(createClient).toHaveBeenCalledTimes(3);
	});

	it('defaults the database URL to singuage', () => {
		const previous = process.env.DATABASE_URL;
		delete process.env.DATABASE_URL;
		expect(getDatabaseUrl()).toBe(DEFAULT_DATABASE_URL);
		expect(DEFAULT_DATABASE_URL).toContain('/singuage');
		if (previous === undefined) delete process.env.DATABASE_URL;
		else process.env.DATABASE_URL = previous;
	});
});

describe('db-seed', () => {
	it('has the documented demo credentials', () => {
		expect(DEFAULT_SEED_USER).toEqual({
			email: 'demo@singuage.app',
			password: 'SinguageDemo123!',
			username: 'demo'
		});
	});

	it('lets SEED_USER_* override the defaults', () => {
		expect(
			getSeedUser({
				SEED_USER_EMAIL: 'x@y.z',
				SEED_USER_PASSWORD: 'secret',
				SEED_USER_USERNAME: 'zed'
			} as NodeJS.ProcessEnv)
		).toEqual({ email: 'x@y.z', password: 'secret', username: 'zed' });
	});

	it('normalizes a mixed-case seed email the same way login does', () => {
		expect(
			getSeedUser({
				SEED_USER_EMAIL: '  Demo@Singuage.App ',
				SEED_USER_USERNAME: ' demo '
			} as NodeJS.ProcessEnv)
		).toEqual({
			email: 'demo@singuage.app',
			password: DEFAULT_SEED_USER.password,
			username: 'demo'
		});
	});

	it('inserts a hashed password and never overwrites an existing user', async () => {
		const sql = vi
			.fn()
			.mockResolvedValueOnce([{ id: 'user-1' }])
			.mockResolvedValueOnce([]);

		const result = await seedDatabase(sql as unknown as postgres.Sql, {
			email: 'demo@singuage.app',
			password: 'SinguageDemo123!',
			username: 'demo'
		});

		expect(result).toEqual({ created: true, id: 'user-1' });

		const firstCall = sql.mock.calls[0];
		const storedHash = String(firstCall[3]);
		expect(storedHash).toMatch(/^scrypt\$[0-9a-f]+\$[0-9a-f]+$/);
		expect(storedHash).not.toContain('SinguageDemo123!');
		expect(String(firstCall[0].join('?'))).toContain('ON CONFLICT DO NOTHING');
	});

	it('reports created:false and skips preferences when the user exists', async () => {
		const sql = vi.fn().mockResolvedValueOnce([]);

		const result = await seedDatabase(sql as unknown as postgres.Sql, {
			email: 'demo@singuage.app',
			password: 'SinguageDemo123!',
			username: 'demo'
		});

		expect(result).toEqual({ created: false });
		expect(sql).toHaveBeenCalledTimes(1);
	});
});

describe('loadEnvFile', () => {
	let dir: string;

	beforeEach(() => {
		dir = mkdtempSync(join(tmpdir(), 'singuage-env-'));
		delete process.env.SINGUAGE_TEST_KEY;
		delete process.env.SINGUAGE_EXISTING_KEY;
	});

	afterEach(() => {
		rmSync(dir, { recursive: true, force: true });
		delete process.env.SINGUAGE_TEST_KEY;
		delete process.env.SINGUAGE_EXISTING_KEY;
	});

	it('reads keys without overriding existing environment variables', () => {
		const path = join(dir, '.env');
		writeFileSync(
			path,
			'# comment\nSINGUAGE_TEST_KEY=from-file\nSINGUAGE_EXISTING_KEY=from-file\n'
		);
		process.env.SINGUAGE_EXISTING_KEY = 'from-env';

		loadEnvFile(path);

		expect(process.env.SINGUAGE_TEST_KEY).toBe('from-file');
		expect(process.env.SINGUAGE_EXISTING_KEY).toBe('from-env');
	});
});

// Runs only when a disposable PostgreSQL 16 database is provided.
describe.skipIf(!process.env.TEST_DATABASE_URL)('db scripts against PostgreSQL', () => {
	const connectionString = process.env.TEST_DATABASE_URL as string;

	afterEach(async () => {
		const sql = postgres(connectionString, { max: 1, onnotice: () => {} });
		await sql`DELETE FROM "users" WHERE "email" = ${'integration@singuage.test'}`;
		await sql.end();
	});

	it('is idempotent and preserves an existing password hash', async () => {
		const sql = postgres(connectionString, { max: 1, onnotice: () => {} });
		try {
			await initDatabase(sql);
			await initDatabase(sql);

			const seed = {
				email: 'integration@singuage.test',
				password: 'IntegrationPass123!',
				username: 'integration'
			};

			const first = await seedDatabase(sql, seed);
			expect(first.created).toBe(true);

			await sql`UPDATE "users" SET "password_hash" = 'scrypt$aa$bb' WHERE "email" = ${seed.email}`;
			const second = await seedDatabase(sql, seed);
			expect(second.created).toBe(false);

			const rows = await sql`SELECT "password_hash" FROM "users" WHERE "email" = ${seed.email}`;
			expect(rows[0].password_hash).toBe('scrypt$aa$bb');

			const tables = await sql`
				SELECT table_name FROM information_schema.tables
				WHERE table_schema = 'public'
			`;
			const names = tables.map((row) => row.table_name);
			for (const table of TABLES) expect(names).toContain(table);
		} finally {
			await sql.end();
		}
	});
});

// Regression guard for the postgres.js adapter: its sql.unsafe call rejected
// Date instances, so login/register 500'd on real PostgreSQL. The Drizzle
// adapter must handle create/validate/invalidate sessions end to end.
describe.skipIf(!process.env.TEST_DATABASE_URL)('Lucia Drizzle adapter against PostgreSQL', () => {
	const connectionString = process.env.TEST_DATABASE_URL as string;
	const email = 'auth-integration@singuage.test';

	afterEach(async () => {
		const sql = postgres(connectionString, { max: 1, onnotice: () => {} });
		await sql`DELETE FROM "users" WHERE "email" = ${email}`;
		await sql.end();
	});

	it('creates, validates and invalidates a session', async () => {
		const sql = postgres(connectionString, { max: 1, onnotice: () => {} });
		try {
			await initDatabase(sql);

			const inserted = await sql`
				INSERT INTO "users" ("email", "username")
				VALUES (${email}, ${'auth-integration'})
				ON CONFLICT ("email") DO UPDATE SET "email" = EXCLUDED."email"
				RETURNING "id"
			`;
			const userId = inserted[0].id as string;

			const db = drizzle(sql, { schema });
			const lucia = new Lucia(new DrizzlePostgreSQLAdapter(db, schema.sessions, schema.users), {
				sessionCookie: { name: 'test_session' }
			});

			const session = await lucia.createSession(userId, {});

			const validated = await lucia.validateSession(session.id);
			expect(validated.session?.id).toBe(session.id);
			expect(validated.user?.id).toBe(userId);

			await lucia.invalidateSession(session.id);

			const afterInvalidate = await lucia.validateSession(session.id);
			expect(afterInvalidate.session).toBeNull();
			expect(afterInvalidate.user).toBeNull();
		} finally {
			await sql.end();
		}
	});
});
