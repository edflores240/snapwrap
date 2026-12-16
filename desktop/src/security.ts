/** Which pages the app window may show. Everything else opens in the system browser. */

function parse(url: string): URL | null {
    try { return new URL(url); } catch { return null; }
}

function isLocalhost(host: string): boolean {
    return host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
}

/** True only for an exact origin match: https (http only for localhost), no credentials in the URL. */
export function isAllowedUrl(url: string, allowedOrigins: string[]): boolean {
    const u = parse(url);
    if (!u) return false;
    if (u.username || u.password) return false;
    if (u.protocol !== 'https:' && !(u.protocol === 'http:' && isLocalhost(u.hostname))) return false;
    return allowedOrigins.includes(u.origin);
}

/** A valid web link that is not one of ours (to hand to the system browser). */
export function isExternalUrl(url: string, allowedOrigins: string[]): boolean {
    const u = parse(url);
    if (!u || (u.protocol !== 'https:' && u.protocol !== 'http:')) return false;
    return !isAllowedUrl(url, allowedOrigins);
}

/** The desktop app is for the operator, so a bare site address opens the admin area (it asks to sign in), not the marketing page. */
export function appStartUrl(url: string): string {
    const u = new URL(url);
    return u.pathname === '/' ? `${u.origin}/admin/dashboard` : url;
}

/** A booth page (what guests use): /e/<slug> and the pages under it, on our own site */
export function isBoothUrl(url: string, allowedOrigins: string[]): boolean {
    if (!isAllowedUrl(url, allowedOrigins)) return false;
    return /^\/e\/[^/]+/.test(new URL(url).pathname);
}

/**
 * A link that asks for a new tab to one of our pages gets its own window, with a close button, because those pages
 * (guest camera, galleries, profile) have no way back to the admin area. The booth and the admin area stay in the main
 * window (the booth has its own Back button and lock), and a kiosk guest on the booth never gets a second window.
 */
export function opensInOwnWindow(url: string, allowedOrigins: string[], kioskGuest: boolean): boolean {
    if (kioskGuest || !isAllowedUrl(url, allowedOrigins)) return false;
    const path = new URL(url).pathname;
    return !/^\/e\/[^/]+\/?$/.test(path) && !/^\/admin(\/|$)/.test(path);
}
