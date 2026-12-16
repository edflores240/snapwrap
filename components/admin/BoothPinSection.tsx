'use client';

import React, { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { getDesktop } from '@/lib/desktop';
import { useBoothPin } from '@/lib/use-booth-pin';

const input = 'h-11 w-full rounded-xl border border-[var(--sw-line)] bg-[var(--sw-surface)] px-3.5 text-sm tracking-[0.3em] text-[var(--sw-ink)] outline-none transition-colors placeholder:text-[var(--sw-muted2)] focus:border-[var(--sw-ink)]';
const btn = 'inline-flex h-11 items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold transition-[transform,opacity] duration-150 ease-out active:scale-[0.98] disabled:opacity-50 disabled:active:scale-100';

const digits = (v: string) => v.replace(/\D/g, '').slice(0, 4);

/**
 * Set, change or remove the operator PIN of the booth computer. One PIN covers leaving a locked booth, quitting the
 * kiosk and changing the booth computer's settings. It is stored on this computer only, so it is set in the desktop app.
 */
export default function BoothPinSection() {
    const { inDesktop, hasPin, refresh } = useBoothPin();
    const [current, setCurrent] = useState('');
    const [next, setNext] = useState('');
    const [busy, setBusy] = useState(false);
    const [msg, setMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

    if (!inDesktop) {
        return <p className="text-sm text-[var(--sw-muted)]">The PIN is kept on the booth computer, so it is set in the SnapWrap desktop app. Open this page in the desktop app on that computer.</p>;
    }

    async function save(exitPin: string | null) {
        const desktop = getDesktop();
        if (!desktop) return;
        if (exitPin !== null && !/^\d{4}$/.test(exitPin)) { setMsg({ kind: 'error', text: 'The PIN is 4 digits.' }); return; }
        if (hasPin && !/^\d{4}$/.test(current)) { setMsg({ kind: 'error', text: 'Enter the current PIN first.' }); return; }
        setBusy(true); setMsg(null);
        try {
            await desktop.settings.set({ exitPin, ...(hasPin ? { currentPin: current } : {}) });
            setCurrent(''); setNext('');
            refresh();
            setMsg({ kind: 'ok', text: exitPin === null ? 'PIN removed.' : 'PIN saved.' });
        } catch {
            setMsg({ kind: 'error', text: hasPin ? 'That did not work. Check the current PIN and try again.' : 'Could not save the PIN. Try again.' });
        } finally { setBusy(false); }
    }

    return (
        <div>
            <p className="text-sm text-[var(--sw-muted)]">{hasPin === null ? 'Checking this computer…' : hasPin ? 'A PIN is set on this computer.' : 'No PIN is set on this computer yet.'}</p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {hasPin && (
                    <input type="password" inputMode="numeric" autoComplete="off" value={current} onChange={e => setCurrent(digits(e.target.value))} placeholder="Current PIN" className={input} aria-label="Current PIN" />
                )}
                <input type="password" inputMode="numeric" autoComplete="off" value={next} onChange={e => setNext(digits(e.target.value))} placeholder={hasPin ? 'New PIN (4 digits)' : 'PIN (4 digits)'} className={input} aria-label={hasPin ? 'New PIN' : 'PIN'} />
            </div>
            <div className="mt-3 flex flex-wrap gap-3">
                <button onClick={() => void save(next)} disabled={busy || next.length !== 4} className={`${btn} bg-[var(--sw-primary)] text-[var(--sw-primary-ink)]`}>
                    {busy ? <Loader2 size={16} className="animate-spin" /> : hasPin ? 'Change PIN' : 'Save PIN'}
                </button>
                {hasPin && <button onClick={() => void save(null)} disabled={busy || current.length !== 4} className={`${btn} border border-[var(--sw-line2)] text-[var(--sw-ink)]`}>Remove PIN</button>}
            </div>
            {msg && <p role={msg.kind === 'error' ? 'alert' : 'status'} className={`mt-3 text-sm ${msg.kind === 'error' ? 'text-red-500' : 'text-emerald-600'}`}>{msg.text}</p>}
            <p className="mt-4 text-xs text-[var(--sw-muted2)]">One PIN covers going back to admin from a locked booth, quitting the kiosk, and changing the booth computer&apos;s settings. Turn the lock on per event, in the event&apos;s Booth settings.</p>
        </div>
    );
}
