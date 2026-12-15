import { supabase } from '@/lib/supabase';

export interface EventOperator { username: string; name: string }

/** Who ran this event, if they allow a link on guest pages. Missing migration or any error: no link. */
export async function getEventOperator(slug: string): Promise<EventOperator | null> {
    try {
        const { data, error } = await supabase.rpc('event_operator', { p_slug: slug });
        if (error || !data || typeof data !== 'object') return null;
        const o = data as Partial<EventOperator>;
        return typeof o.username === 'string' && typeof o.name === 'string' ? { username: o.username, name: o.name } : null;
    } catch {
        return null;
    }
}
