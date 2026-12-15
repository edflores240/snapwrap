'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ChevronRight, ExternalLink, Plus, QrCode } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAdmin } from '../layout';
import ShareSheet from '@/components/admin/ShareSheet';
import { daysUntil, fetchAdminEvents, formatDay, soonLabel, type AdminEvent } from '@/lib/admin-events';

interface RecentPhoto { id: string; event_id: string; image_url: string | null; thumb_url?: string | null }

const card = 'rounded-2xl bg-[var(--sw-surface)] border border-[var(--sw-line)]';

export default function AdminDashboard() {
    const { profile, pendingBookingCount } = useAdmin();
    const [events, setEvents] = useState<AdminEvent[]>([]);
    const [photoCount, setPhotoCount] = useState(0);
    const [recent, setRecent] = useState<RecentPhoto[]>([]);
    const [loading, setLoading] = useState(true);
    const [failed, setFailed] = useState(false);
    const [sharing, setSharing] = useState(false);

    useEffect(() => {
        (async () => {
            try {
                const { data: { user } } = await supabase.auth.getUser();
                if (!user) return;
                const [list, { count }, { data: photos }] = await Promise.all([
                    fetchAdminEvents(user.id),
                    supabase.from('photos').select('*', { count: 'exact', head: true }).eq('user_id', user.id),
                    supabase.from('photos').select('id, event_id, image_url, thumb_url').eq('user_id', user.id)
                        .order('created_at', { ascending: false }).limit(8),
                ]);
                setEvents(list);
                setPhotoCount(count ?? 0);
                setRecent((photos ?? []) as RecentPhoto[]);
            } catch (error) {
                console.error('Error loading home:', error);
                setFailed(true);
            } finally {
                setLoading(false);
            }
        })();
    }, []);

    if (loading) {
        return (
            <div className="flex items-center justify-center h-[60vh]" role="status" aria-label="Loading">
                <div className="w-6 h-6 border-2 border-[var(--sw-line2)] border-t-[var(--sw-ink)] rounded-full animate-spin" />
            </div>
        );
    }

    // The soonest event still to come
    const next = events
        .filter(e => e.is_active && daysUntil(e.date) >= 0)
        .sort((a, b) => daysUntil(a.date) - daysUntil(b.date))[0];

    return (
        <div>
            <p className="text-sm text-[var(--sw-muted)] truncate">{profile?.business_name || profile?.username}</p>
            <h1 className="text-3xl md:text-4xl sw-heading mb-5 md:mb-8">Home</h1>

            {failed && <p role="alert" className={`${card} p-4 mb-4 text-sm`}>Your events could not be loaded. Check your connection and reload the page.</p>}

            <div className="grid gap-4 lg:grid-cols-5 lg:gap-6 lg:items-start">
                <div className="space-y-4 lg:col-span-3 min-w-0">
                    {next ? (
                        <section aria-label="Next event" className="rounded-3xl p-5 md:p-7 text-white bg-[linear-gradient(150deg,#2b2b33,#111114_60%,#2f3a12)]">
                            <span className="inline-block rounded-full bg-[var(--sw-accent)] text-[var(--sw-accent-ink)] px-3 py-1 text-xs font-bold">
                                {soonLabel(daysUntil(next.date)) ?? 'Next event'}
                            </span>
                            <Link href={`/admin/events/${next.id}`} className="block mt-3">
                                <h2 className="text-2xl md:text-3xl font-semibold tracking-tight leading-tight break-words">{next.name}</h2>
                                <p className="mt-1 text-sm text-white/70 line-clamp-1">
                                    {formatDay(next.date, true)}{next.description ? ` · ${next.description}` : ''}
                                </p>
                            </Link>
                            <div className="mt-4 grid grid-cols-2 gap-2 max-w-md">
                                <a href={`/e/${next.slug}`} target="_blank" rel="noreferrer" className="min-h-12 rounded-xl bg-[#fff] text-[#111114] text-sm font-bold flex items-center justify-center gap-2">
                                    Launch booth <ExternalLink size={15} />
                                </a>
                                <button onClick={() => setSharing(true)} className="min-h-12 rounded-xl bg-white/15 text-sm font-bold flex items-center justify-center gap-2">
                                    <QrCode size={16} /> Share QR
                                </button>
                            </div>
                        </section>
                    ) : !failed && (
                        <section className={`${card} p-6 text-center`}>
                            <h2 className="text-lg font-semibold tracking-tight">No upcoming events</h2>
                            <p className="mt-1 text-sm text-[var(--sw-muted)]">Create one and its booth is ready to launch.</p>
                            <Link href="/admin/events/new" className="mt-4 inline-flex min-h-12 items-center gap-2 rounded-xl bg-[var(--sw-primary)] text-[var(--sw-primary-ink)] px-6 text-sm font-bold">
                                <Plus size={17} /> New event
                            </Link>
                        </section>
                    )}

                    {pendingBookingCount > 0 && (
                        <Link href="/admin/bookings" className={`${card} flex items-center gap-3 p-4`}>
                            <span className="w-2.5 h-2.5 rounded-full bg-amber-500 shrink-0" />
                            <span className="min-w-0">
                                <span className="block text-sm font-semibold">{pendingBookingCount === 1 ? '1 booking is waiting' : `${pendingBookingCount} bookings are waiting`}</span>
                                <span className="block text-sm text-[var(--sw-muted)]">Confirm or decline {pendingBookingCount === 1 ? 'it' : 'them'}</span>
                            </span>
                            <ChevronRight size={20} className="ml-auto text-[var(--sw-muted2)] shrink-0" />
                        </Link>
                    )}

                    <div className="grid grid-cols-3 gap-2 md:gap-3">
                        {([
                            ['Events', events.length, '/admin/events'],
                            ['Photos', photoCount, '/admin/events'],
                            ['Requests', pendingBookingCount, '/admin/bookings'],
                        ] as const).map(([label, value, href]) => (
                            <Link key={label} href={href} className={`${card} p-3 md:p-4`}>
                                <span className="block text-2xl md:text-3xl font-semibold tracking-tight tabular-nums">{failed ? '–' : value}</span>
                                <span className="block text-sm text-[var(--sw-muted)]">{label}</span>
                            </Link>
                        ))}
                    </div>
                </div>

                <section className="lg:col-span-2 min-w-0 mt-2 lg:mt-0">
                    <div className="flex items-center justify-between mb-2">
                        <h2 className="text-base font-semibold tracking-tight">Latest photos</h2>
                        <Link href="/admin/events" className="min-h-10 flex items-center text-sm font-medium text-[var(--sw-muted)]">See all</Link>
                    </div>
                    {recent.length === 0 ? (
                        <p className={`${card} border-dashed p-6 text-center text-sm text-[var(--sw-muted)]`}>Photos from your booths show up here.</p>
                    ) : (
                        <div className="grid grid-cols-4 lg:grid-cols-3 xl:grid-cols-4 gap-2">
                            {recent.map(photo => (
                                <Link key={photo.id} href={`/admin/events/${photo.event_id}`} className="block aspect-[3/4] rounded-xl overflow-hidden bg-[var(--sw-surface2)]">
                                    {(photo.thumb_url || photo.image_url) && (
                                        <img src={photo.thumb_url || photo.image_url!} loading="lazy" className="w-full h-full object-cover"
                                            alt={`Photo from ${events.find(e => e.id === photo.event_id)?.name ?? 'an event'}`} />
                                    )}
                                </Link>
                            ))}
                        </div>
                    )}
                </section>
            </div>

            {sharing && next && <ShareSheet event={next} onClose={() => setSharing(false)} />}
        </div>
    );
}
