import type { LayoutServerLoad } from './$types';
import { getAIConfig } from '$lib/server/services/ai-config.js';

export const load: LayoutServerLoad = async ({ locals }) => {
	return {
		user: locals.user || null,
		// Surface the configured private default so the client selector can seed itself.
		aiProvider: getAIConfig().provider
	};
};
