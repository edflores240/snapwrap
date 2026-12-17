'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, ExternalLink, Loader2, Lock, Trash2 } from 'lucide-react';
import Select from '@/components/ui/Select';
import Sheet from '@/components/admin/Sheet';
import { account, message, removePhoto, setEventLocked, setPlan, setSuspended, type Account } from '@/lib/superadmin';
import type { PlanName } from '@/lib/plans';
import PaymentCard from './PaymentCard';
import { btn, btnDanger, btnGhost, card, day, input, Pill } from './ui';

/** A change that needs a yes first */
interface Ask { title: string; body: string; action: string; danger: boolean; reason: boolean; run: (reason: string) => Promise<string | void> }

export default function AccountPanel({ id, onBack }: { id: string; onBack: () => void }) {
    const [data, setData] = useState<Account | null>(null);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const [ask, setAsk] = useState<Ask | null>(null);
    const [reason, setReason] = useState('');
    const [busy, setBusy] = useState(false);
    const [plan, setPlanChoice] = useState<PlanName>('free');
    const [until, setUntil] = useState('');

    const apply = useCallback((a: Account | null) => {
        setData(a);
        if (a) { setPlanChoice(a.plan); setUntil(a.plan_until?.slice(0, 10) ?? ''); } else setError('This account no longer exists.');
    }, []);
    const load = useCallback(() => account(id).then(apply, (e) => setError(message(e))), [id, apply]);
    useEffect(() => {
        let stale = false;
        account(id).then((a) => { if (!stale) apply(a); }, (e) => { if (!stale) setError(message(e)); });
        return () => { stale = true; };
    }, [id, apply]);

    const confirm = (next: Ask) => { setReason(''); setError(''); setNotice(''); setAsk(next); };
    const run = async () => {
        if (!ask || busy) return;
        setBusy(true);
        try {
            const note = await ask.run(reason.trim());
            await load();
            setNotice(note || 'Done.');
        } catch (e) { setError(message(e)); }
        setBusy(false);
        setAsk(null);
    };

    const more = async () => {
        if (!data) return;
        try {
            const next = await account(id, data.photos.length);
            if (next) setData({ ...data, photos: [...data.photos, ...next.photos], photo_total: next.photo_total });
        } catch (e) { setError(message(e)); }
    };

    const back = <button onClick={onBack} className={`${btnGhost} self-start`}><ArrowLeft size={16} /> All accounts</button>;
    if (!data) return <div className="flex flex-col gap-4">{back}{error ? <p role="alert" className="text-sm text-red-500">{error}</p> : <Loader2 className="animate-spin" aria-label="Loading" />}</div>;

    const who = data.business_name || data.username;
    return (
        <div className="flex flex-col gap-5">
            {back}
            <div>
                <h2 className="flex flex-wrap items-center gap-2 text-2xl font-semibold tracking-tight">
                    {who}
                    {data.is_admin && <Pill>Superadmin</Pill>}
                    {data.suspended && <Pill tone="danger">Suspended</Pill>}
                </h2>
                <p className="mt-1 text-sm text-[var(--sw-muted)] break-all">{data.email} · joined {day(data.created_at)} · last sign-in {day(data.last_sign_in_at)}</p>
                <a href={`/u/${data.username}`} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-sm underline">/u/{data.username} <ExternalLink size={13} /></a>
            </div>
            {error && <p role="alert" className="text-sm text-red-500">{error}</p>}
            {notice && <p role="status" className="text-sm text-emerald-600">{notice}</p>}

            <div className="grid gap-4 lg:grid-cols-2">
                <section className={card}>
                    <h3 className="font-semibold">Plan</h3>
                    <p className="mt-1 text-sm text-[var(--sw-muted)]">Set by hand, without a payment: a gift or a correction. Use “Record a payment” when money came in.</p>
                    <div className="mt-4 flex flex-wrap items-end gap-3">
                        <label className="flex flex-col gap-1 text-xs font-medium text-[var(--sw-muted)]">Plan
                            <Select value={plan} onChange={(e) => setPlanChoice(e.target.value as PlanName)} className={`${input} w-40`}>
                                <option value="free">Free</option><option value="pro">Pro</option><option value="business">Business</option>
                            </Select>
                        </label>
                        <label className="flex flex-col gap-1 text-xs font-medium text-[var(--sw-muted)]">Ends (optional)
                            <input type="date" value={until} onChange={(e) => setUntil(e.target.value)} className={input} />
                        </label>
                        <button className={btn} onClick={() => confirm({ title: 'Change plan', body: `Set ${who} to ${plan}${until ? ` until ${until}` : ''}?`, action: 'Change plan', danger: false, reason: false,
                            run: async () => { await setPlan(id, plan, until ? new Date(`${until}T23:59:59`).toISOString() : null); } })}>Save</button>
                    </div>
                </section>

                <section className={card}>
                    <h3 className="font-semibold">{data.suspended ? 'Suspended' : 'Suspend'}</h3>
                    <p className="mt-1 text-sm text-[var(--sw-muted)]">
                        {data.suspended
                            ? `Since ${day(data.suspended_at)}.${data.suspended_reason ? ` Reason: ${data.suspended_reason}` : ''}`
                            : 'Switches off their events, hides their public page and photos, and stops new bookings. Nothing is deleted.'}
                    </p>
                    {data.is_admin ? <p className="mt-4 text-sm text-[var(--sw-muted)]">A superadmin cannot be suspended.</p> : (
                        <button className={`${data.suspended ? btn : btnDanger} mt-4`} onClick={() => confirm(data.suspended
                            ? { title: 'Lift suspension', body: `Give ${who} their account back? Events that were on are switched on again.`, action: 'Lift suspension', danger: false, reason: false, run: async () => { await setSuspended(id, false, ''); } }
                            : { title: 'Suspend account', body: `Suspend ${who}? Their booth and pages stop working right away, even in the middle of an event.`, action: 'Suspend', danger: true, reason: true, run: async (r) => { await setSuspended(id, true, r); } })}>
                            {data.suspended ? 'Lift suspension' : 'Suspend account'}
                        </button>
                    )}
                </section>
            </div>

            <PaymentCard planNow={`${data.plan}:${data.plan_until}`} id={id} who={who} onPaid={() => void load()} />

            <section className={card}>
                <h3 className="font-semibold">Events ({data.events.length})</h3>
                {!data.events.length && <p className="mt-2 text-sm text-[var(--sw-muted)]">No events yet.</p>}
                <ul className="mt-2 divide-y divide-[var(--sw-line)]">
                    {data.events.map((ev) => (
                        <li key={ev.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                            <div className="min-w-0">
                                <p className="flex flex-wrap items-center gap-2 text-sm font-medium">{ev.name} <Pill tone={ev.locked ? 'danger' : ev.is_active ? 'ok' : undefined}>{ev.locked ? 'Locked' : ev.is_active ? 'On' : 'Off'}</Pill></p>
                                <p className="text-xs text-[var(--sw-muted)] break-all">/e/{ev.slug} · {day(ev.date)} · {ev.photos} photos{ev.lock_reason ? ` · ${ev.lock_reason}` : ''}</p>
                            </div>
                            <button className={btnGhost} onClick={() => confirm(ev.locked
                                ? { title: 'Unlock event', body: `Let ${who} use "${ev.name}" again?`, action: 'Unlock', danger: false, reason: false, run: async () => { await setEventLocked(ev.id, false, ''); } }
                                : { title: 'Lock event', body: `Switch "${ev.name}" off? Its owner cannot switch it back on.`, action: 'Lock event', danger: true, reason: true, run: async (r) => { await setEventLocked(ev.id, true, r); } })}>
                                <Lock size={15} /> {ev.locked ? 'Unlock' : 'Lock'}
                            </button>
                        </li>
                    ))}
                </ul>
            </section>

            <section className={card}>
                <h3 className="font-semibold">Photos ({data.photo_total})</h3>
                <p className="mt-1 text-sm text-[var(--sw-muted)]">These are other people&apos;s guests. Open this to deal with a report or a problem, not to browse.</p>
                <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-6">
                    {data.photos.map((p) => (
                        <figure key={p.id} className="relative overflow-hidden rounded-xl border border-[var(--sw-line)]">
                            <a href={p.image_url} target="_blank" rel="noreferrer">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={p.thumb_url || p.image_url} alt={`Photo from ${p.event}, ${day(p.created_at)}`} loading="lazy" className="aspect-square w-full object-cover" />
                            </a>
                            <button aria-label={`Remove photo from ${p.event}`} className="absolute right-1 top-1 grid h-11 w-11 place-items-center rounded-full bg-black/65 text-white"
                                onClick={() => confirm({ title: 'Remove photo', body: 'Delete this photo and its files for good? This cannot be undone.', action: 'Delete photo', danger: true, reason: true,
                                    run: async (r) => (await removePhoto(p.id, r)) ? 'Photo deleted.' : 'The photo was removed from galleries, but its file could not be deleted from storage.' })}>
                                <Trash2 size={16} />
                            </button>
                        </figure>
                    ))}
                </div>
                {data.photos.length < data.photo_total && <button onClick={more} className={`${btnGhost} mt-4`}>Show more</button>}
            </section>

            {ask && (
                <Sheet title={ask.title} onClose={() => !busy && setAsk(null)}>
                    <p className="text-sm text-[var(--sw-muted)]">{ask.body}</p>
                    {ask.reason && (
                        <label className="mt-4 block text-xs font-medium text-[var(--sw-muted)]">Reason{ask.title === 'Suspend account' ? ' (they will see this)' : ''}
                            <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} className={`${input} mt-1 w-full`} />
                        </label>
                    )}
                    <div className="mt-5 flex justify-end gap-2">
                        <button className={btnGhost} onClick={() => setAsk(null)} disabled={busy}>Cancel</button>
                        <button className={ask.danger ? btnDanger : btn} onClick={run} disabled={busy}>{busy && <Loader2 size={15} className="animate-spin" />}{ask.action}</button>
                    </div>
                </Sheet>
            )}
        </div>
    );
}
