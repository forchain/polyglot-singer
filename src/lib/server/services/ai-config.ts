// AI Service Configuration
// Supports multiple OpenAI-compatible providers. All secrets are read from
// $env/dynamic/private at call time so Docker/Coolify can inject them at runtime.
import type { AIProvider } from '$lib/types/ai-providers.js';
import { env } from '$env/dynamic/private';

export interface AIConfig {
	provider: AIProvider;
	apiKey: string;
	baseURL?: string;
	model: string;
	detectionModel?: string;
	timeout?: number;
	maxTokens?: number;
	temperature?: number;
}

const DEFAULT_TIMEOUT = 300000;
const DEFAULT_MAX_TOKENS = 4000;

export const defaultConfig: AIConfig = {
	provider: (env.AI_PROVIDER as AIProvider) || 'minimax',
	apiKey: '',
	baseURL: 'https://api.minimaxi.com/v1',
	model: 'MiniMax-M3.1-Flash',
	detectionModel: 'MiniMax-M3.1-Flash',
	timeout: DEFAULT_TIMEOUT,
	maxTokens: DEFAULT_MAX_TOKENS,
	temperature: 0.3
};

// Static provider defaults (base URLs / model ids). Keys and overrides are read
// from the environment in getAIConfig so runtime-injected values always win.
export const providerConfigs: Record<string, Partial<AIConfig>> = {
	minimax: {
		provider: 'minimax',
		baseURL: 'https://api.minimaxi.com/v1',
		model: 'MiniMax-M3.1-Flash',
		detectionModel: 'MiniMax-M3.1-Flash'
	},
	doubao: {
		provider: 'doubao',
		baseURL: 'https://ark.cn-beijing.volces.com/api/v3',
		model: 'doubao-seed-1-6-flash-250615',
		detectionModel: 'doubao-seed-1-6-flash-250615'
	},
	deepseek: {
		provider: 'deepseek',
		baseURL: 'https://api.deepseek.com/v1',
		model: 'deepseek-chat',
		detectionModel: 'deepseek-chat'
	},
	openai: {
		provider: 'openai',
		baseURL: 'https://api.openai.com/v1',
		model: 'gpt-4o-mini',
		detectionModel: 'gpt-4.1-nano'
	},
	anthropic: {
		provider: 'anthropic',
		baseURL: 'https://api.anthropic.com',
		model: 'claude-3-5-sonnet-20241022',
		detectionModel: 'claude-3-haiku-20240307'
	},
	google: {
		provider: 'google',
		baseURL: 'https://generativelanguage.googleapis.com',
		model: 'gemini-1.5-pro',
		detectionModel: 'gemini-1.5-flash'
	},
	local: {
		provider: 'local',
		baseURL: 'http://localhost:11434/v1', // Ollama
		model: 'llama3.2:3b',
		detectionModel: 'llama3.2:3b'
	},
	custom: {
		provider: 'custom'
	}
};

interface ProviderEnvNames {
	apiKey?: string;
	baseURL?: string;
	model?: string;
	detectionModel?: string;
}

const providerEnvNames: Record<string, ProviderEnvNames> = {
	minimax: {
		apiKey: 'MINIMAX_API_KEY',
		baseURL: 'MINIMAX_BASE_URL',
		model: 'MINIMAX_MODEL',
		detectionModel: 'MINIMAX_MODEL_DETECTION'
	},
	doubao: {
		apiKey: 'DOUBAO_API_KEY',
		model: 'DOUBAO_MODEL',
		detectionModel: 'DOUBAO_MODEL_DETECTION'
	},
	deepseek: {
		apiKey: 'DEEPSEEK_API_KEY',
		model: 'DEEPSEEK_MODEL',
		detectionModel: 'DEEPSEEK_MODEL_DETECTION'
	},
	openai: {
		apiKey: 'OPENAI_API_KEY',
		model: 'OPENAI_MODEL',
		detectionModel: 'OPENAI_MODEL_DETECTION'
	},
	anthropic: {
		apiKey: 'ANTHROPIC_API_KEY',
		model: 'ANTHROPIC_MODEL',
		detectionModel: 'ANTHROPIC_MODEL_DETECTION'
	},
	google: {
		apiKey: 'GOOGLE_API_KEY',
		model: 'GOOGLE_MODEL',
		detectionModel: 'GOOGLE_MODEL_DETECTION'
	},
	local: {
		baseURL: 'LOCAL_BASE_URL',
		model: 'LOCAL_MODEL',
		detectionModel: 'LOCAL_MODEL_DETECTION'
	},
	custom: {
		apiKey: 'CUSTOM_AI_API_KEY',
		baseURL: 'CUSTOM_AI_BASE_URL',
		model: 'CUSTOM_AI_MODEL',
		detectionModel: 'CUSTOM_AI_MODEL_DETECTION'
	}
};

/** Clamp a temperature into MiniMax's valid range (0.0, 1.0]. */
export function clampTemperature(value: unknown, fallback = 0.3): number {
	return Math.min(1, Math.max(0.01, Number(value) || fallback));
}

// Get configuration for a specific provider
export function getAIConfig(provider?: string): AIConfig {
	const providerName = (provider || env.AI_PROVIDER || 'minimax') as AIProvider;
	const baseConfig = providerConfigs[providerName] || providerConfigs.minimax;
	const names = providerEnvNames[providerName] || providerEnvNames.minimax;

	const model = (names.model ? env[names.model] : undefined) || baseConfig.model || defaultConfig.model;
	const detectionModel =
		(names.detectionModel ? env[names.detectionModel] : undefined) ||
		baseConfig.detectionModel ||
		model;

	return {
		provider: providerName,
		apiKey: (names.apiKey ? env[names.apiKey] : undefined) || '',
		baseURL:
			(names.baseURL ? env[names.baseURL] : undefined) ||
			baseConfig.baseURL ||
			defaultConfig.baseURL,
		model,
		detectionModel,
		timeout: DEFAULT_TIMEOUT,
		maxTokens: DEFAULT_MAX_TOKENS,
		temperature: clampTemperature(env.AI_TEMPERATURE, 0.3)
	};
}

// Validate configuration
export function validateAIConfig(config: AIConfig): boolean {
	if (!config.apiKey && config.provider !== 'local') {
		console.error('AI API key is required');
		return false;
	}
	if (!config.baseURL) {
		console.error('AI base URL is required');
		return false;
	}
	if (!config.model) {
		console.error('AI model is required');
		return false;
	}
	return true;
}

// Get supported providers
export function getSupportedProviders(): AIProvider[] {
	return Object.keys(providerConfigs) as AIProvider[];
}
