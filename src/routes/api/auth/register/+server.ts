import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { z } from 'zod';
import { db, schema } from '$lib/server/database/connection';
import { hashPassword } from '$lib/server/auth/password.js';
import { lucia } from '$lib/server/services/auth-service.js';

const registerSchema = z.object({
	email: z.string().trim().toLowerCase().email().max(254),
	username: z
		.string()
		.trim()
		.min(3, 'Username must be at least 3 characters')
		.max(32, 'Username must be at most 32 characters')
		.regex(/^[a-zA-Z0-9_.-]+$/, 'Username contains invalid characters'),
	password: z.string().min(8, 'Password must be at least 8 characters').max(128)
});

function isUniqueViolation(error: unknown): boolean {
	const code = (error as { code?: string } | null)?.code;
	const causeCode = (error as { cause?: { code?: string } } | null)?.cause?.code;
	return code === '23505' || causeCode === '23505';
}

export const POST: RequestHandler = async ({ request, cookies }) => {
	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return json({ error: 'Invalid request body' }, { status: 400 });
	}

	const parsed = registerSchema.safeParse(body);
	if (!parsed.success) {
		return json({ error: 'Invalid registration data' }, { status: 400 });
	}

	const { email, username, password } = parsed.data;

	try {
		const inserted = await db
			.insert(schema.users)
			.values({ email, username, passwordHash: hashPassword(password) })
			.returning({
				id: schema.users.id,
				email: schema.users.email,
				username: schema.users.username
			});

		const user = inserted[0];
		const session = await lucia.createSession(user.id, {});
		const cookie = lucia.createSessionCookie(session.id);
		cookies.set(cookie.name, cookie.value, { path: '/', ...cookie.attributes });

		return json({ user }, { status: 201 });
	} catch (error) {
		if (isUniqueViolation(error)) {
			// Generic message: do not reveal whether email or username clashed.
			return json({ error: 'Email or username already registered' }, { status: 409 });
		}
		console.error('[auth] register failed:', error);
		return json({ error: 'Registration failed' }, { status: 500 });
	}
};
