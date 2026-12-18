'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { useAdmin } from '../layout';
import { foundersLeft, myPlan, myReferral, redeemPromo, getPlanLabel, UPGRADE_CONTACT, type Billing } from '@/lib/plans';
import { FOUNDERS_CAP, FREE_RULES, LADDER } from '@/lib/pricing';

const card = 'rounded-3xl border border-[var(--sw-line)] bg-[var(--sw-surface)] p-5 md:p-6';
const button = 'inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[var(--sw-primary)] px-4 text-sm font-semibold text-[var(--sw-primary-ink)] disabled:opacity-50';
const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });

export default function PlanPage() {
    const { profile } = useAdmin();
    const [billing, setBilling] = useState<Billing | null>(null);
    const [referral, setReferral] = useState<{ code: string; joined: number; rewarded: number } | null>(null);
    const [loaded, setLoaded] = useState(false);
    const [places, setPlaces] = useState<number | null>(null);
    const [code, setCode] = useState('');
    const [busy, setBusy] = useState(false);
    const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
    const [copied, setCopied] = useState(false);

    const load = useCallback(() => Promise.all([myPlan(), myReferral(), foundersLeft()]).then(([b, r, f]) => { setBilling(b); setReferral(r); setPlaces(f); setLoaded(true); }), []);
    useEffect(() => { if (profile?.id) void load(); }, [profile?.id, load]);

    const redeem = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!code.trim() || busy) return;
        setBusy(true);
        setNote(null);
        try {
            const r = await redeemPromo(code);
            setNote({ ok: true, text: r.kind === 'pro_days' ? `${r.amount} days of Pro added.` : r.kind === 'event_pass' ? `${r.amount} event pass added.` : `${r.amount}% off your next payment.` });
            setCode('');
            await load();
        } catch (err) { setNote({ ok: false, text: (err as { message?: string }).message ?? 'Could not use that code.' }); }
        setBusy(false);
    };

    const link = referral ? `${typeof window === 'undefined' ? '' : window.location.origin}/signup?ref=${referral.code}` : '';
    const copy = () => navigator.clipboard.writeText(link).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }, () => setNote({ ok: false, text: 'Could not copy. Select the link and copy it.' }));

    if (!loaded) return <p className="p-4 text-sm text-[var(--sw-muted)]">Loading your plan…</p>;
    if (!billing) return <p className="p-4 text-sm text-[var(--sw-muted)]">Plans are not switched on yet. Everything is available.</p>;

    return (
        <div className="flex flex-col gap-4">
            <h1 className="text-2xl md:text-4xl font-semibold tracking-tight sw-heading">Plan and invites</h1>

            <section className={card}>
                <h2 className="text-lg font-semibold">You are on {getPlanLabel(billing.plan)}</h2>
                <p className="mt-1 text-sm text-[var(--sw-muted)]">
                    {billing.plan === 'free'
                        ? `${billing.events_left} of your free events left. 30 photos per event.`
                        : billing.plan_until ? `Until ${day(billing.plan_until)}.` : 'No end date.'}
                    {billing.passes_unused > 0 && ` You have ${billing.passes_unused} event pass to use: open an event to start it.`}
                    {billing.discount > 0 && ` ${billing.discount}% off your next payment.`}
                </p>
            </section>

            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {LADDER.map((t) => (
                    <section key={t.id} className={`${card} flex flex-col ${t.highlight ? 'ring-2 ring-[var(--sw-ink)]' : ''}`}>
                        <h3 className="font-semibold">{t.name}</h3>
                        <p className="mt-1 text-2xl font-semibold">{t.price}<span className="text-xs font-normal text-[var(--sw-muted)]">{t.per}</span></p>
                        {t.note && <p className="mt-1 text-xs text-[var(--sw-muted)]">{t.note}</p>}
                        {t.id === 'lifetime' && places !== null && (
                            <p className="mt-1 text-xs font-semibold">{places > 0 ? `${places} of ${FOUNDERS_CAP} places left` : 'All places are taken'}</p>
                        )}
                        <ul className="mt-3 space-y-1.5 text-sm">
                            {t.features.map((f) => <li key={f} className="flex gap-2"><Check size={15} className="mt-0.5 shrink-0" />{f}</li>)}
                        </ul>
                    </section>
                ))}
            </div>

            <section className={card}>
                <h2 className="font-semibold">How the free plan works</h2>
                <ul className="mt-2 space-y-1.5 text-sm text-[var(--sw-muted)]">
                    {FREE_RULES.map((r) => <li key={r} className="flex gap-2"><Check size={15} className="mt-0.5 shrink-0" />{r}</li>)}
                </ul>
            </section>

            <section className={card}>
                <h2 className="font-semibold">To get a pass, Pro or Founders Lifetime</h2>
                <p className="mt-1 text-sm text-[var(--sw-muted)]">Send a message with your username <strong>{profile?.username}</strong>. Tell us which one you want. You pay by GCash, Maya or bank transfer and it is added to your account.</p>
                <p className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold">
                    <a className="underline" href={`sms:${UPGRADE_CONTACT.phone}`}>{UPGRADE_CONTACT.phone}</a>
                    <a className="underline break-all" href={`mailto:${UPGRADE_CONTACT.email}`}>{UPGRADE_CONTACT.email}</a>
                    <a className="underline" href={`https://instagram.com/${UPGRADE_CONTACT.instagram}`} target="_blank" rel="noreferrer">@{UPGRADE_CONTACT.instagram}</a>
                </p>
            </section>

            <section className={card}>
                <h2 className="font-semibold">Have a promo code?</h2>
                <form onSubmit={redeem} className="mt-3 flex flex-wrap gap-2">
                    <input value={code} onChange={(e) => setCode(e.target.value)} aria-label="Promo code" placeholder="CODE" maxLength={32}
                        className="h-11 min-w-0 flex-1 rounded-xl border border-[var(--sw-line)] bg-[var(--sw-surface)] px-3.5 text-sm uppercase outline-none focus:border-[var(--sw-ink)]" />
                    <button type="submit" disabled={busy || !code.trim()} className={button}>Use code</button>
                </form>
                {note && <p role={note.ok ? 'status' : 'alert'} className={`mt-2 text-sm ${note.ok ? 'text-emerald-600' : 'text-red-500'}`}>{note.text}</p>}
            </section>

            {referral && (
                <section className={card}>
                    <h2 className="font-semibold">Invite another booth operator</h2>
                    <p className="mt-1 text-sm text-[var(--sw-muted)]">They get 20% off their first payment. When they pay, you get a free event pass.</p>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                        <code className="min-w-0 flex-1 break-all rounded-xl bg-[var(--sw-surface2)] px-3 py-3 text-xs">{link}</code>
                        <button onClick={() => void copy()} className={button}><Copy size={15} />{copied ? 'Copied' : 'Copy link'}</button>
                    </div>
                    <p className="mt-2 text-xs text-[var(--sw-muted)]">{referral.joined} signed up · {referral.rewarded} paid</p>
                </section>
            )}
        </div>
    );
}
