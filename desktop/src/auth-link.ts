/**
 * Signing in with Google or Facebook happens in the person's own browser (they refuse sign-in inside an app window).
 * The website then hands a one-time sign-in code back through a snapwrap:// link. The code is useless without the secret
 * this app kept when it started the sign-in, so another program that catches the link cannot use it.
 */

export const AUTH_SCHEME = 'snapwrap';

export type AuthLink = { kind: 'code'; code: string } | { kind: 'error' };

const CODE_PATTERN = /^[A-Za-z0-9._~-]{8,300}$/;

/** snapwrap://auth?code=... (or ?error=...). Anything else, and any text other than the code, is ignored. */
export function parseAuthLink(raw: string): AuthLink | null {
    let u: URL;
    try { u = new URL(raw); } catch { return null; }
    if (u.protocol !== `${AUTH_SCHEME}:` || u.hostname !== 'auth' || u.username || u.password) return null;
    if (u.pathname !== '' && u.pathname !== '/') return null;
    if (u.searchParams.has('error')) return { kind: 'error' };
    const code = u.searchParams.get('code');
    return code && CODE_PATTERN.test(code) ? { kind: 'code', code } : null;
}

/** On Windows and Linux the link arrives as a start-up argument */
export function findAuthLink(argv: string[]): string | null {
    return argv.find((a) => a.startsWith(`${AUTH_SCHEME}://`)) ?? null;
}

/** The only address the app will open in the browser for a sign-in: Supabase's own authorize page, nothing else */
export function isSignInUrl(url: string, supabaseOrigin: string): boolean {
    let u: URL;
    try { u = new URL(url); } catch { return false; }
    const secure = u.protocol === 'https:' || (u.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname)); // plain http only for a local test server
    return secure && !u.username && !u.password && u.origin === supabaseOrigin && u.pathname === '/auth/v1/authorize';
}
