'use client';

import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';

/** A panel that slides up from the bottom on a phone and sits in the middle on bigger screens */
export default function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
    const panel = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const before = document.activeElement as HTMLElement | null;
        panel.current?.focus();
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
        window.addEventListener('keydown', onKey);
        const overflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => {
            window.removeEventListener('keydown', onKey);
            document.body.style.overflow = overflow;
            before?.focus?.();
        };
        // Only on open: onClose is a new function on every render of the parent
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    return (
        <div className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center sm:p-6 bg-black/55 backdrop-blur-sm" onClick={onClose}>
            <div
                ref={panel}
                tabIndex={-1}
                role="dialog"
                aria-modal="true"
                aria-label={title}
                onClick={e => e.stopPropagation()}
                className="w-full sm:max-w-sm max-h-[88dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[var(--sw-surface)] text-[var(--sw-ink)] border border-[var(--sw-line)] shadow-2xl px-4 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))] outline-none"
            >
                <div className="flex items-center justify-between gap-3 mb-2">
                    <h2 className="text-base font-semibold tracking-tight truncate">{title}</h2>
                    <button onClick={onClose} aria-label="Close" className="shrink-0 w-11 h-11 -mr-2 grid place-items-center rounded-full text-[var(--sw-muted)] hover:bg-[var(--sw-surface2)]">
                        <X size={20} />
                    </button>
                </div>
                {children}
            </div>
        </div>
    );
}

export const sheetRow = 'flex w-full items-center gap-3 min-h-12 px-3 rounded-xl text-left text-[15px] font-medium hover:bg-[var(--sw-surface2)] active:bg-[var(--sw-surface2)]';
