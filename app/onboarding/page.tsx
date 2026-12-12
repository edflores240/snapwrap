'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { createProfile, isUsernameTaken } from '@/lib/auth';
import { Check, Loader2 } from 'lucide-react';
import AuthShell, { AuthButton, AuthError, AuthField } from '@/components/auth/AuthShell';

export default function OnboardingPage() {
    const router = useRouter();
    const [step, setStep] = useState(1);
    const [userId, setUserId] = useState<string | null>(null);
    const [loading, setLoading] = useState(true);
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const [username, setUsername] = useState('');
    const [usernameStatus, setUsernameStatus] = useState<'idle' | 'checking' | 'taken' | 'available'>('idle');
    const [businessName, setBusinessName] = useState('');
    const [location, setLocation] = useState('');

    useEffect(() => {
        const init = async () => {
            const { data: { session } } = await supabase.auth.getSession();
            if (!session) {
                router.push('/admin/login');
                return;
            }
            // If profile already exists, skip onboarding
            const { data } = await supabase
                .from('profiles')
                .select('id')
                .eq('id', session.user.id)
                .single();
            if (data) {
                router.push('/admin/dashboard');
                return;
            }
            setUserId(session.user.id);
            setLoading(false);
        };
        init();
    }, [router]);

    // Debounced username check
    useEffect(() => {
        if (!username) {
            setUsernameStatus('idle');
            return;
        }
        const clean = username.toLowerCase().replace(/[^a-z0-9_-]/g, '');
        if (clean !== username) {
            setUsername(clean);
            return;
        }
        if (username.length < 3) {
            setUsernameStatus('idle');
            return;
        }
        setUsernameStatus('checking');
        const timer = setTimeout(async () => {
            const taken = await isUsernameTaken(username);
            setUsernameStatus(taken ? 'taken' : 'available');
        }, 500);
        return () => clearTimeout(timer);
    }, [username]);

    const handleNext = () => {
        if (usernameStatus !== 'available') return;
        setStep(2);
    };

    const handleSubmit = async () => {
        if (!userId) return;
        setSubmitting(true);
        setError(null);
        try {
            await createProfile(userId, username, businessName || undefined, location || undefined);
            router.push('/admin/dashboard');
        } catch (err: any) {
            setError(err.message || 'Something went wrong. Check the browser console for details.');
            setSubmitting(false);
        }
    };

    if (loading) {
        return (
            <div className="sw-app min-h-dvh flex items-center justify-center">
                <Loader2 className="w-6 h-6 animate-spin text-[var(--sw-muted)]" />
            </div>
        );
    }

    const host = typeof window !== 'undefined' ? window.location.host : 'snapwrap.com';

    const stepper = (
        <div className="mb-8 flex items-center gap-3">
            {[1, 2].map((s) => (
                <div key={s} className="flex items-center gap-2">
                    <div className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold transition-colors ${s <= step ? 'bg-[var(--sw-primary)] text-[var(--sw-primary-ink)]' : 'bg-[var(--sw-surface2)] text-[var(--sw-muted2)]'}`}>
                        {s < step ? <Check size={14} /> : s}
                    </div>
                    {s < 2 && <div className={`h-0.5 w-10 rounded-full transition-colors ${step > s ? 'bg-[var(--sw-primary)]' : 'bg-[var(--sw-line)]'}`} />}
                </div>
            ))}
            <span className="ml-auto text-xs font-medium text-[var(--sw-muted2)]">Step {step} of 2</span>
        </div>
    );

    return (
        <AuthShell
            title={step === 1 ? 'Choose your username' : 'About your business'}
            subtitle={step === 1 ? 'This becomes your public page address.' : 'Help clients find and recognise you. You can change this later.'}
        >
            {stepper}

            {step === 1 && (
                <div className="space-y-6">
                    <div>
                        <label htmlFor="username" className="mb-2 block text-[13px] font-medium text-[var(--sw-muted)]">Username</label>
                        <div className="relative">
                            <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 select-none font-mono text-sm text-[var(--sw-muted2)]">{host}/u/</span>
                            <input
                                id="username"
                                type="text"
                                value={username}
                                onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ''))}
                                style={{ paddingLeft: `${host.length * 8.2 + 48}px` }}
                                className="h-12 w-full rounded-xl border border-[var(--sw-line)] bg-[var(--sw-surface)] pr-10 font-mono text-[15px] text-[var(--sw-ink)] outline-none transition-colors placeholder:text-[var(--sw-muted2)] focus:border-[var(--sw-ink)]"
                                placeholder="your-name"
                                minLength={3}
                                maxLength={30}
                                autoComplete="off"
                            />
                            <div className="absolute right-3 top-1/2 -translate-y-1/2">
                                {usernameStatus === 'checking' && <Loader2 size={16} className="animate-spin text-[var(--sw-muted2)]" />}
                                {usernameStatus === 'available' && <Check size={16} className="text-emerald-500" />}
                                {usernameStatus === 'taken' && <span className="text-xs font-bold text-red-500">✗</span>}
                            </div>
                        </div>
                        <div className="mt-2 min-h-5 text-xs">
                            {usernameStatus === 'taken' && <p className="font-medium text-red-500">That username is already taken.</p>}
                            {usernameStatus === 'available' && <p className="font-medium text-emerald-600">Username is available.</p>}
                            {username.length > 0 && username.length < 3 && <p className="text-[var(--sw-muted2)]">At least 3 characters.</p>}
                        </div>
                    </div>
                    <AuthButton type="button" onClick={handleNext} disabled={usernameStatus !== 'available'}>Continue</AuthButton>
                </div>
            )}

            {step === 2 && (
                <div className="space-y-5">
                    {error && <AuthError>{error}</AuthError>}
                    <AuthField label="Business name (optional)" value={businessName} onChange={(e) => setBusinessName(e.target.value)} placeholder="e.g. Jay's Photo Co." />
                    <AuthField label="Location (optional)" value={location} onChange={(e) => setLocation(e.target.value)} placeholder="e.g. Los Angeles, CA" />
                    <div className="flex gap-3 pt-2">
                        <button
                            type="button"
                            onClick={() => setStep(1)}
                            className="h-12 flex-1 rounded-xl border border-[var(--sw-line2)] text-[15px] font-medium text-[var(--sw-ink)] transition-transform duration-150 active:scale-[0.98]"
                        >
                            Back
                        </button>
                        <div className="flex-[2]">
                            <AuthButton type="button" onClick={handleSubmit} loading={submitting}>
                                {submitting ? <><Loader2 size={16} className="animate-spin" /> Setting up…</> : 'Launch dashboard'}
                            </AuthButton>
                        </div>
                    </div>
                </div>
            )}
        </AuthShell>
    );
}
