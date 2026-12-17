'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import AuthShell, { AuthButton, AuthError, AuthField } from '@/components/auth/AuthShell';

/** Where the link in the password reset email lands */
export default function ResetPasswordPage() {
    const router = useRouter();
    const [ready, setReady] = useState<'checking' | 'ok' | 'expired'>('checking');
    const [password, setPassword] = useState('');
    const [confirm, setConfirm] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        // The recovery link signs the visitor in; give the client a moment to read it from the URL
        const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
            if (event === 'PASSWORD_RECOVERY' || session) setReady('ok');
        });
        const t = setTimeout(async () => {
            const { data: { session } } = await supabase.auth.getSession();
            setReady(session ? 'ok' : 'expired');
        }, 1800);
        return () => { subscription.unsubscribe(); clearTimeout(t); };
    }, []);

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError(null);
        if (password.length < 8) { setError('Password must be at least 8 characters.'); return; }
        if (password !== confirm) { setError('Passwords do not match.'); return; }
        setLoading(true);
        try {
            const { error } = await supabase.auth.updateUser({ password, data: { has_password: true } });
            if (error) throw error;
            router.push('/admin/dashboard');
        } catch (err: any) {
            setError(err.message || 'Could not update your password');
            setLoading(false);
        }
    };

    return (
        <AuthShell title="Choose a new password" subtitle="Pick something you have not used before.">
            {ready === 'checking' && (
                <div className="flex items-center gap-2 text-sm text-[var(--sw-muted)]"><Loader2 size={16} className="animate-spin" /> Checking your link…</div>
            )}
            {ready === 'expired' && (
                <div className="space-y-4">
                    <AuthError>This reset link has expired or was already used.</AuthError>
                    <Link href="/admin/login" className="text-sm font-medium text-[var(--sw-ink)] hover:underline">Request a new link</Link>
                </div>
            )}
            {ready === 'ok' && (
                <form onSubmit={submit} className="space-y-5">
                    {error && <AuthError>{error}</AuthError>}
                    <AuthField label="New password" type="password" autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} placeholder="At least 8 characters" required />
                    <AuthField label="Confirm password" type="password" autoComplete="new-password" value={confirm} onChange={e => setConfirm(e.target.value)} placeholder="••••••••" required />
                    <AuthButton type="submit" loading={loading}>
                        {loading ? <><Loader2 size={16} className="animate-spin" /> Saving…</> : 'Update password'}
                    </AuthButton>
                </form>
            )}
        </AuthShell>
    );
}
