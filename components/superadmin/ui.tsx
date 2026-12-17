import React from 'react';

const base = 'inline-flex h-11 whitespace-nowrap items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition-[transform,opacity] duration-150 ease-out active:scale-[0.98] disabled:opacity-50';
export const btn = `${base} bg-[var(--sw-primary)] text-[var(--sw-primary-ink)]`;
export const btnGhost = `${base} border border-[var(--sw-line2)] text-[var(--sw-ink)]`;
export const btnDanger = `${base} bg-red-600 text-white`;
export const card = 'rounded-3xl border border-[var(--sw-line)] bg-[var(--sw-surface)] p-5 md:p-6';
export const input = 'h-11 rounded-xl border border-[var(--sw-line)] bg-[var(--sw-surface)] px-3.5 text-sm text-[var(--sw-ink)] outline-none focus:border-[var(--sw-ink)]';

export const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : 'never');

export function Pill({ children, tone }: { children: React.ReactNode; tone?: 'ok' | 'danger' }) {
    const colour = tone === 'danger' ? 'bg-red-500/15 text-red-500' : tone === 'ok' ? 'bg-emerald-500/15 text-emerald-600' : 'bg-[var(--sw-surface2)] text-[var(--sw-muted)]';
    return <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${colour}`}>{children}</span>;
}
