import type { Handle } from '@sveltejs/kit';
import { lucia } from '$lib/server/services/auth-service.js';

export const handle: Handle = async ({ event, resolve }) => {
	const sessionId = event.cookies.get(lucia.sessionCookieName);

	if (!sessionId) {
		event.locals.user = null;
		return resolve(event);
	}

	try {
		const { session, user } = await lucia.validateSession(sessionId);

		if (session && session.fresh) {
			const cookie = lucia.createSessionCookie(session.id);
			event.cookies.set(cookie.name, cookie.value, { path: '/', ...cookie.attributes });
		} else if (!session) {
			const cookie = lucia.createBlankSessionCookie();
			event.cookies.set(cookie.name, cookie.value, { path: '/', ...cookie.attributes });
		}

		event.locals.user = user ?? null;
	} catch (error) {
		// A transient DB outage must not take the whole app down.
		console.error('[auth] session validation failed:', error);
		event.locals.user = null;
	}

	return resolve(event);
};
