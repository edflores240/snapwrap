'use client';

import React, { useEffect, useState } from 'react';
import Select from '@/components/ui/Select';
import Sheet from '@/components/admin/Sheet';
import { billing as load, message, notSetUp, recordPayment } from '@/lib/superadmin';
import { type Billing } from '@/lib/plans';
import { peso, PRICE, type PaidKind } from '@/lib/pricing';
import { btn, btnGhost, card, day, input } from './ui';

/** Money received by GCash: recording it here is what gives the customer their pass or Pro */
/** `planNow` changes when the plan is edited by hand, so this card reads the account again */
export default function PaymentCard({ id, who, onPaid, planNow }: { id: string; who: string; onPaid: () => void; planNow: string }) {
    const [data, setData] = useState<Billing | null>(null);
    const [kind, setKind] = useState<PaidKind>('pro');
    const [quantity, setQuantity] = useState('1');
    const [asking, setAsking] = useState(false);
    const [busy, setBusy] = useState(false);
    const [note, setNote] = useState('');
    const [error, setError] = useState('');
    const [missing, setMissing] = useState(false);
    const [version, setVersion] = useState(0);

    useEffect(() => {
        let stale = false;
        load(id).then((b) => { if (!stale) setData(b); }, (e) => { if (!stale) { if (notSetUp(e)) setMissing(true); else setError(message(e)); } });
        return () => { stale = true; };
    }, [id, version, planNow]);

    const count = kind === 'lifetime' ? 1 : Math.max(1, Math.min(24, Math.floor(Number(quantity)) || 1));
    const off = data?.discount ?? 0;
    const unit = { pro: PRICE.pro, pro_year: PRICE.proYear, pass: PRICE.pass, lifetime: PRICE.lifetime }[kind];
    const total = Math.round(unit * count * (100 - off) / 100);
    const what = kind === 'pro' ? `${count} month${count > 1 ? 's' : ''} of Pro` : kind === 'pro_year' ? `${count} year${count > 1 ? 's' : ''} of Pro` : kind === 'lifetime' ? 'Founders Lifetime' : `${count} event pass`;

    const pay = async () => {
        if (busy) return;
        setBusy(true);
        setError('');
        try {
            const amount = await recordPayment(id, kind, count);
            setNote(`Recorded ${peso(amount)}.`);
            setVersion((v) => v + 1);
            onPaid();
        } catch (e) { setError(message(e)); }
        setBusy(false);
        setAsking(false);
    };

    if (missing) return <section className={card}>Payments need the plans migration (20261219000000), and Pro by the year and Founders Lifetime need 20261220000000.</section>;
    return (
        <section className={card}>
            <h3 className="font-semibold">Record a payment</h3>
            {data && (
                <p className="mt-1 text-sm text-[var(--sw-muted)]">
                    Now on {data.plan}{data.plan !== 'free' && data.plan_until ? ` until ${day(data.plan_until)}` : ''} · {data.passes_unused} unused event pass{off > 0 ? ` · ${off}% off the next payment` : ''}
                </p>
            )}
            <div className="mt-4 flex flex-wrap items-end gap-3">
                <label className="flex flex-col gap-1 text-xs font-medium text-[var(--sw-muted)]">What they paid for
                    <Select value={kind} onChange={(e) => setKind(e.target.value as PaidKind)} className={`${input} w-48`}>
                        <option value="pro">Pro, by the month</option><option value="pro_year">Pro, by the year</option><option value="pass">Event pass</option><option value="lifetime">Founders Lifetime</option>
                    </Select>
                </label>
                <label className="flex flex-col gap-1 text-xs font-medium text-[var(--sw-muted)]">How many
                    <input type="number" min={1} max={24} value={kind === 'lifetime' ? '1' : quantity} disabled={kind === 'lifetime'} onChange={(e) => setQuantity(e.target.value)} className={`${input} w-24`} />
                </label>
                <button className={btn} onClick={() => { setNote(''); setAsking(true); }} disabled={!data}>Record {peso(total)}</button>
            </div>
            {note && <p role="status" className="mt-2 text-sm text-emerald-600">{note}</p>}
            {error && <p role="alert" className="mt-2 text-sm text-red-500">{error}</p>}
            {!!data?.payments.length && (
                <ul className="mt-4 divide-y divide-[var(--sw-line)] text-sm">
                    {data.payments.map((p, i) => <li key={i} className="py-2">{day(p.at)} · {peso(p.amount)} · {p.quantity} × {p.kind}{p.discount ? ` · ${p.discount}% off` : ''}</li>)}
                </ul>
            )}
            {asking && (
                <Sheet title="Record payment" onClose={() => !busy && setAsking(false)}>
                    <p className="text-sm text-[var(--sw-muted)]">You received {peso(total)} from {who} for {what}? It is added to their account at once.</p>
                    <div className="mt-5 flex justify-end gap-2">
                        <button className={btnGhost} onClick={() => setAsking(false)} disabled={busy}>Cancel</button>
                        <button className={btn} onClick={() => void pay()} disabled={busy}>Yes, record it</button>
                    </div>
                </Sheet>
            )}
        </section>
    );
}
