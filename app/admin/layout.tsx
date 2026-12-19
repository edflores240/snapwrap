'use client';

import React, { useEffect, useRef, useState, createContext, useContext } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import LocalCopyBar from '@/components/admin/LocalCopyBar';
import UpdateBar from '@/components/admin/UpdateBar';
import { clearCopy, pendingCount } from '@/lib/local/copy';
import { claimReferral, myPlan, REFERRAL_CODE_KEY } from '@/lib/plans';
import type { User } from '@supabase/supabase-js';
import type { Profile } from '@/lib/auth';
import { Instrument_Serif } from 'next/font/google';
import Logo from '@/components/ui/Logo';
import ThemeToggle from '@/components/ui/ThemeToggle';
import { ThemeScript, useSwTheme } from '@/lib/sw-theme';

const serif = Instrument_Serif({ subsets: ['latin'], weight: '400', style: ['normal', 'italic'], variable: '--font-sw-serif', display: 'swap' });
import {
    Home,
    Calendar,
    LogOut,
    UserCircle,
    Settings as SettingsIcon,
    CalendarCheck,
    Menu,
    Palette,
    LayoutTemplate,
    Plus,
    ShieldCheck,
    Ticket,
  PanelLeftClose, PanelLeftOpen,
} from 'lucide-react';
import Sheet, { sheetRow } from '@/components/admin/Sheet';
import DesktopBackButton from '@/components/admin/DesktopBackButton';

// ── Context ─────────────────────────────────────────────────────────────────
interface AdminContextValue {
    user: User | null;
    profile: Profile | null;
    refreshProfile: () => Promise<void>;
    pendingReviewCount: number;
    pendingBookingCount: number;
}

const AdminContext = createContext<AdminContextValue>({
    user: null,
    profile: null,
    refreshProfile: async () => {},
    pendingReviewCount: 0,
    pendingBookingCount: 0,
});

export function useAdmin() {
    return useContext(AdminContext);
}

