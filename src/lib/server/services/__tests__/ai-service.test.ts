import { describe, it, expect, beforeEach, vi } from 'vitest';

const { mockEnv, openAICtor, completionCreate } = vi.hoisted(() => ({
	mockEnv: {} as Record<string, string | undefined>,
	openAICtor: vi.fn(),
	completionCreate: vi.fn()
}));

vi.mock('$env/dynamic/private', () => ({ env: mockEnv }));

vi.mock('openai', () => ({
	default: vi.fn().mockImplementation((options: unknown) => {
		openAICtor(options);
		return { chat: { completions: { create: completionCreate } } };
	})
}));

import { analyzeToLyrics, detectLanguage } from '../ai-service.js';

function clearEnv() {
	for (const key of Object.keys(mockEnv)) {
		delete mockEnv[key];
	}
}

describe('AI Service', () => {
	beforeEach(() => {
		clearEnv();
		openAICtor.mockClear();
		completionCreate.mockReset();
	});

	it('imports without an API key and does not throw', () => {
		expect(typeof analyzeToLyrics).toBe('function');
		expect(typeof detectLanguage).toBe('function');
	});

	it('parses MiniMax reasoning + fenced JSON and uses the default provider', async () => {
		mockEnv.MINIMAX_API_KEY = 'test-key';
		completionCreate.mockResolvedValue({
			choices: [
				{
					message: {
						content:
							'<think>reasoning</think>\n```json\n{"summary":"s","lines":[["译",[["hello","/h/","你好"]]]]}\n```'
					}
				}
			]
		});

		const result = await analyzeToLyrics('hello', 'en', 'zh', 'T', 'A');

		expect(result.summary).toBe('s');
		expect(result.lines).toHaveLength(1);
		expect(result.lines[0].words[0]).toMatchObject({ word: 'hello', phonetic: '/h/', translation: '你好' });
		expect(openAICtor).toHaveBeenCalledWith(
			expect.objectContaining({ apiKey: 'test-key', baseURL: 'https://api.minimaxi.com/v1' })
		);
		expect(completionCreate).toHaveBeenCalledWith(
			expect.objectContaining({ model: 'MiniMax-M3.1-Flash', temperature: 0.3 })
		);
	});

	it('clamps an out-of-range temperature', async () => {
		mockEnv.MINIMAX_API_KEY = 'test-key';
		mockEnv.AI_TEMPERATURE = '2';
		completionCreate.mockResolvedValue({
			choices: [{ message: { content: '{"summary":"s","lines":[["t",[["w","/w/","x"]]]]}' } }]
		});

		await analyzeToLyrics('w', 'en', 'zh');

		expect(completionCreate).toHaveBeenCalledWith(expect.objectContaining({ temperature: 1 }));
	});

	it('throws a clear runtime error when the key is missing', async () => {
		await expect(analyzeToLyrics('hello', 'en', 'zh')).rejects.toThrow(/Missing AI configuration/);
	});

	it('detects language and tolerates fences', async () => {
		mockEnv.MINIMAX_API_KEY = 'test-key';
		completionCreate.mockResolvedValue({ choices: [{ message: { content: '```\nen\n```' } }] });

		await expect(detectLanguage('Hello world')).resolves.toBe('en');
	});
});
