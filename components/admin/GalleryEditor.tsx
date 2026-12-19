'use client';

import React, { useState } from 'react';
import { Columns, LayoutGrid, Loader2, Monitor, Palette, Save, Smartphone, Sparkles, StretchHorizontal, Tally4, ToggleRight, Type } from 'lucide-react';
import GalleryPreview from '@/components/admin/GalleryPreview';
import { MOTION_OPTIONS, PATTERN_OPTIONS } from '@/lib/gallery-effects';
import { GALLERY_THEME_KEYS, THEME_PALETTES } from '@/lib/gallery-themes';
import ui from './gallery-editor.module.css';

export interface GallerySettings {
    themeStyle: string; layoutType: string; title: string; subtitle: string; handwrittenNote: string;
    primaryColor: string; secondaryColor: string;
    headingFont: string; textAlign: string; photoSize: string; spacing: string; corners: string; frame: string; scrollSpeed: string;
    bgPattern: string; patternStrength: string; bgMotion: string; entrance: string; hover: string;
    showDate: boolean; showNote: boolean; showRefresh: boolean; ctaLabel: string; ctaUrl: string;
}

interface Props {
    slug: string;
    eventName: string;
    settings: GallerySettings;
    onChange: (patch: Partial<GallerySettings>) => void;
    onSave: () => void;
    saving: boolean;
    /** Fill the space it is given (inside a studio) instead of sitting in a tab as a rounded box */
    fill?: boolean;
}

type Tab = 'style' | 'layout' | 'text' | 'motion' | 'extras';
const TABS: { key: Tab; label: string; icon: React.ElementType }[] = [
    { key: 'style', label: 'Style', icon: Palette },
    { key: 'layout', label: 'Layout', icon: LayoutGrid },
    { key: 'text', label: 'Text', icon: Type },
    { key: 'motion', label: 'Motion', icon: Sparkles },
    { key: 'extras', label: 'Extras', icon: ToggleRight },
];

function Seg({ label, value, options, onChange }: { label: string; value: string; options: { value: string; label: string }[]; onChange: (v: string) => void }) {
    return (
        <div className={ui.field}>
            <span className={ui.label}>{label}</span>
            <div className={ui.seg} role="group" aria-label={label}>
                {options.map(o => (
                    <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)}>{o.label}</button>
                ))}
            </div>
        </div>
    );
}

const LAYOUTS = [
    { id: 'carousel', label: 'Carousel', icon: StretchHorizontal },
    { id: 'grid', label: 'Modern grid', icon: LayoutGrid },
    { id: 'sidebar', label: 'Sidebar split', icon: Columns },
    { id: 'mosaic', label: 'Mosaic flow', icon: Tally4 },
];

