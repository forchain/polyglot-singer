import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { pg } from '$lib/server/database/connection';

export const GET: RequestHandler = async () => {
	const timestamp = new Date().toISOString();

	try {
		await pg`select 1`;
		return json({ status: 'ok', app: 'singuage', db: 'connected', timestamp });
	} catch (error) {
		return json(
			{
				status: 'error',
				app: 'singuage',
				db: 'disconnected',
				timestamp,
				error: error instanceof Error ? error.message : 'Database unreachable'
			},
			{ status: 503 }
		);
	}
};
