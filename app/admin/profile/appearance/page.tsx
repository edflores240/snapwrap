'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowDown, ArrowLeft, ArrowUp, Camera, Check, GripVertical, LayoutGrid, Loader2, Monitor, Palette, Rows3, Smartphone, SwatchBook, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { migrateToCustomLinks, type CustomLink, type CustomLinkIcon } from '@/lib/auth';
import { messageLinks } from '@/lib/message-links';
import {
    ACCENT_CHOICES, LAYOUTS, SECTIONS, THEMES, appearanceToProfile, resolveAppearance,
    type Appearance, type LayoutKey, type Palette as ThemePalette, type SectionId, type Theme,
} from '@/lib/themes';
import { DISPLAY_FONTS } from '@/app/u/[username]/fonts';
import { useAdmin } from '../../layout';
import s from './editor.module.css';
import Select from '@/components/ui/Select';

type Draft = Pick<Appearance, 'theme' | 'ownAccent' | 'order' | 'hidden' | 'layouts' | 'overrides'> & {
    logoUrl: string | null;
    links: CustomLink[];
};

type Tab = 'theme' | 'colors' | 'sections' | 'brand';

const TABS = [
    { id: 'theme', label: 'Theme', Icon: SwatchBook },
    { id: 'colors', label: 'Colors', Icon: Palette },
    { id: 'sections', label: 'Sections', Icon: Rows3 },
    { id: 'brand', label: 'Brand', Icon: LayoutGrid },
] as const;

const LINK_TYPES: { id: CustomLinkIcon; label: string; placeholder: string }[] = [
    { id: 'facebook', label: 'Facebook', placeholder: 'facebook.com/yourpage' },
    { id: 'instagram', label: 'Instagram', placeholder: '@yourhandle' },
    { id: 'tiktok', label: 'TikTok', placeholder: '@yourhandle' },
    { id: 'youtube', label: 'YouTube', placeholder: 'https://youtube.com/@you' },
    { id: 'twitter', label: 'X / Twitter', placeholder: '@yourhandle' },
    { id: 'linkedin', label: 'LinkedIn', placeholder: 'https://linkedin.com/company/you' },
    { id: 'phone', label: 'Phone', placeholder: '+63 900 000 0000' },
    { id: 'email', label: 'Email', placeholder: 'hello@yourbooth.com' },
    { id: 'website', label: 'Website', placeholder: 'https://yourbooth.com' },
    { id: 'link', label: 'Other link', placeholder: 'https://' },
];

const COLOR_FIELDS: { key: keyof ThemePalette; label: string }[] = [
    { key: 'bg', label: 'Background' },
    { key: 'surface', label: 'Bar & surfaces' },
    { key: 'card', label: 'Cards' },
    { key: 'text', label: 'Text' },
    { key: 'muted', label: 'Secondary text' },
    { key: 'border', label: 'Lines' },
];

/** Tiny picture of each layout: grid template and how many blocks to draw */
const MINI: Record<string, { style: React.CSSProperties; blocks: number; first?: React.CSSProperties }> = {
    split: { style: { gridTemplateColumns: '1fr 1fr' }, blocks: 2 },
    center: { style: { gridTemplateRows: '1fr 1.4fr', paddingInline: 10 }, blocks: 2 },
    full: { style: {}, blocks: 1 },
    mosaic: { style: { gridTemplateColumns: '2fr 1fr 1fr', gridTemplateRows: '1fr 1fr' }, blocks: 5, first: { gridRow: 'span 2' } },
    grid: { style: { gridTemplateColumns: 'repeat(3, 1fr)' }, blocks: 6 },
    reel: { style: { gridTemplateColumns: 'repeat(3, 1fr)' }, blocks: 3 },
    cards: { style: { gridTemplateColumns: 'repeat(3, 1fr)' }, blocks: 3 },
    list: { style: {}, blocks: 3 },
    quote: { style: { gridTemplateRows: '2fr 1fr' }, blocks: 2 },
};

function fromProfile(profile: NonNullable<ReturnType<typeof useAdmin>['profile']>): Draft {
    const a = resolveAppearance(profile);
    const social = (profile as unknown as { social_links?: Record<string, string> }).social_links ?? {};
    return {
        theme: a.theme, ownAccent: a.ownAccent, order: a.order, hidden: a.hidden, layouts: a.layouts, overrides: a.overrides,
        logoUrl: profile.logo_url,
        links: migrateToCustomLinks(social, Array.isArray(profile.custom_links) ? profile.custom_links : []),
    };
}

const fingerprint = (d: Draft) => JSON.stringify([appearanceToProfile({ ...d, hidden: new Set([...d.hidden].sort()) }), d.logoUrl, d.links]);

