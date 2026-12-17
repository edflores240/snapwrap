// Desktop app, with internet: saves a fresh copy of the account and downloads what events need to run.
import { supabase } from '../supabase';
import { copyAnswers } from './source';
import { getDesktop } from '../desktop';
import { daysUntil } from '../admin-events';
import { downloaded, keptEvents, saveCopy, setDownloaded } from './copy';
import type { LocalCopy } from './answer';

type Row = Record<string, unknown> & { id: string; slug: string; date: string; is_active: boolean; config?: unknown };
const PHOTO = 'id, event_id, user_id, image_url, thumb_url, created_at, is_published';
const SCREENS = ['/admin/dashboard', '/admin/events', '/admin/events/new', '/admin/templates/new', '/admin/settings'];

/** Switched on and not long past, or asked for by the operator */
const wanted = (e: Row, kept: string[]) => kept.includes(e.id) || (e.is_active && (!e.date || daysUntil(e.date) >= -7));

let running: Promise<string> | null = null;

/** Returns a short note for the operator. Safe to call often: a run already going is joined. */
export function syncLocalCopy(): Promise<string> {
    running ??= sync().finally(() => { running = null; });
    return running;
}

async function sync(): Promise<string> {
    const desktop = getDesktop();
    if (!desktop || navigator.onLine === false) return '';
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) return '';
    const userId = session.user.id;
    const copyAnswersBefore = copyAnswers;
    const need = <T,>(r: { data: T; error: unknown }) => { if (r.error) throw r.error; return r.data; };

    const profile = need(await supabase.from('profiles').select('*').eq('id', userId).single());
    const events = need(await supabase.from('events').select('*').eq('user_id', userId).order('created_at', { ascending: false })) as unknown as Row[];
    const mine = await supabase.from('photos').select(PHOTO, { count: 'exact' }).eq('user_id', userId).order('created_at', { ascending: false }).limit(8);
    need(mine);
    const photos = new Map<string, Record<string, unknown>>((mine.data ?? []).map((p) => [p.id as string, p]));
    const eventPhotoCounts: Record<string, number> = {};
    for (const event of events) {
        const r = await supabase.from('photos').select(PHOTO, { count: 'exact' }).eq('event_id', event.id).order('created_at', { ascending: false }).limit(4);
        need(r);
        eventPhotoCounts[event.id] = r.count ?? 0;
        for (const p of r.data ?? []) photos.set(p.id as string, p);
    }
    const copy: LocalCopy = { userId, savedAt: Date.now(), profile: profile as Record<string, unknown>, events, photos: [...photos.values()], eventPhotoCounts, userPhotoCount: mine.count ?? 0 };
    // The server dropped out part way: what was read came from the old copy, so leave that as it is
    if (copyAnswers !== copyAnswersBefore) return '';
    await saveCopy(copy);

    const kept = await keptEvents();
    const done = await downloaded();
    let failed = 0;
    for (const event of events.filter((e) => wanted(e, kept))) {
        const signature = JSON.stringify([event.slug, event.config]);
        if (done[event.id] === signature && (await desktop.offline.status(event.slug)).ready) continue;
        const result = await desktop.offline.prepareEvent(event.slug, event).catch(() => ({ ready: false }));
        if (result.ready) done[event.id] = signature; else failed++;
    }
    await setDownloaded(done);

    // The screens change with each website release: save each again once per run of the app, and new events as they appear
    if (desktop.offline.savePages) {
        const saved = new Set<string>(JSON.parse(sessionStorage.getItem('sw-screens-saved') ?? '[]'));
        const missing = [...SCREENS, ...events.filter((e) => wanted(e, kept)).map((e) => `/admin/events/${e.id}`)].filter((p) => !saved.has(p));
        if (missing.length && (await desktop.offline.savePages(missing)).saved === missing.length) {
            sessionStorage.setItem('sw-screens-saved', JSON.stringify([...saved, ...missing]));
        }
    }
    return failed ? `${failed} event${failed > 1 ? 's' : ''} could not be downloaded completely.` : '';
}
