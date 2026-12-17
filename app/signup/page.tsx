'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Loader2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { REFERRAL_CODE_KEY } from '@/lib/plans';
import AuthShell, { AuthButton, AuthError, AuthField } from '@/components/auth/AuthShell';
import SocialButtons from '@/components/auth/SocialButtons';

export default function SignupPage() {
    const router = useRouter();
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [checkEmail, setCheckEmail] = useState(false);

    useEffect(() => {
        const check = async () => {
            const { data: { session } } = await supabase.auth.getSession();
            if (session) router.replace('/admin/dashboard');
        };
        // Invited by another operator: kept until the new account exists
        try {
            const ref = new URLSearchParams(window.location.search).get('ref');
            if (ref && /^[A-Za-z0-9]{6,32}$/.test(ref)) localStorage.setItem(REFERRAL_CODE_KEY, ref);
        } catch { /* private mode */ }
        check();
    }, [router]);

    const handleSignup = async (e: React.FormEvent) => {
        e.preventDefault();
        setError(null);

        if (password !== confirmPassword) {
            setError('Passwords do not match.');
            return;
        }
        if (password.length < 8) {
            setError('Password must be at least 8 characters.');
            return;
        }

        setLoading(true);
        try {
            const { data, error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: `${window.location.origin}/onboarding` } });
            if (error) throw error;
            // No session yet means the address has to be confirmed from the email first
            if (data.session) router.push('/onboarding');
            else setCheckEmail(true);
        } catch (err: any) {
            setError(err.message || 'Failed to create account.');
        } finally {
            setLoading(false);
        }
    };

    if (checkEmail) {
        return (
            <AuthShell
                title="Check your email"
                subtitle="One more step before you choose your username."
                footer={<Link href="/admin/login" className="font-medium text-[var(--sw-ink)] hover:underline">← Back to sign in</Link>}
            >
                {/* Same words whether or not the address already has an account */}
                <div role="status" className="rounded-xl border border-[var(--sw-line)] bg-[var(--sw-surface)] p-5 text-[15px] leading-relaxed">
                    If <span className="break-all font-semibold">{email}</span> is new to SnapWrap, a confirmation link is on its way. Open it to finish setting up. It can take a minute, so check your spam folder too.
                </div>
                <button type="button" onClick={() => setCheckEmail(false)} className="mt-4 text-[13px] text-[var(--sw-muted)] hover:text-[var(--sw-ink)]">
                    Wrong address? Go back
                </button>
            </AuthShell>
        );
    }

    return (
        <AuthShell
            title="Create your account"
            subtitle="Start running your photo booth business, free."
            footer={
                <div className="space-y-3">
                    <p>Already have an account? <Link href="/admin/login" className="font-medium text-[var(--sw-ink)] hover:underline">Sign in</Link></p>
                    <Link href="/" className="block text-[var(--sw-muted2)] transition-colors hover:text-[var(--sw-ink)]">← Back to home</Link>
                </div>
            }
        >
            <form onSubmit={handleSignup} className="space-y-5">
                {error && <AuthError>{error}</AuthError>}
                <AuthField label="Email" type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@company.com" required />
                <AuthField label="Password" type="password" autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} placeholder="At least 8 characters" required />
                <AuthField label="Confirm password" type="password" autoComplete="new-password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} placeholder="••••••••" required />
                <AuthButton type="submit" loading={loading}>
                    {loading ? <><Loader2 size={16} className="animate-spin" /> Creating account…</> : 'Create account'}
                </AuthButton>
            </form>
            <SocialButtons />
        </AuthShell>
    );
}
