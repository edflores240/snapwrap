// Sends events created or changed offline to the server. No runtime imports: the desktop tests load this file.
import type { LocalCopy, Pending, Row } from './answer';

/** JSON equality that does not care about key order (the database reorders keys) */
const stable = (v: unknown): string =>
    Array.isArray(v) ? `[${v.map(stable)}]`
        : v && typeof v === 'object' ? `{${Object.keys(v).sort().map((k) => `${k}:${stable((v as Row)[k])}`)}}`
            : JSON.stringify(v) ?? 'null';
const same = (a: unknown, b: unknown) => stable(a) === stable(b);

/** Three-way: what was not touched here follows the server; what was touched in both places stays as it is here */
function choose(before: unknown, mine: unknown, theirs: unknown) {
    if (same(mine, before)) return { value: theirs, clashed: false };
    return { value: mine, clashed: !same(theirs, before) && !same(theirs, mine) };
}

/** Designs are merged one by one, everything else in the settings part by part */
export function mergeConfig(before: Row | null | undefined, mine: Row | null | undefined, theirs: Row | null | undefined) {
    let clashed = false;
    const take = (b: unknown, m: unknown, t: unknown) => {
        const c = choose(b, m, t);
        clashed ||= c.clashed;
        return c.value;
    };
    const value: Row = {};
    for (const key of new Set([...Object.keys(theirs ?? {}), ...Object.keys(mine ?? {})])) {
        const [b, m, t] = [before?.[key], mine?.[key], theirs?.[key]];
        if (key === 'templates' && Array.isArray(m) && Array.isArray(t)) {
            const byId = (list: unknown) => new Map((Array.isArray(list) ? (list as Row[]) : []).map((x) => [x.id, x]));
            const [bs, ms, ts] = [byId(b), byId(m), byId(t)];
            value[key] = [...new Set([...ts.keys(), ...ms.keys()])].map((id) => take(bs.get(id), ms.get(id), ts.get(id))).filter(Boolean);
            continue;
        }
        const chosen = take(b, m, t);
        if (chosen !== undefined) value[key] = chosen;
    }
    return { value, clashed };
}

export interface Remote {
    get(id: string): Promise<Row | null>;
    insert(row: Row): Promise<void>;
    update(id: string, values: Row): Promise<void>;
    /** moves pictures kept inside the settings to storage */
    prepare(config: unknown, slug: string): Promise<unknown>;
}

export interface Pushed {
    id: string;
    name: string;
    rev: number;
    problem?: Pending['problem'] | 'deleted';
    message?: string;
    /** both places changed the same part; this computer's version was kept */
    clashed?: boolean;
}

export async function pushPending(copy: LocalCopy, remote: Remote): Promise<Pushed[]> {
    const out: Pushed[] = [];
    // oldest first: the copy lists newest events first
    for (const [id, change] of Object.entries(copy.pending ?? {})) {
        const mine = copy.events.find((e) => e.id === id);
        if (!mine) continue;
        const result: Pushed = { id, name: String(mine.name), rev: change.rev };
        try {
            const theirs = await remote.get(id);
            if (!theirs && change.kind === 'edit') { out.push({ ...result, problem: 'deleted' }); continue; }
            const values: Row = {};
            for (const column of theirs ? change.columns : Object.keys(mine)) {
                if (column === 'config' && theirs) {
                    const merged = mergeConfig(change.before?.config as Row, mine.config as Row, theirs.config as Row);
                    result.clashed ||= merged.clashed;
                    values.config = await remote.prepare(merged.value, String(mine.slug));
                } else if (theirs && change.before) {
                    const c = choose(change.before[column], mine[column], theirs[column]);
                    result.clashed ||= c.clashed;
                    values[column] = c.value;
                } else if (column !== 'id' && column !== 'created_at') {
                    values[column] = mine[column];
                }
            }
            if (theirs) await remote.update(id, values);
            else {
                await remote.insert({ ...values, id, created_at: mine.created_at });
                // its pictures go to storage only now that the link is confirmed to be its own
                const config = await remote.prepare(mine.config, String(mine.slug));
                if (!same(config, mine.config)) await remote.update(id, { config });
            }
        } catch (error) {
            const e = error as { code?: string; message?: string };
            result.problem = e.code === '23505' ? 'link' : /plan_event_limit/.test(e.message ?? '') ? 'plan' : 'error';
            result.message = e.message;
        }
        out.push(result);
    }
    return out;
}

/** Which waiting photos can go now: not those of an event the server does not have yet, and under its link as it is now */
export function uploadable<T extends { eventId: string; eventSlug: string }>(items: T[], copy: LocalCopy | null): T[] {
    if (!copy) return items;
    return items
        .filter((item) => copy.pending?.[item.eventId]?.kind !== 'create')
        .map((item) => {
            const slug = copy.events.find((e) => e.id === item.eventId)?.slug;
            return typeof slug === 'string' && slug !== item.eventSlug ? { ...item, eventSlug: slug } : item;
        });
}

/** Deleting an event the server never got only has to forget it here. null: it is not one of those. */
export function dropUnsent(copy: LocalCopy, id: string): LocalCopy | null {
    if (copy.pending?.[id]?.kind !== 'create') return null;
    const pending = { ...copy.pending };
    delete pending[id];
    return { ...copy, pending, events: copy.events.filter((e) => e.id !== id), eventsLeft: copy.eventsLeft == null ? copy.eventsLeft : copy.eventsLeft + 1 };
}

/** The copy after a push: what arrived is no longer waiting, unless it changed again meanwhile */
export function settle(copy: LocalCopy, results: Pushed[]): LocalCopy {
    const pending = { ...copy.pending };
    let events = copy.events;
    for (const r of results) {
        const change = pending[r.id];
        if (!change) continue;
        if (r.problem === 'deleted') { delete pending[r.id]; events = events.filter((e) => e.id !== r.id); }
        else if (r.problem) pending[r.id] = { ...change, problem: r.problem };
        else if (change.rev === r.rev) delete pending[r.id];
        // it is on the server now, so what comes after is an edit
        else pending[r.id] = { ...change, kind: 'edit', before: events.find((e) => e.id === r.id) ?? null };
    }
    return { ...copy, pending, events };
}
