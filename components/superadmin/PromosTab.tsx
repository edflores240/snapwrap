'use client';

import React, { useEffect, useState } from 'react';
import Select from '@/components/ui/Select';
import { createPromo, message, promos, setPromoActive, type Promo } from '@/lib/superadmin';
import { btn, btnGhost, card, day, input, Pill } from './ui';

const gives = (p: Promo) => p.kind === 'pro_days' ? `${p.amount} days of Pro` : p.kind === 'event_pass' ? `${p.amount} event pass` : `${p.amount}% off one payment`;
const label = 'flex flex-col gap-1 text-xs font-medium text-[var(--sw-muted)]';

export default function PromosTab() {
    const [rows, setRows] = useState<Promo[] | null>(null);
    const [code, setCode] = useState('');
    const [kind, setKind] = useState<Promo['kind']>('pro_days');
    const [amount, setAmount] = useState('30');
    const [maxUses, setMaxUses] = useState('');
    const [ends, setEnds] = useState('');
    const [error, setError] = useState('');
    const [version, setVersion] = useState(0);

    useEffect(() => {
        let stale = false;
        promos().then((r) => { if (!stale) setRows(r); }, (e) => { if (!stale) setError(message(e)); });
        return () => { stale = true; };
    }, [version]);

    const run = async (work: () => Promise<void>) => {
        setError('');
        try { await work(); setVersion((v) => v + 1); } catch (e) { setError(message(e)); }
    };
    const create = (e: React.FormEvent) => {
        e.preventDefault();
        void run(async () => {
            await createPromo({ code, kind, amount: Number(amount), maxUses: maxUses ? Number(maxUses) : null, expires: ends ? new Date(`${ends}T23:59:59`).toISOString() : null });
            setCode('');
        });
    };

    return (
        <>
            <form onSubmit={create} className={`${card} flex flex-wrap items-end gap-3`}>
                <label className={label}>Code<input required value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={32} placeholder="6 or more" className={`${input} w-40`} /></label>
                <label className={label}>Gives
                    <Select value={kind} onChange={(e) => { const k = e.target.value as Promo['kind']; setKind(k); setAmount(k === 'pro_days' ? '30' : k === 'event_pass' ? '1' : '20'); }} className={`${input} w-44`}>
                        <option value="pro_days">Days of Pro</option><option value="event_pass">Event passes</option><option value="discount">Discount (%)</option>
                    </Select>
                </label>
                <label className={label}>Amount<input required type="number" min={1} value={amount} onChange={(e) => setAmount(e.target.value)} className={`${input} w-24`} /></label>
                <label className={label}>Use limit<input type="number" min={1} value={maxUses} onChange={(e) => setMaxUses(e.target.value)} placeholder="none" className={`${input} w-24`} /></label>
                <label className={label}>Ends<input type="date" value={ends} onChange={(e) => setEnds(e.target.value)} className={input} /></label>
                <button type="submit" className={btn}>Create code</button>
            </form>
            {error && <p role="alert" className="text-sm text-red-500">{error}</p>}
            <section className={card}>
                {rows && !rows.length && <p className="text-sm text-[var(--sw-muted)]">No codes yet.</p>}
                <ul className="divide-y divide-[var(--sw-line)]">
                    {rows?.map((p) => (
                        <li key={p.code} className="flex flex-wrap items-center justify-between gap-3 py-3">
                            <div className="min-w-0">
                                <p className="flex items-center gap-2 text-sm font-semibold break-all">{p.code} <Pill tone={p.active ? 'ok' : undefined}>{p.active ? 'On' : 'Off'}</Pill></p>
                                <p className="text-xs text-[var(--sw-muted)] break-all">{gives(p)} · used {p.uses}{p.max_uses ? ` of ${p.max_uses}` : ''}{p.expires_at ? ` · ends ${day(p.expires_at)}` : ''}{p.used_by ? ` · ${p.used_by}` : ''}</p>
                            </div>
                            <button className={btnGhost} onClick={() => void run(() => setPromoActive(p.code, !p.active))}>{p.active ? 'Switch off' : 'Switch on'}</button>
                        </li>
                    ))}
                </ul>
            </section>
        </>
    );
}
