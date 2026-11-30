import { describe, it, expect, afterEach, vi } from 'vitest';

vi.mock('$lib/server/database/connection', () => ({
	db: {},
	schema: { users: {}, sessions: {} },
	pg: {},
	databaseType: 'postgres'
}));

// Mirrors SvelteKit: PUBLIC_* vars are stripped from the private dynamic env.
vi.mock('$env/dynamic/private', () => ({
	env: {
		get ORIGIN() {
			return process.env.ORIGIN;
		}
	}
}));

vi.mock('$env/dynamic/public', () => ({
	env: {
		get PUBLIC_APP_URL() {
			return process.env.PUBLIC_APP_URL;
		}
	}
}));

async function loadLucia() {
	vi.resetModules();
	const { lucia } = await import('../auth-service.js');
	return lucia;
}

describe('session cookie attributes', () => {
	const originalPublicAppUrl = process.env.PUBLIC_APP_URL;
	const originalOrigin = process.env.ORIGIN;

	afterEach(() => {
		if (originalPublicAppUrl === undefined) delete process.env.PUBLIC_APP_URL;
		else process.env.PUBLIC_APP_URL = originalPublicAppUrl;
		if (originalOrigin === undefined) delete process.env.ORIGIN;
		else process.env.ORIGIN = originalOrigin;
		vi.resetModules();
	});

	it('does not set Secure for an http app URL', async () => {
		process.env.PUBLIC_APP_URL = 'http://localhost:3000';
		const lucia = await loadLucia();
		expect(lucia.createSessionCookie('session-id').attributes.secure).toBe(false);
	});

	it('sets Secure for an https app URL', async () => {
		process.env.PUBLIC_APP_URL = 'https://singuage.example.com';
		const lucia = await loadLucia();
		expect(lucia.createSessionCookie('session-id').attributes.secure).toBe(true);
	});

	it('falls back to ORIGIN when PUBLIC_APP_URL is unset', async () => {
		delete process.env.PUBLIC_APP_URL;
		process.env.ORIGIN = 'http://127.0.0.1:13000';
		const lucia = await loadLucia();
		expect(lucia.createSessionCookie('session-id').attributes.secure).toBe(false);
	});
});
