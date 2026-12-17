'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Check, Download, ExternalLink, Loader2, LogOut } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { hasPassword } from '@/lib/oauth';
import { useAdmin } from '../layout';
import ThemeToggle from '@/components/ui/ThemeToggle';
import { BASE_EVENT_DEFAULTS, type EventDefaults } from '@/lib/event-defaults';
import Select from '@/components/ui/Select';
import BoothPinSection from '@/components/admin/BoothPinSection';
import BoothComputerSection from '@/components/admin/BoothComputerSection';
import PrintStats from '@/components/admin/PrintStats';

const input = 'h-11 w-full rounded-xl border border-[var(--sw-line)] bg-[var(--sw-surface)] px-3.5 text-sm text-[var(--sw-ink)] outline-none transition-colors placeholder:text-[var(--sw-muted2)] focus:border-[var(--sw-ink)]';
const btn = 'inline-flex h-11 items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold transition-[transform,opacity] duration-150 ease-out active:scale-[0.98] disabled:opacity-50 disabled:active:scale-100';
const btnPrimary = `${btn} bg-[var(--sw-primary)] text-[var(--sw-primary-ink)]`;
const btnGhost = `${btn} border border-[var(--sw-line2)] text-[var(--sw-ink)]`;

function Section({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
    return (
        <section className="rounded-3xl border border-[var(--sw-line)] bg-[var(--sw-surface)] p-6 md:p-8">
            <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
            {description && <p className="mt-1 text-sm text-[var(--sw-muted)]">{description}</p>}
            <div className="mt-6">{children}</div>
        </section>
    );
}

function Message({ kind, children }: { kind: 'ok' | 'error'; children: React.ReactNode }) {
    return (
        <p role={kind === 'error' ? 'alert' : 'status'} className={`mt-3 text-sm ${kind === 'error' ? 'text-red-500' : 'text-emerald-600'}`}>{children}</p>
    );
}

function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
    return (
        <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)} className="flex w-full items-center justify-between gap-4 rounded-xl py-2 text-left">
            <span>
                <span className="block text-sm font-medium">{label}</span>
                {hint && <span className="mt-0.5 block text-xs text-[var(--sw-muted)]">{hint}</span>}
            </span>
            <span className={`relative h-6 w-11 shrink-0 rounded-full transition-colors duration-200 ${checked ? 'bg-[var(--sw-primary)]' : 'bg-[var(--sw-line2)]'}`}>
                <span className={`absolute top-0.5 h-5 w-5 rounded-full shadow transition-transform duration-200 ease-out ${checked ? 'translate-x-[22px] bg-[var(--sw-primary-ink)]' : 'translate-x-0.5 bg-white'}`} />
            </span>
        </button>
    );
}

