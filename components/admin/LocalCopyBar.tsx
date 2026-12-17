'use client';

import React, { useEffect, useState } from 'react';
import { getDesktop } from '@/lib/desktop';
import { clearCopy, keptEvents, loadCopy, setKept } from '@/lib/local/copy';
import { syncLocalCopy } from '@/lib/local/sync';
import { readingCopy } from '@/lib/local/source';

/** Desktop app: keeps the computer's copy up to date, and says so when it is what is on screen */
export default function LocalCopyBar({ userId }: { userId: string | undefined }) {
    const [offline, setOffline] = useState(false);
    const [savedAt, setSavedAt] = useState<number | null>(null);
    const [note, setNote] = useState('');

    useEffect(() => {
        if (!getDesktop() || !userId) return;
        let stale = false;
        // Connected to Wi-Fi but the server cannot be reached: the reads say so
        const source = async () => {
            const copy = readingCopy ? await loadCopy().catch(() => null) : null;
            if (stale) return;
            setOffline(readingCopy || navigator.onLine === false);
            if (copy) setSavedAt(copy.savedAt);
        };
        const run = async () => {
            if (navigator.onLine === false) {
                const copy = await loadCopy().catch(() => null);
                if (!stale) { setOffline(true); setSavedAt(copy?.savedAt ?? null); }
                return;
            }
            await source();
            // A copy left by another account is not this one's to show
            const copy = await loadCopy().catch(() => null);
            if (copy && copy.userId !== userId) await clearCopy();
            const said = await syncLocalCopy().catch(() => '');
            if (!stale) setNote(said);
        };
        window.addEventListener('sw-source', source);
        void run();
        const again = setInterval(() => void run(), 10 * 60_000);
        window.addEventListener('online', run);
        window.addEventListener('offline', run);
        return () => { stale = true; clearInterval(again); window.removeEventListener('sw-source', source); window.removeEventListener('online', run); window.removeEventListener('offline', run); };
    }, [userId]);

    if (!offline && !note) return null;
    return (
        <div role="status" className="border-b border-[var(--sw-line)] bg-[var(--sw-surface2)] px-4 py-3 text-sm">
            {offline
                ? <><strong>No internet.</strong> Showing what was saved on this computer{savedAt ? ` ${new Date(savedAt).toLocaleString()}` : ''}. Changes need a connection for now.</>
                : note}
        </div>
    );
}

/** On the event page: keep an older event's designs and pictures on this computer */
export function KeepOnComputer({ eventId }: { eventId: string }) {
    const [kept, setKeptState] = useState<boolean | null>(null);
    useEffect(() => { if (getDesktop()) keptEvents().then((ids) => setKeptState(ids.includes(eventId))); }, [eventId]);
    if (kept === null) return null;
    const toggle = async (next: boolean) => {
        setKeptState(next);
        await setKept(eventId, next);
        if (next) void syncLocalCopy().catch(() => undefined);
    };
    return (
        <label className="flex min-h-11 items-center gap-3 rounded-2xl border border-[var(--sw-line)] bg-[var(--sw-surface)] px-4 py-3 text-sm">
            <input type="checkbox" className="h-5 w-5" checked={kept} onChange={(e) => void toggle(e.target.checked)} />
            <span>Keep on this computer<span className="block text-xs text-[var(--sw-muted)]">Active and upcoming events are kept without ticking this.</span></span>
        </label>
    );
}
