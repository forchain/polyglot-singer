import { describe, it, expect, beforeEach, vi } from 'vitest';

const { mockEnv } = vi.hoisted(() => ({
	mockEnv: {} as Record<string, string | undefined>
}));

vi.mock('$env/dynamic/private', () => ({ env: mockEnv }));

import { clampTemperature, getAIConfig, getSupportedProviders } from '../ai-config.js';

function clearEnv() {
	for (const key of Object.keys(mockEnv)) {
		delete mockEnv[key];
	}
}

describe('ai-config', () => {
	beforeEach(clearEnv);

	it('defaults to MiniMax domestic token plan', () => {
		const config = getAIConfig();
		expect(config.provider).toBe('minimax');
		expect(config.baseURL).toBe('https://api.minimaxi.com/v1');
		expect(config.model).toBe('MiniMax-M3.1-Flash');
		expect(config.detectionModel).toBe('MiniMax-M3.1-Flash');
	});

	it('resolves minimax explicitly', () => {
		const config = getAIConfig('minimax');
		expect(config.provider).toBe('minimax');
		expect(config.apiKey).toBe('');
	});

	it('lets env overrides win', () => {
		mockEnv.MINIMAX_API_KEY = 'secret';
		mockEnv.MINIMAX_BASE_URL = 'https://custom.minimax/v1';
		mockEnv.MINIMAX_MODEL = 'custom-model';
		mockEnv.MINIMAX_MODEL_DETECTION = 'custom-detection';

		const config = getAIConfig('minimax');
		expect(config.apiKey).toBe('secret');
		expect(config.baseURL).toBe('https://custom.minimax/v1');
		expect(config.model).toBe('custom-model');
		expect(config.detectionModel).toBe('custom-detection');
	});

	it('honours AI_PROVIDER as the default provider', () => {
		mockEnv.AI_PROVIDER = 'deepseek';
		expect(getAIConfig().provider).toBe('deepseek');
		expect(getAIConfig().baseURL).toBe('https://api.deepseek.com/v1');
	});

	it('still resolves every other provider', () => {
		expect(getAIConfig('doubao').baseURL).toBe('https://ark.cn-beijing.volces.com/api/v3');
		expect(getAIConfig('deepseek').baseURL).toBe('https://api.deepseek.com/v1');
		expect(getAIConfig('openai').baseURL).toBe('https://api.openai.com/v1');
		expect(getAIConfig('anthropic').baseURL).toBe('https://api.anthropic.com');
		expect(getAIConfig('google').baseURL).toBe('https://generativelanguage.googleapis.com');
		expect(getAIConfig('local').baseURL).toBe('http://localhost:11434/v1');
		expect(getAIConfig('custom').provider).toBe('custom');
	});

	it('reads each provider key from env', () => {
		mockEnv.OPENAI_API_KEY = 'openai-key';
		mockEnv.CUSTOM_AI_BASE_URL = 'https://example.test/v1';
		mockEnv.CUSTOM_AI_MODEL = 'custom-model';

		expect(getAIConfig('openai').apiKey).toBe('openai-key');
		const custom = getAIConfig('custom');
		expect(custom.baseURL).toBe('https://example.test/v1');
		expect(custom.model).toBe('custom-model');
	});

	it('clamps temperatures into (0, 1]', () => {
		expect(clampTemperature(0)).toBeCloseTo(0.3);
		expect(clampTemperature(-1)).toBeCloseTo(0.01);
		expect(clampTemperature(Number.NaN)).toBeCloseTo(0.3);
		expect(clampTemperature(2)).toBe(1);
		expect(clampTemperature(0.5)).toBe(0.5);
		expect(clampTemperature('0.7')).toBe(0.7);
		expect(clampTemperature(undefined, 0.1)).toBeCloseTo(0.1);
	});

	it('clamps AI_TEMPERATURE from env', () => {
		mockEnv.AI_TEMPERATURE = '5';
		expect(getAIConfig().temperature).toBe(1);
	});

	it('reports all supported providers', () => {
		const providers = getSupportedProviders();
		expect(providers).toContain('minimax');
		expect(providers).toContain('doubao');
		expect(providers).toContain('custom');
	});
});
