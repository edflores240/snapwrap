// Desktop app, no internet: answers the few database reads the admin pages make from the copy saved on this
// computer. It only answers what it can answer exactly; everything else fails as it would without a connection.
// No imports: the desktop package's tests load this file directly.

type Row = Record<string, unknown>;

export interface LocalCopy {
    userId: string;
    savedAt: number;
    profile: Row;
    /** every event of this account, whole */
    events: Row[];
    /** only the newest photos of each event; the totals are kept separately */
    photos: Row[];
    eventPhotoCounts: Record<string, number>;
    userPhotoCount: number;
}

const filterValue = (v: string) => v.replace(/^"(.*)"$/, '$1');

function matches(row: Row, column: string, condition: string): boolean | null {
    if (condition.startsWith('eq.')) return String(row[column]) === filterValue(condition.slice(3));
    const list = /^in\.\((.*)\)$/.exec(condition);
    if (list) return list[1].split(',').map(filterValue).includes(String(row[column]));
    return null;
}

/** "id, name:title, config->boothSettings" the way the server shapes it; null for anything else */
function pick(row: Row, select: string): Row | null {
    const out: Row = {};
    for (const part of select.split(',').map((s) => s.trim())) {
        if (part === '*') { Object.assign(out, row); continue; }
        const m = /^(?:(\w+):)?(\w+)((?:->\w+)*)$/.exec(part);
        if (!m) return null;
        const path = m[3].split('->').filter(Boolean);
        let value: unknown = row[m[2]];
        for (const key of path) value = (value as Row | null | undefined)?.[key];
        out[m[1] ?? path[path.length - 1] ?? m[2]] = value ?? null;
    }
    return out;
}

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
    new Response(body === null ? null : JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

export function answerLocally(url: URL, method: string, headers: Headers, copy: LocalCopy | null): Response | null {
    const table = /\/rest\/v1\/(profiles|events|photos)$/.exec(url.pathname)?.[1];
    if (!copy || !table || (method !== 'GET' && method !== 'HEAD')) return null;

    let select = '*', order = '', limit = Infinity, offset = 0;
    const filters: [string, string][] = [];
    for (const [key, value] of url.searchParams) {
        if (key === 'select') select = value;
        else if (key === 'order') order = value;
        else if (key === 'limit') limit = Number(value);
        else if (key === 'offset') offset = Number(value);
        else if (/^\w+$/.test(key) && !['or', 'and', 'not'].includes(key)) filters.push([key, value]);
        else return null;
    }
    const by = new Map(filters);
    // The booth looks an event up by its link name and has its own saved copy, with the files it needs
    if (table === 'events' && !by.has('id') && !by.has('user_id')) return null;

    let rows = table === 'profiles' ? [copy.profile] : table === 'events' ? copy.events : copy.photos;
    for (const [column, condition] of filters) {
        if (rows.some((r) => matches(r, column, condition) === null)) return null;
        rows = rows.filter((r) => matches(r, column, condition));
    }

    let total = rows.length;
    if (table === 'photos') {
        // Only some photos are kept, so a count is right only where the total was saved
        const event = by.get('event_id')?.replace(/^eq\./, '');
        if (filters.length === 1 && event !== undefined && event in copy.eventPhotoCounts) total = copy.eventPhotoCounts[event];
        else if (filters.length === 1 && by.get('user_id') === `eq.${copy.userId}`) total = copy.userPhotoCount;
        else if (headers.get('prefer')?.includes('count=')) return null;
    }

    if (order) {
        const keys = order.split(',').map((o) => { const [column, ...how] = o.split('.'); return { column, down: how.includes('desc') }; });
        rows = [...rows].sort((a, b) => {
            for (const { column, down } of keys) {
                const x = String(a[column] ?? ''), y = String(b[column] ?? '');
                if (x !== y) return (x < y ? -1 : 1) * (down ? -1 : 1);
            }
            return 0;
        });
    }
    rows = rows.slice(offset, offset + limit);

    const picked: Row[] = [];
    for (const row of rows) {
        const p = pick(row, select);
        if (!p) return null;
        picked.push(p);
    }

    const counted = headers.get('prefer')?.includes('count=') ?? false;
    const range: Record<string, string> = counted ? { 'content-range': `${method === 'HEAD' || !picked.length ? '*' : `${offset}-${offset + picked.length - 1}`}/${total}` } : {};
    if (method === 'HEAD') return json(null, 200, range);
    if (headers.get('accept')?.includes('vnd.pgrst.object')) {
        return picked.length === 1
            ? json(picked[0], 200, range)
            : json({ code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned', details: null, hint: null }, 406);
    }
    return json(picked, 200, range);
}

interface Deps {
    network: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
    load: () => Promise<LocalCopy | null>;
    timeoutMs?: number;
    /** told after every database read where the answer came from */
    onSource?: (source: 'server' | 'copy') => void;
}

/** fetch, with the saved copy standing in for database reads the server cannot be reached for */
export function offlineFetch({ network, load, timeoutMs = 6000, onSource }: Deps) {
    return async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
        const url = new URL(input instanceof Request ? input.url : String(input));
        const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
        if (!url.pathname.includes('/rest/v1/') || (method !== 'GET' && method !== 'HEAD')) return network(input, init);

        const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
        const local = async () => {
            const answer = answerLocally(url, method, headers, await load().catch(() => null));
            if (answer) onSource?.('copy');
            return answer;
        };
        const slow = new AbortController();
        const timer = setTimeout(() => slow.abort(), timeoutMs);
        const signal = init?.signal ? AbortSignal.any([init.signal, slow.signal]) : slow.signal;
        try {
            const res = await network(input, { ...init, signal });
            if (res.status >= 500) return (await local()) ?? res;
            onSource?.('server');
            return res;
        } catch (error) {
            // The page gave up on the request itself: that is not a lost connection
            if (init?.signal?.aborted) throw error;
            const answer = await local();
            if (answer) return answer;
            throw error;
        } finally {
            clearTimeout(timer);
        }
    };
}
