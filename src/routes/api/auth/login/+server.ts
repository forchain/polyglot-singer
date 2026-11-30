import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { z } from 'zod';
import { eq } from 'drizzle-orm';
import { db, schema } from '$lib/server/database/connection';
import { verifyPassword } from '$lib/server/auth/password.js';
import { lucia } from '$lib/server/services/auth-service.js';

const loginSchema = z.object({
	email: z.string().trim().toLowerCase().email().max(254),
	password: z.string().min(1).max(128)
});

export const POST: RequestHandler = async ({ request, cookies }) => {
	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return json({ error: 'Invalid request body' }, { status: 400 });
	}

	const parsed = loginSchema.safeParse(body);
	if (!parsed.success) {
		return json({ error: 'Invalid email or password' }, { status: 401 });
	}

	const { email, password } = parsed.data;

	try {
		const rows = await db.select().from(schema.users).where(eq(schema.users.email, email)).limit(1);
		const user = rows[0];

		// Same generic response for unknown user and wrong password.
		if (!user || !verifyPassword(password, user.passwordHash)) {
			return json({ error: 'Invalid email or password' }, { status: 401 });
		}

		const session = await lucia.createSession(user.id, {});
		const cookie = lucia.createSessionCookie(session.id);
		cookies.set(cookie.name, cookie.value, { path: '/', ...cookie.attributes });

		return json({ user: { id: user.id, email: user.email, username: user.username } });
	} catch (error) {
		console.error('[auth] login failed:', error);
		return json({ error: 'Login failed' }, { status: 500 });
	}
};
