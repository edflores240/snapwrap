'use client';

import React from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';
import { useSwTheme, type ThemePref } from '@/lib/sw-theme';

const OPTIONS: { value: ThemePref; label: string; icon: typeof Sun }[] = [
    { value: 'light', label: 'Light', icon: Sun },
    { value: 'dark', label: 'Dark', icon: Moon },
    { value: 'system', label: 'Match device', icon: Monitor },
];

/** Three-way light / dark / system switch. `compact` shows icons only. */
export default function ThemeToggle({ compact = false, className = '' }: { compact?: boolean; className?: string }) {
    const { pref, set } = useSwTheme();
    return (
        <div role="radiogroup" aria-label="Color theme" className={`inline-flex rounded-full border border-[var(--sw-line)] bg-[var(--sw-surface2)] p-0.5 ${className}`}>
            {OPTIONS.map(({ value, label, icon: Icon }) => {
                const on = pref === value;
                return (
                    <button
                        key={value}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        aria-label={label}
                        title={label}
                        onClick={() => set(value)}
                        className={`flex items-center justify-center gap-1.5 rounded-full text-xs font-medium transition-colors duration-150 active:scale-95 ${compact ? 'h-8 w-8' : 'h-8 px-3'} ${on ? 'bg-[var(--sw-surface)] text-[var(--sw-ink)] shadow-sm' : 'text-[var(--sw-muted)] [@media(hover:hover)]:hover:text-[var(--sw-ink)]'}`}
                    >
                        <Icon size={14} />
                        {!compact && <span>{label}</span>}
                    </button>
                );
            })}
        </div>
    );
}
