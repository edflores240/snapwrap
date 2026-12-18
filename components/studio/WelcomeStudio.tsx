'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { LayoutGrid, Palette, PenTool, Play, Trash2, Type } from 'lucide-react';
import WelcomeBackdrop from '@/components/booth/WelcomeBackdrop';
import WelcomeScreen from '@/components/booth/WelcomeScreen';
import ColorSchemeBar from '@/components/admin/ColorSchemeBar';
import TemplateDesigner, { type TemplateConfig } from '@/components/templates/TemplateDesigner';
import TemplatePreview from '@/components/templates/TemplatePreview';
import { externalizeDataUrls } from '@/lib/config-assets';
import { readWelcomeDesign, WELCOME_DESIGN_PRESETS } from '@/lib/welcome-design';
import { PRESET_TEMPLATES } from '@/lib/template-presets';
import { applyColorScheme, resolveEventTheme, type ColorScheme } from '@/lib/event-theme';
import { DEFAULT_WELCOME_BUTTON, MAX_WELCOME_BUTTON, MAX_WELCOME_TITLE, WELCOME_STYLES, WELCOME_STYLE_INFO, welcomeLook, type WelcomeStyle } from '@/lib/welcome';
import { brandColors } from '@/lib/welcome-brand';
import StudioShell from './StudioShell';
import { useEventConfig } from './useEventConfig';

interface Draft { style: WelcomeStyle; title: string; button: string; message: string; animate: boolean }

const fromConfig = (config: Record<string, any> | null): Draft => { // eslint-disable-line @typescript-eslint/no-explicit-any
    const booth = config?.boothSettings ?? {};
    const look = welcomeLook(booth);
    return { style: look.style, title: look.title, button: typeof booth.welcomeButton === 'string' ? booth.welcomeButton : '', message: typeof booth.welcomeMessage === 'string' ? booth.welcomeMessage : '', animate: look.animate };
};

const field = 'w-full rounded-lg border border-[var(--sw-line2)] bg-[var(--sw-bg)] px-3 py-3 text-base text-[var(--sw-ink)] focus:border-[var(--sw-ink)] focus:outline-none';
const label = 'mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[var(--sw-muted)]';