// ── Layout ───────────────────────────────────────────────────────────────────
export default function AdminLayout({ children }: { children: React.ReactNode }) {
    const pathname = usePathname();
    const router = useRouter();
    useSwTheme(); // keeps the saved light/dark choice applied on every admin page
    const [loading, setLoading] = useState(true);
    const [user, setUser] = useState<User | null>(null);
    const [profile, setProfile] = useState<Profile | null>(null);
    const [moreOpen, setMoreOpen] = useState(false);
    // The side menu can fold down to icons to give the page more room; the choice is remembered on this computer
    const [collapsed, setCollapsed] = useState(false);
    useEffect(() => { try { setCollapsed(localStorage.getItem('sw-sidebar') === 'collapsed'); } catch { /* storage blocked */ } }, []);
    const toggleSidebar = () => setCollapsed(c => { const n = !c; try { localStorage.setItem('sw-sidebar', n ? 'collapsed' : 'open'); } catch { /* storage blocked */ } return n; });
    const [pendingReviewCount, setPendingReviewCount] = useState(0);
    const [pendingBookingCount, setPendingBookingCount] = useState(0);
    const [superadmin, setSuperadmin] = useState(false);
    const [freePlan, setFreePlan] = useState(false);
    const [unreachable, setUnreachable] = useState(false);

    useEffect(() => {
        if (!profile?.id) { setFreePlan(false); return; }
        myPlan().then((b) => setFreePlan(b?.plan === 'free'));
        // Whoever invited this account is noted once, now that it exists
        try {
            const ref = localStorage.getItem(REFERRAL_CODE_KEY);
            if (ref) claimReferral(ref).then(() => localStorage.removeItem(REFERRAL_CODE_KEY), () => { });
        } catch { /* private mode */ }
    }, [profile?.id, pathname]);
    const [suspension, setSuspension] = useState<{ suspended: boolean; reason: string | null } | null>(null);

    // Both answer with an error until the superadmin migration is applied: then nothing extra shows
    useEffect(() => {
        if (!profile?.id) { setSuperadmin(false); setSuspension(null); return; }
        supabase.rpc('is_platform_admin').then(({ data }) => setSuperadmin(data === true));
        supabase.rpc('my_account_status').then(({ data }) => setSuspension(data ?? null));
    }, [profile?.id]);

    const fetchProfile = async (userId: string) => {
        const { data, error } = await supabase
            .from('profiles')
            .select('*')
            .eq('id', userId)
            .single();
        // PGRST116 means there is no profile yet; anything else means it could not be read
        if (error && error.code !== 'PGRST116') throw error;
        return (data as Profile) || null;
    };

    const fetchPendingCount = async (profileId: string) => {
        const { count } = await supabase
            .from('testimonial_submissions')
            .select('id', { count: 'exact', head: true })
            .eq('profile_id', profileId)
            .eq('status', 'pending');
        setPendingReviewCount(count ?? 0);
        // Bookings table may not be migrated yet: a failed count just shows no badge
        const { count: bookingCount, error: bookingErr } = await supabase
            .from('bookings')
            .select('id', { count: 'exact', head: true })
            .eq('profile_id', profileId)
            .eq('status', 'pending');
        setPendingBookingCount(bookingErr ? 0 : bookingCount ?? 0);
    };

    // The bookings page announces changes so the sidebar badge stays current
    useEffect(() => {
        const h = () => { if (profile) fetchPendingCount(profile.id); };
        window.addEventListener('sw-bookings-changed', h);
        return () => window.removeEventListener('sw-bookings-changed', h);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [profile?.id]);

    const refreshProfile = async () => {
        if (user) {
            const p = await fetchProfile(user.id);
            setProfile(p);
            if (p) fetchPendingCount(p.id);
        }
    };

    // The layout stays mounted from the login page into the dashboard, so the checks below read the
    // current path from a ref and run again on sign-in, account switch and leaving the login page
    const pathRef = useRef(pathname);
    pathRef.current = pathname;
    const checkedUserRef = useRef<string | null>(null);

    useEffect(() => {
        checkUser();

        const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
            // Offline, the first answer can be empty although a sign-in is stored; checkUser below decides
            if (event === 'INITIAL_SESSION' && !session) return;
            if (event === 'SIGNED_OUT' || !session) {
                checkedUserRef.current = null;
                setUser(null);
                setProfile(null);
                router.push('/admin/login');
            } else if (event === 'SIGNED_IN' && session.user.id !== checkedUserRef.current) {
                // A fresh login, or a different account: load that account's profile
                setProfile(null);
                checkUser();
            }
        });

        return () => subscription.unsubscribe();
    }, []);

    // Arriving at an admin page with a session but no profile loaded yet (e.g. straight after logging in)
    useEffect(() => {
        const p = pathname || '';
        // Redirected to the login page: show it (the loader was kept up while the redirect happened)
        if (!user && p.includes('/login')) setLoading(false);
        if (user && !profile && !p.includes('/login') && !p.includes('/onboarding') && !p.includes('/reset-password')) checkUser();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [pathname]);

    const checkUser = async () => {
        const path = pathRef.current || '';
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) {
            if (!path.includes('/login') && !path.includes('/reset-password')) {
                // Keep showing the loader until the redirect lands, so the admin never flashes
                router.push('/admin/login');
                return;
            }
            setLoading(false);
            return;
        }

        setUser(session.user);
        checkedUserRef.current = session.user.id;

        // Skip profile check on login/onboarding pages
        if (path.includes('/login') || path.includes('/onboarding') || path.includes('/reset-password')) {
            setLoading(false);
            return;
        }

        let p: Profile | null;
        try { p = await fetchProfile(session.user.id); }
        catch { setUnreachable(true); setLoading(false); return; }
        setUnreachable(false);
        if (!p) {
            // First time — send to onboarding
            router.push('/onboarding');
            return;
        }

        setProfile(p);
        fetchPendingCount(p.id);
        setLoading(false);
    };

    useEffect(() => { setMoreOpen(false); }, [pathname]);

    const handleLogout = async () => {
        const unsent = await pendingCount();
        if (unsent && !confirm(`${unsent} event${unsent > 1 ? 's have' : ' has'} changes that are not sent yet. Signing out throws them away. Sign out?`)) return;
        await clearCopy();
        await supabase.auth.signOut();
        router.push('/admin/login');
    };

    const shell = (inner: React.ReactNode) => (
        <div className={`sw-app ${serif.variable} min-h-dvh`}>
            <ThemeScript />
            {inner}
            <DesktopBackButton />
        </div>
    );

    if (loading) {
        return shell(
            <div className="min-h-dvh flex items-center justify-center">
                <div className="flex flex-col items-center gap-4">
                    <Logo size={48} className="animate-pulse" />
                    <div className="text-xs font-medium tracking-[0.25em] uppercase text-[var(--sw-muted)]">SnapWrap</div>
                </div>
            </div>
        );
    }

    const navItems = [
        { name: 'Home', href: '/admin/dashboard', icon: Home },
        { name: 'Events', href: '/admin/events', icon: Calendar },
        { name: 'Bookings', href: '/admin/bookings', icon: CalendarCheck },
        { name: 'Profile', href: '/admin/profile', icon: UserCircle },
        { name: 'Settings', href: '/admin/settings', icon: SettingsIcon },
    ];

    // Sign-in and password-reset pages draw their own full-screen layout
    if (pathname.includes('/login') || pathname.includes('/reset-password')) {
        return shell(<div className="min-h-dvh">{children}</div>);
    }

    // The page editors use the whole screen and have their own way back
    const fullScreen = pathname.includes('/appearance') || pathname.startsWith('/admin/templates');

    const tabs = [
        { name: 'Home', href: '/admin/dashboard', icon: Home, on: pathname.startsWith('/admin/dashboard'), badge: 0 },
        { name: 'Events', href: '/admin/events', icon: Calendar, on: pathname.startsWith('/admin/events') && pathname !== '/admin/events/new', badge: 0 },
        { name: 'New', href: '/admin/events/new', icon: Plus, on: pathname === '/admin/events/new', badge: 0 },
        { name: 'Bookings', href: '/admin/bookings', icon: CalendarCheck, on: pathname.startsWith('/admin/bookings'), badge: pendingBookingCount },
    ];
    const moreOn = ['/admin/profile', '/admin/settings', '/admin/templates'].some(p => pathname.startsWith(p));
    const badgeClass = 'flex items-center justify-center min-w-5 h-5 px-1 rounded-full text-[11px] font-bold bg-[var(--sw-primary)] text-[var(--sw-primary-ink)]';

    return shell(
        <AdminContext.Provider value={{ user, profile, refreshProfile, pendingReviewCount, pendingBookingCount }}>
            <div className="min-h-dvh flex antialiased">

                {/* Sidebar: computers and tablets on their side */}
                <aside aria-label="Side menu" className={`hidden lg:flex ${collapsed ? 'w-[76px]' : 'w-64'} bg-[var(--sw-surface)] border-r border-[var(--sw-line)] flex-col fixed inset-y-0 left-0 z-40 overflow-hidden transition-[width] duration-200`}>
                    <div className={`h-16 ${collapsed ? 'px-0 justify-center' : 'px-5 justify-between'} flex items-center gap-2 border-b border-[var(--sw-line)]`}>
                        {!collapsed && (
                            <Link href="/admin/dashboard" className="flex items-center gap-2.5 group min-w-0">
                                <Logo size={30} className="transition-transform duration-200 ease-out [@media(hover:hover)]:group-hover:scale-105" />
                                <span className="text-[17px] font-semibold tracking-tight">SnapWrap</span>
                            </Link>
                        )}
                        <button type="button" onClick={toggleSidebar} aria-expanded={!collapsed}
                            aria-label={collapsed ? 'Open the side menu' : 'Collapse the side menu'} title={collapsed ? 'Open the side menu' : 'Collapse the side menu'}
                            className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-[var(--sw-muted)] transition-colors [@media(hover:hover)]:hover:bg-[var(--sw-surface2)] [@media(hover:hover)]:hover:text-[var(--sw-ink)]">
                            {collapsed ? <PanelLeftOpen size={19} /> : <PanelLeftClose size={19} />}
                        </button>
                    </div>

                    <div className="px-3 py-5 flex-1 overflow-y-auto">
                        <nav className="space-y-1" aria-label="Main">
                            {navItems.map((item) => {
                                const isActive = pathname.startsWith(item.href);
                                const Icon = item.icon;
                                const badge = item.name === 'Profile' ? pendingReviewCount : item.name === 'Bookings' ? pendingBookingCount : 0;
                                return (
                                    <Link key={item.href} href={item.href} aria-current={isActive ? 'page' : undefined}
                                        title={collapsed ? item.name : undefined} aria-label={collapsed ? item.name : undefined}
                                        className={`relative flex items-center ${collapsed ? 'justify-center px-0' : 'justify-between px-3.5'} py-2.5 rounded-xl transition-colors duration-150 ${isActive ? 'bg-[var(--sw-primary)] text-[var(--sw-primary-ink)]' : 'text-[var(--sw-muted)] [@media(hover:hover)]:hover:bg-[var(--sw-surface2)] [@media(hover:hover)]:hover:text-[var(--sw-ink)]'}`}>
                                        <span className="flex items-center gap-3">
                                            <Icon size={18} strokeWidth={isActive ? 2.25 : 1.75} />
                                            {!collapsed && <span className="text-sm font-medium tracking-tight">{item.name}</span>}
                                        </span>
                                        {badge > 0 && <span className={`${isActive ? `${badgeClass} ring-1 ring-current` : badgeClass} ${collapsed ? 'absolute right-1.5 top-1' : ''}`}>{badge}</span>}
                                    </Link>
                                );
                            })}
                            <Link href="/admin/plan" title={collapsed ? 'Plan & invites' : undefined} aria-label={collapsed ? 'Plan & invites' : undefined} className={`flex items-center ${collapsed ? 'justify-center px-0' : 'gap-3 px-3.5'} py-2.5 rounded-xl text-[var(--sw-muted)] transition-colors duration-150 [@media(hover:hover)]:hover:bg-[var(--sw-surface2)] [@media(hover:hover)]:hover:text-[var(--sw-ink)]`}>
                                <Ticket size={18} strokeWidth={1.75} />
                                {!collapsed && <span className="text-sm font-medium tracking-tight">Plan & invites</span>}
                            </Link>
                            {superadmin && (
                                <Link href="/superadmin" title={collapsed ? 'Superadmin' : undefined} aria-label={collapsed ? 'Superadmin' : undefined} className={`flex items-center ${collapsed ? 'justify-center px-0' : 'gap-3 px-3.5'} py-2.5 rounded-xl text-[var(--sw-muted)] transition-colors duration-150 [@media(hover:hover)]:hover:bg-[var(--sw-surface2)] [@media(hover:hover)]:hover:text-[var(--sw-ink)]`}>
                                    <ShieldCheck size={18} strokeWidth={1.75} />
                                    {!collapsed && <span className="text-sm font-medium tracking-tight">Superadmin</span>}
                                </Link>
                            )}
                        </nav>
                    </div>

                    {/* Theme and user */}
                    <div className={`${collapsed ? 'p-3' : 'p-4'} space-y-3 border-t border-[var(--sw-line)]`}>
                        {!collapsed && (
                            <div className="flex items-center justify-between gap-2 px-1">
                                <span className="text-xs text-[var(--sw-muted)]">Theme</span>
                                <ThemeToggle compact />
                            </div>
                        )}
                        {profile && !collapsed && (
                            <p className="px-1 text-xs font-medium text-[var(--sw-muted)] truncate">{profile.business_name || profile.username}</p>
                        )}
                        <button
                            onClick={handleLogout}
                            title={collapsed ? 'Sign out' : undefined} aria-label={collapsed ? 'Sign out' : undefined}
                            className={`flex items-center ${collapsed ? 'justify-center px-0' : 'gap-3 px-3.5 text-left'} py-2.5 w-full rounded-xl text-[var(--sw-muted)] transition-colors duration-150 [@media(hover:hover)]:hover:bg-red-500/10 [@media(hover:hover)]:hover:text-red-500`}
                        >
                            <LogOut size={18} strokeWidth={1.75} />
                            {!collapsed && <span className="text-sm font-medium tracking-tight">Sign out</span>}
                        </button>
                    </div>
                </aside>

                {/* Main */}
                <div className={`flex-1 ${collapsed ? 'lg:ml-[76px]' : 'lg:ml-64'} min-h-dvh flex flex-col min-w-0 transition-[margin] duration-200`}>
                    <main className="flex-1">
                        <LocalCopyBar userId={profile?.id} />
                        <UpdateBar />
                        {unreachable && (
                            <div role="alert" className="border-b border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-500">
                                Your account could not be loaded. Connect to the internet and open the app again.
                            </div>
                        )}
                        {freePlan && /^\/admin\/(profile|bookings)/.test(pathname || '') && (
                            <div className="border-b border-[var(--sw-line)] bg-[var(--sw-surface2)] px-4 py-3 text-sm">
                                Your public page and bookings are only visible on Pro. <Link href="/admin/plan" className="font-semibold underline">See plans</Link>
                            </div>
                        )}
                        {suspension?.suspended && (
                            <div role="alert" className="border-b border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-500">
                                <strong>Your account is suspended.</strong> Your events are switched off and your public page is hidden.{suspension.reason ? ` Reason: ${suspension.reason}` : ''}
                            </div>
                        )}
                        {pathname.includes('/appearance')
                            ? children
                            : <div className={`max-w-6xl mx-auto px-4 pt-5 md:p-8 lg:p-12 ${fullScreen ? 'pb-5' : 'pb-[calc(var(--sw-tabbar)+2rem)] md:pb-[calc(var(--sw-tabbar)+2rem)] lg:pb-12'}`}>{children}</div>
                        }
                    </main>
                </div>

                {/* Tab bar: phones and upright tablets */}
                {!fullScreen && (
                    <nav aria-label="Main" className="lg:hidden fixed inset-x-0 bottom-0 z-40 h-[var(--sw-tabbar)] pb-[env(safe-area-inset-bottom)] bg-[var(--sw-surface)] border-t border-[var(--sw-line)] grid grid-cols-5">
                        {tabs.map(({ name, href, icon: Icon, on, badge }) => (
                            <Link key={name} href={href} aria-current={on ? 'page' : undefined}
                                className={`relative flex flex-col items-center justify-center gap-1 text-[11px] font-semibold ${on ? 'text-[var(--sw-ink)]' : 'text-[var(--sw-muted)]'}`}>
                                {name === 'New' ? (
                                    <span className="w-11 h-11 -mt-5 grid place-items-center rounded-full bg-[var(--sw-primary)] text-[var(--sw-primary-ink)] shadow-lg"><Icon size={22} /></span>
                                ) : (
                                    <span className={`h-7 w-11 grid place-items-center rounded-full ${on ? 'bg-[var(--sw-accent)] text-[var(--sw-accent-ink)]' : ''}`}><Icon size={20} strokeWidth={on ? 2.25 : 1.75} /></span>
                                )}
                                {name}
                                {badge > 0 && <span className={`${badgeClass} absolute top-1 left-1/2 ml-2`}>{badge}</span>}
                            </Link>
                        ))}
                        <button onClick={() => setMoreOpen(true)} aria-haspopup="dialog"
                            className={`relative flex flex-col items-center justify-center gap-1 text-[11px] font-semibold ${moreOn ? 'text-[var(--sw-ink)]' : 'text-[var(--sw-muted)]'}`}>
                            <span className={`h-7 w-11 grid place-items-center rounded-full ${moreOn ? 'bg-[var(--sw-accent)] text-[var(--sw-accent-ink)]' : ''}`}><Menu size={20} /></span>
                            More
                            {pendingReviewCount > 0 && <span className={`${badgeClass} absolute top-1 left-1/2 ml-2`}>{pendingReviewCount}</span>}
                        </button>
                    </nav>
                )}

                {moreOpen && (
                    <Sheet title={profile?.business_name || profile?.username || 'More'} onClose={() => setMoreOpen(false)}>
                        <Link href="/admin/profile" className={sheetRow} onClick={() => setMoreOpen(false)}>
                            <UserCircle size={19} /> Profile
                            {pendingReviewCount > 0 && <span className={`${badgeClass} ml-auto`}>{pendingReviewCount}</span>}
                        </Link>
                        <Link href="/admin/profile/appearance" className={sheetRow} onClick={() => setMoreOpen(false)}><Palette size={19} /> Page design</Link>
                        <Link href="/admin/templates/new" className={sheetRow} onClick={() => setMoreOpen(false)}><LayoutTemplate size={19} /> New print template</Link>
                        <Link href="/admin/settings" className={sheetRow} onClick={() => setMoreOpen(false)}><SettingsIcon size={19} /> Settings</Link>
                        <Link href="/admin/plan" className={sheetRow} onClick={() => setMoreOpen(false)}><Ticket size={19} /> Plan & invites</Link>
                        {superadmin && <Link href="/superadmin" className={sheetRow} onClick={() => setMoreOpen(false)}><ShieldCheck size={19} /> Superadmin</Link>}
                        <div className="flex items-center justify-between gap-3 min-h-14 px-3 border-t border-[var(--sw-line)] mt-2">
                            <span className="text-[15px] font-medium">Theme</span>
                            <ThemeToggle compact />
                        </div>
                        <button onClick={handleLogout} className={`${sheetRow} text-red-500`}><LogOut size={19} /> Sign out</button>
                    </Sheet>
                )}
            </div>
        </AdminContext.Provider>
    );
}
