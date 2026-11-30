import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

const MAX_PASSWORD_LENGTH = 128;
const SALT_BYTES = 16;
const KEY_BYTES = 64;
const PREFIX = 'scrypt';

/**
 * Hash a plaintext password into the stored `scrypt$<saltHex>$<hashHex>` format.
 * @param {string} password
 * @returns {string}
 */
export function hashPassword(password) {
	if (typeof password !== 'string' || password.length === 0) {
		throw new Error('Password must be a non-empty string');
	}
	if (password.length > MAX_PASSWORD_LENGTH) {
		throw new Error(`Password must be at most ${MAX_PASSWORD_LENGTH} characters`);
	}
	const salt = randomBytes(SALT_BYTES).toString('hex');
	const hash = scryptSync(password, salt, KEY_BYTES).toString('hex');
	return `${PREFIX}$${salt}$${hash}`;
}

/**
 * Verify a plaintext password against a stored hash. Never throws.
 * @param {string} password
 * @param {string | null | undefined} stored
 * @returns {boolean}
 */
export function verifyPassword(password, stored) {
	if (typeof password !== 'string' || typeof stored !== 'string') {
		return false;
	}
	if (password.length > MAX_PASSWORD_LENGTH) {
		return false;
	}

	const parts = stored.split('$');
	if (parts.length !== 3 || parts[0] !== PREFIX) {
		return false;
	}
	const [, saltHex, hashHex] = parts;
	if (!/^[0-9a-f]+$/i.test(saltHex) || !/^[0-9a-f]+$/i.test(hashHex)) {
		return false;
	}

	const expected = Buffer.from(hashHex, 'hex');
	// Only our fixed-length scrypt output is a valid stored hash.
	if (expected.length !== KEY_BYTES) {
		return false;
	}

	let actual;
	try {
		actual = scryptSync(password, saltHex, expected.length);
	} catch {
		return false;
	}

	if (actual.length !== expected.length) {
		return false;
	}

	return timingSafeEqual(actual, expected);
}

export { MAX_PASSWORD_LENGTH };
