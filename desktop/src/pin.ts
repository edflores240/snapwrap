import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

const KEY_LENGTH = 32;
const MAX_WRONG = 5;
const LOCK_MS = 30_000;

/** "salt:hash" in hex. The PIN itself is never stored. */
export function hashPin(pin: string): string {
    const salt = randomBytes(16);
    return `${salt.toString('hex')}:${scryptSync(pin, salt, KEY_LENGTH).toString('hex')}`;
}

export function verifyPin(pin: string, stored: string): boolean {
    const parts = stored.split(':');
    if (parts.length !== 2 || !/^[0-9a-f]+$/i.test(parts[0]) || !/^[0-9a-f]+$/i.test(parts[1])) return false;
    const salt = Buffer.from(parts[0], 'hex');
    const expected = Buffer.from(parts[1], 'hex');
    if (salt.length === 0 || expected.length !== KEY_LENGTH) return false;
    return timingSafeEqual(scryptSync(pin, salt, KEY_LENGTH), expected);
}

/**
 * Slows down guessing: after 5 wrong tries every try is refused for 30 seconds, even a correct one.
 * Call attempt(ok) with the result of checking the PIN; `allowed` says whether that try counted.
 */
export function createThrottle(now: () => number = Date.now, lockMs: number = LOCK_MS) {
    let wrong = 0;
    let lockedUntil = 0;
    return {
        attempt(ok: boolean): { allowed: boolean; retryInMs: number } {
            const t = now();
            if (t < lockedUntil) return { allowed: false, retryInMs: lockedUntil - t };
            if (ok) { wrong = 0; return { allowed: true, retryInMs: 0 }; }
            wrong++;
            if (wrong >= MAX_WRONG) { wrong = 0; lockedUntil = t + lockMs; }
            return { allowed: true, retryInMs: 0 };
        },
    };
}
