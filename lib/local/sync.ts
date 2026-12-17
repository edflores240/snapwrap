// Desktop app, with internet: saves a fresh copy of the account and downloads what events need to run.
import { supabase } from '../supabase';
import { copyAnswers } from './source';
import { getDesktop } from '../desktop';
import { daysUntil } from '../admin-events';
import { downloaded, keptEvents, loadCopy, saveCopy, setDownloaded } from './copy';
import { externalizeDataUrls } from '../config-assets';
import { myPlan } from '../plans';
import { pushPending, settle, type Remote } from './push';
import { retryUploadsNow } from '../upload-queue';
import { saveFonts } from './fonts';
import type { LocalCopy } from './answer';

type Row = Record<string, unknown> & { id: string; slug: string; date: string; is_active: boolean; config?: unknown };
const PHOTO = 'id, event_id, user_id, image_url, thumb_url, created_at, is_published';
// the all-zero event is the empty screen that events made offline are shown with
// and the same for its booth
const SCREENS = ['/e/sw-offline-shell', '/admin/events/00000000-0000-0000-0000-000000000000', '/admin/dashboard', '/admin/events', '/admin/events/new', '/admin/templates/new', '/admin/settings'];

/** Switched on and not long past, or asked for by the operator */
const wanted = (e: Row, kept: string[]) => kept.includes(e.id) || (e.is_active && (!e.date || daysUntil(e.date) >= -7));

/** Events are read and written on the server itself here, past whatever is still waiting */
const DIRECT = ['x-sw-direct', '1'] as const;
const server: Remote = {
    get: async (id) => {
        const { data, error } = await supabase.from('events').select('*').eq('id', id).setHeader(...DIRECT).maybeSingle();
        if (error) throw error;
        return data;
    },
    insert: async (row) => {
        const { error } = await supabase.from('events').insert([row]).setHeader(...DIRECT);
        if (error) throw error;
    },
    update: async (id, values) => {
        const { data, error } = await supabase.from('events').update(values).eq('id', id).select('id').setHeader(...DIRECT);
        if (error) throw error;
        if (!data?.length) throw new Error('The change was not accepted.');
    },
    prepare: async (config, slug) => (await externalizeDataUrls(config, slug)).value,
};

/** One run at a time; a call that arrives during a run gets another one after it */
function oneAtATime(work: () => Promise<string>) {
    let running: Promise<string> | null = null;
    let again = false;
    return () => {
        if (running) { again = true; return running; }
        running = (async () => {
            let note = '';
            do { again = false; note = (await work()) || note; } while (again);
            return note;
        })().finally(() => { running = null; });
        return running;
    };
}

/** Sending is quick and downloading can take minutes, so neither waits for the other */
const sendWaiting = oneAtATime(send);
const downloadFresh = oneAtATime(download);

/** Returns a short note for the operator. Safe to call often. */
export async function syncLocalCopy(): Promise<string> {
    const sent = await sendWaiting();
    const downloaded = await downloadFresh();
    return [sent, downloaded].filter(Boolean).join(' ');
}

async function signedIn() {
    if (!getDesktop() || navigator.onLine === false) return null;
    const { data: { session } } = await supabase.auth.getSession();
    return session?.user.id ?? null;
}

async function send(): Promise<string> {
    const userId = await signedIn();
    if (!userId) return '';
    const notes: string[] = [];
    const waiting = await loadCopy().catch(() => null);
    if (waiting?.userId === userId && Object.keys(waiting.pending ?? {}).length) {
        const results = await pushPending(waiting, server);
        // read again: something may have changed while this was being sent
        await saveCopy(settle((await loadCopy()) ?? waiting, results));
        // show a taken link or a sent event right away
        window.dispatchEvent(new Event('sw-settled'));
        for (const r of results) {
            if (r.problem === 'deleted') notes.push(`“${r.name}” was deleted on the web, so the changes made here were dropped.`);
            else if (r.clashed) notes.push(`“${r.name}” was also changed on the web in the same place. This computer’s version was kept.`);
        }
    }
    // photos taken offline that were waiting for a connection, or for their event, can go now
    retryUploadsNow();
    return notes.join(' ');
}

async function download(): Promise<string> {
    const desktop = getDesktop();
    const userId = await signedIn();
    if (!desktop || !userId) return '';
    const copyAnswersBefore = copyAnswers;
    const notes: string[] = [];

    const need = <T,>(r: { data: T; error: unknown }) => { if (r.error) throw r.error; return r.data; };

    const profile = need(await supabase.from('profiles').select('*').eq('id', userId).single());
    let events = need(await supabase.from('events').select('*').eq('user_id', userId).order('created_at', { ascending: false }).setHeader(...DIRECT)) as unknown as Row[];
    const latest = await supabase.from('photos').select(PHOTO, { count: 'exact' }).eq('user_id', userId).order('created_at', { ascending: false }).limit(8);
    need(latest);
    const photos = new Map<string, Record<string, unknown>>((latest.data ?? []).map((p) => [p.id as string, p]));
    const eventPhotoCounts: Record<string, number> = {};
    for (const event of events) {
        const r = await supabase.from('photos').select(PHOTO, { count: 'exact' }).eq('event_id', event.id).order('created_at', { ascending: false }).limit(4);
        need(r);
        eventPhotoCounts[event.id] = r.count ?? 0;
        for (const p of r.data ?? []) photos.set(p.id as string, p);
    }
    const copy: LocalCopy = { userId, savedAt: Date.now(), profile: profile as Record<string, unknown>, events, photos: [...photos.values()], eventPhotoCounts, userPhotoCount: latest.count ?? 0 };
    // The server dropped out part way: what was read came from the old copy, so leave that as it is
    if (copyAnswers !== copyAnswersBefore) return '';
    // What is still waiting stays as it is here
    const plan = await myPlan();
    // read last, so that nothing changed here gets overwritten
    const current = await loadCopy();
    const pending = current?.userId === userId ? current.pending ?? {} : {};
    const mine = (current?.events ?? []).filter((e) => pending[String(e.id)]) as unknown as Row[];
    events = [...mine.filter((m) => !events.some((e) => e.id === m.id)), ...events.map((e) => mine.find((m) => m.id === e.id) ?? e)];
    await saveCopy({ ...copy, events, pending, eventsLeft: plan ? plan.events_left : current?.eventsLeft ?? null });

    const kept = await keptEvents();
    const done = await downloaded();
    let failed = 0;
    // an event the server does not have yet cannot be downloaded for the booth
    for (const event of events.filter((e) => wanted(e, kept) && !pending[e.id])) {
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
    void saveFonts(events).catch(() => undefined);

    if (failed) notes.push(`${failed} event${failed > 1 ? 's' : ''} could not be downloaded completely.`);
    return notes.join(' ');
}
