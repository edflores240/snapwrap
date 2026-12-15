import { collectUrls, type createPackStore } from './offline-pack.ts';

type PackStore = ReturnType<typeof createPackStore>;

export interface PrepareDeps {
    packs: PackStore;
    /** Downloads one address through the cache; ok means it is now on disk (or does not need to be) */
    fetchUrl(url: string): Promise<{ ok: boolean; bytes: number }>;
    /** Opens the booth page in a hidden window so its scripts and fonts are recorded */
    warmBoothPage(slug: string): Promise<{ ok: boolean }>;
    /** What is really on disk for offline use (the booth page and scripts are not in the per-file sizes) */
    totalBytes?(): number;
    /** The booth page's own HTML is really on disk (a loaded 404/500 page is not saved) */
    boothPageSaved?(slug: string): boolean;
}

export interface PrepareResult { ready: boolean; bytes: number; failed: string[] }

const CONCURRENCY = 4;

/**
 * Makes one event usable offline: keeps its data, downloads every file it refers to, warms the booth page, and
 * only reports "ready" if all of that worked. A half-done pack is saved as not ready, with what failed.
 */
export async function prepareEvent(deps: PrepareDeps, slug: string, event: Record<string, unknown>): Promise<PrepareResult> {
    const urls = collectUrls(event);
    const failed: string[] = [];
    let bytes = 0;

    let next = 0;
    const worker = async () => {
        while (next < urls.length) {
            const url = urls[next++];
            try {
                const r = await deps.fetchUrl(url);
                if (r.ok) bytes += r.bytes; else failed.push(url);
            } catch { failed.push(url); }
        }
    };
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, urls.length) }, worker));

    const warm = await deps.warmBoothPage(slug).catch(() => ({ ok: false }));
    if (!warm.ok || (deps.boothPageSaved && !deps.boothPageSaved(slug))) failed.push('booth page');

    if (deps.totalBytes) bytes = deps.totalBytes();
    const ready = failed.length === 0;
    // Keep the order of the event's own addresses so the list is stable
    failed.sort((a, b) => urls.indexOf(a) - urls.indexOf(b));
    deps.packs.save(slug, { event, urls, ready, failed, preparedAt: Date.now(), bytes });
    return { ready, bytes, failed };
}
