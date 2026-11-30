import { describe, it, expect, beforeEach, vi } from 'vitest';

const { dbMock, dbState, luciaMock, luciaState } = vi.hoisted(() => {
	const dbState = {
		insertResult: [] as unknown[],
		insertError: null as unknown,
		selectResult: [] as unknown[]
	};

	const dbMock = {
		insert: vi.fn(() => ({
			values: vi.fn(() => ({
				returning: vi.fn(() =>
					dbState.insertError
						? Promise.reject(dbState.insertError)
						: Promise.resolve(dbState.insertResult)
				)
			}))
		})),
		select: vi.fn(() => ({
			from: vi.fn(() => ({
				where: vi.fn(() => ({
					limit: vi.fn(() => Promise.resolve(dbState.selectResult))
				}))
			}))
		}))
	};

	const luciaState = { invalidated: [] as string[] };
	const sessionCookie = (value: string) => ({
		name: 'singuage_session',
		value,
		attributes: { httpOnly: true, sameSite: 'lax' as const, secure: false, path: '/' }
	});
	const luciaMock = {
		sessionCookieName: 'singuage_session',
		createSession: vi.fn(async () => ({ id: 'session-1' })),
		createSessionCookie: vi.fn((id: string) => sessionCookie(id)),
		createBlankSessionCookie: vi.fn(() => sessionCookie('')),
		invalidateSession: vi.fn(async (id: string) => {
			luciaState.invalidated.push(id);
		})
	};

	return { dbMock, dbState, luciaMock, luciaState };
});

vi.mock('$lib/server/database/connection', async () => {
	const schema = await import('$lib/server/database/schema');
	return { db: dbMock, schema, pg: {}, databaseType: 'postgres' };
});
vi.mock('$lib/server/services/auth-service.js', () => ({ lucia: luciaMock }));

import { POST as register } from '../register/+server.js';
import { POST as login } from '../login/+server.js';
import { POST as logout } from '../logout/+server.js';
import { GET as me } from '../me/+server.js';
import { hashPassword } from '$lib/server/auth/password.js';

function jsonRequest(body: unknown) {
	return new Request('http://localhost/api/auth', {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify(body)
	});
}

function makeCookies(initial: Record<string, string> = {}) {
	const store = new Map<string, string>(Object.entries(initial));
	const setCalls: Array<{ name: string; value: string; opts: Record<string, unknown> }> = [];
	return {
		get: (name: string) => store.get(name),
		set: (name: string, value: string, opts: Record<string, unknown>) => {
			store.set(name, value);
			setCalls.push({ name, value, opts });
		},
		setCalls
	};
}

const publicUser = {
	id: '11111111-1111-1111-1111-111111111111',
	email: 'alice@example.com',
	username: 'alice'
};

