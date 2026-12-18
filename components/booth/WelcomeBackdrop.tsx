import type { CSSProperties } from 'react';
import type { WelcomeStyle } from '@/lib/welcome';
import s from './welcome.module.css';

/** Fixed spreads (not random) so the server and the browser draw the same thing */
const CONFETTI = Array.from({ length: 22 }, (_, i) => ({
    x: (i * 37) % 100,
    y: (i * 53) % 90,
    delay: -((i * 7) % 11),
    dur: 6 + ((i * 5) % 6),
    sway: ((i % 5) - 2) * 18,
    spin: 360 + ((i * 90) % 540),
    hue: (i * 47) % 360,
}));
const BOKEH = Array.from({ length: 12 }, (_, i) => ({
    x: (i * 29 + 6) % 96,
    y: (i * 41) % 70,
    size: 40 + ((i * 23) % 70),
    delay: -((i * 3) % 14),
    dur: 12 + ((i * 3) % 8),
    sway: ((i % 4) - 1.5) * 16,
}));

/** The class that gives the welcome title its look for a preset */
export function welcomeTitleClass(style: WelcomeStyle): string {
    return { classic: '', neon: s.titleNeon, confetti: s.titleConfetti, elegant: s.titleElegant, film: s.titleFilm, brand: '' }[style];
}
/** Pulse ring for the main button */
export const welcomePulseClass = s.pulse;
/** Entrance for the content blocks; `i` staggers them */
export const welcomeRiseClass = s.rise;

/** The moving picture behind the welcome screen. It fills the box it is put in, or the whole screen when `fill` is set */
export default function WelcomeBackdrop({ style, color, animate, fill = false, background }: { style: WelcomeStyle; color: string; animate: boolean; fill?: boolean; background?: string }) {
    const vars = { '--wc': color, ...(background ? { '--wb': background } : {}) } as CSSProperties;
    return (
        <div className={`${s.backdrop} ${fill ? s.screen : ''} ${animate ? s.on : ''}`} style={vars} aria-hidden="true">
            {style === 'classic' && <div className={s.glow} />}
            {style === 'brand' && <div className={s.brandBg} />}
            {style === 'neon' && (<><div className={s.sun} /><div className={s.grid} /></>)}
            {style === 'confetti' && CONFETTI.map((p, i) => (
                <span
                    key={i}
                    className={s.piece}
                    style={{
                        left: `${p.x}%`,
                        background: `hsl(${p.hue} 85% 60%)`,
                        ...(animate ? { '--d': `${p.dur}s`, '--delay': `${p.delay}s`, '--sway': `${p.sway}px`, '--spin': `${p.spin}deg` } : { top: `${p.y}%`, transform: `rotate(${p.spin}deg)` }),
                    } as CSSProperties}
                />
            ))}
            {style === 'elegant' && (
                <>
                    <div className={s.frame} />
                    {BOKEH.map((b, i) => (
                        <span
                            key={i}
                            className={s.bokeh}
                            style={{
                                left: `${b.x}%`, width: b.size, height: b.size,
                                ...(animate ? { '--d': `${b.dur}s`, '--delay': `${b.delay}s`, '--sway': `${b.sway}px` } : { bottom: `${b.y}%` }),
                            } as CSSProperties}
                        />
                    ))}
                </>
            )}
            {style === 'film' && (
                <>
                    <div className={`${s.reel} ${s.reelL}`}><div className={s.holes} /></div>
                    <div className={`${s.reel} ${s.reelR}`}><div className={s.holes} /></div>
                    <div className={s.flicker} />
                </>
            )}
        </div>
    );
}
