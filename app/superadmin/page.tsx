'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ChevronRight, Loader2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import Logo from '@/components/ui/Logo';
import ThemeToggle from '@/components/ui/ThemeToggle';
import Tabs, { type Tab } from './Tabs';
import PromosTab from '@/components/superadmin/PromosTab';
import ReferralsTab from '@/components/superadmin/ReferralsTab';
import AccountPanel from '@/components/superadmin/AccountPanel';
import { btnGhost, card, day, input, Pill } from '@/components/superadmin/ui';
import { ThemeScript, useSwTheme } from '@/lib/sw-theme';
import { accounts, activity, isPlatformAdmin, message, notSetUp, overview, PAGE_SIZE, type AccountRow, type Activity, type Overview } from '@/lib/superadmin';

type Access = 'checking' | 'yes' | 'no' | 'setup' | 'error';
const ACTIONS: Record<string, string> = { payment: 'Recorded payment from', promo_create: 'Created code', promo_on: 'Switched on code', promo_off: 'Switched off code', set_plan: 'Changed plan', suspend: 'Suspended', unsuspend: 'Lifted suspension', lock_event: 'Locked event', unlock_event: 'Unlocked event', remove_photo: 'Removed photo' };

export default function SuperadminPage() {
    useSwTheme();
    const router = useRouter();
    const [access, setAccess] = useState<Access>('checking');
    const [tab, setTab] = useState<Tab>('accounts');
    const [selected, setSelected] = useState<string | null>(null);
    const [totals, setTotals] = useState<Overview | null>(null);
    const [typed, setTyped] = useState('');
    const [search, setSearch] = useState('');
    const [offset, setOffset] = useState(0);
    const [rows, setRows] = useState<AccountRow[] | null>(null);
    const [log, setLog] = useState<Activity[] | null>(null);
    const [error, setError] = useState('');

    useEffect(() => {
        (async () => {
            const { data: { session } } = await supabase.auth.getSession();
            if (!session) { router.replace('/admin/login'); return; }
            try { setAccess((await isPlatformAdmin()) ? 'yes' : 'no'); }
            catch (e) { setError(message(e)); setAccess(notSetUp(e) ? 'setup' : 'error'); }
        })();
    }, [router]);

    useEffect(() => {
        const t = setTimeout(() => { setError(''); setSearch(typed.trim()); setOffset(0); }, 300);
        return () => clearTimeout(t);
    }, [typed]);

    // Reloaded on coming back from an account, so a change made there shows here
    useEffect(() => {
        if (access !== 'yes' || selected) return;
        let stale = false;
        const fail = (e: unknown) => { if (!stale) setError(message(e)); };
        overview().then((o) => !stale && setTotals(o), fail);
        if (tab === 'accounts') accounts(search, offset).then((r) => !stale && setRows(r), fail);
        else if (tab === 'activity') activity().then((a) => !stale && setLog(a), fail);
        return () => { stale = true; };
    }, [access, selected, tab, search, offset]);

    const total = rows?.[0]?.total ?? 0;
    const stats = totals && [
        ['Accounts', totals.accounts, `${totals.new_accounts} new in 30 days`],
        ['Events', totals.events, `${totals.active_events} switched on`],
        ['Photos', totals.photos, `${totals.new_photos} in 30 days`],
        ['Bookings', totals.bookings, `${totals.paid} paid plans · ${totals.suspended} suspended`],
    ] as const;

    return (
        <div className="sw-app min-h-dvh">
            <ThemeScript />
            <header className="border-b border-[var(--sw-line)] bg-[var(--sw-surface)]">
                <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
                    <span className="flex items-center gap-2.5 font-semibold tracking-tight"><Logo size={28} /> Superadmin</span>
                    <span className="flex items-center gap-3"><ThemeToggle compact /><Link href="/admin/dashboard" className={btnGhost}><ArrowLeft size={16} /> My booth</Link></span>
                </div>
            </header>
            <main className="mx-auto flex max-w-6xl flex-col gap-5 px-4 py-6 pb-20">
                {access === 'checking' && <Loader2 className="animate-spin" aria-label="Loading" />}
                {access === 'no' && <p className={card}>This page is only for the SnapWrap owner.</p>}
                {access === 'setup' && <p className={card}>Superadmin is not set up in the database yet. Apply <code>supabase/migrations/20261218000000_superadmin.sql</code> and add yourself as described at the top of that file.</p>}
                {access === 'error' && <p role="alert" className="text-sm text-red-500">{error}</p>}

                {access === 'yes' && selected && <AccountPanel id={selected} onBack={() => setSelected(null)} />}
                {access === 'yes' && !selected && (
                    <>
                        {stats && (
                            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                                {stats.map(([label, value, note]) => (
                                    <div key={label} className={card}>
                                        <p className="text-xs font-medium text-[var(--sw-muted)]">{label}</p>
                                        <p className="mt-1 text-3xl font-semibold tabular-nums">{value}</p>
                                        <p className="mt-1 text-xs text-[var(--sw-muted)]">{note}</p>
                                    </div>
                                ))}
                            </div>
                        )}
                        <Tabs value={tab} onChange={(t) => { setError(''); setTab(t); }} />
                        {error && <p role="alert" className="text-sm text-red-500">{error}</p>}

                        {tab === 'accounts' && (
                            <>
                                <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Search by email, username or business" aria-label="Search accounts" className={`${input} w-full`} />
                                {!rows && !error && <Loader2 className="animate-spin" aria-label="Loading" />}
                                {rows && !rows.length && <p className="text-sm text-[var(--sw-muted)]">No accounts match.</p>}
                                <ul className="flex flex-col gap-2">
                                    {rows?.map((r) => (
                                        <li key={r.id}>
                                            <button onClick={() => setSelected(r.id)} className={`${card} flex w-full items-center justify-between gap-3 text-left`}>
                                                <span className="min-w-0">
                                                    <span className="flex flex-wrap items-center gap-2 font-semibold">
                                                        {r.business_name || r.username}
                                                        <Pill>{r.plan}</Pill>
                                                        {r.is_admin && <Pill>Superadmin</Pill>}
                                                        {r.suspended && <Pill tone="danger">Suspended</Pill>}
                                                    </span>
                                                    <span className="mt-1 block text-xs text-[var(--sw-muted)] break-all">{r.email} · {r.events} events · {r.photos} photos · joined {day(r.created_at)} · seen {day(r.last_sign_in_at)}</span>
                                                </span>
                                                <ChevronRight size={18} className="shrink-0 text-[var(--sw-muted)]" />
                                            </button>
                                        </li>
                                    ))}
                                </ul>
                                {total > PAGE_SIZE && (
                                    <div className="flex items-center justify-between gap-3 text-sm">
                                        <button className={btnGhost} disabled={!offset} onClick={() => setOffset(offset - PAGE_SIZE)}>Previous</button>
                                        <span className="text-[var(--sw-muted)]">{offset + 1} to {offset + (rows?.length ?? 0)} of {total}</span>
                                        <button className={btnGhost} disabled={offset + PAGE_SIZE >= total} onClick={() => setOffset(offset + PAGE_SIZE)}>Next</button>
                                    </div>
                                )}
                            </>
                        )}

                        {tab === 'promos' && <PromosTab />}
                        {tab === 'referrals' && <ReferralsTab />}

                        {tab === 'activity' && (
                            <section className={card}>
                                {!log && !error && <Loader2 className="animate-spin" aria-label="Loading" />}
                                {log && !log.length && <p className="text-sm text-[var(--sw-muted)]">Nothing yet.</p>}
                                <ul className="divide-y divide-[var(--sw-line)]">
                                    {log?.map((a, i) => (
                                        <li key={i} className="py-3 text-sm">
                                            <span className="font-medium">{ACTIONS[a.action] ?? a.action}</span> <span className="break-all">{a.target}</span>
                                            <span className="block text-xs text-[var(--sw-muted)]">{new Date(a.at).toLocaleString()} · {a.admin_email ?? 'unknown'}{a.detail ? ` · ${a.detail}` : ''}</span>
                                        </li>
                                    ))}
                                </ul>
                            </section>
                        )}
                    </>
                )}
            </main>
        </div>
    );
}
