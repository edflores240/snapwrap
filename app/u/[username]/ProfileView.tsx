'use client';

import { useEffect, useState, type CSSProperties } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { messageLinks } from '@/lib/message-links';
import { resolveAppearance, SECTIONS, type AppearanceInput } from '@/lib/themes';
import BookNowButton from './BookNowButton';
import { BrandMark, SECTION_COMPONENTS, type PageData } from './PageSections';
import { BODY_FONT, DISPLAY_FONTS } from './fonts';
import s from './profile.module.css';

export default function ProfileView({ data, appearance }: { data: PageData; appearance: AppearanceInput }) {
    // Live state: the appearance editor previews unsaved changes by posting them here
    const [live, setLive] = useState({ appearance, logoUrl: data.logoUrl, customLinks: data.customLinks });
    const [bookingOpen, setBookingOpen] = useState(false);

    useEffect(() => {
        const onMessage = (event: MessageEvent) => {
            if (event.origin !== window.location.origin) return;
            const m = event.data;
            if (m?.type !== 'SNAPWRAP_PREVIEW') return;
            setLive((prev) => ({
                appearance: m.appearance ?? prev.appearance,
                logoUrl: m.logo_url !== undefined ? m.logo_url : prev.logoUrl,
                customLinks: Array.isArray(m.customLinks) ? m.customLinks : prev.customLinks,
            }));
            if (typeof m.focus === 'string') {
                // wait a frame so the new layout is in place
                requestAnimationFrame(() => {
                    if (m.focus === 'nav') {
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                        return;
                    }
                    const el = document.getElementById(m.focus);
                    if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY, behavior: 'smooth' });
                });
            }
        };
        window.addEventListener('message', onMessage);
        if (window.parent !== window) window.parent.postMessage({ type: 'SNAPWRAP_PREVIEW_READY' }, window.location.origin);
        return () => window.removeEventListener('message', onMessage);
    }, []);

    useEffect(() => {
        let alive = true;
        supabase.rpc('booking_public_config', { p_username: data.username }).then(({ data: cfg, error }) => {
            if (alive && !error && (cfg as { enabled?: boolean } | null)?.enabled === true) setBookingOpen(true);
        });
        return () => { alive = false; };
    }, [data.username]);

    const look = resolveAppearance(live.appearance);
    const { theme, colors } = look;
    const page = { ...data, logoUrl: live.logoUrl, customLinks: live.customLinks };

    const vars = {
        '--bg': colors.bg, '--surface': colors.surface, '--card': colors.card, '--ink': colors.text, '--muted': colors.muted, '--line': colors.border,
        '--accent': look.accent, '--accent-ink': look.accentInk, '--accent-text': look.accentText,
        '--display': DISPLAY_FONTS[theme.font], '--body': BODY_FONT, '--weight': theme.weight, '--tracking': theme.tracking,
        '--r-card': theme.radius.card, '--r-btn': theme.radius.button, '--r-frame': theme.radius.frame,
        '--art1': theme.art[0], '--art2': theme.art[1],
    } as CSSProperties;

    // Only link to sections that will actually show something
    const filled: Record<string, boolean> = { gallery: page.portfolio.some((p) => p.thumbnail), packages: page.services.length > 0, reviews: true, contact: true };
    const navLinks = look.order.filter((id) => filled[id] && !look.hidden.has(id)).map((id) => SECTIONS.find((x) => x.id === id)!);
    const navTheme = look.layouts.nav;
    const navWrapClass = navTheme === 'pill' ? `${s.wrap} ${s.navPillOuter}` : navTheme === 'bar' ? s.navBar : navTheme === 'accent' ? s.navAccent : s.navClean;
    const navBarClass = navTheme === 'pill' ? `${s.nav} ${s.navPill}` : navTheme === 'bar' ? `${s.wrap} ${s.nav} ${s.navCentered}` : `${s.wrap} ${s.nav}`;

    return (
        <div className={`${s.page} ${theme.texture === 'none' ? '' : s[theme.texture]} ${theme.italic ? s.italic : ''}`} style={vars}>
            {!look.hidden.has('nav') && (
                <header id="nav" className={navWrapClass}>
                    <nav className={navBarClass} aria-label={page.name}>
                        <a href="#top" className={s.brand}><BrandMark name={page.name} logoUrl={page.logoUrl} /><span>{page.name}</span></a>
                        <div className={s.navLinks}>{navLinks.map((l) => <a key={l.id} href={`#${l.id}`}>{l.label}</a>)}</div>
                        {bookingOpen
                            ? <Link href={`/u/${page.username}/book`} className={s.btn}>Book</Link>
                            : !look.hidden.has('contact') && <a href="#contact" className={s.btn}>Contact</a>}
                    </nav>
                </header>
            )}

            <main id="top">
                {look.order.filter((id) => !look.hidden.has(id)).map((id) => {
                    const Section = SECTION_COMPONENTS[id];
                    return <Section key={id} data={page} layouts={look.layouts} bookingOpen={bookingOpen} />;
                })}
            </main>

            <BookNowButton username={page.username} accent={look.accent} accentContrast={look.accentInk} messages={messageLinks(page.customLinks)} enabled={bookingOpen} />

            <footer className={s.footer}>Powered by <Link href="/">SnapWrap</Link> · Photo booth platform</footer>
        </div>
    );
}
