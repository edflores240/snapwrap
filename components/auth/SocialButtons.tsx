'use client';

import React, { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { enabledProviders, PROVIDER_NAMES, type OAuthProvider } from '@/lib/oauth';
import { AuthError } from '@/components/auth/AuthShell';
import { getDesktop } from '@/lib/desktop';
import { finishBrowserSignIn, startBrowserSignIn } from '@/lib/desktop-signin';

const ICONS: Record<OAuthProvider, React.ReactNode> = {
    google: (
        <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>
            <path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62z" />
            <path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18z" />
            <path fill="#FBBC05" d="M3.97 10.72a5.41 5.41 0 0 1 0-3.44V4.95H.96a9 9 0 0 0 0 8.1l3.01-2.33z" />
            <path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.59C13.46.89 11.43 0 9 0A9 9 0 0 0 .96 4.95l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58z" />
        </svg>
    ),
    facebook: (
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden>
            <path fill="#1877F2" d="M24 12a12 12 0 1 0-13.88 11.85v-8.38H7.08V12h3.04V9.36c0-3 1.8-4.67 4.53-4.67 1.31 0 2.69.24 2.69.24v2.95h-1.52c-1.49 0-1.95.93-1.95 1.87V12h3.32l-.53 3.47h-2.79v8.38A12 12 0 0 0 24 12z" />
        </svg>
    ),
};

/**
 * "Continue with Google / Facebook". Only the providers switched on in Supabase are shown.
 * Google refuses sign-in inside app windows, so the desktop app opens the person's browser for it and is handed back
 * a one-time code. Older desktop builds can't do that: they are pointed at "Forgot your password?" instead.
 */
export default function SocialButtons() {
    const [providers, setProviders] = useState<OAuthProvider[]>([]);
    const [desktop, setDesktop] = useState(false);
    const [busy, setBusy] = useState<OAuthProvider | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [waiting, setWaiting] = useState(false);

    useEffect(() => {
        let alive = true;
        fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY! } })
            .then((r) => (r.ok ? r.json() : null))
            .then((settings) => {
                if (!alive) return;
                setDesktop(!!(window as { snapwrapDesktop?: unknown }).snapwrapDesktop);
                setProviders(enabledProviders(settings));
            })
            .catch(() => { });
        // Coming back with the browser's Back button restores the page as it was left
        const reset = () => setBusy(null);
        window.addEventListener('pageshow', reset);
        return () => { alive = false; window.removeEventListener('pageshow', reset); };
    }, []);

    // Desktop: the browser hands a code back through a link; collect it when it arrives (or was waiting when this page opened)
    useEffect(() => {
        const signIn = getDesktop()?.signIn;
        if (!signIn) return;
        let alive = true;
        const collect = async () => {
            const link = await signIn.take();
            if (!alive || !link) return;
            if (link.kind === 'error') { setWaiting(false); setBusy(null); setError('Sign-in was cancelled or did not finish. You can try again.'); return; }
            setWaiting(true);
            const failed = await finishBrowserSignIn(link.code);
            if (!alive) return;
            if (failed) { setWaiting(false); setBusy(null); setError(failed); return; }
            // The session is saved: the sign-in page takes it from here (dashboard, or onboarding for a new account)
            window.location.assign('/admin/login');
        };
        void collect();
        const stop = signIn.onLink(() => void collect());
        return () => { alive = false; stop(); };
    }, []);

    if (!providers.length) return null;

    if (desktop && !getDesktop()?.signIn) {
        return (
            <p className="mt-5 text-[13px] leading-relaxed text-[var(--sw-muted)]">
                Signed up with {providers.map((p) => PROVIDER_NAMES[p]).join(' or ')}? Use &ldquo;Forgot your password?&rdquo; on the sign-in screen to set a password for this app.
            </p>
        );
    }

    const go = async (provider: OAuthProvider) => {
        setBusy(provider);
        setError(null);
        if (desktop) {
            const failed = await startBrowserSignIn(provider);
            if (failed) { setError(failed); setBusy(null); } else setWaiting(true);
            return;
        }
        // The sign-in page sends a signed-in person on, and new accounts continue to onboarding from there
        const { error } = await supabase.auth.signInWithOAuth({ provider, options: { redirectTo: `${window.location.origin}/admin/login` } });
        if (error) { setError(error.message); setBusy(null); }
    };

    if (waiting) {
        return (
            <div className="mt-6 rounded-xl border border-[var(--sw-line2)] bg-[var(--sw-surface)] p-4 text-center" role="status">
                <Loader2 size={20} className="mx-auto animate-spin text-[var(--sw-muted)]" />
                <p className="mt-3 text-[15px] font-medium text-[var(--sw-ink)]">Finish signing in in your browser</p>
                <p className="mt-1 text-[13px] text-[var(--sw-muted)]">When you are done, this window signs you in by itself.</p>
                <button type="button" onClick={() => { setWaiting(false); setBusy(null); }} className="mt-3 text-[13px] underline text-[var(--sw-muted)]">Cancel</button>
            </div>
        );
    }

    return (
        <div className="mt-6">
            {error && <AuthError>{error}</AuthError>}
            <div className="flex items-center gap-3 text-xs text-[var(--sw-muted2)]">
                <span className="h-px flex-1 bg-[var(--sw-line)]" /> or <span className="h-px flex-1 bg-[var(--sw-line)]" />
            </div>
            <div className="mt-6 space-y-3">
                {providers.map((p) => (
                    <button
                        key={p}
                        type="button"
                        onClick={() => go(p)}
                        disabled={busy !== null}
                        className="flex h-12 w-full items-center justify-center gap-3 rounded-xl border border-[var(--sw-line2)] bg-[var(--sw-surface)] text-[15px] font-medium text-[var(--sw-ink)] transition-[transform,opacity] duration-150 ease-out active:scale-[0.98] disabled:opacity-60"
                    >
                        {busy === p ? <Loader2 size={18} className="animate-spin" /> : ICONS[p]}
                        Continue with {PROVIDER_NAMES[p]}
                    </button>
                ))}
            </div>
            <p className="mt-4 text-center text-xs text-[var(--sw-muted2)]">
                See how we handle your details in our <a href="/privacy" className="underline">privacy policy</a>.
            </p>
        </div>
    );
}
