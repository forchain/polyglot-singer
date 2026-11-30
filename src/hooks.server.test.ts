import { describe, it, expect, beforeEach, vi } from 'vitest';

const { luciaMock } = vi.hoisted(() => ({
	luciaMock: {
		sessionCookieName: 'singuage_session',
		validateSession: vi.fn(),
		createSessionCookie: vi.fn((id: string) => ({
			name: 'singuage_session',
			value: id,
			attributes: { httpOnly: true, sameSite: 'lax', secure: false, path: '/' }
		})),
		createBlankSessionCookie: vi.fn(() => ({
			name: 'singuage_session',
			value: '',
			attributes: { httpOnly: true, sameSite: 'lax', secure: false, path: '/' }
		}))
	}
}));

vi.mock('$lib/server/services/auth-service.js', () => ({ lucia: luciaMock }));

import { handle } from './hooks.server.js';

function makeEvent(initialCookie?: string) {
	const setCalls: Array<{ name: string; value: string; opts: Record<string, unknown> }> = [];
	return {
		event: {
			cookies: {
				get: (name: string) => (name === 'singuage_session' ? initialCookie : undefined),
				set: (name: string, value: string, opts: Record<string, unknown>) => {
					setCalls.push({ name, value, opts });
				}
			},
			locals: {} as App.Locals
		},
		setCalls
	};
}

const user = {
	id: 'user-1',
	username: 'demo',
	email: 'demo@singuage.app',
	displayName: 'demo',
	createdAt: new Date(0)
};

describe('hooks.server handle', () => {
	beforeEach(() => {
		luciaMock.validateSession.mockReset();
	});

	it('sets locals.user to null when there is no session cookie', async () => {
		const { event, setCalls } = makeEvent();
		const response = await handle({ event, resolve: async () => new Response('ok') } as never);

		expect(event.locals.user).toBeNull();
		expect(setCalls).toHaveLength(0);
		expect(await response.text()).toBe('ok');
	});

	it('populates locals.user for a valid session', async () => {
		luciaMock.validateSession.mockResolvedValue({ session: { id: 's1', fresh: false }, user });

		const { event, setCalls } = makeEvent('s1');
		await handle({ event, resolve: async () => new Response('ok') } as never);

		expect(event.locals.user).toEqual(user);
		expect(event.locals.user?.id).toBe('user-1');
		expect(setCalls).toHaveLength(0);
	});

	it('refreshes the cookie when the session is fresh', async () => {
		luciaMock.validateSession.mockResolvedValue({ session: { id: 's1', fresh: true }, user });

		const { event, setCalls } = makeEvent('s1');
		await handle({ event, resolve: async () => new Response('ok') } as never);

		expect(setCalls).toHaveLength(1);
		expect(setCalls[0]).toMatchObject({ name: 'singuage_session', value: 's1' });
		expect(setCalls[0].opts).toMatchObject({ path: '/', httpOnly: true, sameSite: 'lax' });
	});

	it('sets a blank cookie for an expired/invalid session', async () => {
		luciaMock.validateSession.mockResolvedValue({ session: null, user: null });

		const { event, setCalls } = makeEvent('expired');
		await handle({ event, resolve: async () => new Response('ok') } as never);

		expect(event.locals.user).toBeNull();
		expect(setCalls).toHaveLength(1);
		expect(setCalls[0].value).toBe('');
	});

	it('keeps the app up when session validation throws', async () => {
		luciaMock.validateSession.mockRejectedValue(new Error('db down'));

		const { event } = makeEvent('s1');
		const response = await handle({ event, resolve: async () => new Response('ok') } as never);

		expect(event.locals.user).toBeNull();
		expect(await response.text()).toBe('ok');
	});
});
