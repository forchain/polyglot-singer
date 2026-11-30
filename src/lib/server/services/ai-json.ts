import { jsonrepair } from 'jsonrepair';

/**
 * Normalize a model response into bare JSON:
 * - drop <think>...</think> reasoning blocks (and an unclosed trailing tail)
 * - drop markdown code fences
 * - trim prose before the first `{` / after the last `}`
 */
export function stripAIJson(raw: string): string {
	if (typeof raw !== 'string') {
		return '';
	}

	let text = raw;
	text = text.replace(/<think[\s\S]*?<\/think>/gi, '');
	text = text.replace(/<think[\s\S]*$/i, '');
	text = text.replace(/```json/gi, '').replace(/```/g, '');

	const start = text.indexOf('{');
	const end = text.lastIndexOf('}');
	if (start !== -1 && end !== -1 && end > start) {
		text = text.slice(start, end + 1);
	}

	return text.trim();
}

/** Parse JSON from a model response, repairing common malformations. */
export function parseAIJson<T = unknown>(raw: string): T {
	const stripped = stripAIJson(raw);

	if (!stripped.startsWith('{') && !stripped.startsWith('[')) {
		throw new Error('Failed to parse AI JSON response: no JSON object found');
	}

	try {
		return JSON.parse(stripped) as T;
	} catch (error) {
		try {
			const repaired = jsonrepair(stripped.replace(/""/g, '"'));
			return JSON.parse(repaired) as T;
		} catch {
			throw new Error(
				`Failed to parse AI JSON response: ${error instanceof Error ? error.message : String(error)}`
			);
		}
	}
}
