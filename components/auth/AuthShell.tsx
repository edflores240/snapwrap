'use client';

import React from 'react';
import Link from 'next/link';
import { Instrument_Serif } from 'next/font/google';
import Logo from '@/components/ui/Logo';
import ThemeToggle from '@/components/ui/ThemeToggle';
import { ThemeScript, useSwTheme } from '@/lib/sw-theme';

const serif = Instrument_Serif({ subsets: ['latin'], weight: '400', style: ['normal', 'italic'], variable: '--font-sw-serif', display: 'swap' });

/** A printed strip for the brand panel: static, three frames. */
function MiniStrip() {
    const frames = [
        ['linear-gradient(160deg,#3b2f5c,#c2577a)', '#f2c9b0', '#1d1a2b'],
        ['linear-gradient(160deg,#16424a,#53b6a0)', '#e6b896', '#0f2a2e'],
        ['linear-gradient(160deg,#5c3a14,#f0b545)', '#f0c7a4', '#2b1b08'],
    ];
    return (
        <div className="w-[170px] rounded-[9px] bg-[#F4F2EC] p-2.5 pb-10 shadow-[0_40px_80px_-20px_rgba(0,0,0,0.7)]" style={{ transform: 'rotate(-3deg)' }}>
            <div className="space-y-2.5">
                {frames.map(([bg, head, body], i) => (
                    <div key={i} className="relative aspect-[4/3] overflow-hidden rounded-[3px]" style={{ background: bg }}>
                        <div className="absolute left-1/2 top-[30%] h-[26%] w-[20%] -translate-x-1/2 rounded-full" style={{ background: head }} />
                        <div className="absolute left-1/2 top-[58%] h-[60%] w-[56%] -translate-x-1/2 rounded-t-[999px]" style={{ background: body }} />
                    </div>
                ))}
            </div>
        </div>
    );
}

/** Shared frame for sign in, sign up, onboarding and password reset: brand panel on the left, form on the right. */
export default function AuthShell({ title, subtitle, children, footer }: {
    title: string;
    subtitle?: string;
    children: React.ReactNode;
    footer?: React.ReactNode;
}) {
    useSwTheme();
    return (
        <div className={`sw-app ${serif.variable} min-h-dvh lg:grid lg:grid-cols-[1fr_1.05fr]`}>
            <ThemeScript />

            {/* Brand panel: always dark, like the landing page */}
            <aside className="relative hidden lg:flex flex-col justify-between overflow-hidden bg-[#0B0B0C] p-12 text-[#F4F2EC]">
                <div className="pointer-events-none absolute -right-32 top-1/4 h-[460px] w-[460px] rounded-full bg-[#D4FF3A]/[0.08] blur-[110px]" />
                <Link href="/" className="relative flex items-center gap-2.5 w-fit" aria-label="SnapWrap home">
                    <Logo size={32} />
                    <span className="text-[17px] font-semibold tracking-tight">SnapWrap</span>
                </Link>
                <div className="relative flex items-center gap-10">
                    <MiniStrip />
                    <div>
                        <h2 className="text-5xl font-semibold leading-[1.02] tracking-[-0.035em]">
                            Every guest,<br />
                            <span className="sw-accent-serif text-[#D4FF3A]">every strip.</span>
                        </h2>
                        <p className="mt-5 max-w-xs text-[15px] leading-relaxed text-[#F4F2EC]/60">Run the booth, design the prints and send everyone home with their photos.</p>
                    </div>
                </div>
                <p className="relative text-xs text-[#F4F2EC]/35">Built by someone who runs a photo booth business.</p>
            </aside>

            {/* Form */}
            <main className="relative flex min-h-dvh flex-col px-5 py-6 sm:px-10">
                <div className="flex items-center justify-between">
                    <Link href="/" className="flex items-center gap-2 lg:invisible" aria-label="SnapWrap home">
                        <Logo size={28} />
                        <span className="text-[15px] font-semibold tracking-tight">SnapWrap</span>
                    </Link>
                    <ThemeToggle compact />
                </div>

                <div className="flex flex-1 items-center justify-center py-10">
                    <div className="w-full max-w-[400px]">
                        <h1 className="sw-heading text-[34px] leading-tight">{title}</h1>
                        {subtitle && <p className="mt-2 text-[15px] text-[var(--sw-muted)]">{subtitle}</p>}
                        <div className="mt-8">{children}</div>
                        {footer && <div className="mt-8 border-t border-[var(--sw-line)] pt-6 text-sm text-[var(--sw-muted)]">{footer}</div>}
                    </div>
                </div>
            </main>
        </div>
    );
}

/** Labelled text input in the auth style */
export function AuthField({ label, hint, className = '', ...props }: React.InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string }) {
    const id = React.useId();
    return (
        <div className={className}>
            <label htmlFor={id} className="mb-2 block text-[13px] font-medium text-[var(--sw-muted)]">{label}</label>
            <input
                id={id}
                {...props}
                className="h-12 w-full rounded-xl border border-[var(--sw-line)] bg-[var(--sw-surface)] px-4 text-[15px] text-[var(--sw-ink)] outline-none transition-colors placeholder:text-[var(--sw-muted2)] focus:border-[var(--sw-ink)]"
            />
            {hint && <p className="mt-1.5 text-xs text-[var(--sw-muted2)]">{hint}</p>}
        </div>
    );
}

/** Full-width primary button */
export function AuthButton({ loading, children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { loading?: boolean }) {
    return (
        <button
            {...props}
            disabled={props.disabled || loading}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--sw-primary)] text-[15px] font-semibold text-[var(--sw-primary-ink)] transition-[transform,opacity] duration-150 ease-out active:scale-[0.98] disabled:opacity-60 disabled:active:scale-100"
        >
            {children}
        </button>
    );
}

export function AuthError({ children }: { children: React.ReactNode }) {
    return <div role="alert" className="mb-5 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-600 dark:text-red-300 [html[data-sw-theme=dark]_&]:text-red-300">{children}</div>;
}
