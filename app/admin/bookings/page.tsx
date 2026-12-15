'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { CalendarCheck, Check, Copy, ExternalLink, Loader2, Mail, Phone, Plus, Settings2, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAdmin } from '../layout';
import MonthCalendar from '@/components/booking/MonthCalendar';
import {
    formatLongDate, formatShortDate, normalizeBookingSettings, STATUS_LABEL, ymd,
    type BookingRow, type BookingSettings, type BookingStatus,
} from '@/lib/booking';
import Select from '@/components/ui/Select';

const input = 'h-11 w-full rounded-xl border border-[var(--sw-line)] bg-[var(--sw-surface)] px-3.5 text-sm text-[var(--sw-ink)] outline-none transition-colors placeholder:text-[var(--sw-muted2)] focus:border-[var(--sw-ink)]';
const btn = 'inline-flex h-10 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition-[transform,opacity] duration-150 ease-out active:scale-[0.98] disabled:opacity-50';
const btnPrimary = `${btn} bg-[var(--sw-primary)] text-[var(--sw-primary-ink)]`;
const btnGhost = `${btn} border border-[var(--sw-line2)] text-[var(--sw-ink)]`;
const TONE: Record<BookingStatus, string> = { pending: '#F59E0B', confirmed: '#22C55E', declined: '#EF4444', cancelled: '#94A3B8', completed: '#3B82F6' };
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

type Tab = 'pending' | 'upcoming' | 'past' | 'all';

function Pill({ s }: { s: BookingStatus }) {
    return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium">
            <span className="h-2 w-2 rounded-full" style={{ background: TONE[s] }} />{STATUS_LABEL[s]}
        </span>
    );
}

