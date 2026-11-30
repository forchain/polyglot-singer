import { describe, it, expect } from 'vitest';
import { stripAIJson, parseAIJson } from '../ai-json.js';

describe('ai-json', () => {
	it('strips a closed <think> reasoning block', () => {
		const raw = '<think>reasoning here</think>{"summary":"ok"}';
		expect(parseAIJson(raw)).toEqual({ summary: 'ok' });
	});

	it('strips multiple <think> blocks', () => {
		const raw = '<think>one</think>{"a":1}<think>two</think>';
		expect(parseAIJson(raw)).toEqual({ a: 1 });
	});

	it('strips an unclosed trailing <think> tail', () => {
		const raw = '{"a":1}\n<think>still thinking';
		expect(parseAIJson(raw)).toEqual({ a: 1 });
	});

	it('strips ```json fences', () => {
		const raw = '```json\n{"a":1}\n```';
		expect(parseAIJson(raw)).toEqual({ a: 1 });
	});

	it('strips bare ``` fences', () => {
		const raw = '```\n{"a":1}\n```';
		expect(parseAIJson(raw)).toEqual({ a: 1 });
	});

	it('trims prose around the JSON object', () => {
		const raw = 'Here is your result: {"a":1} hope that helps';
		expect(parseAIJson(raw)).toEqual({ a: 1 });
	});

	it('repairs malformed-but-repairable JSON', () => {
		expect(parseAIJson('{"a": 1,}')).toEqual({ a: 1 });
	});

	it('returns an empty string from stripAIJson for non-strings', () => {
		expect(stripAIJson(undefined as unknown as string)).toBe('');
	});

	it('throws a descriptive error for unparseable input', () => {
		expect(() => parseAIJson('not json at all')).toThrow(/Failed to parse AI JSON/);
	});
});
