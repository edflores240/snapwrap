'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ExternalLink, Eye, Lock, MoreHorizontal, Plus, QrCode, Search, Settings2, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { deleteUnsent } from '@/lib/local/copy';
import { listQueuedPhotos, removeQueuedPhoto } from '@/lib/upload-queue';
import { deleteEventCompletely } from '@/lib/event-cleanup';
import Sheet, { sheetRow } from '@/components/admin/Sheet';
import ShareSheet from '@/components/admin/ShareSheet';
import { daysUntil, fetchAdminEvents, fetchCover, formatDay, soonLabel, type AdminEvent, type EventCover } from '@/lib/admin-events';

type Tab = 'upcoming' | 'past' | 'all';

const primary = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[var(--sw-primary)] text-[var(--sw-primary-ink)] px-5 text-sm font-bold';

export default function EventsPage() {
    const [events, setEvents] = useState<AdminEvent[]>([]);
    const [covers, setCovers] = useState<Record<string, EventCover>>({});
    const [loading, setLoading] = useState(true);
    const [failed, setFailed] = useState(false);
    const [tab, setTab] = useState<Tab | null>(null);
    const [search, setSearch] = useState('');
    const [menuFor, setMenuFor] = useState<AdminEvent | null>(null);
    const [sharing, setSharing] = useState<AdminEvent | null>(null);
    const [deletingId, setDeletingId] = useState<string | null>(null);

    useEffect(() => {
        (async () => {
            try {
                const { data: { user } } = await supabase.auth.getUser();
                if (!user) return;
                const list = await fetchAdminEvents(user.id);
                setEvents(list);
                // Photos arrive one event at a time, so the list never waits for them
                list.forEach(event => fetchCover(event.id).then(cover => setCovers(prev => ({ ...prev, [event.id]: cover }))));
            } catch (error) {
                console.error('Error fetching events:', error);
                setFailed(true);
            } finally {
                setLoading(false);
            }
        })();
    }, []);

    const handleDelete = async (event: AdminEvent) => {
        setMenuFor(null);
        const { count } = await supabase.from('photos').select('*', { count: 'exact', head: true }).eq('event_id', event.id);
        const photos = count ?? 0;
        const ok = confirm(
            `Delete "${event.name}"?\n\n` +
            `This permanently removes the event, its ${photos} photo${photos === 1 ? '' : 's'} (including stored files), ` +
            `its templates and all its settings. This cannot be undone.`,
        );
        if (!ok) return;

        setDeletingId(event.id);
        try {
            if (await deleteUnsent(event.id)) {
                // its photos have nowhere to go now; the copies in Documents stay
                for (const photo of await listQueuedPhotos(event.id)) await removeQueuedPhoto(photo.id);
            } else await deleteEventCompletely(event);
            setEvents(prev => prev.filter(e => e.id !== event.id));
        } catch (error) {
            console.error('Error deleting event:', error);
            alert(`Failed to delete event: ${error instanceof Error ? error.message : 'unknown error'}`);
        } finally {
            setDeletingId(null);
        }
    };

    const toggleVisibility = async (event: AdminEvent) => {
        setMenuFor(null);
        const next = event.visibility === 'private' ? 'public' : 'private';
        const { error } = await supabase.from('events').update({ visibility: next }).eq('id', event.id);
        if (error) {
            alert(error.code === '42703' ? 'Run the latest database migration to enable event privacy.' : error.message);
            return;
        }
        setEvents(prev => prev.map(e => (e.id === event.id ? { ...e, visibility: next } : e)));
    };

    const upcoming = events.filter(e => daysUntil(e.date) >= 0).sort((a, b) => daysUntil(a.date) - daysUntil(b.date));
    const past = events.filter(e => daysUntil(e.date) < 0).sort((a, b) => daysUntil(b.date) - daysUntil(a.date));
    // Open on what is coming up, or on everything when nothing is
    const active: Tab = tab ?? (upcoming.length ? 'upcoming' : 'all');
    const query = search.trim().toLowerCase();
    // A search looks through every event, whichever tab is open
    const shown = query
        ? events.filter(e => `${e.name} ${e.slug}`.toLowerCase().includes(query))
        : active === 'upcoming' ? upcoming : active === 'past' ? past : [...upcoming, ...past];

    return (
        <div>
            <div className="flex items-center justify-between gap-3 mb-4 md:mb-6">
                <h1 className="text-3xl md:text-4xl sw-heading">Events</h1>
                <Link href="/admin/events/new" className={`${primary} !hidden lg:!inline-flex`}><Plus size={17} /> New event</Link>
            </div>

            <div className="flex flex-col md:flex-row gap-2 md:gap-3 mb-4 md:mb-6">
                <label className="relative block flex-1">
                    <Search size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--sw-muted2)] pointer-events-none" />
                    <input type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search events" aria-label="Search events"
                        className="w-full h-11 rounded-xl border pl-10 pr-3 text-base md:text-sm" />
                </label>
                <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[var(--sw-surface2)] md:w-72">
                    {(['upcoming', 'past', 'all'] as const).map(value => (
                        <button key={value} onClick={() => { setTab(value); setSearch(''); }} aria-pressed={!query && active === value}
                            className={`min-h-9 rounded-lg text-sm font-semibold capitalize ${!query && active === value ? 'bg-[var(--sw-surface)] shadow-sm' : 'text-[var(--sw-muted)]'}`}>
                            {value}
                        </button>
                    ))}
                </div>
            </div>

            {loading ? (
                <div className="grid gap-2 md:gap-4 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" role="status" aria-label="Loading events">
                    {[1, 2, 3, 4].map(i => <div key={i} className="h-[84px] md:h-60 rounded-2xl bg-[var(--sw-surface2)] animate-pulse" />)}
                </div>
            ) : failed ? (
                <p role="alert" className="rounded-2xl border border-[var(--sw-line)] bg-[var(--sw-surface)] p-6 text-center text-sm">
                    Your events could not be loaded. Check your connection and reload the page.
                </p>
            ) : shown.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[var(--sw-line2)] p-8 text-center">
                    <p className="text-sm text-[var(--sw-muted)] mb-4">
                        {query ? `No event matches “${search.trim()}”.` : events.length === 0 ? 'No events yet.' : `No ${active} events.`}
                    </p>
                    {!query && <Link href="/admin/events/new" className={primary}><Plus size={17} /> New event</Link>}
                </div>
            ) : (
                <ul className="grid gap-2 md:gap-4 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                    {shown.map(event => {
                        const cover = covers[event.id];
                        const color = event.boothSettings?.themeColor || '#6b6b73';
                        const badge = !event.is_active ? 'Archived' : event.visibility === 'private' ? 'Only me' : soonLabel(daysUntil(event.date));
                        const count = cover ? (cover.count === 0 ? 'no photos yet' : `${cover.count} photo${cover.count === 1 ? '' : 's'}`) : '';
                        return (
                            <li key={event.id} className={`relative rounded-2xl bg-[var(--sw-surface)] border border-[var(--sw-line)] overflow-hidden transition-shadow [@media(hover:hover)]:hover:shadow-lg ${deletingId === event.id ? 'opacity-50 pointer-events-none' : ''}`}>
                                <Link href={`/admin/events/${event.id}`} className="flex items-center gap-3 p-2.5 pr-12 md:block md:p-0">
                                    <div className="relative shrink-0 w-16 h-16 rounded-xl md:w-full md:h-44 md:rounded-none overflow-hidden"
                                        style={{ background: `linear-gradient(150deg, ${color}55, ${color}cc)` }}>
                                        {cover?.url && <img src={cover.url} alt="" loading="lazy" className="w-full h-full object-cover" />}
                                        {badge && <span className="hidden md:inline-block absolute top-2.5 left-2.5 rounded-full bg-[#fff] text-[#111114] px-2.5 py-1 text-xs font-bold">{badge}</span>}
                                    </div>
                                    <div className="min-w-0 md:px-4 md:py-3 md:pr-12">
                                        <h2 className="text-[15px] font-semibold tracking-tight leading-snug line-clamp-2 md:line-clamp-1">{event.name}</h2>
                                        <p className="mt-0.5 text-sm text-[var(--sw-muted)] truncate">{[formatDay(event.date), count].filter(Boolean).join(' · ')}</p>
                                        {badge && <p className="md:hidden mt-0.5 text-xs font-bold">{badge}</p>}
                                    </div>
                                </Link>
                                <button onClick={() => setMenuFor(event)} aria-label={`Options for ${event.name}`} aria-haspopup="dialog"
                                    className="absolute right-1 top-1/2 -translate-y-1/2 md:top-auto md:bottom-2 md:translate-y-0 w-11 h-11 grid place-items-center rounded-full text-[var(--sw-muted)] hover:bg-[var(--sw-surface2)]">
                                    <MoreHorizontal size={20} />
                                </button>
                            </li>
                        );
                    })}
                </ul>
            )}

            {menuFor && (
                <Sheet title={menuFor.name} onClose={() => setMenuFor(null)}>
                    <Link href={`/admin/events/${menuFor.id}`} className={sheetRow}><Settings2 size={19} /> Manage event</Link>
                    <a href={`/e/${menuFor.slug}`} target="_blank" rel="noreferrer" className={sheetRow} onClick={() => setMenuFor(null)}><ExternalLink size={19} /> Launch booth</a>
                    <button className={sheetRow} onClick={() => { setSharing(menuFor); setMenuFor(null); }}><QrCode size={19} /> Share QR</button>
                    <button className={sheetRow} onClick={() => toggleVisibility(menuFor)}>
                        {menuFor.visibility === 'private' ? <><Eye size={19} /> Show on my public page</> : <><Lock size={19} /> Hide from my public page</>}
                    </button>
                    <button className={`${sheetRow} text-red-500 border-t border-[var(--sw-line)] mt-2`} onClick={() => handleDelete(menuFor)}><Trash2 size={19} /> Delete event</button>
                </Sheet>
            )}
            {sharing && <ShareSheet event={sharing} onClose={() => setSharing(null)} />}
        </div>
    );
}