export default function SettingsPage() {
    const router = useRouter();
    const { user, profile, refreshProfile } = useAdmin();
    const [listed, setListed] = useState<boolean | null>(null);
    const [listMsg, setListMsg] = useState<string | null>(null);
    useEffect(() => { if (profile) setListed(!!(profile as unknown as { directory_listed?: boolean }).directory_listed); }, [profile]);
    async function toggleListed(v: boolean) {
        if (!profile) return;
        setListed(v); setListMsg(null);
        const { error } = await supabase.from('profiles').update({ directory_listed: v }).eq('id', profile.id);
        if (error) { setListed(!v); setListMsg('Could not update the listing. The directory may not be set up yet.'); return; }
        await refreshProfile();
    }

    // Credit link on guest pages ("Photos by <you>"), on unless switched off
    const [showLink, setShowLink] = useState(true);
    useEffect(() => { if (profile) setShowLink((profile as unknown as { show_operator_link?: boolean }).show_operator_link !== false); }, [profile]);
    async function toggleShowLink(v: boolean) {
        if (!profile) return;
        setShowLink(v); setListMsg(null);
        const { error } = await supabase.from('profiles').update({ show_operator_link: v }).eq('id', profile.id);
        if (error) { setShowLink(!v); setListMsg('Could not update this setting. It may not be set up yet.'); return; }
        await refreshProfile();
    }

    // Email
    const [newEmail, setNewEmail] = useState('');
    const [emailBusy, setEmailBusy] = useState(false);
    const [emailMsg, setEmailMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

    // Password
    const [currentPw, setCurrentPw] = useState('');
    const [newPw, setNewPw] = useState('');
    const [confirmPw, setConfirmPw] = useState('');
    const [pwBusy, setPwBusy] = useState(false);
    const [pwMsg, setPwMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
    // Set once a password is saved here; the loaded user does not change until the next visit
    const [pwSaved, setPwSaved] = useState(false);

    // Event defaults
    const [defaults, setDefaults] = useState<EventDefaults>(BASE_EVENT_DEFAULTS);
    const [defBusy, setDefBusy] = useState(false);
    const [defMsg, setDefMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

    // Export / sessions
    const [exporting, setExporting] = useState(false);
    const [exportMsg, setExportMsg] = useState<string | null>(null);
    const [signingOut, setSigningOut] = useState(false);

    useEffect(() => {
        const saved = user?.user_metadata?.event_defaults;
        if (saved) setDefaults({ ...BASE_EVENT_DEFAULTS, ...saved });
    }, [user]);

    const changeEmail = async (e: React.FormEvent) => {
        e.preventDefault();
        setEmailMsg(null);
        setEmailBusy(true);
        const { error } = await supabase.auth.updateUser({ email: newEmail.trim() });
        setEmailBusy(false);
        if (error) { setEmailMsg({ kind: 'error', text: error.message }); return; }
        setEmailMsg({ kind: 'ok', text: 'Check your inbox. Your email changes once you confirm the link we sent.' });
        setNewEmail('');
    };

    const changePassword = async (e: React.FormEvent) => {
        e.preventDefault();
        setPwMsg(null);
        if (newPw.length < 8) { setPwMsg({ kind: 'error', text: 'The new password must be at least 8 characters.' }); return; }
        if (newPw !== confirmPw) { setPwMsg({ kind: 'error', text: 'The new passwords do not match.' }); return; }
        if (!user?.email) return;
        const needsCurrent = pwSaved || hasPassword(user);
        setPwBusy(true);
        // Prove it is really them before changing the password
        if (needsCurrent) {
            const check = await supabase.auth.signInWithPassword({ email: user.email, password: currentPw });
            if (check.error) { setPwBusy(false); setPwMsg({ kind: 'error', text: 'Your current password is not right.' }); return; }
        }
        const { error } = await supabase.auth.updateUser({ password: newPw, data: { has_password: true } });
        setPwBusy(false);
        if (error) { setPwMsg({ kind: 'error', text: error.message }); return; }
        setPwSaved(true);
        setPwMsg({ kind: 'ok', text: 'Password updated.' });
        setCurrentPw(''); setNewPw(''); setConfirmPw('');
    };

    const saveDefaults = async () => {
        setDefMsg(null);
        setDefBusy(true);
        const { error } = await supabase.auth.updateUser({ data: { event_defaults: defaults } });
        setDefBusy(false);
        setDefMsg(error ? { kind: 'error', text: error.message } : { kind: 'ok', text: 'Saved. New events will start with these settings.' });
    };

    const signOutEverywhere = async () => {
        if (!confirm('Sign out on every device, including this one?')) return;
        setSigningOut(true);
        await supabase.auth.signOut({ scope: 'global' });
        router.push('/admin/login');
    };

    const exportData = async () => {
        if (!user) return;
        setExporting(true);
        setExportMsg(null);
        try {
            const { data: events, error } = await supabase.from('events').select('*').eq('user_id', user.id).order('created_at', { ascending: false });
            if (error) throw error;
            const ids = (events || []).map((ev: any) => ev.id);
            const photos: any[] = [];
            // Photos come back a page at a time
            for (let from = 0; ids.length && from < 50000; from += 1000) {
                const { data, error: pErr } = await supabase
                    .from('photos')
                    .select('id,event_id,image_url,created_at,is_published')
                    .in('event_id', ids)
                    .order('created_at', { ascending: true })
                    .range(from, from + 999);
                if (pErr) throw pErr;
                photos.push(...(data || []));
                if (!data || data.length < 1000) break;
            }
            const payload = { exportedAt: new Date().toISOString(), account: { email: user.email, username: profile?.username }, events, photos };
            const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }));
            const a = document.createElement('a');
            a.href = url;
            a.download = `snapwrap-export-${new Date().toISOString().slice(0, 10)}.json`;
            a.click();
            setTimeout(() => URL.revokeObjectURL(url), 10_000);
            setExportMsg(`Exported ${events?.length ?? 0} events and ${photos.length} photos.`);
        } catch (err: any) {
            setExportMsg(err?.message || 'Export failed.');
        } finally {
            setExporting(false);
        }
    };

    const needsCurrentPw = pwSaved || !user || hasPassword(user);
    const setDef = <K extends keyof EventDefaults>(k: K, v: EventDefaults[K]) => setDefaults(d => ({ ...d, [k]: v }));
    const memberSince = user?.created_at ? new Date(user.created_at).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' }) : null;

    return (
        <div className="mx-auto max-w-3xl space-y-6">
            <header className="mb-2">
                <h1 className="sw-heading text-3xl md:text-4xl">Settings</h1>
                <p className="mt-2 text-[var(--sw-muted)]">Your account, how the app looks, and what new events start with.</p>
            </header>

            <Section title="Appearance" description="Choose how SnapWrap looks on this device.">
                <ThemeToggle />
            </Section>

            <Section title="Public directory" description="Let people find your business when they search for photo booths in your area.">
                <Toggle checked={!!listed} onChange={toggleListed} label="List my business on SnapWrap Explore"
                    hint="Shows your name, location, bio, logo and star rating on the public search page. You can turn this off any time." />
                {!profile?.location && <p className="mt-2 text-xs text-[var(--sw-muted)]">Add your city under Profile so searchers can find you.</p>}
                {listed && <Link href="/explore" target="_blank" className="mt-3 inline-block text-sm font-semibold underline">View the directory</Link>}
                <div className="mt-5 border-t border-[var(--sw-line)] pt-5">
                    <Toggle checked={showLink} onChange={toggleShowLink} label="Link to my page from guest pages"
                        hint="Guest cameras, albums and slideshows show “Photos by your business name” with a link to your page, so guests can book you for their own event." />
                </div>
                {listMsg && <Message kind="error">{listMsg}</Message>}
            </Section>

            <Section title="Account" description="Sign-in details for this account.">
                <dl className="grid gap-4 text-sm sm:grid-cols-2">
                    <div><dt className="text-[var(--sw-muted)]">Email</dt><dd className="mt-0.5 font-medium break-all">{user?.email}</dd></div>
                    <div><dt className="text-[var(--sw-muted)]">Username</dt><dd className="mt-0.5 font-medium">{profile?.username ? `@${profile.username}` : '—'}</dd></div>
                    {memberSince && <div><dt className="text-[var(--sw-muted)]">Member since</dt><dd className="mt-0.5 font-medium">{memberSince}</dd></div>}
                    {profile?.username && (
                        <div>
                            <dt className="text-[var(--sw-muted)]">Public page</dt>
                            <dd className="mt-0.5"><Link href={`/u/${profile.username}`} target="_blank" className="inline-flex items-center gap-1 font-medium hover:underline">/u/{profile.username} <ExternalLink size={13} /></Link></dd>
                        </div>
                    )}
                </dl>

                <form onSubmit={changeEmail} className="mt-8 border-t border-[var(--sw-line)] pt-6">
                    <h3 className="text-sm font-semibold">Change email</h3>
                    <div className="mt-3 flex flex-col gap-3 sm:flex-row">
                        <input type="email" required value={newEmail} onChange={e => setNewEmail(e.target.value)} placeholder="new@email.com" autoComplete="email" className={input} aria-label="New email address" />
                        <button type="submit" disabled={emailBusy || !newEmail} className={`${btnPrimary} sm:w-40 shrink-0`}>{emailBusy ? <Loader2 size={16} className="animate-spin" /> : 'Update email'}</button>
                    </div>
                    {emailMsg && <Message kind={emailMsg.kind}>{emailMsg.text}</Message>}
                </form>

                <form onSubmit={changePassword} className="mt-8 border-t border-[var(--sw-line)] pt-6">
                    <h3 className="text-sm font-semibold">{needsCurrentPw ? 'Change password' : 'Set a password'}</h3>
                    {!needsCurrentPw && <p className="mt-0.5 text-sm text-[var(--sw-muted)]">You sign in with Google or Facebook. A password also lets you sign in with your email, including in the desktop app.</p>}
                    <div className={`mt-3 grid gap-3 ${needsCurrentPw ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
                        {needsCurrentPw && <input type="password" required value={currentPw} onChange={e => setCurrentPw(e.target.value)} placeholder="Current password" autoComplete="current-password" className={input} aria-label="Current password" />}
                        <input type="password" required value={newPw} onChange={e => setNewPw(e.target.value)} placeholder="New password" autoComplete="new-password" className={input} aria-label="New password" />
                        <input type="password" required value={confirmPw} onChange={e => setConfirmPw(e.target.value)} placeholder="Confirm new password" autoComplete="new-password" className={input} aria-label="Confirm new password" />
                    </div>
                    <button type="submit" disabled={pwBusy} className={`${btnPrimary} mt-3`}>{pwBusy ? <Loader2 size={16} className="animate-spin" /> : needsCurrentPw ? 'Update password' : 'Set password'}</button>
                    {pwMsg && <Message kind={pwMsg.kind}>{pwMsg.text}</Message>}
                </form>

                <div className="mt-8 flex flex-col gap-3 border-t border-[var(--sw-line)] pt-6 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                        <h3 className="text-sm font-semibold">Sign out everywhere</h3>
                        <p className="mt-0.5 text-sm text-[var(--sw-muted)]">Ends every session on every device. Use it if you left yourself signed in on a shared booth tablet.</p>
                    </div>
                    <button onClick={signOutEverywhere} disabled={signingOut} className={`${btnGhost} shrink-0`}><LogOut size={16} /> Sign out everywhere</button>
                </div>
            </Section>

            <Section title="New event defaults" description="Every event you create starts with these. You can still change them per event.">
                <div className="grid gap-5 sm:grid-cols-2">
                    <label className="block">
                        <span className="mb-1.5 block text-sm font-medium">Countdown (seconds)</span>
                        <input type="number" min={1} max={10} value={defaults.countdownSeconds} onChange={e => setDef('countdownSeconds', Math.min(10, Math.max(1, +e.target.value || 3)))} className={input} />
                    </label>
                    <label className="block">
                        <span className="mb-1.5 block text-sm font-medium">Printing</span>
                        <Select value={defaults.printMode} onChange={e => setDef('printMode', e.target.value as 'preview' | 'instant')} className={input}>
                            <option value="preview">Show a preview, then print</option>
                            <option value="instant">Print instantly</option>
                        </Select>
                    </label>
                    <label className="block">
                        <span className="mb-1.5 block text-sm font-medium">Back to the welcome screen after (seconds idle)</span>
                        <input type="number" min={0} max={600} value={defaults.idleResetSeconds} onChange={e => setDef('idleResetSeconds', Math.min(600, Math.max(0, +e.target.value || 0)))} className={input} />
                        <span className="mt-1 block text-xs text-[var(--sw-muted)]">0 means never.</span>
                    </label>
                    <label className="block">
                        <span className="mb-1.5 block text-sm font-medium">Prints per guest</span>
                        <input type="number" min={0} max={50} value={defaults.maxPrintsPerSession} onChange={e => setDef('maxPrintsPerSession', Math.min(50, Math.max(0, +e.target.value || 0)))} className={input} />
                        <span className="mt-1 block text-xs text-[var(--sw-muted)]">0 means no limit.</span>
                    </label>
                </div>
                <div className="mt-5 divide-y divide-[var(--sw-line)] border-y border-[var(--sw-line)]">
                    <Toggle checked={defaults.burstMode} onChange={v => setDef('burstMode', v)} label="Burst mode" hint="One tap takes every shot in a row." />
                    <Toggle checked={defaults.skipReview} onChange={v => setDef('skipReview', v)} label="Skip the review screen" hint="Go straight to the QR code." />
                    <Toggle checked={defaults.autoPrint} onChange={v => setDef('autoPrint', v)} label="Open the print screen automatically" />
                    <Toggle checked={defaults.visibility === 'private'} onChange={v => setDef('visibility', v ? 'private' : 'public')} label="Make new events private" hint="Private events stay out of your public gallery." />
                </div>
                <div className="mt-5 flex items-center gap-3">
                    <button onClick={saveDefaults} disabled={defBusy} className={btnPrimary}>{defBusy ? <Loader2 size={16} className="animate-spin" /> : <><Check size={16} /> Save defaults</>}</button>
                    <button onClick={() => setDefaults(BASE_EVENT_DEFAULTS)} className={btnGhost}>Reset</button>
                </div>
                {defMsg && <Message kind={defMsg.kind}>{defMsg.text}</Message>}
            </Section>

            <Section title="Booth computer" description="Printer and kiosk mode for the computer running the SnapWrap desktop app.">
                <BoothComputerSection />
            </Section>

            <Section title="Print statistics" description="How much this computer prints and how fast.">
                <PrintStats />
            </Section>

            <div id="booth-pin" className="scroll-mt-24">
                <Section title="Booth PIN" description="Keeps guests on the booth. Set on the booth computer, in the SnapWrap desktop app.">
                    <BoothPinSection />
                </Section>
            </div>

            <Section title="Your data" description="Download everything tied to this account.">
                <button onClick={exportData} disabled={exporting} className={btnGhost}>
                    {exporting ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />} Export events and photo list
                </button>
                {exportMsg && <p role="status" className="mt-3 text-sm text-[var(--sw-muted)]">{exportMsg}</p>}
                <p className="mt-4 text-xs text-[var(--sw-muted2)]">The export has your events with their settings and a list of photo links. It does not contain the image files themselves.</p>
            </Section>
        </div>
    );
}
