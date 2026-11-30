import { describe, it, expect } from 'vitest';
import { hashPassword, verifyPassword, MAX_PASSWORD_LENGTH } from '../password.js';

describe('password', () => {
	it('stores hashes as scrypt$salt$hash', () => {
		const hash = hashPassword('correct horse');
		expect(hash.startsWith('scrypt$')).toBe(true);
		expect(hash.split('$')).toHaveLength(3);
	});

	it('uses a random salt for every hash', () => {
		expect(hashPassword('same password')).not.toBe(hashPassword('same password'));
	});

	it('verifies the correct password', () => {
		const hash = hashPassword('correct horse');
		expect(verifyPassword('correct horse', hash)).toBe(true);
	});

	it('rejects the wrong password', () => {
		const hash = hashPassword('correct horse');
		expect(verifyPassword('wrong horse', hash)).toBe(false);
	});

	it('returns false for malformed stored hashes instead of throwing', () => {
		const malformed = [
			'',
			'scrypt$only-two-parts',
			'bcrypt$salt$hash',
			'scrypt$zzzz$zzzz',
			'scrypt$abcdef$',
			'scrypt$abcdef$nothex',
			null,
			undefined
		];
		for (const stored of malformed) {
			expect(verifyPassword('whatever', stored)).toBe(false);
		}
	});

	it('returns false when the stored hash has a different length', () => {
		const [prefix, salt, hash] = hashPassword('password123').split('$');
		const truncated = `${prefix}$${salt}$${hash.slice(0, 16)}`;
		expect(verifyPassword('password123', truncated)).toBe(false);
	});

	it('caps password length', () => {
		expect(() => hashPassword('a'.repeat(MAX_PASSWORD_LENGTH + 1))).toThrow();
		expect(verifyPassword('a'.repeat(MAX_PASSWORD_LENGTH + 1), hashPassword('x'))).toBe(false);
	});
});
