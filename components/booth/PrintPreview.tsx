'use client';

import React, { useEffect, useState } from 'react';
import { Loader2, Minus, Plus, Printer, SlidersHorizontal, X } from 'lucide-react';
import { PAPER_LABELS, printSheet, renderSheet, type PrintSetup, type SheetPlan } from '@/lib/print-sheet';
import { usePrintStatus } from '@/lib/use-print-status';

interface PrintPreviewProps {
    /** The finished booth photo */
    photoUrl: string;
    setup: PrintSetup;
    themeColor: string;
    /** Send straight to the printer as soon as the sheet is ready */
    instant?: boolean;
    /** Copies this guest may still print (undefined = no limit) */
    copiesLeft?: number;
    /** Told how many copies went to the printer */
    onPrinted?: (copies: number) => void;
    /** Open the full print studio for one-off layouts (hidden when not given) */
    onCustomize?: () => void;
    onClose: () => void;
}

/**
 * The booth's print screen: shows the sheet exactly as it will print (the template's paper, photo turned
 * and repeated to fit) with one Print button.
 */
export default function PrintPreview({ photoUrl, setup, themeColor, instant, copiesLeft, onPrinted, onCustomize, onClose }: PrintPreviewProps) {
    const [sheet, setSheet] = useState<{ url: string; plan: SheetPlan } | null>(null);
    const [failed, setFailed] = useState(false);
    const [copies, setCopies] = useState(1);
    const [sent, setSent] = useState(false);
    const [printError, setPrintError] = useState<string | null>(null);
    // A desktop print takes seconds; until it is done Print must not be tappable again (each tap would queue more copies)
    const [printing, setPrinting] = useState(false);
    // What the printer is doing (desktop app): sending, then printing until its queue is empty
    const status = usePrintStatus();
    const printerBusy = status.sending > 0 || status.watching > 0;

    useEffect(() => {
        // Mounted fresh for each photo (the booth clears the photo between guests), so no reset needed here
        let cancelled = false;
        renderSheet(photoUrl, setup)
            .then(result => {
                if (cancelled) return;
                setSheet(result);
                if (instant && copiesLeft !== 0) {
                    void printSheet(result.url, result.plan, 1).then(r => {
                        // Counted even if the guest closed the screen meanwhile: the print did go out
                        if (r.ok) onPrinted?.(1);
                        if (cancelled) return;
                        if (r.ok) setSent(true); else setPrintError(r.message);
                    });
                }
            })
            .catch(() => { if (!cancelled) setFailed(true); });
        return () => { cancelled = true; };
        // Runs once per photo; the limit and callback are read at that moment
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [photoUrl, setup, instant]);

    const maxCopies = Math.min(10, copiesLeft ?? 10);
    const print = () => {
        if (!sheet || maxCopies <= 0 || printing) return;
        const n = Math.min(copies, maxCopies);
        setPrintError(null);
        setPrinting(true);
        void printSheet(sheet.url, sheet.plan, n).then(r => {
            setPrinting(false);
            if (!r.ok) { setPrintError(r.message); return; }
            onPrinted?.(n);
            setCopies(1);
            setSent(true);
        });
    };

    const perSheet = sheet?.plan.cells.length ?? 1;

    return (
        <div className="fixed inset-0 z-[300] flex flex-col items-center justify-center gap-6 p-6 text-white" style={{ background: 'rgba(0,0,0,0.9)', backdropFilter: 'blur(16px)' }}>
            <button onClick={onClose} className="absolute top-5 right-5 w-11 h-11 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center" aria-label="Close">
                <X size={20} />
            </button>

            <div className="flex-1 min-h-0 w-full flex items-center justify-center">
                {sheet ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={sheet.url} alt="Print preview" className="max-h-full max-w-full object-contain rounded-sm shadow-2xl bg-white" />
                ) : failed ? (
                    <p className="text-sm text-white/60">Couldn&apos;t prepare the print. Try the print studio instead.</p>
                ) : (
                    <div className="flex flex-col items-center gap-3 text-white/50">
                        <Loader2 size={28} className="animate-spin" />
                        <span className="text-[11px] font-black uppercase tracking-widest">Preparing your print…</span>
                    </div>
                )}
            </div>

            <div className="w-full max-w-md flex flex-col items-center gap-4">
                <p className="text-[11px] font-bold uppercase tracking-widest text-white/50">
                    {PAPER_LABELS[setup.paper.name] ?? `${setup.paper.width}×${setup.paper.height} mm`}
                    {perSheet > 1 ? ` · ${perSheet} per sheet` : ''}
                </p>

                {sent ? (
                    <div className="flex flex-col items-center gap-3">
                        <p role="status" className="text-lg font-bold flex items-center gap-2">
                            {printerBusy
                                ? <><Loader2 size={20} className="animate-spin" /> {status.sending > 0 ? 'Sending to the printer…' : (status.queued ?? 0) > 1 ? `Printing… ${status.queued} in the queue` : 'Printing…'}</>
                                : status.error ? 'The print did not go through' : status.finished ? 'Printed ✓' : 'Sent to the printer'}
                        </p>
                        {printerBusy && <p className="text-xs text-white/60">You can keep going while it prints.</p>}
                        <div className="flex gap-3">
                            {maxCopies > 0 && <button onClick={() => setSent(false)} className="px-5 py-3 rounded-xl border border-white/20 text-sm font-bold hover:bg-white/10">Print again</button>}
                            <button onClick={onClose} className="px-8 py-3 rounded-xl text-sm font-black" style={{ background: themeColor, color: '#fff' }}>{printerBusy ? 'Keep going' : 'Done'}</button>
                        </div>
                    </div>
                ) : (
                    <>
                        <div className="flex items-center gap-4">
                            <span className="text-xs font-bold text-white/60">Copies</span>
                            <div className="flex items-center rounded-full bg-white/10">
                                <button onClick={() => setCopies(c => Math.max(1, c - 1))} className="w-10 h-10 flex items-center justify-center" aria-label="Fewer copies"><Minus size={16} /></button>
                                <span className="w-8 text-center font-black tabular-nums">{copies}</span>
                                <button onClick={() => setCopies(c => Math.min(maxCopies, c + 1))} className="w-10 h-10 flex items-center justify-center" aria-label="More copies"><Plus size={16} /></button>
                            </div>
                        </div>
                        {printError && <p role="alert" className="text-sm font-bold text-red-300 text-center">{printError}</p>}
                        <button
                            onClick={print}
                            disabled={!sheet || maxCopies <= 0 || printing}
                            className="w-full h-14 rounded-2xl text-base font-black flex items-center justify-center gap-3 shadow-2xl disabled:opacity-40"
                            style={{ background: themeColor, color: '#fff' }}
                        >
                            {printing ? <Loader2 size={20} className="animate-spin" /> : <Printer size={20} />} {printing ? 'Printing…' : 'Print'}
                        </button>
                        {printing && (
                            <button onClick={onClose} className="text-sm font-bold text-white/80 underline underline-offset-4 hover:text-white">Keep taking photos while it prints</button>
                        )}
                        {copiesLeft !== undefined && (
                            <p className="text-[11px] font-bold text-white/50">{maxCopies > 0 ? `${maxCopies} cop${maxCopies === 1 ? 'y' : 'ies'} left for this guest` : 'This guest has used their prints'}</p>
                        )}
                        {onCustomize && (
                            <button onClick={onCustomize} className="text-[11px] font-bold uppercase tracking-widest text-white/50 hover:text-white flex items-center gap-2">
                                <SlidersHorizontal size={13} /> Custom layout in print studio
                            </button>
                        )}
                    </>
                )}
            </div>
        </div>
    );
}
