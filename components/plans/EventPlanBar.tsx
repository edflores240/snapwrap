'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useEventPlan } from './useEventPlan';
import { myPlan, startEventPass, type Billing } from '@/lib/plans';

/** On the event page: how many photos are left, and using an event pass on this event */
export default function EventPlanBar({ eventId, guestCameraOn }: { eventId: string; guestCameraOn: boolean }) {
    const [changed, setChanged] = useState(0);
    const plan = useEventPlan(eventId, changed);
    const [billing, setBilling] = useState<Billing | null>(null);
    const [asking, setAsking] = useState(false);
    const [error, setError] = useState('');

    React.useEffect(() => {
        let stale = false;
        myPlan().then((b) => { if (!stale) setBilling(b); });
        return () => { stale = true; };
    }, [changed]);

    if (!plan || !billing) return null;
    // Nothing worth saying for a paid account with plenty of room
    if (billing.plan !== 'free' && (plan.left === null || plan.left > 100)) return null;

    const use = async () => {
        setError('');
        try { await startEventPass(eventId); setChanged((n) => n + 1); }
        catch (e) { setError((e as { message?: string }).message ?? 'Could not use the pass.'); }
        setAsking(false);
    };

    return (
        <div className="rounded-2xl border border-[var(--sw-line)] bg-[var(--sw-surface)] px-4 py-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <p>
                    <strong>{plan.used}{plan.limit === null ? '' : ` of ${plan.limit}`}</strong> photos used
                    {plan.pass_until && ` · event pass until ${new Date(plan.pass_until).toLocaleString()}`}
                </p>
                {billing.plan === 'free' && !plan.pass_until && (
                    billing.passes_unused > 0
                        ? asking
                            ? <span className="flex items-center gap-2">Starts now and lasts 3 days.
                                <button onClick={() => void use()} className="min-h-10 rounded-full bg-[var(--sw-primary)] px-4 font-semibold text-[var(--sw-primary-ink)]">Start pass</button>
                                <button onClick={() => setAsking(false)} className="min-h-10 px-2 font-semibold">Not yet</button></span>
                            : <button onClick={() => setAsking(true)} className="min-h-10 rounded-full bg-[var(--sw-primary)] px-4 font-semibold text-[var(--sw-primary-ink)]">Use an event pass ({billing.passes_unused})</button>
                        : <Link href="/admin/plan" className="font-semibold underline">Get more</Link>
                )}
            </div>
            {guestCameraOn && !plan.paid && <p className="mt-2 text-[var(--sw-muted)]">The guest camera only takes photos with Pro or an event pass.</p>}
            {error && <p role="alert" className="mt-2 text-red-500">{error}</p>}
        </div>
    );
}
