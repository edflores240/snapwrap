import { supabase } from '@/lib/supabase';

/** What the Home and Events pages need to know about an event */
export interface AdminEvent {
    id: string;
    name: string;
    slug: string;
    date: string;
    description?: string | null;
    is_active: boolean;
    visibility?: 'public' | 'private';
    boothSettings?: { themeColor?: string } | null;
    guestCamera?: { enabled?: boolean } | null;
}

const COLUMNS = 'id, name, slug, date, description, is_active, created_at, config->boothSettings, config->guestCamera';

export async function fetchAdminEvents(userId: string): Promise<AdminEvent[]> {
    const query = (columns: string) => supabase.from('events').select(columns).eq('user_id', userId).order('created_at', { ascending: false });
    let { data, error } = await query(`${COLUMNS}, visibility`);
    // 42703: visibility column not migrated yet, every event is public until it is
    if (error?.code === '42703') ({ data, error } = await query(COLUMNS));
    if (error) throw error;
    return (data ?? []) as unknown as AdminEvent[];
}

export interface EventCover { count: number; url: string | null }

/** Newest photo and photo count for one event */
export async function fetchCover(eventId: string): Promise<EventCover> {
    const { data, count } = await supabase
        .from('photos')
        .select('thumb_url, image_url', { count: 'exact' })
        .eq('event_id', eventId)
        .order('created_at', { ascending: false })
        .limit(1);
    const newest = data?.[0];
    return { count: count ?? 0, url: newest?.thumb_url || newest?.image_url || null };
}

/** Days from today to a YYYY-MM-DD date, both read as local calendar days */
export function daysUntil(day: string): number {
    const [y, m, d] = day.slice(0, 10).split('-').map(Number);
    const now = new Date();
    return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 864e5);
}

export function formatDay(day: string, weekday = false): string {
    const [y, m, d] = day.slice(0, 10).split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString(undefined, {
        weekday: weekday ? 'short' : undefined,
        month: 'short',
        day: 'numeric',
        year: y === new Date().getFullYear() ? undefined : 'numeric',
    });
}

export function soonLabel(days: number): string | null {
    if (days === 0) return 'Today';
    if (days === 1) return 'Tomorrow';
    return days > 1 && days <= 30 ? `In ${days} days` : null;
}
