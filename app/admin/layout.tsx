'use client';

import React, { useEffect, useRef, useState, createContext, useContext } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import type { User } from '@supabase/supabase-js';
import type { Profile } from '@/lib/auth';
import { Instrument_Serif } from 'next/font/google';
import Logo from '@/components/ui/Logo';
import ThemeToggle from '@/components/ui/ThemeToggle';
import { ThemeScript, useSwTheme } from '@/lib/sw-theme';

const serif = Instrument_Serif({ subsets: ['latin'], weight: '400', style: ['normal', 'italic'], variable: '--font-sw-serif', display: 'swap' });
import {
    LayoutDashboard,
    Calendar,
    LogOut,
    ChevronRight,
    UserCircle,
    Settings as SettingsIcon,
    CalendarCheck,
    Menu,
    X,
} from 'lucide-react';

// ── Context ─────────────────────────────────────────────────────────────────
interface AdminContextValue {
    user: User | null;
    profile: Profile | null;
    refreshProfile: () => Promise<void>;
    pendingReviewCount: number;
}

const AdminContext = createContext<AdminContextValue>({
    user: null,
    profile: null,
    refreshProfile: async () => {},
    pendingReviewCount: 0,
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
    const [sidebarOpen, setSidebarOpen] = useState(false);
    const [pendingReviewCount, setPendingReviewCount] = useState(0);
    const [pendingBookingCount, setPendingBookingCount] = useState(0);

    const fetchProfile = async (userId: string) => {
        const { data } = await supabase
            .from('profiles')
            .select('*')
            .eq('id', userId)
            .single();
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

        const p = await fetchProfile(session.user.id);
        if (!p) {
            // First time — send to onboarding
            router.push('/onboarding');
            return;
        }

        setProfile(p);
        fetchPendingCount(p.id);
        setLoading(false);
    };

    const handleLogout = async () => {
        await supabase.auth.signOut();
        router.push('/admin/login');
    };

    const shell = (inner: React.ReactNode) => (
        <div className={`sw-app ${serif.variable} min-h-dvh`}>
            <ThemeScript />
            {inner}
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
        { name: 'Dashboard', href: '/admin/dashboard', icon: LayoutDashboard },
        { name: 'Events', href: '/admin/events', icon: Calendar },
        { name: 'Bookings', href: '/admin/bookings', icon: CalendarCheck },
        { name: 'Profile', href: '/admin/profile', icon: UserCircle },
        { name: 'Settings', href: '/admin/settings', icon: SettingsIcon },
    ];

    // Sign-in and password-reset pages draw their own full-screen layout
    if (pathname.includes('/login') || pathname.includes('/reset-password')) {
        return shell(<div className="min-h-dvh">{children}</div>);
    }

    const SidebarContent = () => (
        <>
            <div className="h-16 px-5 flex items-center justify-between border-b border-[var(--sw-line)]">
                <Link href="/admin/dashboard" className="flex items-center gap-2.5 group" onClick={() => setSidebarOpen(false)}>
                    <Logo size={30} className="transition-transform duration-200 ease-out [@media(hover:hover)]:group-hover:scale-105" />
                    <span className="text-[17px] font-semibold tracking-tight">SnapWrap</span>
                </Link>
                {/* Close button, mobile only */}
                <button
                    className="lg:hidden p-2 rounded-lg text-[var(--sw-muted)] hover:bg-[var(--sw-surface2)] transition-colors"
                    onClick={() => setSidebarOpen(false)}
                    aria-label="Close menu"
                >
                    <X size={18} />
                </button>
            </div>

            <div className="px-3 py-5 flex-1 overflow-y-auto">
                <nav className="space-y-1" aria-label="Main">
                    {navItems.map((item) => {
                        const isActive = pathname.startsWith(item.href);
                        const Icon = item.icon;
                        const badge = item.name === 'Profile' ? pendingReviewCount : item.name === 'Bookings' ? pendingBookingCount : 0;
                        return (
                            <Link key={item.href} href={item.href} onClick={() => setSidebarOpen(false)} aria-current={isActive ? 'page' : undefined}>
                                <div className={`relative flex items-center justify-between px-3.5 py-2.5 rounded-xl transition-colors duration-150 ${isActive ? 'bg-[var(--sw-surface2)] text-[var(--sw-ink)]' : 'text-[var(--sw-muted)] [@media(hover:hover)]:hover:bg-[var(--sw-surface2)] [@media(hover:hover)]:hover:text-[var(--sw-ink)]'}`}>
                                    {isActive && <span className="absolute left-0 top-2.5 bottom-2.5 w-[3px] rounded-full bg-[var(--sw-primary)]" />}
                                    <div className="flex items-center gap-3">
                                        <Icon size={18} strokeWidth={isActive ? 2.25 : 1.75} />
                                        <span className="text-sm font-medium tracking-tight">{item.name}</span>
                                    </div>
                                    {badge > 0 && (
                                        <span className="flex items-center justify-center min-w-5 h-5 px-1 rounded-full text-[10px] font-bold bg-[var(--sw-primary)] text-[var(--sw-primary-ink)]">
                                            {badge}
                                        </span>
                                    )}
                                </div>
                            </Link>
                        );
                    })}
                </nav>
            </div>

            {/* Theme and user */}
            <div className="p-4 space-y-3 border-t border-[var(--sw-line)]">
                <div className="flex items-center justify-between gap-2 px-1">
                    <span className="text-xs text-[var(--sw-muted)]">Theme</span>
                    <ThemeToggle compact />
                </div>
                {profile && (
                    <p className="px-1 text-xs font-medium text-[var(--sw-muted)] truncate">{profile.business_name || profile.username}</p>
                )}
                <button
                    onClick={handleLogout}
                    className="flex items-center gap-3 px-3.5 py-2.5 w-full text-left rounded-xl text-[var(--sw-muted)] transition-colors duration-150 [@media(hover:hover)]:hover:bg-red-500/10 [@media(hover:hover)]:hover:text-red-500"
                >
                    <LogOut size={18} strokeWidth={1.75} />
                    <span className="text-sm font-medium tracking-tight">Sign out</span>
                </button>
            </div>
        </>
    );

    return shell(
        <AdminContext.Provider value={{ user, profile, refreshProfile, pendingReviewCount }}>
            <div className="min-h-dvh flex antialiased">

                {/* Mobile overlay */}
                {sidebarOpen && (
                    <div
                        className="fixed inset-0 bg-black/50 backdrop-blur-sm z-40 lg:hidden"
                        onClick={() => setSidebarOpen(false)}
                    />
                )}

                {/* Sidebar: fixed on desktop, slides in on mobile */}
                <aside className={`
                    w-64 bg-[var(--sw-surface)] border-r border-[var(--sw-line)] flex flex-col
                    fixed inset-y-0 left-0 z-50 overflow-hidden
                    transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]
                    ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}
                    lg:translate-x-0
                `}>
                    <SidebarContent />
                </aside>

                {/* Main */}
                <div className="flex-1 lg:ml-64 min-h-dvh flex flex-col min-w-0">
                    {/* Mobile top bar */}
                    <div className="lg:hidden sticky top-0 z-30 flex items-center justify-between px-4 h-14 bg-[var(--sw-bg)]/85 backdrop-blur-md border-b border-[var(--sw-line)]">
                        <Link href="/admin/dashboard" className="flex items-center gap-2">
                            <Logo size={28} />
                            <span className="font-semibold tracking-tight text-sm">SnapWrap</span>
                        </Link>
                        <button
                            onClick={() => setSidebarOpen(true)}
                            className="p-2 rounded-xl text-[var(--sw-muted)] hover:bg-[var(--sw-surface2)] transition-colors"
                            aria-label="Open menu"
                        >
                            <Menu size={20} />
                        </button>
                    </div>

                    <main className="flex-1">
                        {pathname.includes('/appearance')
                            ? children
                            : <div className="max-w-6xl mx-auto p-5 md:p-8 lg:p-12">{children}</div>
                        }
                    </main>
                </div>
            </div>
        </AdminContext.Provider>
    );
}
