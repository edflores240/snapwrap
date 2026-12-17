'use client';

import React, { useEffect, useState } from 'react';
import { getDesktop } from '@/lib/desktop';
import { clearCopy, keptEvents, loadCopy, renamePending, setKept } from '@/lib/local/copy';
import type { LocalCopy } from '@/lib/local/answer';
import { syncLocalCopy } from '@/lib/local/sync';
import { readingCopy } from '@/lib/local/source';

/** Desktop app: keeps the computer's copy up to date, and says so when it is what is on screen */
export default function LocalCopyBar({ userId }: { userId: string | undefined }) {
    const [offline, setOffline] = useState(false);
    const [savedAt, setSavedAt] = useState<number | null>(null);
    const [note, setNote] = useState('');
    const [waiting, setWaiting] = useState<{ id: string; name: string; slug: string; problem?: string }[]>([]);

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
        const count = async () => {
            const copy: LocalCopy | null = await loadCopy().catch(() => null);
            if (stale) return;
            setWaiting(Object.entries(copy?.pending ?? {}).map(([id, change]) => {
                const event = copy!.events.find((e) => e.id === id);
                return { id, name: String(event?.name ?? ''), slug: String(event?.slug ?? ''), problem: change.problem };
            }));
        };
        let soon: ReturnType<typeof setTimeout> | undefined;
        // a change was made here: show it, and send it shortly if there is a connection
        const changed = () => { void count(); clearTimeout(soon); soon = setTimeout(() => void run(), 2000); };
        const run = async () => {
            if (navigator.onLine === false) {
                const copy = await loadCopy().catch(() => null);
                if (!stale) { setOffline(true); setSavedAt(copy?.savedAt ?? null); }
                await count();
                return;
            }
            await source();
            // A copy left by another account is not this one's to show
            const copy = await loadCopy().catch(() => null);
            if (copy && copy.userId !== userId) await clearCopy();
            const said = await syncLocalCopy().catch(() => '');
            if (!stale) setNote(said);
            await count();
        };
        window.addEventListener('sw-source', source);
        void run();
        window.addEventListener('sw-pending', changed);
        window.addEventListener('sw-settled', count);
        // with changes waiting, look for the connection often: Wi-Fi can return without the computer saying so
        let since = 0;
        const again = setInterval(async () => {
            since += 30;
            const copy = await loadCopy().catch(() => null);
            if (since >= 600 || Object.keys(copy?.pending ?? {}).length) { since = 0; void run(); }
        }, 30_000);
        window.addEventListener('online', run);
        window.addEventListener('offline', run);
        return () => { stale = true; clearInterval(again); clearTimeout(soon); window.removeEventListener('sw-pending', changed); window.removeEventListener('sw-settled', count); window.removeEventListener('sw-source', source); window.removeEventListener('online', run); window.removeEventListener('offline', run); };
    }, [userId]);

    if (!offline && !note && !waiting.length) return null;
    return (
        <div role="status" className="space-y-2 border-b border-[var(--sw-line)] bg-[var(--sw-surface2)] px-4 py-3 text-sm">
            {offline && <p><strong>No internet.</strong> Showing what was saved on this computer{savedAt ? ` ${new Date(savedAt).toLocaleString()}` : ''}. Events and designs you create or change here are sent when you are back online.</p>}
            {waiting.length > 0 && <p>{waiting.length} event{waiting.length > 1 ? 's' : ''} waiting to sync.</p>}
            {waiting.map((w) => w.problem === 'link' ? (
                <form key={w.id} className="flex flex-wrap items-center gap-2" onSubmit={async (e) => {
                    e.preventDefault();
                    const typed = new FormData(e.currentTarget).get('slug') as string;
                    const slug = typed.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-+|-+$)/g, '').slice(0, 120);
                    if (!slug || slug === w.slug) return;
                    await renamePending(w.id, slug);
                    window.dispatchEvent(new Event('sw-pending'));
                }}>
                    <label htmlFor={`slug-${w.id}`}>The link “{w.slug}” for “{w.name}” is already taken. New link:</label>
                    <input id={`slug-${w.id}`} name="slug" defaultValue={`${w.slug}-2`} className="min-h-11 rounded-lg border border-[var(--sw-line)] bg-[var(--sw-surface)] px-3" />
                    <button type="submit" className="min-h-11 rounded-lg border border-[var(--sw-line)] bg-[var(--sw-surface)] px-4 font-semibold">Use this link</button>
                </form>
            ) : w.problem === 'plan' ? (
                <p key={w.id}>“{w.name}” is waiting: both free events are used. Get an event pass or Pro under Plan &amp; invites.</p>
            ) : w.problem && !offline ? (
                <p key={w.id}>“{w.name}” could not be sent yet. Trying again shortly.</p>
            ) : null)}
            {note && !offline && <p>{note}</p>}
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