function Picker({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
    return (
        <span className={s.picker} style={{ background: value }}>
            <input type="color" value={value} aria-label={label} onChange={(e) => onChange(e.target.value)} />
        </span>
    );
}

export default function AppearanceEditorPage() {
    const { profile, refreshProfile } = useAdmin();
    const [draft, setDraft] = useState<Draft | null>(() => (profile ? fromProfile(profile) : null));
    const [loadedFrom, setLoadedFrom] = useState(profile);
    const [tab, setTab] = useState<Tab>('theme');
    const [open, setOpen] = useState<'nav' | SectionId | null>('nav');
    const [device, setDevice] = useState<'desktop' | 'phone'>('desktop');
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const [uploading, setUploading] = useState(false);
    const [hexText, setHexText] = useState<string | null>(null);
    const [drag, setDrag] = useState<{ from: SectionId; over: SectionId } | null>(null);
    const [stage, setStage] = useState({ w: 0, h: 0 });
    const frame = useRef<HTMLIFrameElement>(null);
    const focus = useRef<string | null>(null);
    const observer = useRef<ResizeObserver | null>(null);

    // Start again from the saved page whenever the profile is reloaded
    if (profile !== loadedFrom) {
        setLoadedFrom(profile);
        if (profile) setDraft(fromProfile(profile));
    }

    // A narrow editor previews the phone version first: that's how most clients will see the page
    const rootRef = useCallback((el: HTMLDivElement | null) => {
        if (el && el.clientWidth <= 860) setDevice('phone');
    }, []);

    const holder = useCallback((el: HTMLDivElement | null) => {
        observer.current?.disconnect();
        if (!el) return;
        observer.current = new ResizeObserver(([entry]) => setStage({ w: entry.contentRect.width, h: entry.contentRect.height }));
        observer.current.observe(el);
    }, []);

    const send = useCallback(() => {
        if (!draft) return;
        frame.current?.contentWindow?.postMessage({
            type: 'SNAPWRAP_PREVIEW',
            appearance: appearanceToProfile(draft),
            logo_url: draft.logoUrl,
            customLinks: draft.links,
            focus: focus.current ?? undefined,
        }, window.location.origin);
        focus.current = null;
    }, [draft]);

    useEffect(() => { const t = setTimeout(send, 60); return () => clearTimeout(t); }, [send]);

    // The preview says when it is ready to receive
    useEffect(() => {
        const onMessage = (e: MessageEvent) => {
            if (e.origin === window.location.origin && e.data?.type === 'SNAPWRAP_PREVIEW_READY') send();
        };
        window.addEventListener('message', onMessage);
        return () => window.removeEventListener('message', onMessage);
    }, [send]);

    const dirty = !!draft && !!profile && fingerprint(draft) !== fingerprint(fromProfile(profile));

    useEffect(() => {
        if (!dirty) return;
        const warn = (e: BeforeUnloadEvent) => e.preventDefault();
        window.addEventListener('beforeunload', warn);
        return () => window.removeEventListener('beforeunload', warn);
    }, [dirty]);

    if (!profile || !draft) {
        return <div className="flex h-[60vh] items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-[var(--sw-muted)]" /></div>;
    }

    const update = (patch: Partial<Draft>) => { setError(''); setDraft((d) => (d ? { ...d, ...patch } : d)); };
    const look = resolveAppearance(appearanceToProfile(draft));

    // A new theme brings its own colors and layouts; what is shown and in what order stays
    const pickTheme = (theme: Theme) => { setHexText(null); update({ theme, ownAccent: null, overrides: {}, layouts: { ...theme.layouts } }); };

    const show = (id: 'nav' | SectionId, value: boolean) => {
        const hidden = new Set(draft.hidden);
        if (value) hidden.delete(id); else hidden.add(id);
        focus.current = id;
        update({ hidden });
    };

    const move = (from: SectionId, to: number) => {
        const order = draft.order.filter((id) => id !== from);
        order.splice(Math.max(0, Math.min(order.length, to)), 0, from);
        focus.current = from;
        update({ order });
    };

    const expand = (id: 'nav' | SectionId) => {
        setOpen((o) => (o === id ? null : id));
        focus.current = id;
        send();
    };

    const setLink = (i: number, patch: Partial<CustomLink>) => update({ links: draft.links.map((l, j) => (j === i ? { ...l, ...patch } : l)) });

    const uploadLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        if (file.size > 5 * 1024 * 1024) { setError('Logo must be under 5 MB.'); return; }
        setUploading(true);
        const ext = file.name.split('.').pop() ?? 'jpg';
        const path = `logos/${profile.id}.${ext}`;
        const { error: err } = await supabase.storage.from('booth-photos').upload(path, file, { upsert: true, contentType: file.type });
        setUploading(false);
        if (err) { setError('Your logo could not be uploaded. Please try again.'); return; }
        const { data } = supabase.storage.from('booth-photos').getPublicUrl(path);
        update({ logoUrl: `${data.publicUrl}?t=${Date.now()}` });
    };

    const publish = async () => {
        setSaving(true);
        setError('');
        const { error: err } = await supabase.from('profiles')
            .update({ ...appearanceToProfile(draft), logo_url: draft.logoUrl, custom_links: draft.links, social_links: {} })
            .eq('id', profile.id);
        if (err) setError('Could not publish. Check your connection and try again.');
        else await refreshProfile();
        setSaving(false);
    };

    const layoutOptions = (layoutKey: LayoutKey) => {
        const options = LAYOUTS[layoutKey];
        return (
            <div className={s.layouts} data-cols={options.length % 2 === 0 ? 2 : 3}>
                {options.map((option) => {
                    const mini = MINI[option.id];
                    return (
                        <button key={option.id} type="button" aria-pressed={draft.layouts[layoutKey] === option.id}
                            onClick={() => { focus.current = layoutKey; update({ layouts: { ...draft.layouts, [layoutKey]: option.id } }); }}>
                            {layoutKey === 'nav' ? (
                                <span className={`${s.mini} ${s.miniNav}`} data-kind={option.id}>
                                    <span className={s.miniNavBar}><i /><b /></span>
                                </span>
                            ) : (
                                <span className={s.mini} style={mini.style}>
                                    {Array.from({ length: mini.blocks }, (_, b) => <u key={b} style={b === 0 ? mini.first : undefined} />)}
                                </span>
                            )}
                            {option.label}
                        </button>
                    );
                })}
            </div>
        );
    };

    const phone = device === 'phone';
    const width = phone ? 390 : 1200;
    const border = phone ? 16 : 0;
    const scale = stage.w ? Math.max(0.1, Math.min(1, (stage.w - border) / width)) : 1;
    const height = stage.h ? Math.max(120, (stage.h - border) / scale) : 700;

    return (
        <div className={s.root} ref={rootRef}>
            <div className={s.app}>
                <div className={s.top}>
                    <Link href="/admin/profile" className={s.back} aria-label="Back to profile"
                        onClick={(e) => { if (dirty && !confirm('Leave without publishing your changes?')) e.preventDefault(); }}>
                        <ArrowLeft size={16} />
                    </Link>
                    <h1>Appearance</h1>
                    <span className={s.status} role="status">{error || (dirty ? 'Unpublished changes' : 'Your page is up to date')}</span>
                    <div className={s.seg} role="group" aria-label="Preview size">
                        <button type="button" aria-pressed={!phone} onClick={() => setDevice('desktop')}><Monitor size={14} /><span>Desktop</span></button>
                        <button type="button" aria-pressed={phone} onClick={() => setDevice('phone')}><Smartphone size={14} /><span>Phone</span></button>
                    </div>
                    {dirty && <button type="button" className={s.discard} onClick={() => { setHexText(null); setError(''); setDraft(fromProfile(profile)); }}>Undo all</button>}
                    <button type="button" className={s.publish} onClick={publish} disabled={!dirty || saving}>
                        {saving ? <Loader2 size={13} className="animate-spin" /> : !dirty ? <Check size={13} /> : null}
                        {saving ? 'Publishing' : dirty ? 'Publish' : 'Published'}
                    </button>
                </div>

                <div className={s.rail} role="tablist" aria-label="Appearance steps">
                    {TABS.map(({ id, label, Icon }) => (
                        <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}><Icon size={18} />{label}</button>
                    ))}
                </div>

                <div className={s.panel} role="tabpanel">
                    {error && <p className={s.err} role="alert">{error}</p>}
                    {tab === 'theme' && (
                        <>
                            <h2>Pick a theme</h2>
                            <p className={s.hint}>One tap sets fonts, colors and layouts. Fine-tune after.</p>
                            <div className={s.themes}>
                                {THEMES.map((t) => (
                                    <button key={t.id} type="button" className={s.theme} aria-pressed={draft.theme.id === t.id} onClick={() => pickTheme(t)}>
                                        <span className={s.swatch} style={{ background: t.colors.bg, color: t.colors.text, fontFamily: DISPLAY_FONTS[t.font], fontWeight: t.weight }}>
                                            <em>Aa <i style={{ background: t.accent }} /></em>
                                            <span>{[t.art[0], t.art[1], t.accent].map((c, i) => <u key={i} style={{ background: c, borderRadius: t.radius.frame }} />)}</span>
                                        </span>
                                        <span className={s.themeName}>{t.name}<small>{t.blurb}</small></span>
                                    </button>
                                ))}
                            </div>
                        </>
                    )}

                    {tab === 'colors' && (
                        <>
                            <h2>Colors</h2>
                            <p className={s.hint}>The accent colors your buttons and highlights.</p>
                            <span className={s.label}>Accent</span>
                            <div className={s.colors}>
                                <button type="button" aria-label="Theme color" title="Theme color" aria-pressed={!draft.ownAccent}
                                    style={{ background: draft.theme.accent }} onClick={() => { setHexText(null); update({ ownAccent: null }); }} />
                                {ACCENT_CHOICES.filter((c) => c !== draft.theme.accent).map((c) => (
                                    <button key={c} type="button" aria-label={`Accent ${c}`} aria-pressed={draft.ownAccent === c}
                                        style={{ background: c }} onClick={() => { setHexText(null); update({ ownAccent: c }); }} />
                                ))}
                            </div>
                            <div className={s.hexRow}>
                                <Picker value={look.accent} label="Choose any accent color" onChange={(v) => { setHexText(null); update({ ownAccent: v.toLowerCase() }); }} />
                                <input className={s.input} value={hexText ?? look.accent} aria-label="Accent hex code" spellCheck={false} maxLength={7}
                                    onChange={(e) => {
                                        setHexText(e.target.value);
                                        if (/^#[0-9a-f]{6}$/i.test(e.target.value)) update({ ownAccent: e.target.value.toLowerCase() });
                                    }}
                                    onBlur={() => setHexText(null)} />
                            </div>
                            {look.accentText !== look.accent && (
                                <p className={s.note}>This accent is hard to read on this background, so highlighted words use the text color. Buttons still use it.</p>
                            )}

                            <details className={s.advanced}>
                                <summary>Advanced colors</summary>
                                {COLOR_FIELDS.map(({ key, label }) => (
                                    <div key={key} className={s.colorRow}>
                                        <span>{label}</span>
                                        {draft.overrides[key] && (
                                            <button type="button" className={s.text} onClick={() => {
                                                const overrides = { ...draft.overrides };
                                                delete overrides[key];
                                                update({ overrides });
                                            }}>Reset</button>
                                        )}
                                        <Picker value={look.colors[key]} label={label} onChange={(v) => update({ overrides: { ...draft.overrides, [key]: v.toLowerCase() } })} />
                                    </div>
                                ))}
                            </details>
                        </>
                    )}

                    {tab === 'sections' && (
                        <>
                            <h2>Sections</h2>
                            <p className={s.hint}>Same order as your page. Drag or use the arrows. Tap a name to jump there and pick a layout.</p>
                            <div className={s.rows}>
                                <div className={s.row} data-hidden={draft.hidden.has('nav')}>
                                    <div className={s.rowHead}>
                                        <button type="button" className={s.name} style={{ paddingLeft: 24 }} aria-expanded={open === 'nav'} onClick={() => expand('nav')}>Top bar</button>
                                        <button type="button" role="switch" className={s.switch} aria-label="Show top bar" aria-checked={!draft.hidden.has('nav')}
                                            onClick={() => show('nav', draft.hidden.has('nav'))} />
                                    </div>
                                    {open === 'nav' && <div className={s.rowBody}>{layoutOptions('nav')}</div>}
                                </div>
                                {draft.order.map((id, i) => {
                                    const section = SECTIONS.find((x) => x.id === id)!;
                                    const visible = !draft.hidden.has(id);
                                    const layoutKey = id in LAYOUTS ? (id as LayoutKey) : null;
                                    return (
                                        <div key={id} className={s.row} data-hidden={!visible} data-drop={drag?.over === id && drag.from !== id}
                                            onDragOver={(e) => { if (drag) { e.preventDefault(); if (drag.over !== id) setDrag({ ...drag, over: id }); } }}
                                            onDrop={(e) => { e.preventDefault(); if (drag) move(drag.from, i); setDrag(null); }}>
                                            <div className={s.rowHead}>
                                                <span className={s.grip} draggable aria-hidden="true"
                                                    onDragStart={(e) => { e.dataTransfer.setData('text/plain', id); setDrag({ from: id, over: id }); }}
                                                    onDragEnd={() => setDrag(null)}><GripVertical size={16} /></span>
                                                <button type="button" className={s.name} aria-expanded={open === id} onClick={() => expand(id)}>{section.label}</button>
                                                <button type="button" className={s.move} aria-label={`Move ${section.label} up`} disabled={i === 0} onClick={() => move(id, i - 1)}><ArrowUp size={15} /></button>
                                                <button type="button" className={s.move} aria-label={`Move ${section.label} down`} disabled={i === draft.order.length - 1} onClick={() => move(id, i + 1)}><ArrowDown size={15} /></button>
                                                <button type="button" role="switch" className={s.switch} aria-label={`Show ${section.label}`} aria-checked={visible} onClick={() => show(id, !visible)} />
                                            </div>
                                            {open === id && (
                                                <div className={s.rowBody}>
                                                    {layoutKey && layoutOptions(layoutKey)}
                                                    {id === 'gallery' && <p className={s.note}>Shows photos from your public events. It stays hidden until you have some.</p>}
                                                    {id === 'packages' && <p className={s.note}>Edit packages and prices in <Link href="/admin/profile">Profile</Link>.</p>}
                                                    {id === 'reviews' && <p className={s.note}>Manage reviews in <Link href="/admin/profile">Profile</Link>.</p>}
                                                    {id === 'how' && <p className={s.note}>Four short steps from booking to gallery.</p>}
                                                    {id === 'contact' && <p className={s.note}>Buttons come from your links in the Brand tab.</p>}
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </>
                    )}

                    {tab === 'brand' && (
                        <>
                            <h2>Brand</h2>
                            <p className={s.hint}>Your logo and the ways clients reach you.</p>
                            <div className={s.logoRow}>
                                <span className={s.logoBox}>
                                    {uploading ? <Loader2 size={18} className="animate-spin" />
                                        // eslint-disable-next-line @next/next/no-img-element
                                        : draft.logoUrl ? <img src={draft.logoUrl} alt="Your logo" /> : <Camera size={22} />}
                                </span>
                                <div>
                                    <label className={s.text} style={{ cursor: 'pointer' }}>
                                        {draft.logoUrl ? 'Change logo' : 'Upload logo'}
                                        <input type="file" accept="image/*" className="sr-only" onChange={uploadLogo} />
                                    </label>
                                    {draft.logoUrl && <button type="button" className={s.text} onClick={() => update({ logoUrl: null })}>Remove</button>}
                                    <p className={s.note}>Square image, under 5 MB.</p>
                                </div>
                            </div>

                            <span className={s.label}>Links</span>
                            {draft.links.map((link, i) => {
                                const type = LINK_TYPES.find((t) => t.id === link.icon) ?? LINK_TYPES[LINK_TYPES.length - 1];
                                const chat = messageLinks([link]);
                                return (
                                    <div key={link.id} className={s.link}>
                                        <div className={s.linkTop}>
                                            <Select className={s.input} value={type.id} aria-label="Link type"
                                                onChange={(e) => {
                                                    const next = LINK_TYPES.find((t) => t.id === e.target.value)!;
                                                    setLink(i, { icon: next.id, label: !link.label || link.label === type.label ? next.label : link.label });
                                                }}>
                                                {LINK_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                                            </Select>
                                            <button type="button" className={s.move} aria-label={`Remove ${link.label || type.label}`}
                                                onClick={() => update({ links: draft.links.filter((_, j) => j !== i) })}><Trash2 size={15} /></button>
                                        </div>
                                        <input className={s.input} value={link.url} placeholder={type.placeholder} aria-label={`${type.label} address`}
                                            inputMode={link.icon === 'phone' ? 'tel' : link.icon === 'email' ? 'email' : 'url'} autoCapitalize="none"
                                            onChange={(e) => setLink(i, { url: e.target.value })} />
                                        <input className={s.input} value={link.label} placeholder="Button text" aria-label="Button text"
                                            onChange={(e) => setLink(i, { label: e.target.value })} />
                                        {(chat.messenger || chat.instagram) && <span className={s.ok}>✓ Also adds a “Message us” button</span>}
                                    </div>
                                );
                            })}
                            <button type="button" className={s.add}
                                onClick={() => update({ links: [...draft.links, { id: Date.now().toString(), label: 'Facebook', url: '', icon: 'facebook' }] })}>
                                + Add link
                            </button>
                        </>
                    )}
                </div>

                <div className={s.stage}>
                    <div className={s.holder} ref={holder}>
                        <div className={s.screen} data-phone={phone}
                            style={{ width: width * scale + border, height: stage.h || '100%', transform: 'translateX(-50%)' }}>
                            <iframe ref={frame} src={`/u/${profile.username}`} title="Preview of your page" onLoad={send}
                                style={{ width, height, transform: `scale(${scale})` }} />
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
