'use client';

import React, { useEffect, useState } from 'react';
import { message, referrals, type Referral } from '@/lib/superadmin';
import { card, day, Pill } from './ui';

export default function ReferralsTab() {
    const [rows, setRows] = useState<Referral[] | null>(null);
    const [error, setError] = useState('');
    useEffect(() => { referrals().then(setRows, (e) => setError(message(e))); }, []);

    return (
        <section className={card}>
            {error && <p role="alert" className="text-sm text-red-500">{error}</p>}
            {rows && !rows.length && <p className="text-sm text-[var(--sw-muted)]">No one has signed up from an invite link yet.</p>}
            <ul className="divide-y divide-[var(--sw-line)]">
                {rows?.map((r) => (
                    <li key={r.referred} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                        <span className="break-all"><strong>{r.referrer}</strong> invited <strong>{r.referred}</strong> · {day(r.at)}</span>
                        <Pill tone={r.rewarded ? 'ok' : undefined}>{r.rewarded ? 'Paid, reward given' : 'Not paid yet'}</Pill>
                    </li>
                ))}
            </ul>
        </section>
    );
}