describe('auth API routes', () => {
	beforeEach(() => {
		dbState.insertResult = [];
		dbState.insertError = null;
		dbState.selectResult = [];
		luciaState.invalidated = [];
		vi.clearAllMocks();
	});

	describe('POST /api/auth/register', () => {
		it('creates a user, starts a session, and returns 201', async () => {
			dbState.insertResult = [publicUser];
			const cookies = makeCookies();

			const response = await register({
				request: jsonRequest({
					email: 'Alice@Example.com',
					username: 'alice',
					password: 'password123'
				}),
				cookies
			} as never);

			expect(response.status).toBe(201);
			const body = await response.json();
			expect(body).toEqual({ user: publicUser });
			expect(JSON.stringify(body)).not.toMatch(/password|scrypt/i);
			expect(luciaMock.createSession).toHaveBeenCalledWith(publicUser.id, {});
			expect(cookies.setCalls).toHaveLength(1);
			expect(cookies.setCalls[0]).toMatchObject({ name: 'singuage_session', value: 'session-1' });
			expect(cookies.setCalls[0].opts).toMatchObject({
				path: '/',
				httpOnly: true,
				sameSite: 'lax'
			});
		});

		it('returns a generic 409 on a unique violation', async () => {
			dbState.insertError = Object.assign(new Error('duplicate'), { code: '23505' });
			const cookies = makeCookies();

			const response = await register({
				request: jsonRequest({
					email: 'alice@example.com',
					username: 'alice',
					password: 'password123'
				}),
				cookies
			} as never);

			expect(response.status).toBe(409);
			expect(await response.json()).toEqual({
				error: 'Email or username already registered'
			});
			expect(cookies.setCalls).toHaveLength(0);
		});

		it('rejects invalid input with 400', async () => {
			const response = await register({
				request: jsonRequest({ email: 'nope', username: 'al', password: 'short' }),
				cookies: makeCookies()
			} as never);

			expect(response.status).toBe(400);
		});
	});

	describe('POST /api/auth/login', () => {
		it('logs in with the correct password', async () => {
			dbState.selectResult = [
				{ ...publicUser, passwordHash: hashPassword('password123') }
			];
			const cookies = makeCookies();

			const response = await login({
				request: jsonRequest({ email: 'alice@example.com', password: 'password123' }),
				cookies
			} as never);

			expect(response.status).toBe(200);
			const body = await response.json();
			expect(body).toEqual({ user: publicUser });
			expect(JSON.stringify(body)).not.toMatch(/passwordHash|scrypt/i);
			expect(cookies.setCalls).toHaveLength(1);
		});

		it('returns the same generic 401 for a wrong password and an unknown email', async () => {
			dbState.selectResult = [
				{ ...publicUser, passwordHash: hashPassword('password123') }
			];
			const wrongPassword = await login({
				request: jsonRequest({ email: 'alice@example.com', password: 'wrong-password' }),
				cookies: makeCookies()
			} as never);

			dbState.selectResult = [];
			const unknownEmail = await login({
				request: jsonRequest({ email: 'ghost@example.com', password: 'password123' }),
				cookies: makeCookies()
			} as never);

			expect(wrongPassword.status).toBe(401);
			expect(unknownEmail.status).toBe(401);
			expect(await wrongPassword.json()).toEqual(await unknownEmail.json());
		});

		it('rejects users with no password hash without throwing', async () => {
			dbState.selectResult = [{ ...publicUser, passwordHash: null }];

			const response = await login({
				request: jsonRequest({ email: 'alice@example.com', password: 'password123' }),
				cookies: makeCookies()
			} as never);

			expect(response.status).toBe(401);
		});
	});

	describe('POST /api/auth/logout', () => {
		it('invalidates the session and sets a blank cookie', async () => {
			const cookies = makeCookies({ singuage_session: 'session-1' });

			const response = await logout({ cookies } as never);

			expect(response.status).toBe(200);
			expect(await response.json()).toEqual({ success: true });
			expect(luciaState.invalidated).toEqual(['session-1']);
			expect(cookies.setCalls).toHaveLength(1);
			expect(cookies.setCalls[0].value).toBe('');
			expect(cookies.setCalls[0].opts).toMatchObject({ httpOnly: true, sameSite: 'lax' });
		});

		it('is idempotent without a session cookie', async () => {
			const cookies = makeCookies();

			const response = await logout({ cookies } as never);

			expect(response.status).toBe(200);
			expect(luciaState.invalidated).toEqual([]);
			expect(cookies.setCalls).toHaveLength(1);
		});
	});

	describe('GET /api/auth/me', () => {
		it('returns 200 with the current user', async () => {
			const response = await me({ locals: { user: publicUser } } as never);
			expect(response.status).toBe(200);
			expect(await response.json()).toEqual({ user: publicUser });
		});

		it('returns 200 with null when unauthenticated', async () => {
			const response = await me({ locals: { user: null } } as never);
			expect(response.status).toBe(200);
			expect(await response.json()).toEqual({ user: null });
		});
	});
});
