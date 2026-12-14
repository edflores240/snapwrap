'use client';

import { use, useEffect, useState } from 'react';
import Link from 'next/link';
import { CalendarPlus, Check, Clock, Loader2, MapPin, Users, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { migrateToCustomLinks } from '@/lib/auth';
import { messageLinks, type MessageLinks } from '@/lib/message-links';
import MessageButtons from '@/components/booking/MessageButtons';
import { ThemeScript, useSwTheme } from '@/lib/sw-theme';
import { buildIcs, downloadIcs, formatLongDate, formatTime, STATUS_LABEL, type BookingStatus } from '@/lib/booking';

interface BookingView {
    status: BookingStatus;
    service_title: string | null;
    event_date: string;
    start_time: string | null;
    event_type: string | null;
    guest_count: number | null;
    location: string | null;
    client_name: string;
    message: string | null;
    created_at: string;
    business_name: string;
    username: string;
    can_cancel: boolean;
}

const COPY: Record<BookingStatus, { title: string; body: string; tone: string }> = {
    pending: { title: 'Request received', body: 'The business is reviewing your request. You will hear back by email or phone.', tone: '#F59E0B' },
    confirmed: { title: "You're confirmed", body: 'Your date is booked. Add it to your calendar so you do not miss it.', tone: '#22C55E' },
    declined: { title: 'Request declined', body: 'Unfortunately this date is not available. You are welcome to request another one.', tone: '#EF4444' },
    cancelled: { title: 'Booking cancelled', body: 'This booking was cancelled.', tone: '#94A3B8' },
    completed: { title: 'Event completed', body: 'Thank you for choosing us!', tone: '#22C55E' },
};

export default function BookingStatusPage({ params }: { params: Promise<{ token: string }> }) {
    const { token } = use(params);
    useSwTheme();
    const [b, setB] = useState<BookingView | null>(null);
    const [state, setState] = useState<'loading' | 'ok' | 'missing'>('loading');
    const [confirming, setConfirming] = useState(false);
    const [busy, setBusy] = useState(false);
    const [messages, setMessages] = useState<MessageLinks>({});

    useEffect(() => {
        if (!b?.username) return;
        let alive = true;
        supabase.from('profiles').select('social_links, custom_links').eq('username', b.username).maybeSingle().then(({ data }) => {
            if (alive && data) setMessages(messageLinks(migrateToCustomLinks(data.social_links ?? {}, Array.isArray(data.custom_links) ? data.custom_links : [])));
        });
        return () => { alive = false; };
    }, [b?.username]);

    useEffect(() => {
        let alive = true;
        (async () => {
            const valid = /^[0-9a-f-]{36}$/i.test(token);
            if (!valid) { setState('missing'); return; }
            const { data, error } = await supabase.rpc('get_booking_by_token', { p_token: token });
            if (!alive) return;
            if (error || !data) { setState('missing'); return; }
            setB(data as BookingView);
            setState('ok');
        })();
        return () => { alive = false; };
    }, [token]);

    async function cancel() {
        setBusy(true);
        const { data } = await supabase.rpc('cancel_booking_by_token', { p_token: token });
        setBusy(false);
        setConfirming(false);
        if (data && b) setB({ ...b, status: 'cancelled', can_cancel: false });
    }

    const copy = b ? COPY[b.status] : null;

    return (
        <div className="sw-app min-h-dvh flex items-center justify-center px-4 py-10" style={{ background: 'var(--sw-bg)', color: 'var(--sw-ink)' }}>
            <ThemeScript />
            <div className="w-full max-w-md">
                {state === 'loading' && <div className="flex justify-center"><Loader2 className="w-6 h-6 animate-spin" style={{ color: 'var(--sw-muted)' }} /></div>}

                {state === 'missing' && (
                    <div className="text-center">
                        <h1 className="text-xl font-semibold mb-2">Booking not found</h1>
                        <p className="text-sm mb-6" style={{ color: 'var(--sw-muted)' }}>This link is invalid or the booking no longer exists.</p>
                        <Link href="/" className="text-sm font-semibold underline">Go to SnapWrap</Link>
                    </div>
                )}

                {state === 'ok' && b && copy && (
                    <div className="rounded-3xl p-6 sm:p-8" style={{ background: 'var(--sw-surface)', border: '1px solid var(--sw-line)' }}>
                        <div className="flex items-center gap-2 mb-4">
                            <span className="w-2.5 h-2.5 rounded-full" style={{ background: copy.tone }} />
                            <span className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--sw-muted)' }}>{STATUS_LABEL[b.status]}</span>
                        </div>
                        <h1 className="text-2xl font-semibold tracking-tight mb-1">{copy.title}</h1>
                        <p className="text-sm mb-6" style={{ color: 'var(--sw-muted)' }}>{copy.body}</p>

                        <div className="rounded-2xl p-4 space-y-2.5 text-sm mb-6" style={{ background: 'var(--sw-bg)', border: '1px solid var(--sw-line)' }}>
                            <p className="font-semibold text-base">{b.business_name}</p>
                            <p className="flex items-center gap-2"><Clock className="w-4 h-4 shrink-0" style={{ color: 'var(--sw-muted)' }} />
                                {formatLongDate(b.event_date)}{b.start_time ? ` · ${formatTime(b.start_time)}` : ''}</p>
                            {b.service_title && <p className="flex items-center gap-2"><Check className="w-4 h-4 shrink-0" style={{ color: 'var(--sw-muted)' }} />{b.service_title}</p>}
                            {b.location && <p className="flex items-center gap-2"><MapPin className="w-4 h-4 shrink-0" style={{ color: 'var(--sw-muted)' }} />{b.location}</p>}
                            {b.guest_count ? <p className="flex items-center gap-2"><Users className="w-4 h-4 shrink-0" style={{ color: 'var(--sw-muted)' }} />{b.guest_count} guests</p> : null}
                        </div>

                        <div className="flex flex-col gap-2.5">
                            {(b.status === 'confirmed' || b.status === 'pending') && (
                                <button type="button" onClick={() => downloadIcs('booking.ics', buildIcs({
                                    uid: token, title: `${b.business_name}${b.service_title ? ` — ${b.service_title}` : ''}`,
                                    date: b.event_date, startTime: b.start_time, location: b.location,
                                    description: b.status === 'pending' ? 'Pending confirmation' : undefined,
                                }))}
                                    className="rounded-full py-3 text-sm font-semibold flex items-center justify-center gap-2 active:scale-[0.98] transition-transform"
                                    style={{ background: 'var(--sw-primary)', color: 'var(--sw-primary-ink)' }}>
                                    <CalendarPlus className="w-4 h-4" /> Add to calendar
                                </button>
                            )}
                            {b.can_cancel && !confirming && (
                                <button type="button" onClick={() => setConfirming(true)}
                                    className="rounded-full py-3 text-sm font-semibold" style={{ border: '1px solid var(--sw-line)' }}>Cancel booking</button>
                            )}
                            {b.can_cancel && confirming && (
                                <div className="rounded-2xl p-4 text-sm" style={{ border: '1px solid var(--sw-line)' }}>
                                    <p className="mb-3">Cancel this booking? This cannot be undone.</p>
                                    <div className="flex gap-2">
                                        <button type="button" onClick={cancel} disabled={busy}
                                            className="flex-1 rounded-full py-2.5 font-semibold text-white flex items-center justify-center gap-1.5 disabled:opacity-60" style={{ background: '#DC2626' }}>
                                            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <X className="w-4 h-4" />} Yes, cancel
                                        </button>
                                        <button type="button" onClick={() => setConfirming(false)} className="flex-1 rounded-full py-2.5 font-semibold" style={{ border: '1px solid var(--sw-line)' }}>Keep it</button>
                                    </div>
                                </div>
                            )}
                            <MessageButtons links={messages} accent="var(--sw-primary)" accentContrast="var(--sw-primary-ink)" className="justify-center" />
                            <Link href={`/u/${b.username}`} className="text-center text-sm py-2" style={{ color: 'var(--sw-muted)' }}>View {b.business_name}</Link>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
