import type { CSSProperties } from 'react';
import { Camera } from 'lucide-react';
import TemplatePreview from '@/components/templates/TemplatePreview';
import type { TemplateConfig } from '@/components/templates/TemplateDesigner';
import type { ColorScheme } from '@/lib/event-theme';
import { themeButton } from '@/lib/theme-button';
import type { WelcomeLook } from '@/lib/welcome';
import { brandColors, inkOn } from '@/lib/welcome-brand';
import WelcomeDesignLayer from './WelcomeDesignLayer';
import WelcomeBackdrop, { welcomePulseClass, welcomeRiseClass, welcomeTitleClass } from './WelcomeBackdrop';

interface Props {
    look: WelcomeLook;
    /** The booth's accent colour */
    accent: string;
    /** The event's colour scheme; used by the "Event colours" look */
    scheme: ColorScheme;
    eventName: string;
    eventDate: string;
    description?: string | null;
    message?: string;
    templates: TemplateConfig[];
    photosLeft: number | null;
    handheld: boolean;
    slug: string;
    onStart: () => void;
    /** Drawn inside a studio: stays inside its box and cannot be started */
    preview?: boolean;
    /** The host's own welcome design. It replaces the animated backdrop, the title, the message and the template fan. */
    design?: TemplateConfig | null;
}

const WHITE_TEXT: Record<number, string> = { 50: 'text-white/50', 60: 'text-white/60', 80: 'text-white/80' };

/** The booth's welcome screen. The booth and the studio's preview both draw it, so what you design is what guests see. */
export default function WelcomeScreen({ look, accent, scheme, eventName, eventDate, description, message, templates, photosLeft, handheld, slug, onStart, preview = false, design = null }: Props) {
    const brand = look.style === 'brand' ? brandColors(scheme) : null;
    const color = brand ? brand.accent : accent;
    const rise = () => (look.animate ? welcomeRiseClass : '');
    const riseStyle = (i: number) => (look.animate ? ({ '--i': `${i * 0.12}s` } as CSSProperties) : undefined);
    // Text on the dark looks is white; on "Event colours" it follows the background so it stays readable
    const tone = (n: 50 | 60 | 80): { className: string; style?: CSSProperties } =>
        brand ? { className: '', style: { color: `color-mix(in srgb, ${brand.ink} ${n}%, transparent)` } } : { className: WHITE_TEXT[n] };
    const button = themeButton(color);
    const buttonInk = brand ? inkOn(color) : '#ffffff';

    return (
        <div className="relative flex-1 flex flex-col items-center px-6" style={brand ? { color: brand.ink } : undefined}>
            {design ? <WelcomeDesignLayer design={design} /> : <WelcomeBackdrop style={look.style} color={color} animate={look.animate} fill={!preview} background={brand?.background} />}
            <div className="relative flex-1 flex flex-col items-center justify-center text-center max-w-2xl py-8 short:py-2">
                {!design && (<>
                <p className={`text-xs font-semibold uppercase tracking-[0.25em] mb-4 short:mb-1 ${tone(50).className} ${rise()}`} style={{ ...tone(50).style, ...riseStyle(0) }}>
                    {new Date(eventDate).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}
                </p>
                <h1 className={`text-4xl sm:text-6xl short:text-3xl font-bold leading-tight text-balance mb-4 short:mb-1 ${welcomeTitleClass(look.style)} ${rise()}`} style={riseStyle(1)}>{look.title || eventName}</h1>
                {message && <p className={`text-lg sm:text-2xl mb-2 ${tone(80).className} ${rise()}`} style={{ ...tone(80).style, ...riseStyle(2) }}>{message}</p>}
                {description && <p className={`max-w-md short:hidden ${tone(50).className}`} style={tone(50).style}>{description}</p>}
                {templates.length > 0 && (
                    <div className={`mt-8 flex flex-col items-center gap-3 short:hidden ${rise()}`} style={riseStyle(3)} aria-hidden="true">
                        <div className="flex items-end justify-center -space-x-4">
                            {templates.slice(0, 4).map((tpl, i, all) => (
                                <span
                                    key={tpl.id}
                                    className="rounded-md shadow-2xl ring-1 ring-white/10"
                                    style={{ transform: `rotate(${(i - (all.length - 1) / 2) * 6}deg) translateY(${Math.abs(i - (all.length - 1) / 2) * 6}px)` }}
                                >
                                    <TemplatePreview template={tpl} width={Math.round(Math.min(130, 190 * tpl.width / tpl.height))} showLabels={false} />
                                </span>
                            ))}
                        </div>
                        <p className={`text-sm ${tone(50).className}`} style={tone(50).style}>
                            {templates.length === 1 ? '1 photo style' : `${templates.length} photo styles to choose from`}
                        </p>
                    </div>
                )}
                </>)}
            </div>
            <div className={`relative w-full max-w-sm flex flex-col items-center gap-4 pb-4 short:pb-1 ${rise()}`} style={riseStyle(4)}>
                <button
                    type="button"
                    onClick={preview ? undefined : onStart}
                    disabled={!preview && photosLeft === 0}
                    tabIndex={preview ? -1 : undefined}
                    className={`w-full py-5 short:py-3 text-xl font-bold rounded-full active:scale-95 transition-transform flex items-center justify-center gap-3 ${look.animate ? welcomePulseClass : ''}`}
                    style={{ ...button, color: buttonInk }}
                >
                    <Camera size={24} /> {look.button}
                </button>
                {handheld && !preview && <a href={`/e/${slug}/gallery`} className={`text-sm underline underline-offset-4 py-2 ${tone(60).className}`} style={tone(60).style}>See the event gallery</a>}
            </div>
        </div>
    );
}
