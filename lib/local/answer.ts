// Desktop app, no internet: answers the few database reads the admin pages make from the copy saved on this
// computer. It only answers what it can answer exactly; everything else fails as it would without a connection.
// No imports: the desktop package's tests load this file directly.

export type Row = Record<string, unknown>;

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
    /** events a free account may still create; null when there is no limit */
    eventsLeft?: number | null;
    /** events created or changed here and not sent yet, by id */
    pending?: Record<string, Pending>;
}

export interface Pending {
    kind: 'create' | 'edit';
    /** the event as the server had it before the first change here */
    before: Row | null;
    columns: string[];
    /** goes up with every change, so sending an older state does not clear a newer one */
    rev: number;
    problem?: 'link' | 'plan' | 'error';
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

const refused = (status: number, code: string, message: string) => json({ code, message, details: null, hint: null }, status);

/** Creating or changing an event with the server out of reach. null: not something that can be done here. */
export function applyWrite(url: URL, method: string, headers: Headers, body: string, copy: LocalCopy): { response: Response; copy: LocalCopy } | null {
    if (!url.pathname.endsWith('/rest/v1/events') || (method !== 'POST' && method !== 'PATCH')) return null;
    let sent: unknown;
    try { sent = JSON.parse(body); } catch { return null; }
    const values = (Array.isArray(sent) ? (sent.length === 1 ? sent[0] : null) : sent) as Row | null;
    if (!values || typeof values !== 'object') return null;
    const pending = { ...copy.pending };
    const taken = (id: unknown) => copy.events.some((e) => e.id !== id && e.slug === values.slug);
    const done = (rows: Row[], status: number) => {
        if (!headers.get('prefer')?.includes('return=representation')) return new Response(null, { status: status === 200 ? 204 : status });
        const picked = rows.map((r) => pick(r, url.searchParams.get('select') ?? '*'));
        return json(headers.get('accept')?.includes('vnd.pgrst.object') ? picked[0] : picked, status);
    };

    if (method === 'POST') {
        if (!values.id || values.user_id !== copy.userId) return null;
        if (taken(values.id)) return { response: refused(409, '23505', 'duplicate key value violates unique constraint'), copy };
        if (copy.eventsLeft != null && copy.eventsLeft < 1) return { response: refused(400, 'P0001', 'plan_event_limit'), copy };
        const row: Row = { description: '', is_active: true, visibility: 'public', config: {}, created_at: new Date().toISOString(), ...values };
        const id = String(row.id);
        pending[id] = { kind: 'create', before: null, columns: Object.keys(row), rev: 1 };
        return {
            response: done([row], 201),
            copy: { ...copy, pending, events: [row, ...copy.events], eventPhotoCounts: { ...copy.eventPhotoCounts, [id]: 0 }, eventsLeft: copy.eventsLeft == null ? copy.eventsLeft : copy.eventsLeft - 1 },
        };
    }

    const filters = [...url.searchParams].filter(([k]) => k !== 'select' && k !== 'columns');
    if (!filters.length) return null;
    let rows = copy.events;
    for (const [column, condition] of filters) {
        if (rows.some((r) => matches(r, column, condition) === null)) return null;
        rows = rows.filter((r) => matches(r, column, condition));
    }
    // An event this computer does not have cannot be changed here
    if (rows.length !== 1) return null;
    const old = rows[0];
    const id = String(old.id);
    if (values.slug !== undefined && taken(id)) return { response: refused(409, '23505', 'duplicate key value violates unique constraint'), copy };
    const row = { ...old, ...values };
    const was = pending[id];
    pending[id] = {
        kind: was?.kind ?? 'edit',
        before: was ? was.before : old,
        columns: [...new Set([...(was?.columns ?? []), ...Object.keys(values)])],
        rev: (was?.rev ?? 0) + 1,
    };
    return { response: done([row], 200), copy: { ...copy, pending, events: copy.events.map((e) => (e === old ? row : e)) } };
}

interface Deps {
    network: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
    load: () => Promise<LocalCopy | null>;
    save?: (copy: LocalCopy) => Promise<unknown>;
    newId?: () => string;
    timeoutMs?: number;
    /** told after every database read where the answer came from */
    onSource?: (source: 'server' | 'copy') => void;
}

/** fetch, with the saved copy standing in for database reads and event changes the server cannot be reached for */
export function offlineFetch({ network, load, save, newId = () => crypto.randomUUID(), timeoutMs = 6000, onSource }: Deps) {
    // one change at a time: each builds on the copy the one before it saved
    let writing: Promise<unknown> = Promise.resolve();

    return async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
        const url = new URL(input instanceof Request ? input.url : String(input));
        const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
        if (!url.pathname.includes('/rest/v1/')) return network(input, init);
        const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
        // Sending changes back asks the server itself, whatever is waiting here
        if (headers.has('x-sw-direct')) {
            headers.delete('x-sw-direct');
            return network(input, { ...init, headers });
        }

        const reading = method === 'GET' || method === 'HEAD';
        const events = url.pathname.endsWith('/rest/v1/events');
        let body = typeof init?.body === 'string' ? init.body : null;
        if (!reading && (!events || !save || body === null)) return network(input, init);

        // A new event gets its id before it is sent: if only the answer gets lost, it is still the same event
        if (method === 'POST' && body !== null) {
            const parsed = JSON.parse(body) as Row | Row[];
            const rows = Array.isArray(parsed) ? parsed : [parsed];
            if (rows.length === 1 && !rows[0].id) {
                rows[0].id = newId();
                body = JSON.stringify(Array.isArray(parsed) ? rows : rows[0]);
                const columns = url.searchParams.get('columns');
                if (columns) url.searchParams.set('columns', `${columns},"id"`);
                input = url.toString();
                init = { ...init, body };
            }
        }

        const answerHere = async (): Promise<Response | null> => {
            if (reading) return answerLocally(url, method, headers, await load().catch(() => null));
            const step = writing.then(async () => {
                const copy = await load().catch(() => null);
                const applied = copy && applyWrite(url, method, headers, body!, copy);
                if (!applied) return null;
                if (applied.copy !== copy) await save!(applied.copy);
                return applied.response;
            });
            writing = step.catch(() => null);
            return step;
        };

        // Until waiting changes are sent, this computer's version of the events is the current one
        if (events && Object.keys((await load().catch(() => null))?.pending ?? {}).length) {
            const answer = await answerHere();
            if (answer) return answer;
        }

        const local = async () => {
            const answer = await answerHere();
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
