'use client';

import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { ArrowLeft, CalendarCheck, Camera, Check, Loader2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { ServicePackage } from '@/lib/auth';
import type { ThemeColors } from '@/lib/color-utils';
import MonthCalendar from '@/components/booking/MonthCalendar';
import MessageButtons from '@/components/booking/MessageButtons';
import type { MessageLinks } from '@/lib/message-links';
import {
    addDays, bookingErrorMessage, formatLongDate, normalizeBookingSettings, parseYmd, ymd,
    type BookingSettings,
} from '@/lib/booking';
import Select from '@/components/ui/Select';

interface Props {
    username: string;
    name: string;
    logoUrl: string | null;
    accent: string;
    accentContrast: string;
    t: ThemeColors;
    services: ServicePackage[];
    initialServiceId: string | null;
    messages: MessageLinks;
}

type Step = 'service' | 'date' | 'details' | 'done';

const EVENT_TYPES = ['Wedding', 'Birthday', 'Corporate', 'Graduation', 'Party', 'Other'];

export default function BookingFlow({ username, name, logoUrl, accent, accentContrast, t, services, initialServiceId, messages }: Props) {
    const [cfg, setCfg] = useState<BookingSettings | null>(null);
    const [cfgState, setCfgState] = useState<'loading' | 'ready' | 'closed'>('loading');
    const [unavailable, setUnavailable] = useState<Set<string>>(new Set());
    const [month, setMonth] = useState(() => new Date());

    const startService = services.find((s) => s.id === initialServiceId) ?? null;
    const [service, setService] = useState<ServicePackage | null>(startService);
    const [step, setStep] = useState<Step>(services.length === 0 || startService ? 'date' : 'service');
    const [date, setDate] = useState<string | null>(null);

    const [form, setForm] = useState({ name: '', email: '', phone: '', eventType: '', guests: '', location: '', message: '', website: '' });
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [result, setResult] = useState<{ token: string; status: string } | null>(null);

    const vars = {
        '--bk-ink': t.text, '--bk-muted': t.muted, '--bk-line': t.border,
        '--bk-accent': accent, '--bk-accent-ink': accentContrast,
        '--bk-hover': `color-mix(in srgb, ${t.text} 8%, transparent)`,
    } as CSSProperties;

    // Load settings once
    useEffect(() => {
        let alive = true;
        (async () => {
            const { data, error: e } = await supabase.rpc('booking_public_config', { p_username: username });
            if (!alive) return;
            if (e || !data) { setCfgState('closed'); return; }
            const c = normalizeBookingSettings(data);
            setCfg(c);
            setCfgState(c.enabled ? 'ready' : 'closed');
        })();
        return () => { alive = false; };
    }, [username]);

    // Window the calendar may show + earliest bookable day
    const bounds = useMemo(() => {
        if (!cfg) return null;
        const today = new Date();
        const earliest = addDays(today, cfg.minNoticeDays);
        const latest = addDays(today, cfg.maxAdvanceDays);
        return { earliest: ymd(earliest), latest: ymd(latest), earliestD: earliest, latestD: latest };
    }, [cfg]);

    // Fetch blocked days for the visible month (+ small buffer)
    useEffect(() => {
        if (cfgState !== 'ready') return;
        let alive = true;
        const from = ymd(new Date(month.getFullYear(), month.getMonth(), 1));
        const to = ymd(new Date(month.getFullYear(), month.getMonth() + 1, 0));
        (async () => {
            const { data } = await supabase.rpc('booking_unavailable_days', { p_username: username, p_from: from, p_to: to });
            if (!alive || !Array.isArray(data)) return;
            setUnavailable((prev) => {
                const next = new Set(prev);
                for (const d of data as unknown as (string | { booking_unavailable_days: string })[]) {
                    next.add(typeof d === 'string' ? d : d.booking_unavailable_days);
                }
                return next;
            });
        })();
        return () => { alive = false; };
    }, [cfgState, month, username]);

    const isDisabled = (day: string) => {
        if (!cfg || !bounds) return true;
        if (day < bounds.earliest || day > bounds.latest) return true;
        if (!cfg.weekdays.includes(parseYmd(day).getDay())) return true;
        if (cfg.blackout.includes(day)) return true;
        return unavailable.has(day);
    };

    const set = (k: keyof typeof form) => (e: { target: { value: string } }) =>
        setForm((f) => ({ ...f, [k]: e.target.value }));

    async function submit(e: React.FormEvent) {
        e.preventDefault();
        if (!date || busy) return;
        setError('');
        if (cfg?.requirePhone && !form.phone.trim()) { setError('A phone number is required.'); return; }
        setBusy(true);
        const guests = parseInt(form.guests, 10);
        const { data, error: err } = await supabase.rpc('submit_booking', {
            p_username: username,
            p_service_id: service?.id ?? null,
            p_service_title: service?.title ?? null,
            p_event_date: date,
            p_start_time: null,
            p_event_type: form.eventType || null,
            p_guest_count: Number.isFinite(guests) && guests > 0 ? guests : null,
            p_location: form.location.trim() || null,
            p_name: form.name.trim(),
            p_email: form.email.trim(),
            p_phone: form.phone.trim() || null,
            p_message: form.message.trim() || null,
            p_website: form.website, // honeypot — real users leave this empty
        });
        setBusy(false);
        if (err || !data) {
            setError(bookingErrorMessage(err?.message));
            if (err?.message?.includes('date_unavailable')) { setUnavailable((s) => new Set(s).add(date)); setStep('date'); setDate(null); }
            return;
        }
        const r = data as { token: string; status: string };
        setResult(r);
        setStep('done');
        try { localStorage.setItem(`sw-booking-${r.token}`, '1'); } catch { /* private mode */ }
        // Best effort: which page sent this visitor (guest album, slideshow, directory...). Never blocks the booking.
        try {
            const ref = sessionStorage.getItem('sw-referral');
            if (ref) void supabase.rpc('set_booking_referral', { p_token: r.token, p_referral: ref }).then(() => undefined, () => undefined);
        } catch { /* private mode */ }
    }

    const field = 'w-full rounded-xl px-3.5 py-3 text-base outline-none transition-shadow focus:ring-2 min-h-[44px]';
    const fieldStyle: CSSProperties = { background: t.surface, color: t.text, border: `1px solid ${t.border}`, ['--tw-ring-color' as string]: accent };
    const label = 'block text-xs font-medium mb-1.5';

    const backTo = step === 'details' ? 'date' : step === 'date' && services.length > 0 && !startService ? 'service' : null;

    return (
        <div className="min-h-screen" style={{ background: t.bg, color: t.text, ...vars }}>
            <header className="border-b" style={{ borderColor: t.border }}>
                <div className="max-w-3xl mx-auto px-4 h-14 flex items-center justify-between">
                    <Link href={`/u/${username}`} className="flex items-center gap-2 text-sm font-semibold min-w-0">
                        {logoUrl ? (
                            <Image src={logoUrl} alt="" width={28} height={28} className="rounded-lg object-cover w-7 h-7" />
                        ) : (
                            <span className="w-7 h-7 rounded-lg flex items-center justify-center" style={{ background: accent, color: accentContrast }}>
                                <Camera className="w-4 h-4" />
                            </span>
                        )}
                        <span className="truncate">{name}</span>
                    </Link>
                    <Link href={`/u/${username}`} className="text-xs flex items-center gap-1" style={{ color: t.muted }}>
                        <ArrowLeft className="w-3.5 h-3.5" /> Back to profile
                    </Link>
                </div>
            </header>

            <main className="max-w-3xl mx-auto px-4 py-8 sm:py-12">
                {cfgState === 'loading' && (
                    <div className="flex justify-center py-24"><Loader2 className="w-6 h-6 animate-spin" style={{ color: t.muted }} /></div>
                )}

                {cfgState === 'closed' && (
                    <div className="text-center py-20">
                        <CalendarCheck className="w-10 h-10 mx-auto mb-4" style={{ color: t.muted }} />
                        <h1 className="text-xl font-semibold mb-2">Online booking isn&apos;t open</h1>
                        <p className="text-sm mb-6" style={{ color: t.muted }}>{name} isn&apos;t taking online requests right now. Please reach out directly.</p>
                        <Link href={`/u/${username}#contact`} className="inline-flex items-center rounded-full px-5 py-2.5 text-sm font-semibold"
                            style={{ background: accent, color: accentContrast }}>Contact {name}</Link>
                    </div>
                )}

                {cfgState === 'ready' && cfg && (
                    <>
                        {step !== 'done' && (
                            <div className="mb-8">
                                <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight">Book {name}</h1>
                                {cfg.intro && <p className="text-sm mt-2 whitespace-pre-line" style={{ color: t.muted }}>{cfg.intro}</p>}
                                <ol className="flex items-center gap-2 mt-5 text-xs" style={{ color: t.muted }} aria-label="Progress">
                                    {(['service', 'date', 'details'] as const)
                                        .filter((s) => s !== 'service' || services.length > 0)
                                        .map((s, i, arr) => {
                                            const idx = arr.indexOf(step as 'service' | 'date' | 'details');
                                            const active = s === step;
                                            const done = i < idx;
                                            return (
                                                <li key={s} className="flex items-center gap-2" aria-current={active ? 'step' : undefined}>
                                                    <span className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold"
                                                        style={{ background: active || done ? accent : 'transparent', color: active || done ? accentContrast : t.muted, border: active || done ? 'none' : `1px solid ${t.border}` }}>
                                                        {done ? <Check className="w-3 h-3" /> : i + 1}
                                                    </span>
                                                    <span style={{ color: active ? t.text : t.muted, fontWeight: active ? 600 : 400 }}>
                                                        {s === 'service' ? 'Package' : s === 'date' ? 'Date' : 'Details'}
                                                    </span>
                                                    {i < arr.length - 1 && <span className="w-6 h-px" style={{ background: t.border }} />}
                                                </li>
                                            );
                                        })}
                                </ol>
                            </div>
                        )}

                        {backTo && (
                            <button type="button" onClick={() => setStep(backTo)} className="text-xs mb-4 flex items-center gap-1" style={{ color: t.muted }}>
                                <ArrowLeft className="w-3.5 h-3.5" /> Back
                            </button>
                        )}

                        {step === 'service' && (
                            <div className="grid gap-3">
                                {services.map((s) => (
                                    <button key={s.id} type="button" onClick={() => { setService(s); setStep('date'); }}
                                        className="text-left rounded-2xl p-5 transition-transform active:scale-[0.99] hover:-translate-y-0.5"
                                        style={{ background: t.surface, border: `1px solid ${t.border}` }}>
                                        <div className="flex items-start justify-between gap-4">
                                            <div>
                                                <p className="font-semibold">{s.title}</p>
                                                {s.description && <p className="text-sm mt-1" style={{ color: t.muted }}>{s.description}</p>}
                                            </div>
                                            {s.price && <p className="font-semibold whitespace-nowrap">{s.price}</p>}
                                        </div>
                                    </button>
                                ))}
                                <button type="button" onClick={() => { setService(null); setStep('date'); }}
                                    className="text-sm py-2" style={{ color: t.muted }}>Not sure yet — skip</button>
                            </div>
                        )}

                        {step === 'date' && bounds && (
                            <div className="rounded-2xl p-4 sm:p-6" style={{ background: t.surface, border: `1px solid ${t.border}` }}>
                                {service && <p className="text-xs mb-3" style={{ color: t.muted }}>Package: <span style={{ color: t.text, fontWeight: 600 }}>{service.title}</span></p>}
                                <MonthCalendar
                                    month={month} onMonthChange={setMonth}
                                    selected={date} onSelect={setDate} isDisabled={isDisabled}
                                    minMonth={bounds.earliestD} maxMonth={bounds.latestD}
                                />
                                <div className="mt-5 pt-4 flex items-center justify-between gap-3" style={{ borderTop: `1px solid ${t.border}` }}>
                                    <p className="text-sm" style={{ color: date ? t.text : t.muted }}>{date ? formatLongDate(date) : 'Pick an available date'}</p>
                                    <button type="button" disabled={!date} onClick={() => setStep('details')}
                                        className="rounded-full px-5 py-2.5 text-sm font-semibold transition-[opacity,transform] disabled:opacity-40 active:scale-95"
                                        style={{ background: accent, color: accentContrast }}>Continue</button>
                                </div>
                                <p className="text-[11px] mt-3" style={{ color: t.muted }}>Crossed-out dates are already taken or unavailable.</p>
                            </div>
                        )}

                        {step === 'details' && date && (
                            <form onSubmit={submit} className="rounded-2xl p-5 sm:p-6 space-y-4" style={{ background: t.surface, border: `1px solid ${t.border}` }}>
                                <div className="text-sm rounded-xl px-4 py-3" style={{ background: t.card, border: `1px solid ${t.border}` }}>
                                    <p className="font-semibold">{formatLongDate(date)}</p>
                                    {service && <p style={{ color: t.muted }}>{service.title}{service.price ? ` · ${service.price}` : ''}</p>}
                                </div>

                                <div className="grid sm:grid-cols-2 gap-4">
                                    <div>
                                        <label htmlFor="bk-name" className={label} style={{ color: t.muted }}>Your name *</label>
                                        <input id="bk-name" required maxLength={80} autoComplete="name" value={form.name} onChange={set('name')} className={field} style={fieldStyle} />
                                    </div>
                                    <div>
                                        <label htmlFor="bk-email" className={label} style={{ color: t.muted }}>Email *</label>
                                        <input id="bk-email" type="email" required maxLength={200} autoComplete="email" inputMode="email" value={form.email} onChange={set('email')} className={field} style={fieldStyle} />
                                    </div>
                                    <div>
                                        <label htmlFor="bk-phone" className={label} style={{ color: t.muted }}>Phone{cfg.requirePhone ? ' *' : ' (optional)'}</label>
                                        <input id="bk-phone" type="tel" required={cfg.requirePhone} maxLength={40} autoComplete="tel" inputMode="tel" value={form.phone} onChange={set('phone')} className={field} style={fieldStyle} />
                                    </div>
                                    <div>
                                        <label htmlFor="bk-type" className={label} style={{ color: t.muted }}>Event type</label>
                                        <Select id="bk-type" value={form.eventType} onChange={set('eventType')} className={field} style={fieldStyle}>
                                            <option value="">Select…</option>
                                            {EVENT_TYPES.map((x) => <option key={x}>{x}</option>)}
                                        </Select>
                                    </div>
                                    <div>
                                        <label htmlFor="bk-guests" className={label} style={{ color: t.muted }}>Guests (approx.)</label>
                                        <input id="bk-guests" type="number" min={1} max={100000} inputMode="numeric" value={form.guests} onChange={set('guests')} className={field} style={fieldStyle} />
                                    </div>
                                    <div>
                                        <label htmlFor="bk-loc" className={label} style={{ color: t.muted }}>Venue / location</label>
                                        <input id="bk-loc" maxLength={200} value={form.location} onChange={set('location')} className={field} style={fieldStyle} />
                                    </div>
                                </div>
                                <div>
                                    <label htmlFor="bk-msg" className={label} style={{ color: t.muted }}>Anything we should know?</label>
                                    <textarea id="bk-msg" rows={4} maxLength={1500} value={form.message} onChange={set('message')} className={field} style={fieldStyle} />
                                </div>

                                {/* Honeypot: hidden from people and assistive tech, bots fill it */}
                                <div aria-hidden="true" style={{ position: 'absolute', left: '-10000px', width: 1, height: 1, overflow: 'hidden' }}>
                                    <label>Website<input tabIndex={-1} autoComplete="off" value={form.website} onChange={set('website')} /></label>
                                </div>

                                {error && <p role="alert" className="text-sm rounded-xl px-4 py-3" style={{ background: '#FEE2E2', color: '#991B1B' }}>{error}</p>}

                                <button type="submit" disabled={busy}
                                    className="w-full rounded-full py-3 text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-60 transition-transform active:scale-[0.98]"
                                    style={{ background: accent, color: accentContrast }}>
                                    {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                                    {busy ? 'Sending…' : cfg.autoConfirm ? 'Confirm booking' : 'Send booking request'}
                                </button>
                                <p className="text-[11px] text-center" style={{ color: t.muted }}>
                                    {cfg.autoConfirm ? 'Your date is held as soon as you submit.' : `${name} will review your request and get back to you.`}
                                </p>
                            </form>
                        )}

                        {step === 'done' && result && date && (
                            <div className="text-center py-10">
                                <div className="w-14 h-14 rounded-full mx-auto mb-5 flex items-center justify-center" style={{ background: accent, color: accentContrast }}>
                                    <Check className="w-7 h-7" />
                                </div>
                                <h1 className="text-2xl font-semibold mb-2">{result.status === 'confirmed' ? "You're booked!" : 'Request sent'}</h1>
                                <p className="text-sm mb-1">{formatLongDate(date)}</p>
                                <p className="text-sm mb-8 max-w-sm mx-auto" style={{ color: t.muted }}>
                                    {result.status === 'confirmed'
                                        ? `${name} has your date. Save this link to view or cancel your booking.`
                                        : `${name} will review it and contact you at ${form.email}. Save this link to check the status or cancel.`}
                                </p>
                                <div className="flex flex-col sm:flex-row gap-3 justify-center">
                                    <Link href={`/book/${result.token}`} className="rounded-full px-6 py-3 text-sm font-semibold"
                                        style={{ background: accent, color: accentContrast }}>View my booking</Link>
                                    <Link href={`/u/${username}`} className="rounded-full px-6 py-3 text-sm font-semibold"
                                        style={{ border: `1px solid ${t.border}` }}>Back to {name}</Link>
                                </div>
                            </div>
                        )}
                    </>
                )}

                {cfgState !== 'loading' && (messages.messenger || messages.instagram) && (
                    <div className="mt-8 flex flex-col items-center gap-3">
                        <p className="text-sm" style={{ color: t.muted }}>Have a question? Message {name}</p>
                        <MessageButtons links={messages} accent={accent} accentContrast={accentContrast} className="justify-center" />
                    </div>
                )}
            </main>
        </div>
    );
}
