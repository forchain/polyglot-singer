import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { lucia } from '$lib/server/services/auth-service.js';

export const POST: RequestHandler = async ({ cookies }) => {
	const sessionId = cookies.get(lucia.sessionCookieName);

	if (sessionId) {
		try {
			await lucia.invalidateSession(sessionId);
		} catch (error) {
			console.error('[auth] logout failed:', error);
		}
	}

	const cookie = lucia.createBlankSessionCookie();
	cookies.set(cookie.name, cookie.value, { path: '/', ...cookie.attributes });

	return json({ success: true });
};
