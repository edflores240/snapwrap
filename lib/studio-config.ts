// Saving one studio's settings without disturbing the rest of an event's config.
// No supabase import: the client is passed in, so a test can use a stand-in.

export type StudioKey = 'welcome' | 'guest' | 'gallery' | 'designs';
export const STUDIO_KEYS: readonly StudioKey[] = ['welcome', 'guest', 'gallery', 'designs'];
export const isStudioKey = (v: string): v is StudioKey => (STUDIO_KEYS as readonly string[]).includes(v);
export const studioHref = (eventId: string, key: StudioKey) => `/admin/events/${eventId}/studio/${key}`;

type Plain = Record<string, unknown>;
const isPlain = (v: unknown): v is Plain => !!v && typeof v === 'object' && !Array.isArray(v);

/**
 * The current config with a patch applied. A key whose current and new values are both plain objects is merged one level
 * deep (so a welcome change keeps the booth's behaviour fields); anything else is replaced. Inputs are not changed.
 */
export function mergeConfig(current: Plain | null | undefined, patch: Plain): Plain {
    const out: Plain = { ...(current ?? {}) };
    for (const [key, value] of Object.entries(patch)) {
        const before = out[key];
        out[key] = isPlain(before) && isPlain(value) ? { ...before, ...value } : value;
    }
    return out;
}

/** The part of the supabase client this needs */
export interface ConfigClient {
    from(table: 'events'): {
        select(columns: 'config'): { eq(column: string, value: string): { eq(column: string, value: string): { maybeSingle(): PromiseLike<{ data: { config: Plain | null } | null; error: unknown }> } } };
        update(values: { config: Plain }): { eq(column: string, value: string): { eq(column: string, value: string): { select(columns: 'id'): PromiseLike<{ data: unknown[] | null; error: unknown }> } } };
    };
}

/** Reads the event's config as it is now, applies the patch, writes it back, and returns what was saved */
export async function saveEventConfig(client: ConfigClient, eventId: string, userId: string, patch: Plain): Promise<Plain> {
    const events = client.from('events');
    const read = await events.select('config').eq('id', eventId).eq('user_id', userId).maybeSingle();
    if (read.error) throw read.error;
    const config = mergeConfig(read.data?.config, patch);
    const write = await client.from('events').update({ config }).eq('id', eventId).eq('user_id', userId).select('id');
    if (write.error) throw write.error;
    if (!write.data?.length) throw new Error('You may have been signed out. Sign in again and retry.');
    return config;
}
