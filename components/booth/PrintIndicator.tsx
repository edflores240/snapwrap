'use client';

import React from 'react';
import { Check, Loader2, Printer, X } from 'lucide-react';
import { usePrintStatus } from '@/lib/use-print-status';
import { printTracker } from '@/lib/print-sheet';

/**
 * A small badge that shows the printer at work, wherever the guest or operator is in the booth: sending, printing
 * (with how many are waiting), done, or what went wrong. It never blocks anything.
 */
export default function PrintIndicator({ className = '' }: { className?: string }) {
    const st = usePrintStatus();
    const busy = st.sending > 0 || st.watching > 0;
    if (!busy && !st.error && !st.finished) return null;

    const base = `fixed left-4 bottom-4 z-[350] flex items-center gap-2 rounded-full px-4 py-2.5 text-xs font-bold text-white shadow-xl backdrop-blur ${className}`;
    if (st.error) {
        return (
            <div role="alert" className={`${base} max-w-[90vw] bg-red-600/90`}>
                <Printer size={14} className="shrink-0" />
                <span className="min-w-0 break-words">Print failed: {st.error}</span>
                <button onClick={() => printTracker.dismissError()} aria-label="Dismiss" className="shrink-0 rounded-full p-1 hover:bg-white/20"><X size={14} /></button>
            </div>
        );
    }
    if (busy) {
        const waiting = st.queued ?? 0;
        return (
            <div role="status" className={`${base} bg-black/75 border border-white/15`}>
                <Loader2 size={14} className="shrink-0 animate-spin" />
                <span>{st.sending > 0 ? 'Sending to the printer…' : waiting > 1 ? `Printing… ${waiting} in the queue` : 'Printing…'}</span>
            </div>
        );
    }
    return (
        <div role="status" className={`${base} bg-emerald-600/90`}>
            <Check size={14} className="shrink-0" />
            <span>Printed</span>
        </div>
    );
}