/** Gallery page settings with a live preview. Laid out like the design editor: tool rail, panel, stage. */
export default function GalleryEditor({ slug, eventName, settings: g, onChange, onSave, saving, fill }: Props) {
    const [tab, setTab] = useState<Tab>('style');
    const [device, setDevice] = useState<'desktop' | 'mobile'>(() => (typeof window !== 'undefined' && window.innerWidth < 1024 ? 'mobile' : 'desktop'));

    return (
        <div className={`${ui.shell} ${fill ? ui.fill : ''}`}>
            <header className={ui.top}>
                <span className={ui.title}>Gallery page</span>
                <span className={ui.hint}>How guests see the photos · preview updates as you edit</span>
                <span className={ui.spacer} />
                <div className={ui.devices} role="group" aria-label="Preview device">
                    <button type="button" aria-pressed={device === 'desktop'} onClick={() => setDevice('desktop')} aria-label="Desktop preview" title="Desktop"><Monitor size={15} /></button>
                    <button type="button" aria-pressed={device === 'mobile'} onClick={() => setDevice('mobile')} aria-label="Phone preview" title="Phone"><Smartphone size={15} /></button>
                </div>
                <button type="button" className={ui.save} onClick={onSave} disabled={saving}>
                    {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                    {saving ? 'Saving' : 'Save'}
                </button>
            </header>

            <nav className={ui.rail} role="tablist" aria-label="Gallery settings">
                {TABS.map(t => (
                    <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)}>
                        <t.icon size={18} />
                        {t.label}
                    </button>
                ))}
            </nav>

            <section className={ui.panel} role="tabpanel">
                {tab === 'style' && (
                    <div className={ui.group}>
                        <h3>Style</h3>
                        <div className={ui.field}>
                            <span className={ui.label}>Design style</span>
                            <div className={ui.tiles}>
                                {GALLERY_THEME_KEYS.map(t => {
                                    const p = THEME_PALETTES[t];
                                    return (
                                        <button key={t} type="button" className={ui.tile} aria-pressed={g.themeStyle === t} onClick={() => onChange({ themeStyle: t })}>
                                            <span className={ui.swatch} style={{ background: p.secondary, color: p.primary }}>Aa</span>
                                            <span className={ui.tileName}>{t}</span>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                        <div className={ui.field}>
                            <span className={ui.label}>Colors</span>
                            <div className={ui.colors}>
                                <span className={ui.chip}><span style={{ background: g.secondaryColor }} /><span style={{ background: g.primaryColor }} /></span>
                                <p className={ui.help}>Shared with every page. Change them in the <b>Color scheme</b> panel at the top of the page.</p>
                            </div>
                        </div>
                        <div className={ui.divider} />
                        <Seg label="Background pattern" value={g.bgPattern} onChange={v => onChange({ bgPattern: v })} options={PATTERN_OPTIONS.map(o => ({ value: o.value, label: o.label }))} />
                        {g.bgPattern !== 'none' && (
                            <Seg label="Pattern strength" value={g.patternStrength} onChange={v => onChange({ patternStrength: v })}
                                options={[{ value: 'subtle', label: 'Subtle' }, { value: 'medium', label: 'Medium' }, { value: 'bold', label: 'Bold' }]} />
                        )}
                    </div>
                )}

                {tab === 'layout' && (
                    <div className={ui.group}>
                        <h3>Layout</h3>
                        <div className={ui.field}>
                            <span className={ui.label}>How photos are arranged</span>
                            <div className={ui.tiles}>
                                {LAYOUTS.map(l => (
                                    <button key={l.id} type="button" className={`${ui.tile} ${ui.layoutTile}`} aria-pressed={g.layoutType === l.id} onClick={() => onChange({ layoutType: l.id })}>
                                        <l.icon size={20} />
                                        <span className={ui.tileName}>{l.label}</span>
                                    </button>
                                ))}
                            </div>
                        </div>
                        {g.layoutType === 'carousel' && (
                            <Seg label="Carousel speed" value={g.scrollSpeed} onChange={v => onChange({ scrollSpeed: v })}
                                options={[{ value: 'slow', label: 'Slow' }, { value: 'normal', label: 'Normal' }, { value: 'fast', label: 'Fast' }]} />
                        )}
                        <div className={ui.divider} />
                        <Seg label="Photo size" value={g.photoSize} onChange={v => onChange({ photoSize: v })}
                            options={[{ value: 'theme', label: 'Auto' }, { value: 'small', label: 'S' }, { value: 'medium', label: 'M' }, { value: 'large', label: 'L' }]} />
                        <Seg label="Spacing" value={g.spacing} onChange={v => onChange({ spacing: v })}
                            options={[{ value: 'tight', label: 'Tight' }, { value: 'normal', label: 'Normal' }, { value: 'loose', label: 'Loose' }]} />
                        <Seg label="Corners" value={g.corners} onChange={v => onChange({ corners: v })}
                            options={[{ value: 'theme', label: 'Theme' }, { value: 'sharp', label: 'Sharp' }, { value: 'soft', label: 'Soft' }, { value: 'round', label: 'Round' }]} />
                        <Seg label="Photo frame" value={g.frame} onChange={v => onChange({ frame: v })}
                            options={[{ value: 'theme', label: 'Theme' }, { value: 'none', label: 'None' }, { value: 'thin', label: 'Thin' }, { value: 'thick', label: 'Polaroid' }]} />
                    </div>
                )}

                {tab === 'text' && (
                    <div className={ui.group}>
                        <h3>Text</h3>
                        <label className={ui.field}>
                            <span className={ui.label}>Headline</span>
                            <input className={ui.input} type="text" value={g.title} onChange={e => onChange({ title: e.target.value })} placeholder={eventName} />
                        </label>
                        <label className={ui.field}>
                            <span className={ui.label}>Description</span>
                            <textarea className={ui.input} value={g.subtitle} onChange={e => onChange({ subtitle: e.target.value })} placeholder="Capturing moments, creating memories." />
                        </label>
                        <label className={ui.field}>
                            <span className={ui.label}>Handwritten note</span>
                            <input className={ui.input} type="text" value={g.handwrittenNote} onChange={e => onChange({ handwrittenNote: e.target.value })} placeholder="All yours!" />
                        </label>
                        <div className={ui.divider} />
                        <Seg label="Headline font" value={g.headingFont} onChange={v => onChange({ headingFont: v })}
                            options={[
                                { value: 'theme', label: 'Theme' }, { value: 'playfair', label: 'Playfair' }, { value: 'inter', label: 'Clean' },
                                { value: 'anton', label: 'Bold' }, { value: 'bodoni', label: 'Fashion' }, { value: 'caveat', label: 'Script' },
                            ]} />
                        <Seg label="Alignment" value={g.textAlign} onChange={v => onChange({ textAlign: v })}
                            options={[{ value: 'center', label: 'Center' }, { value: 'left', label: 'Left' }]} />
                    </div>
                )}

                {tab === 'motion' && (
                    <div className={ui.group}>
                        <h3>Motion</h3>
                        <Seg label="Background motion" value={g.bgMotion} onChange={v => onChange({ bgMotion: v })} options={MOTION_OPTIONS.map(o => ({ value: o.value, label: o.label }))} />
                        {g.bgMotion === 'drift' && g.bgPattern === 'none' && (
                            <p className={`${ui.help} ${ui.warn}`}>Drift moves the pattern. Pick a pattern in the Style tab first.</p>
                        )}
                        <Seg label="Photo entrance" value={g.entrance} onChange={v => onChange({ entrance: v })}
                            options={[
                                { value: 'theme', label: 'Theme' }, { value: 'fade', label: 'Fade' }, { value: 'rise', label: 'Rise' },
                                { value: 'pop', label: 'Pop' }, { value: 'slide', label: 'Slide' }, { value: 'flip', label: 'Flip' }, { value: 'none', label: 'None' },
                            ]} />
                        <Seg label="Hover effect" value={g.hover} onChange={v => onChange({ hover: v })}
                            options={[{ value: 'theme', label: 'Zoom' }, { value: 'lift', label: 'Lift' }, { value: 'tilt', label: 'Tilt' }, { value: 'none', label: 'None' }]} />
                    </div>
                )}

                {tab === 'extras' && (
                    <div className={ui.group}>
                        <h3>Extras</h3>
                        <div className={ui.field}>
                            <span className={ui.label}>Show on the page</span>
                            {([['showDate', 'Event date'], ['showNote', 'Handwritten note'], ['showRefresh', 'Refresh button']] as const).map(([key, label]) => (
                                <label key={key} className={ui.toggle}>
                                    {label}
                                    <input type="checkbox" checked={g[key]} onChange={e => onChange({ [key]: e.target.checked })} />
                                </label>
                            ))}
                        </div>
                        <div className={ui.divider} />
                        <div className={ui.field}>
                            <span className={ui.label}>Call-to-action button (optional)</span>
                            <input className={ui.input} type="text" value={g.ctaLabel} onChange={e => onChange({ ctaLabel: e.target.value })} placeholder="Book us for your event" aria-label="Button text" />
                            <input className={ui.input} type="text" value={g.ctaUrl} onChange={e => onChange({ ctaUrl: e.target.value })} placeholder="yourwebsite.com or mailto:you@email.com" aria-label="Button link" />
                        </div>
                    </div>
                )}
            </section>

            <div className={ui.stage}>
                <GalleryPreview slug={slug} settings={g as unknown as Record<string, unknown>} device={device} bare />
            </div>
        </div>
    );
}
