import { createHash } from 'node:crypto';

export type CacheClass = 'immutable' | 'network-first' | 'bypass';

/** Our own pages and files that are public and safe to keep a copy of: the booth and its build files */
const OUR_PUBLIC = /^\/(e\/[^/]+|_next\/static\/.+|_next\/image|favicon\.ico|templates\/.+|[^/]+\.(png|jpe?g|svg|webp|gif|ico|woff2?|css|js|json))$/i;

/** The admin screens that work offline. Their HTML holds nothing private: it is drawn in the browser. */
const OUR_ADMIN = /^\/admin\/(dashboard|settings|login|templates\/new|events(\/new|\/[0-9a-f-]{36})?)$/;

/**
 * Decides what may be cached. Only public booth content and those screens are: never auth, API, other pages, other sites or
 * anything but a plain GET. Everything not listed here goes straight to the network.
 */
export function classifyRequest(url: string, method: string, ourOrigin: string, supabaseOrigin: string | null): CacheClass {
    if (method !== 'GET') return 'bypass';
    let u: URL;
    try { u = new URL(url); } catch { return 'bypass'; }
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return 'bypass';
    // Paths with dot segments or doubled slashes are resolved by the browser; refuse anything that still looks odd
    if (u.pathname.includes('//') || u.pathname.split('/').includes('..')) return 'bypass';

    if (u.origin === ourOrigin) {
        // Only a real site's build files have names that change with their content. A local dev server reuses names,
        // so a kept copy would show old code after every edit.
        if (u.pathname.startsWith('/_next/static/')) return u.protocol === 'https:' ? 'immutable' : 'network-first';
        return OUR_PUBLIC.test(u.pathname) || OUR_ADMIN.test(u.pathname) ? 'network-first' : 'bypass';
    }
    if (supabaseOrigin && u.origin === supabaseOrigin) {
        return u.pathname.startsWith('/storage/v1/object/public/') ? 'network-first' : 'bypass';
    }
    if (u.origin === 'https://fonts.googleapis.com') return u.pathname === '/css2' || u.pathname === '/css' ? 'network-first' : 'bypass';
    if (u.origin === 'https://fonts.gstatic.com') return 'immutable';
    return 'bypass';
}

const NO_EVENT = '00000000-0000-0000-0000-000000000000';

const NO_BOOTH = 'sw-offline-shell';

/**
 * An event made offline has no saved screen of its own, neither in the admin area nor for its booth. The screen
 * saved for a made-up event is the same one: it only needs the id or link swapped.
 */
export function shellFor(url: string, ourOrigin: string): { url: string; find: string; put: string } | null {
    const u = new URL(url);
    if (u.origin !== ourOrigin) return null;
    const admin = /^\/admin\/events\/([0-9a-f-]{36})$/.exec(u.pathname);
    if (admin) return { url: `${ourOrigin}/admin/events/${NO_EVENT}`, find: NO_EVENT, put: admin[1] };
    const booth = /^\/e\/([a-z0-9-]+)$/.exec(u.pathname);
    return booth && booth[1] !== NO_BOOTH ? { url: `${ourOrigin}/e/${NO_BOOTH}`, find: NO_BOOTH, put: booth[1] } : null;
}

/** Cache file name for a URL: query kept (Next's page data differs by query), fragment dropped */
export function cacheKey(url: string): string {
    const u = new URL(url);
    u.hash = '';
    return createHash('sha256').update(u.toString()).digest('hex');
}