/** The welcome screen studio: pick a look, write the words, and see the real booth screen change as you go */
export default function WelcomeStudio({ eventId }: { eventId: string }) {
    const { event, status, save } = useEventConfig(eventId);
    const [draft, setDraft] = useState<Draft | null>(null);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const [editing, setEditing] = useState<TemplateConfig | null>(null);

    useEffect(() => { if (event && !draft) setDraft(fromConfig(event.config)); }, [event, draft]);

    const saved = useMemo(() => (event ? fromConfig(event.config) : null), [event]);
    const theme = useMemo(() => resolveEventTheme(event?.config ?? null), [event]);
    const design = useMemo(() => readWelcomeDesign(event?.config?.boothSettings?.welcomeDesign), [event]);
    const templates = useMemo<TemplateConfig[]>(() => {
        const own = event?.config?.templates;
        return Array.isArray(own) && own.length ? own : PRESET_TEMPLATES.map((p) => ({ ...p, id: `preset_${p.name.replace(/\s+/g, '_').toLowerCase()}` }) as TemplateConfig);
    }, [event]);

    if (status === 'loading' || (status === 'ready' && !draft)) return <p role="status" className="p-8 text-[var(--sw-muted)]">Loading your studio…</p>;
    if (status !== 'ready' || !event || !draft || !saved) {
        return <p role="alert" className="p-8 text-[var(--sw-ink)]">{status === 'missing' ? 'This event was not found.' : 'Could not open the studio. Check your connection and try again.'}</p>;
    }

    const dirty = (Object.keys(draft) as (keyof Draft)[]).some((k) => draft[k] !== saved[k]);
    const set = (patch: Partial<Draft>) => { setError(''); setDraft({ ...draft, ...patch }); };

    const onSave = async () => {
        setSaving(true);
        setError('');
        try {
            await save({ boothSettings: { welcomeStyle: draft.style, welcomeTitle: draft.title.trim(), welcomeButton: draft.button.trim(), welcomeMessage: draft.message, welcomeAnimate: draft.animate } });
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Saving failed. Your changes are still here; try again.');
        } finally {
            setSaving(false);
        }
    };

    // The scheme saves on its own (it changes every page of the event), and leaves the words you are still editing alone
    const applyScheme = async (scheme: ColorScheme) => {
        const next = applyColorScheme(event.config, scheme);
        await save({ colorScheme: next.colorScheme, publicPage: { primaryColor: scheme.primary, secondaryColor: scheme.secondary }, boothSettings: { themeColor: scheme.primary } });
    };

    // The editor saves on its own (like the colours); it stays open if saving fails, so nothing is lost
    const saveDesign = async (raw: TemplateConfig) => {
        try {
            const { value } = await externalizeDataUrls(raw, event.slug);
            await save({ boothSettings: { welcomeDesign: value } });
            setEditing(null);
        } catch (e) {
            window.alert(e instanceof Error ? e.message : 'Saving the design failed. It is still open here; try again.');
        }
    };
    const removeDesign = async () => {
        if (!window.confirm('Remove your design? The screen goes back to its look and words.')) return;
        try { await save({ boothSettings: { welcomeDesign: null } }); } catch (e) { setError(e instanceof Error ? e.message : 'Could not remove the design. Try again.'); }
    };

    const accent = event.config?.boothSettings?.themeColor || theme.primary || '#6366f1';
    const look = welcomeLook({ welcomeStyle: draft.style, welcomeTitle: draft.title, welcomeButton: draft.button, welcomeAnimate: draft.animate });
    const swatch = draft.style === 'brand' ? brandColors(theme) : null;

    const tools = [
        {
            id: 'look', label: 'Look', icon: <LayoutGrid size={18} />,
            content: (
                <div>
                    <h2 className="mb-1 text-lg font-semibold">Look</h2>
                    <p className="mb-4 text-sm text-[var(--sw-muted)]">How the screen guests see first is dressed.</p>
                    <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label="Welcome screen look">
                        {WELCOME_STYLES.map((style) => {
                            const on = draft.style === style;
                            const info = WELCOME_STYLE_INFO[style];
                            return (
                                <button key={style} type="button" role="radio" aria-checked={on} onClick={() => set({ style })}
                                    className={`overflow-hidden rounded-xl border-2 text-left ${on ? 'border-[var(--sw-ink)]' : 'border-[var(--sw-line)]'}`}>
                                    <span className="relative block h-20 overflow-hidden bg-[#0a0a0f]">
                                        <WelcomeBackdrop style={style} color={style === 'brand' ? brandColors(theme).accent : accent} animate={false} background={style === 'brand' ? theme.secondary : undefined} />
                                    </span>
                                    <span className="block px-2.5 py-2">
                                        <span className="block text-sm font-semibold">{info.name}</span>
                                        <span className="block text-xs text-[var(--sw-muted)]">{info.hint}</span>
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                </div>
            ),
        },
        {
            id: 'design', label: 'Design', icon: <PenTool size={18} />,
            content: (
                <div className="space-y-4">
                    <h2 className="text-lg font-semibold">Design</h2>
                    <p className="text-sm text-[var(--sw-muted)]">Make the screen your own with a background picture, stickers and text, like a print design. Keep the dashed Start button area clear.</p>
                    {design && (
                        <div className="rounded-xl border border-[var(--sw-line)] p-3">
                            <TemplatePreview template={design} width={260} showLabels={false} className="mx-auto rounded-md ring-1 ring-black/10" />
                            <div className="mt-3 flex gap-2">
                                <button type="button" onClick={() => setEditing(design)} className="inline-flex h-11 flex-1 items-center justify-center rounded-xl bg-[var(--sw-primary)] text-sm font-semibold text-[var(--sw-primary-ink)]">Edit design</button>
                                <button type="button" onClick={removeDesign} aria-label="Remove design" className="grid h-11 w-11 place-items-center rounded-xl border border-[var(--sw-line2)]"><Trash2 size={16} /></button>
                            </div>
                        </div>
                    )}
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--sw-muted)]">{design ? 'Or start again from' : 'Start from'}</h3>
                    <div className="grid grid-cols-2 gap-3">
                        {WELCOME_DESIGN_PRESETS.map((preset) => (
                            <button key={preset.id} type="button" onClick={() => setEditing({ ...preset.make(theme), id: design?.id ?? `welcome_${Date.now().toString(36)}` })}
                                className="overflow-hidden rounded-xl border border-[var(--sw-line)] p-2 text-left hover:border-[var(--sw-ink)]">
                                <TemplatePreview template={preset.make(theme)} width={130} showLabels={false} className="mx-auto rounded-md ring-1 ring-black/10" />
                                <span className="mt-2 block text-sm font-semibold">{preset.name}</span>
                            </button>
                        ))}
                    </div>
                </div>
            ),
        },
        {
            id: 'text', label: 'Words', icon: <Type size={18} />,
            content: (
                <div className="space-y-5">
                    <h2 className="text-lg font-semibold">Words</h2>
                    {design && <p className="rounded-lg bg-[var(--sw-surface2)] px-3 py-2 text-xs text-[var(--sw-muted)]">Your design supplies the title and message. Only the button label shows here.</p>}
                    <div>
                        <label htmlFor="ws-title" className={label}>Title</label>
                        <input id="ws-title" className={field} maxLength={MAX_WELCOME_TITLE} value={draft.title} placeholder={event.name} onChange={(e) => set({ title: e.target.value })} />
                        <p className="mt-1 text-xs text-[var(--sw-muted)]">Leave blank to show the event name.</p>
                    </div>
                    <div>
                        <label htmlFor="ws-message" className={label}>Welcome message</label>
                        <input id="ws-message" className={field} value={draft.message} placeholder="Welcome to the booth" onChange={(e) => set({ message: e.target.value })} />
                    </div>
                    <div>
                        <label htmlFor="ws-button" className={label}>Button label</label>
                        <input id="ws-button" className={field} maxLength={MAX_WELCOME_BUTTON} value={draft.button} placeholder={DEFAULT_WELCOME_BUTTON} onChange={(e) => set({ button: e.target.value })} />
                        <p className="mt-1 text-xs text-[var(--sw-muted)]">For example &ldquo;Tap to start&rdquo; or &ldquo;Smile!&rdquo;.</p>
                    </div>
                </div>
            ),
        },
        {
            id: 'motion', label: 'Motion', icon: <Play size={18} />,
            content: (
                <div>
                    <h2 className="mb-4 text-lg font-semibold">Motion</h2>
                    <button type="button" role="switch" aria-checked={draft.animate} onClick={() => set({ animate: !draft.animate })}
                        className="flex w-full items-center justify-between gap-4 rounded-xl border border-[var(--sw-line)] px-4 py-3 text-left">
                        <span><span className="block text-sm font-semibold">Animation</span><span className="block text-xs text-[var(--sw-muted)]">Moving background and text entrance. Guests who prefer less motion never see it.</span></span>
                        <span className="h-6 w-11 shrink-0 rounded-full p-0.5 transition-colors" style={{ background: draft.animate ? 'var(--sw-ink)' : 'var(--sw-line2)' }}>
                            <span className="block h-5 w-5 rounded-full bg-[var(--sw-surface)] transition-transform" style={{ transform: draft.animate ? 'translateX(20px)' : 'none' }} />
                        </span>
                    </button>
                </div>
            ),
        },
        {
            id: 'colours', label: 'Colours', icon: <Palette size={18} />,
            content: (
                <div>
                    <h2 className="mb-1 text-lg font-semibold">Event colours</h2>
                    <p className="mb-4 text-sm text-[var(--sw-muted)]">One scheme for the booth, guest camera and gallery. It saves right away.</p>
                    {swatch && <p className="mb-3 text-xs text-[var(--sw-muted)]">The &ldquo;Event colours&rdquo; look uses your second colour as the background.</p>}
                    <ColorSchemeBar scheme={{ preset: theme.preset, primary: theme.primary, secondary: theme.secondary }} onApply={applyScheme} />
                </div>
            ),
        },
    ];

    return (
        <>
        <StudioShell title="Welcome screen" backHref={`/admin/events/${eventId}`} dirty={dirty} saving={saving} error={error} onSave={onSave} tools={tools}>
            <div className="relative flex h-full w-full flex-col overflow-hidden bg-[#07070b] text-white" style={{ pointerEvents: 'none' }} aria-hidden="true">
                <WelcomeScreen
                    look={look}
                    accent={accent}
                    scheme={theme}
                    eventName={event.name}
                    eventDate={event.date}
                    description={event.description}
                    message={draft.message}
                    templates={templates}
                    photosLeft={null}
                    handheld={false}
                    slug={event.slug}
                    onStart={() => {}}
                    preview
                    design={design}
                />
            </div>
        </StudioShell>
            {editing && (
                <div className="sw-keep contents">
                    <TemplateDesigner mode="screen" scheme={theme} initialTemplate={editing} onClose={() => setEditing(null)} onSave={saveDesign} />
                </div>
            )}
        </>
    );
}