export default function BookingsPage() {
    const { profile, refreshProfile } = useAdmin();
    const [rows, setRows] = useState<BookingRow[]>([]);
    const [loading, setLoading] = useState(true);
    const [missing, setMissing] = useState(false);
    const [tab, setTab] = useState<Tab>('pending');
    const [open, setOpen] = useState<BookingRow | null>(null);
    const [panel, setPanel] = useState<'none' | 'settings' | 'add'>('none');
    const [month, setMonth] = useState(() => new Date());
    const [dayFilter, setDayFilter] = useState<string | null>(null);
    const today = ymd(new Date());

    const load = useCallback(async () => {
        if (!profile) return;
        const { data, error } = await supabase.from('bookings').select('*').eq('profile_id', profile.id).order('event_date', { ascending: true });
        if (error) { setMissing(true); setLoading(false); return; }
        setRows((data ?? []) as BookingRow[]);
        setLoading(false);
    }, [profile]);

    // eslint-disable-next-line react-hooks/set-state-in-effect -- loads the owner's bookings on mount
    useEffect(() => { load(); }, [load]);

    const notify = () => window.dispatchEvent(new Event('sw-bookings-changed'));

    async function update(id: string, patch: Partial<BookingRow>) {
        const { error } = await supabase.from('bookings').update(patch).eq('id', id);
        if (error) { alert('Could not save: ' + error.message); return; }
        setRows((r) => r.map((x) => (x.id === id ? { ...x, ...patch } : x)));
        setOpen((o) => (o && o.id === id ? { ...o, ...patch } : o));
        notify();
    }

    const filtered = useMemo(() => {
        let list = rows;
        if (dayFilter) list = list.filter((r) => r.event_date === dayFilter);
        else if (tab === 'pending') list = list.filter((r) => r.status === 'pending');
        else if (tab === 'upcoming') list = list.filter((r) => r.status === 'confirmed' && r.event_date >= today);
        else if (tab === 'past') list = list.filter((r) => r.event_date < today || ['completed', 'declined', 'cancelled'].includes(r.status));
        return tab === 'past' && !dayFilter ? [...list].reverse() : list;
    }, [rows, tab, dayFilter, today]);

    const counts = useMemo(() => ({
        pending: rows.filter((r) => r.status === 'pending').length,
        upcoming: rows.filter((r) => r.status === 'confirmed' && r.event_date >= today).length,
    }), [rows, today]);

    const markers = useMemo(() => {
        const m: Record<string, { count: number; tone: 'pending' | 'confirmed' | 'other' }> = {};
        for (const r of rows) {
            if (r.status === 'declined' || r.status === 'cancelled') continue;
            const prev = m[r.event_date];
            const tone = r.status === 'pending' ? 'pending' : r.status === 'confirmed' ? 'confirmed' : 'other';
            m[r.event_date] = { count: (prev?.count ?? 0) + 1, tone: prev?.tone === 'pending' || tone === 'pending' ? 'pending' : tone };
        }
        return m;
    }, [rows]);

    if (!profile) return null;
    const bookUrl = typeof window !== 'undefined' ? `${window.location.origin}/u/${profile.username}/book` : `/u/${profile.username}/book`;
    const settings = normalizeBookingSettings((profile as unknown as { booking_settings?: unknown }).booking_settings);

    return (
        <div className="w-full min-w-0">
            <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
                <div>
                    <h1 className="sw-heading text-3xl md:text-4xl">Bookings</h1>
                    <p className="text-sm text-[var(--sw-muted)] mt-1">
                        {settings.enabled ? 'Online booking is on.' : 'Online booking is off. Turn it on in Availability.'}
                    </p>
                </div>
                <div className="flex flex-wrap gap-2">
                    <button className={btnGhost} onClick={() => setPanel(panel === 'add' ? 'none' : 'add')}><Plus size={16} /> Add booking</button>
                    <button className={btnGhost} onClick={() => setPanel(panel === 'settings' ? 'none' : 'settings')}><Settings2 size={16} /> Availability</button>
                </div>
            </div>

            {settings.enabled && (
                <div className="mb-6 flex flex-wrap items-center gap-2 rounded-2xl border border-[var(--sw-line)] bg-[var(--sw-surface)] px-4 py-3 text-sm">
                    <span className="text-[var(--sw-muted)]">Your booking link</span>
                    <code className="rounded-lg bg-[var(--sw-surface2)] px-2 py-1 text-xs break-all">{bookUrl}</code>
                    <button className="inline-flex min-h-10 items-center gap-1 px-1 text-xs font-semibold" onClick={() => navigator.clipboard?.writeText(bookUrl)}><Copy size={13} /> Copy</button>
                    <Link href={`/u/${profile.username}/book`} target="_blank" className="inline-flex min-h-10 items-center gap-1 px-1 text-xs font-semibold"><ExternalLink size={13} /> Open</Link>
                </div>
            )}

            {panel === 'settings' && <SettingsPanel profileId={profile.id} initial={settings} onSaved={async () => { await refreshProfile(); setPanel('none'); }} />}
            {panel === 'add' && <AddPanel profileId={profile.id} onDone={async () => { setPanel('none'); await load(); notify(); }} />}

            {missing ? (
                <div className="rounded-2xl border border-[var(--sw-line)] bg-[var(--sw-surface)] p-8 text-center text-sm text-[var(--sw-muted)]">
                    Bookings are not set up on this database yet. Run the <code>20261212000000_bookings.sql</code> migration.
                </div>
            ) : loading ? (
                <div className="flex justify-center py-20"><Loader2 className="animate-spin text-[var(--sw-muted)]" /></div>
            ) : (
                <div className="grid min-w-0 gap-6 lg:grid-cols-[340px_minmax(0,1fr)]">
                    <div className="min-w-0 rounded-3xl border border-[var(--sw-line)] bg-[var(--sw-surface)] p-4 h-fit"
                        style={{ ['--bk-ink' as string]: 'var(--sw-ink)', ['--bk-muted' as string]: 'var(--sw-muted)', ['--bk-line' as string]: 'var(--sw-line2)', ['--bk-accent' as string]: 'var(--sw-primary)', ['--bk-accent-ink' as string]: 'var(--sw-primary-ink)', ['--bk-hover' as string]: 'var(--sw-surface2)' }}>
                        <MonthCalendar month={month} onMonthChange={setMonth} selected={dayFilter}
                            onSelect={(d) => setDayFilter((cur) => (cur === d ? null : d))} markers={markers} />
                        <div className="mt-3 flex gap-3 text-[11px] text-[var(--sw-muted)]">
                            <span className="flex items-center gap-1"><i className="h-2 w-2 rounded-full" style={{ background: TONE.pending }} />Pending</span>
                            <span className="flex items-center gap-1"><i className="h-2 w-2 rounded-full" style={{ background: TONE.confirmed }} />Confirmed</span>
                        </div>
                        {dayFilter && <button className="mt-3 text-xs font-semibold underline" onClick={() => setDayFilter(null)}>Clear date filter ({formatShortDate(dayFilter)})</button>}
                    </div>

                    <div className="min-w-0">
                        <div className="grid grid-cols-4 gap-1 p-1 mb-4 rounded-xl bg-[var(--sw-surface2)]" role="tablist">
                            {([['pending', `Pending${counts.pending ? ` (${counts.pending})` : ''}`], ['upcoming', `Upcoming${counts.upcoming ? ` (${counts.upcoming})` : ''}`], ['past', 'Past'], ['all', 'All']] as [Tab, string][]).map(([k, label]) => (
                                <button key={k} role="tab" aria-selected={tab === k && !dayFilter} onClick={() => { setTab(k); setDayFilter(null); }}
                                    className={`min-h-10 rounded-lg px-1 text-[13px] sm:text-sm font-semibold leading-tight transition-colors ${tab === k && !dayFilter ? 'bg-[var(--sw-surface)] shadow-sm' : 'text-[var(--sw-muted)]'}`}>{label}</button>
                            ))}
                        </div>

                        {filtered.length === 0 ? (
                            <div className="rounded-3xl border border-dashed border-[var(--sw-line2)] p-12 text-center">
                                <CalendarCheck className="mx-auto mb-3 text-[var(--sw-muted)]" />
                                <p className="text-sm font-medium">{dayFilter ? 'Nothing on this date' : tab === 'pending' ? 'No requests waiting' : 'No bookings here yet'}</p>
                                <p className="mt-1 text-xs text-[var(--sw-muted)]">Share your booking link so clients can request a date.</p>
                            </div>
                        ) : (
                            <ul className="space-y-2.5">
                                {filtered.map((r) => (
                                    <li key={r.id}>
                                        <button onClick={() => setOpen(r)} className="w-full min-w-0 text-left rounded-2xl border border-[var(--sw-line)] bg-[var(--sw-surface)] p-4 transition-colors hover:border-[var(--sw-line2)] active:scale-[0.995]">
                                            <div className="flex items-start justify-between gap-3">
                                                <div className="min-w-0">
                                                    <p className="font-semibold break-words">{r.client_name}</p>
                                                    <p className="text-sm text-[var(--sw-muted)] line-clamp-2">{formatShortDate(r.event_date)}{r.service_title ? ` · ${r.service_title}` : ''}{r.event_type ? ` · ${r.event_type}` : ''}</p>
                                                </div>
                                                <Pill s={r.status} />
                                            </div>
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>
                </div>
            )}

            {open && <Detail row={open} onClose={() => setOpen(null)} onUpdate={update}
                onCreateEvent={() => {
                    const q = new URLSearchParams({ name: `${open.client_name}${open.event_type ? ` – ${open.event_type}` : ''}`, date: open.event_date, booking: open.id });
                    window.location.href = `/admin/events/new?${q}`;
                }} />}
        </div>
    );
}

function Detail({ row, onClose, onUpdate, onCreateEvent }: {
    row: BookingRow; onClose: () => void; onUpdate: (id: string, p: Partial<BookingRow>) => Promise<void>; onCreateEvent: () => void;
}) {
    const [notes, setNotes] = useState(row.owner_notes ?? '');
    useEffect(() => setNotes(row.owner_notes ?? ''), [row.id, row.owner_notes]);
    useEffect(() => {
        const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
        window.addEventListener('keydown', k);
        return () => window.removeEventListener('keydown', k);
    }, [onClose]);
    const set = (s: BookingStatus) => onUpdate(row.id, { status: s });
    const rowCls = 'flex items-start gap-3 text-sm';
    return (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-sm" onClick={onClose}>
            <aside role="dialog" aria-label="Booking details" className="h-full w-full min-w-0 max-w-md break-words overflow-y-auto bg-[var(--sw-bg)] p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
                <div className="flex items-start justify-between mb-5">
                    <div><h2 className="text-xl font-semibold">{row.client_name}</h2><Pill s={row.status} /></div>
                    <button onClick={onClose} aria-label="Close" className="rounded-lg p-2 hover:bg-[var(--sw-surface2)]"><X size={18} /></button>
                </div>

                <div className="space-y-3 rounded-2xl border border-[var(--sw-line)] bg-[var(--sw-surface)] p-4 mb-5">
                    <p className={rowCls}><span className="w-20 shrink-0 text-[var(--sw-muted)]">Date</span><span className="font-medium">{formatLongDate(row.event_date)}</span></p>
                    {row.service_title && <p className={rowCls}><span className="w-20 shrink-0 text-[var(--sw-muted)]">Package</span>{row.service_title}</p>}
                    {row.event_type && <p className={rowCls}><span className="w-20 shrink-0 text-[var(--sw-muted)]">Type</span>{row.event_type}</p>}
                    {row.guest_count && <p className={rowCls}><span className="w-20 shrink-0 text-[var(--sw-muted)]">Guests</span>{row.guest_count}</p>}
                    {row.location && <p className={rowCls}><span className="w-20 shrink-0 text-[var(--sw-muted)]">Location</span>{row.location}</p>}
                    {row.message && <p className={rowCls}><span className="w-20 shrink-0 text-[var(--sw-muted)]">Message</span><span className="whitespace-pre-line">{row.message}</span></p>}
                    <p className={rowCls}><span className="w-20 shrink-0 text-[var(--sw-muted)]">Requested</span>{new Date(row.created_at).toLocaleString()}</p>
                </div>

                <div className="flex flex-wrap gap-2 mb-5">
                    <a className={`${btnGhost} max-w-full min-w-0 [&>span]:truncate`} href={`mailto:${encodeURIComponent(row.client_email)}`}><Mail size={15} /> {row.client_email}</a>
                    {row.client_phone && <a className={btnGhost} href={`tel:${row.client_phone.replace(/[^0-9+]/g, '')}`}><Phone size={15} /> {row.client_phone}</a>}
                </div>

                <div className="flex flex-wrap gap-2 mb-5">
                    {row.status === 'pending' && <>
                        <button className={btnPrimary} onClick={() => set('confirmed')}><Check size={16} /> Confirm</button>
                        <button className={btnGhost} onClick={() => confirm('Decline this request?') && set('declined')}>Decline</button>
                    </>}
                    {row.status === 'confirmed' && <>
                        <button className={btnPrimary} onClick={() => set('completed')}>Mark completed</button>
                        <button className={btnGhost} onClick={() => confirm('Cancel this booking?') && set('cancelled')}>Cancel</button>
                    </>}
                    {['declined', 'cancelled'].includes(row.status) && <button className={btnGhost} onClick={() => set('pending')}>Reopen</button>}
                    {!row.event_id && ['confirmed', 'completed'].includes(row.status) && <button className={btnGhost} onClick={onCreateEvent}>Create event</button>}
                </div>

                <label className="block text-xs font-medium text-[var(--sw-muted)] mb-1.5" htmlFor="bk-notes">Private notes</label>
                <textarea id="bk-notes" rows={4} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)}
                    onBlur={() => notes !== (row.owner_notes ?? '') && onUpdate(row.id, { owner_notes: notes || null })}
                    className="w-full rounded-xl border border-[var(--sw-line)] bg-[var(--sw-surface)] p-3 text-sm outline-none focus:border-[var(--sw-ink)]" placeholder="Only you can see this" />
            </aside>
        </div>
    );
}

function SettingsPanel({ profileId, initial, onSaved }: { profileId: string; initial: BookingSettings; onSaved: () => void }) {
    const [s, setS] = useState(initial);
    const [busy, setBusy] = useState(false);
    const [msg, setMsg] = useState('');
    const [blk, setBlk] = useState('');
    const up = <K extends keyof BookingSettings>(k: K, v: BookingSettings[K]) => setS((p) => ({ ...p, [k]: v }));
    const toggle = (label: string, hint: string, k: 'enabled' | 'autoConfirm' | 'requirePhone') => (
        <button type="button" role="switch" aria-checked={s[k]} onClick={() => up(k, !s[k])} className="flex w-full items-center justify-between gap-4 py-2 text-left">
            <span><span className="block text-sm font-medium">{label}</span><span className="block text-xs text-[var(--sw-muted)]">{hint}</span></span>
            <span className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${s[k] ? 'bg-[var(--sw-primary)]' : 'bg-[var(--sw-line2)]'}`}>
                <span className={`absolute top-0.5 h-5 w-5 rounded-full shadow transition-transform ${s[k] ? 'translate-x-[22px] bg-[var(--sw-primary-ink)]' : 'translate-x-0.5 bg-white'}`} />
            </span>
        </button>
    );
    async function save() {
        setBusy(true); setMsg('');
        const { error } = await supabase.from('profiles').update({ booking_settings: s }).eq('id', profileId);
        setBusy(false);
        if (error) { setMsg(error.message); return; }
        onSaved();
    }
    const num = (k: 'minNoticeDays' | 'maxAdvanceDays' | 'maxPerDay', label: string, min: number, max: number) => (
        <label className="block"><span className="block text-xs font-medium text-[var(--sw-muted)] mb-1.5">{label}</span>
            <input type="number" min={min} max={max} className={input} value={s[k]} onChange={(e) => up(k, Math.min(max, Math.max(min, Number(e.target.value) || min)))} /></label>
    );
    return (
        <section className="mb-6 rounded-3xl border border-[var(--sw-line)] bg-[var(--sw-surface)] p-6 space-y-5">
            <h2 className="text-lg font-semibold">Availability</h2>
            {toggle('Accept online bookings', 'Shows a "Book now" button on your public page.', 'enabled')}
            {toggle('Auto-confirm requests', 'Skip manual approval. The date is held immediately.', 'autoConfirm')}
            {toggle('Require phone number', 'Clients must give a phone number.', 'requirePhone')}
            <div>
                <p className="text-xs font-medium text-[var(--sw-muted)] mb-2">Days you work</p>
                <div className="flex flex-wrap gap-2">
                    {DAYS.map((d, i) => {
                        const on = s.weekdays.includes(i);
                        return <button key={d} type="button" aria-pressed={on} onClick={() => up('weekdays', on ? s.weekdays.filter((x) => x !== i) : [...s.weekdays, i].sort())}
                            className={`h-9 w-14 rounded-xl text-sm font-medium border transition-colors ${on ? 'bg-[var(--sw-primary)] text-[var(--sw-primary-ink)] border-transparent' : 'border-[var(--sw-line2)] text-[var(--sw-muted)]'}`}>{d}</button>;
                    })}
                </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
                {num('minNoticeDays', 'Minimum notice (days)', 0, 365)}
                {num('maxAdvanceDays', 'Book up to (days ahead)', 1, 730)}
                {num('maxPerDay', 'Bookings per day', 1, 20)}
            </div>
            <div>
                <p className="text-xs font-medium text-[var(--sw-muted)] mb-2">Blocked dates</p>
                <div className="flex gap-2 mb-2">
                    <input type="date" className={input + ' max-w-[200px]'} value={blk} onChange={(e) => setBlk(e.target.value)} />
                    <button className={btnGhost} onClick={() => { if (blk && !s.blackout.includes(blk)) up('blackout', [...s.blackout, blk].sort()); setBlk(''); }}>Block</button>
                </div>
                <div className="flex flex-wrap gap-2">
                    {s.blackout.map((d) => (
                        <span key={d} className="inline-flex items-center gap-1 rounded-full bg-[var(--sw-surface2)] px-3 py-1 text-xs">{formatShortDate(d)}
                            <button aria-label={`Unblock ${d}`} onClick={() => up('blackout', s.blackout.filter((x) => x !== d))}><X size={12} /></button></span>
                    ))}
                </div>
            </div>
            <label className="block"><span className="block text-xs font-medium text-[var(--sw-muted)] mb-1.5">Message shown on the booking page</span>
                <textarea rows={3} maxLength={600} value={s.intro} onChange={(e) => up('intro', e.target.value)} className="w-full rounded-xl border border-[var(--sw-line)] bg-[var(--sw-surface)] p-3 text-sm outline-none focus:border-[var(--sw-ink)]" /></label>
            <div className="flex items-center gap-3">
                <button className={btnPrimary} disabled={busy} onClick={save}>{busy && <Loader2 size={15} className="animate-spin" />} Save availability</button>
                {msg && <span role="alert" className="text-sm text-red-500">{msg}</span>}
            </div>
        </section>
    );
}

function AddPanel({ profileId, onDone }: { profileId: string; onDone: () => void }) {
    const [f, setF] = useState({ name: '', email: '', phone: '', date: '', type: '', status: 'confirmed' as BookingStatus });
    const [busy, setBusy] = useState(false);
    const [err, setErr] = useState('');
    async function save() {
        if (!f.name.trim() || !f.date) { setErr('Name and date are required.'); return; }
        setBusy(true); setErr('');
        const { error } = await supabase.from('bookings').insert({
            profile_id: profileId, client_name: f.name.trim(), client_email: f.email.trim() || 'no-email@manual.local',
            client_phone: f.phone.trim() || null, event_date: f.date, event_type: f.type.trim() || null, status: f.status, source: 'manual',
        });
        setBusy(false);
        if (error) { setErr(error.message); return; }
        onDone();
    }
    const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((p) => ({ ...p, [k]: e.target.value }));
    return (
        <section className="mb-6 rounded-3xl border border-[var(--sw-line)] bg-[var(--sw-surface)] p-6">
            <h2 className="text-lg font-semibold mb-4">Add a booking</h2>
            <div className="grid gap-3 sm:grid-cols-2">
                <input className={input} placeholder="Client name *" value={f.name} onChange={set('name')} maxLength={80} />
                <input className={input} placeholder="Email" type="email" value={f.email} onChange={set('email')} />
                <input className={input} placeholder="Phone" type="tel" value={f.phone} onChange={set('phone')} />
                <input className={input} type="date" value={f.date} onChange={set('date')} aria-label="Event date" />
                <input className={input} placeholder="Event type" value={f.type} onChange={set('type')} />
                <Select className={input} value={f.status} onChange={set('status')} aria-label="Status">
                    <option value="confirmed">Confirmed</option><option value="pending">Pending</option>
                </Select>
            </div>
            <div className="mt-4 flex items-center gap-3">
                <button className={btnPrimary} disabled={busy} onClick={save}>{busy && <Loader2 size={15} className="animate-spin" />} Add booking</button>
                {err && <span role="alert" className="text-sm text-red-500">{err}</span>}
            </div>
        </section>
    );
}
