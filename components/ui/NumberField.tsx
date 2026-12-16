'use client';

import React, { useState } from 'react';
import { Minus, Plus } from 'lucide-react';

interface NumberFieldProps {
    value: number;
    min: number;
    max: number;
    step?: number;
    unit?: string;
    onChange: (value: number) => void;
    'aria-label': string;
    className?: string;
}

/**
 * A number with its own minus and plus buttons instead of the browser's spinners. Typing is committed when you leave
 * the box or press Enter, so "600" is not clamped on the way to 600; arrow keys and the buttons apply at once.
 */
export default function NumberField({ value, min, max, step = 1, unit, onChange, className = '', ...rest }: NumberFieldProps) {
    // What is being typed; null means the box shows the saved value
    const [draft, setDraft] = useState<string | null>(null);
    const clamp = (n: number) => Math.min(max, Math.max(min, n));

    const commit = () => {
        if (draft === null) return;
        const n = Number(draft);
        setDraft(null);
        if (draft.trim() !== '' && Number.isFinite(n) && clamp(n) !== value) onChange(clamp(n));
    };
    const bump = (by: number) => {
        const next = clamp(Math.round((value + by) * 100) / 100);
        setDraft(null);
        if (next !== value) onChange(next);
    };

    const button = 'flex h-full w-8 shrink-0 items-center justify-center text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-900 disabled:opacity-30 disabled:hover:bg-transparent';
    return (
        <div className={`flex h-10 items-center overflow-hidden rounded-xl border border-neutral-200 bg-white focus-within:border-neutral-900 ${className}`}>
            <button type="button" tabIndex={-1} className={button} onClick={() => bump(-step)} disabled={value <= min} aria-label={`Decrease ${rest['aria-label']}`}><Minus size={13} /></button>
            <input
                inputMode="decimal"
                value={draft ?? String(value)}
                aria-label={rest['aria-label']}
                onChange={e => setDraft(e.target.value.replace(/[^\d.]/g, ''))}
                onFocus={e => e.target.select()}
                onBlur={commit}
                onKeyDown={e => {
                    if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                    else if (e.key === 'ArrowUp') { e.preventDefault(); bump(e.shiftKey ? step * 10 : step); }
                    else if (e.key === 'ArrowDown') { e.preventDefault(); bump(e.shiftKey ? -step * 10 : -step); }
                    else if (e.key === 'Escape') setDraft(null);
                }}
                className="h-full w-full min-w-0 bg-transparent text-center text-xs font-bold tabular-nums text-neutral-900 outline-none"
            />
            {unit && <span className="pointer-events-none pr-1 text-[10px] font-semibold uppercase text-neutral-400">{unit}</span>}
            <button type="button" tabIndex={-1} className={button} onClick={() => bump(step)} disabled={value >= max} aria-label={`Increase ${rest['aria-label']}`}><Plus size={13} /></button>
        </div>
    );
}
