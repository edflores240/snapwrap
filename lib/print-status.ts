/**
 * What the printer is doing, for the "Printing…" indicator. A job is "sending" while the app hands it over, then
 * "printing" for as long as the printer still has jobs waiting (the desktop app can ask the system). The booth
 * stays usable meanwhile: nothing here blocks anything.
 */
export interface PrintStatus {
    /** Jobs being handed to the printer right now */
    sending: number;
    /** Jobs the printer accepted whose queue is still being watched */
    watching: number;
    /** Jobs the printer last reported waiting (null: unknown) */
    queued: number | null;
    /** The last job that failed, until dismissed or a new job starts */
    error: string | null;
    /** Everything just finished (shown for a moment) */
    finished: boolean;
}

/** printer / before: the printer that took the job and the ids of the jobs already in its queue (null: not known) */
type JobResult = { ok: true; printer?: string | null; before?: string[] | null } | { ok: false; message: string };

/** What the tracker reports for every finished job (for the statistics) */
export interface JobRecord { at: number; copies: number; printer: string | null; event: string | null; sendMs: number | null; printMs: number | null; ok: boolean }
export interface JobMeta { copies: number; event?: string | null }

export function createPrintTracker(opts: { onJob?: (record: JobRecord) => void; pollQueue?: (printer: string | null, before: string[] | null) => Promise<number | null>; pollMs?: number; maxWatchMs?: number } = {}) {
    const pollMs = opts.pollMs ?? 2000;
    const maxWatchMs = opts.maxWatchMs ?? 5 * 60_000;
    let state: PrintStatus = { sending: 0, watching: 0, queued: null, error: null, finished: false };
    const listeners = new Set<() => void>();
    let finishTimer: ReturnType<typeof setTimeout> | null = null;

    const set = (patch: Partial<PrintStatus>) => { state = { ...state, ...patch }; listeners.forEach((l) => l()); };
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

    /** Resolves true when the printer's queue emptied (so the print time is known), false when we could not tell */
    async function watch(printer: string | null, before: string[] | null): Promise<boolean> {
        const poll = opts.pollQueue;
        if (!poll) return false;
        set({ watching: state.watching + 1 });
        const start = Date.now();
        let empty = 0;
        let completed = false;
        try {
            // The job takes a moment to show in the queue: an empty queue counts only when it stays empty
            while (Date.now() - start < maxWatchMs) {
                await sleep(pollMs);
                const jobs = await poll(printer, before).catch(() => null);
                if (jobs === null) break;
                set({ queued: jobs });
                empty = jobs === 0 ? empty + 1 : 0;
                if (empty >= 2) { completed = true; break; }
            }
        } finally {
            const watching = state.watching - 1;
            set({ watching, ...(watching === 0 ? { queued: null } : {}) });
            if (watching === 0 && state.sending === 0 && !state.error) {
                set({ finished: true });
                if (finishTimer) clearTimeout(finishTimer);
                finishTimer = setTimeout(() => set({ finished: false }), 3000);
            }
        }
        return completed;
    }

    return {
        get: () => state,
        subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },
        dismissError() { set({ error: null }); },
        async track<R extends JobResult>(job: Promise<R>, meta: JobMeta = { copies: 1 }): Promise<R> {
            const startedAt = Date.now();
            set({ sending: state.sending + 1, error: null, finished: false });
            const result = await job;
            set({ sending: state.sending - 1, ...(result.ok ? {} : { error: result.message }) });
            const sendMs = Date.now() - startedAt;
            const report = (printMs: number | null) => opts.onJob?.({ at: startedAt, copies: meta.copies, printer: result.ok ? result.printer ?? null : null, event: meta.event ?? null, sendMs: result.ok ? sendMs : null, printMs, ok: result.ok });
            if (result.ok && 'printer' in result) void watch(result.printer ?? null, result.before ?? null).then((done) => report(done ? Date.now() - startedAt : null));
            else report(null);
            return result;
        },
    };
}
