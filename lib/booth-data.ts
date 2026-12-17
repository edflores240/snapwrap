import { supabase } from './supabase';
import { getDesktop } from './desktop';

export interface BoothEvent {
    id: string;
    name: string;
    slug: string;
    date: string;
    description: string;
    is_active: boolean;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    config: any;
}

/** The desktop app has no saved copy of this event, and the network is not reachable */
export class NotPreparedError extends Error {
    constructor() { super('This event is not ready for offline use. Connect to the internet once and open it.'); }
}

async function fetchEventFromNetwork(slug: string): Promise<BoothEvent> {
    const { data, error } = await supabase.from('events').select('*').eq('slug', slug).eq('is_active', true).single();
    if (error) throw error;
    return data as BoothEvent;
}

const withTimeout = <T,>(p: Promise<T>, ms: number): Promise<T> =>
    new Promise((resolve, reject) => {
        const t = setTimeout(() => reject(new Error('The connection is too slow.')), ms);
        p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
    });

/**
 * The booth's event: from the network when it answers, otherwise (desktop app only) from the copy saved by
 * "Prepare for offline". An event the server says does not exist (or is switched off) is never replaced by a
 * saved copy. In a browser this is just the network call, as before.
 */
export async function loadBoothEvent(
    slug: string,
    deps: { fetchEvent?: (slug: string) => Promise<BoothEvent>; timeoutMs?: number } = {},
): Promise<{ event: BoothEvent; source: 'network' | 'pack' }> {
    const fetchEvent = deps.fetchEvent ?? fetchEventFromNetwork;
    // Changed on this computer and not sent yet: that version is the one to show
    if (getDesktop()) {
        const local = await import('./local/copy').then((m) => m.pendingEvent(slug)).catch(() => null);
        if (local && local.is_active) return { event: local as unknown as BoothEvent, source: 'pack' };
    }
    try {
        return { event: await withTimeout(fetchEvent(slug), deps.timeoutMs ?? 6000), source: 'network' };
    } catch (error) {
        const desktop = getDesktop();
        // PGRST116: the query ran and found no such active event
        if (!desktop || (error as { code?: string } | null)?.code === 'PGRST116') throw error;
        const pack = (await desktop.offline.loadEvent(slug).catch(() => null)) as BoothEvent | null;
        if (!pack) throw new NotPreparedError();
        return { event: pack, source: 'pack' };
    }
}

/** Desktop app only: keeps a plain copy of the photo on disk (Documents/SnapWrap/<event>/). Never throws. */
export async function backupPhotoToDisk(slug: string, photoId: string, full: Blob): Promise<void> {
    const desktop = getDesktop();
    if (!desktop) return;
    try {
        await desktop.photos.backup(slug, `${photoId}.jpg`, new Uint8Array(await full.arrayBuffer()));
    } catch { /* the guest's photo is already queued; a missing backup must not get in the way */ }
}
