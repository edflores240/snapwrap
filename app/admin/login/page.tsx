'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import AuthShell, { AuthButton, AuthError, AuthField } from '@/components/auth/AuthShell';
import SocialButtons from '@/components/auth/SocialButtons';
import { oauthError } from '@/lib/oauth';

export default function AdminLoginPage() {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [mode, setMode] = useState<'signin' | 'forgot'>('signin');
    const [sent, setSent] = useState(false);
    const router = useRouter();

    useEffect(() => {
        // Back from Google or Facebook without a sign-in
        const failed = oauthError(window.location.search, window.location.hash);
        if (failed) setError(failed);

        const checkUser = async () => {
            const { data: { session } } = await supabase.auth.getSession();
            if (session) router.replace('/admin/dashboard');
        };
        checkUser();
    }, [router]);

    const handleLogin = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        setError(null);
        try {
            const { error } = await supabase.auth.signInWithPassword({ email, password });
            if (error) throw error;
            router.push('/admin/dashboard');
        } catch (err: any) {
            setError(err.message || 'Failed to sign in');
        } finally {
            setLoading(false);
        }
    };

    const handleForgot = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        setError(null);
        try {
            const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/admin/reset-password` });
            if (error) throw error;
            // Same message whether or not the address has an account
            setSent(true);
        } catch (err: any) {
            setError(err.message || 'Could not send the reset email');
        } finally {
            setLoading(false);
        }
    };

    if (mode === 'forgot') {
        return (
            <AuthShell
                title="Reset your password"
                subtitle="Enter your email and we will send you a link to choose a new one."
                footer={<button onClick={() => { setMode('signin'); setSent(false); setError(null); }} className="font-medium text-[var(--sw-ink)] hover:underline">← Back to sign in</button>}
            >
                {sent ? (
                    <div role="status" className="rounded-xl border border-[var(--sw-line)] bg-[var(--sw-surface)] p-5 text-[15px] leading-relaxed">
                        If an account exists for <span className="font-semibold">{email}</span>, a reset link is on its way. It can take a minute to arrive.
                    </div>
                ) : (
                    <form onSubmit={handleForgot} className="space-y-5">
                        {error && <AuthError>{error}</AuthError>}
                        <AuthField label="Email" type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@company.com" required />
                        <AuthButton type="submit" loading={loading}>
                            {loading ? <><Loader2 size={16} className="animate-spin" /> Sending…</> : 'Send reset link'}
                        </AuthButton>
                    </form>
                )}
            </AuthShell>
        );
    }

    return (
        <AuthShell
            title="Welcome back"
            subtitle="Sign in to manage your events."
            footer={
                <div className="space-y-3">
                    <p>Don&apos;t have an account? <Link href="/signup" className="font-medium text-[var(--sw-ink)] hover:underline">Sign up free</Link></p>
                    <Link href="/" className="block text-[var(--sw-muted2)] transition-colors hover:text-[var(--sw-ink)]">← Back to home</Link>
                </div>
            }
        >
            <form onSubmit={handleLogin} className="space-y-5">
                {error && <AuthError>{error}</AuthError>}
                <AuthField label="Email" type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@company.com" required />
                <div>
                    <AuthField label="Password" type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} placeholder="••••••••" required />
                    <button type="button" onClick={() => { setMode('forgot'); setError(null); }} className="mt-2 text-[13px] text-[var(--sw-muted)] transition-colors hover:text-[var(--sw-ink)]">
                        Forgot your password?
                    </button>
                </div>
                <AuthButton type="submit" loading={loading}>
                    {loading ? <><Loader2 size={16} className="animate-spin" /> Signing in…</> : 'Sign in'}
                </AuthButton>
            </form>
            <SocialButtons />
        </AuthShell>
    );
}
