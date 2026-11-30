import { describe, it, expect, beforeEach, vi } from 'vitest';

const { pgMock } = vi.hoisted(() => ({ pgMock: vi.fn() }));

vi.mock('$lib/server/database/connection', () => ({ pg: pgMock }));

import { GET } from './+server.js';

function call() {
	return GET({} as Parameters<typeof GET>[0]);
}

describe('GET /api/health', () => {
	beforeEach(() => {
		pgMock.mockReset();
	});

	it('returns 200 with connected status when SELECT 1 succeeds', async () => {
		pgMock.mockResolvedValue([{ '?column?': 1 }]);

		const response = await call();
		expect(response.status).toBe(200);

		const body = await response.json();
		expect(body).toEqual({
			status: 'ok',
			app: 'singuage',
			db: 'connected',
			timestamp: expect.any(String)
		});
	});

	it('returns 503 with disconnected status when the DB rejects', async () => {
		pgMock.mockRejectedValue(new Error('connection refused'));

		const response = await call();
		expect(response.status).toBe(503);

		const body = await response.json();
		expect(body).toMatchObject({
			status: 'error',
			app: 'singuage',
			db: 'disconnected',
			error: 'connection refused'
		});
		expect(typeof body.timestamp).toBe('string');
	});
});
