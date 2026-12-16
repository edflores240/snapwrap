'use client';

import { useEffect, useState } from 'react';
import { ArrowLeft, X } from 'lucide-react';
import { getDesktop } from '@/lib/desktop';

/**
 * The desktop app has no browser toolbar. When someone opens the booth from the admin area to check it, this gives
 * them the way back. It never shows in kiosk mode (guests must not leave the booth) or in a normal browser.
 * When the event requires the PIN to leave the booth, it asks for the PIN first.
 */
export default function BoothBackButton() {
    const [show, setShow] = useState(false);
    const [asking, setAsking] = useState(false);
    const [pin, setPin] = useState('');
    const [error, setError] = useState(false);

    useEffect(() => {
        const desktop = getDesktop();
        if (!desktop) return;
        let live = true;
        desktop.settings.get().then(s => { if (live && !(s.kioskActive ?? s.kiosk)) setShow(true); }).catch(() => {});
        return () => { live = false; };
    }, []);

    if (!show) return null;

    const leave = () => {
        // No earlier page (the app opened straight on the booth): go to the admin area instead
        const nav = (window as unknown as { navigation?: { canGoBack: boolean } }).navigation;
        if (nav ? nav.canGoBack : window.history.length > 1) window.history.back();
        else window.location.href = '/admin/dashboard';
    };

    async function press() {
        const admin = getDesktop()?.admin;
        const state = await admin?.isLocked().catch(() => null);
        if (admin && state?.locked && state.hasPin) { setAsking(true); setPin(''); setError(false); return; }
        // Not locked (or locked with no PIN set): lift any lock and go
        if (admin && state?.locked) await admin.unlock().catch(() => ({ ok: false }));
        leave();
    }

    async function submit(value: string) {
        const r = await getDesktop()?.admin?.unlock(value).catch(() => ({ ok: false }));
        if (r?.ok) { setAsking(false); leave(); } else { setError(true); setPin(''); }
    }

    return (
        <>
            <button
                onClick={() => void press()}
                className="fixed left-3 top-3 z-[60] flex items-center gap-1.5 rounded-full bg-white/10 border border-white/15 text-white text-sm font-semibold pl-3 pr-4 py-2.5 backdrop-blur active:scale-95 transition-transform"
            >
                <ArrowLeft size={16} /> Back to admin
            </button>
            {asking && (
                <div role="dialog" aria-label="Enter the PIN" className="fixed inset-0 z-[400] flex items-center justify-center bg-black/70 p-6 backdrop-blur-sm" onClick={() => setAsking(false)}>
                    <form onClick={e => e.stopPropagation()} onSubmit={e => { e.preventDefault(); if (pin.length === 4) void submit(pin); }}
                        className="relative w-full max-w-xs rounded-2xl border border-white/15 bg-neutral-900 p-6 text-center text-white shadow-2xl">
                        <button type="button" onClick={() => setAsking(false)} aria-label="Cancel" className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full bg-white/10"><X size={16} /></button>
                        <p className="text-lg font-bold">Enter the PIN</p>
                        <p className="mt-1 text-xs text-white/60">The operator PIN is needed to leave this booth.</p>
                        <input autoFocus type="password" inputMode="numeric" autoComplete="off" maxLength={4} value={pin} aria-label="Operator PIN"
                            onChange={e => { const v = e.target.value.replace(/\D/g, ''); setPin(v); setError(false); if (v.length === 4) void submit(v); }}
                            className="mt-4 h-14 w-full rounded-xl border border-white/20 bg-white/10 text-center text-2xl tracking-[0.6em] text-white outline-none focus:border-white" />
                        {error && <p role="alert" className="mt-3 text-sm font-bold text-red-300">Wrong PIN. Try again.</p>}
                    </form>
                </div>
            )}
        </>
    );
}
