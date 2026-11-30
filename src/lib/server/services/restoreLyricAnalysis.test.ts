import { describe, it, expect } from 'vitest';
import { restoreLyricAnalysis } from './restoreLyricAnalysis.js';

describe('restoreLyricAnalysis', () => {
	it('maps compressed lines back onto the original lines one-to-one', () => {
		const originalLines = ['Hello world', 'foo bar', 'Hello world'];
		const compressedLines = [
			[
				'你好，世界',
				[
					['Hello', '/həˈloʊ/', '你好'],
					['world', '/wɜːrld/', '世界']
				]
			],
			[
				'示例翻译',
				[
					['foo', '/fuː/', '示例'],
					['bar', '/bɑːr/', '条']
				]
			],
			[
				'你好，世界',
				[
					['Hello', '/həˈloʊ/', '你好'],
					['world', '/wɜːrld/', '世界']
				]
			]
		];

		const result = restoreLyricAnalysis(originalLines, compressedLines);

		expect(result).toEqual([
			{
				lineNumber: 1,
				originalLine: 'Hello world',
				lineTranslation: '你好，世界',
				words: [
					{ word: 'Hello', phonetic: '/həˈloʊ/', translation: '你好' },
					{ word: 'world', phonetic: '/wɜːrld/', translation: '世界' }
				]
			},
			{
				lineNumber: 2,
				originalLine: 'foo bar',
				lineTranslation: '示例翻译',
				words: [
					{ word: 'foo', phonetic: '/fuː/', translation: '示例' },
					{ word: 'bar', phonetic: '/bɑːr/', translation: '条' }
				]
			},
			{
				lineNumber: 3,
				originalLine: 'Hello world',
				lineTranslation: '你好，世界',
				words: [
					{ word: 'Hello', phonetic: '/həˈloʊ/', translation: '你好' },
					{ word: 'world', phonetic: '/wɜːrld/', translation: '世界' }
				]
			}
		]);
	});

	it('throws on an invalid compressed line', () => {
		expect(() => restoreLyricAnalysis(['line'], [['translation']])).toThrow(
			'Invalid compressed line format'
		);
	});
});
