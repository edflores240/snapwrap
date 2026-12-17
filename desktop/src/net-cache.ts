import { net, type Session } from 'electron';
import { cacheKey, classifyRequest, shellFor } from './cache-policy.ts';
import type { createDiskCache } from './disk-cache.ts';

type DiskCache = ReturnType<typeof createDiskCache>;

export interface NetCacheOptions {
    session: Session;
    ourOrigin: string;
    supabaseOrigin: string | null;
    cache: DiskCache;
    timeoutMs?: number;
}

const MAX_STORE_BYTES = 25 * 1024 * 1024;

/**
 * Answers every http(s) request of the session. Requests for the booth's public files are tried on the network
 * first (with a time limit) and recorded; when the network fails or is slow the recorded copy is used. Hashed
 * build files are served from the record first. Everything else goes straight through, untouched.
 */
export function installNetCache(opts: NetCacheOptions): void {
    const { session, ourOrigin, supabaseOrigin, cache } = opts;
    const timeoutMs = Number(process.env.SNAPWRAP_TEST_NET_TIMEOUT_MS) || opts.timeoutMs || 5000;

    const forward = (url: string, request: Request, signal?: AbortSignal) =>
        // Redirects go back to the page as they are, so the address bar and cookies behave as without the cache
        net.fetch(url, { method: request.method, headers: request.headers, body: request.body, redirect: 'manual', signal, bypassCustomProtocolHandlers: true, duplex: 'half' } as RequestInit & { bypassCustomProtocolHandlers: boolean; duplex: 'half' });

    const fromCache = (key: string, url: string): Response | null => {
        const hit = cache.get(key);
        if (!hit) return null;
        const headers: Record<string, string> = { 'content-type': hit.contentType };
        // Public files only; a copy of a cross-site image or font must still pass the page's CORS check
        if (new URL(url).origin !== ourOrigin) headers['access-control-allow-origin'] = '*';
        return new Response(new Uint8Array(hit.body), { status: hit.status, headers });
    };

    const record = (key: string, res: Response) => {
        const length = Number(res.headers.get('content-length') ?? 0);
        if (res.status !== 200 || length > MAX_STORE_BYTES) return;
        void res.arrayBuffer().then((buf) => {
            cache.put(key, { status: 200, contentType: res.headers.get('content-type') ?? 'application/octet-stream', body: Buffer.from(buf), storedAt: Date.now() });
        }).catch(() => { /* a failed copy just means no copy */ });
    };

    const handler = async (request: Request): Promise<Response> => {
        const kind = classifyRequest(request.url, request.method, ourOrigin, supabaseOrigin);
        // Partial-content requests (video) are not whole files: leave them alone
        if (kind === 'bypass' || request.headers.has('range')) return forward(request.url, request);

        const key = cacheKey(request.url);
        if (kind === 'immutable') {
            const hit = fromCache(key, request.url);
            if (hit) return hit;
        }

        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        try {
            const res = await forward(request.url, request, controller.signal);
            clearTimeout(timer);
            if (res.status >= 500) {
                const hit = fromCache(key, request.url);
                if (hit) return hit;
                return res;
            }
            record(key, res.clone());
            return res;
        } catch (error) {
            clearTimeout(timer);
            const hit = fromCache(key, request.url);
            if (hit) return hit;
            const shell = request.headers.get('accept')?.includes('text/html') ? shellFor(request.url, ourOrigin) : null;
            const saved = shell && cache.get(cacheKey(shell.url));
            if (shell && saved) {
                return new Response(saved.body.toString('utf8').replaceAll(shell.find, shell.put), { status: saved.status, headers: { 'content-type': saved.contentType } });
            }
            // Nothing recorded: fail as the network would, so the app can show its "No connection" page
            throw error;
        }
    };

    session.protocol.handle('https', handler);
    session.protocol.handle('http', handler);
}
