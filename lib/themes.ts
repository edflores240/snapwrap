// The public page's look: ten complete themes, plus the few things an owner can change on top.
// Everything saved in the profile goes through resolveAppearance(), so old or odd values can't break a page.

export type FontKey = 'bricolage' | 'instrument' | 'fraunces' | 'mono' | 'cormorant' | 'sora' | 'grotesk' | 'syne' | 'inter';

export const LAYOUTS = {
    nav: [{ id: 'clean', label: 'Clean' }, { id: 'bar', label: 'Frosted' }, { id: 'pill', label: 'Floating' }, { id: 'accent', label: 'Accent' }],
    hero: [{ id: 'split', label: 'Side by side' }, { id: 'center', label: 'Centered' }, { id: 'full', label: 'Full photo' }],
    gallery: [{ id: 'mosaic', label: 'Mosaic' }, { id: 'grid', label: 'Grid' }, { id: 'reel', label: 'Reel' }],
    packages: [{ id: 'cards', label: 'Cards' }, { id: 'list', label: 'List' }],
    reviews: [{ id: 'quote', label: 'Big quote' }, { id: 'cards', label: 'Cards' }],
} as const;
export type LayoutKey = keyof typeof LAYOUTS;
export type Layouts = Record<LayoutKey, string>;

export const SECTIONS = [
    { id: 'hero', label: 'Header' },
    { id: 'gallery', label: 'Gallery' },
    { id: 'packages', label: 'Packages' },
    { id: 'reviews', label: 'Reviews' },
    { id: 'how', label: 'How it works' },
    { id: 'contact', label: 'Contact' },
] as const;
export type SectionId = (typeof SECTIONS)[number]['id'];

export interface Palette { bg: string; surface: string; card: string; text: string; muted: string; border: string }

export interface Theme {
    id: string;
    name: string;
    blurb: string;
    dark: boolean;
    accent: string;
    colors: Palette;
    font: FontKey;
    weight: number;
    tracking: string;
    italic: boolean;
    /** corner radius of cards, buttons and photo frames */
    radius: { card: string; button: string; frame: string };
    texture: 'none' | 'grain' | 'glow' | 'dots' | 'grid';
    /** two colors for the stand-in art shown until the business has event photos */
    art: [string, string];
    layouts: Layouts;
}

const P = (bg: string, surface: string, card: string, text: string, muted: string, border: string): Palette => ({ bg, surface, card, text, muted, border });
const L = (nav: string, hero: string, gallery: string, packages: string, reviews: string): Layouts => ({ nav, hero, gallery, packages, reviews });
const R = (card: string, button: string, frame: string) => ({ card, button, frame });

export const THEMES: Theme[] = [
    { id: 'flash', name: 'Flash', blurb: 'Bold night-party energy', dark: true, accent: '#d4ff3a', colors: P('#0c0c0d', '#121214', '#17171a', '#f6f6f2', '#a3a39d', '#27272b'), font: 'bricolage', weight: 800, tracking: '-0.035em', italic: false, radius: R('20px', '999px', '6px'), texture: 'none', art: ['#6d5cff', '#ff6a88'], layouts: L('pill', 'split', 'mosaic', 'cards', 'quote') },
    { id: 'gallery', name: 'Gallery', blurb: 'Clean editorial, photos first', dark: false, accent: '#141414', colors: P('#fbfbf9', '#f4f4f0', '#ffffff', '#141414', '#62625c', '#e6e6e1'), font: 'instrument', weight: 400, tracking: '-0.02em', italic: true, radius: R('4px', '4px', '2px'), texture: 'none', art: ['#cfcabd', '#6e6a62'], layouts: L('clean', 'center', 'grid', 'list', 'quote') },
    { id: 'pop', name: 'Pop', blurb: 'Bright and playful', dark: false, accent: '#cf3413', colors: P('#fff3e6', '#ffe9d3', '#ffffff', '#23140f', '#6e5344', '#f0dccb'), font: 'bricolage', weight: 800, tracking: '-0.03em', italic: false, radius: R('28px', '14px', '10px'), texture: 'none', art: ['#ffb703', '#ff4f8b'], layouts: L('accent', 'split', 'reel', 'cards', 'cards') },
    { id: 'soiree', name: 'Soirée', blurb: 'Warm and elegant, for weddings', dark: true, accent: '#d9b78a', colors: P('#161210', '#1b1613', '#201a16', '#f3e9dc', '#b3a393', '#342a23'), font: 'fraunces', weight: 300, tracking: '-0.025em', italic: true, radius: R('14px', '999px', '3px'), texture: 'none', art: ['#8a6a52', '#2f221c'], layouts: L('bar', 'full', 'mosaic', 'list', 'quote') },
    { id: 'film', name: 'Film', blurb: 'Analog prints and grain', dark: false, accent: '#a8341a', colors: P('#f1e9d8', '#eadfc8', '#faf5e9', '#2b241b', '#5f5241', '#d9caab'), font: 'mono', weight: 700, tracking: '-0.04em', italic: false, radius: R('6px', '6px', '3px'), texture: 'grain', art: ['#d9a25f', '#5a6b5d'], layouts: L('bar', 'split', 'reel', 'list', 'cards') },
    { id: 'blush', name: 'Blush', blurb: 'Soft and romantic', dark: false, accent: '#a82f58', colors: P('#fdf1f2', '#fbe6e9', '#ffffff', '#3a1e27', '#73505c', '#f1d2d9'), font: 'cormorant', weight: 500, tracking: '-0.015em', italic: true, radius: R('24px', '999px', '8px'), texture: 'none', art: ['#f7b7c4', '#b86b83'], layouts: L('clean', 'center', 'mosaic', 'cards', 'quote') },
    { id: 'aurora', name: 'Aurora', blurb: 'Glowing and futuristic', dark: true, accent: '#7cf5d4', colors: P('#070b1d', '#0c1230', '#111a3c', '#eef1ff', '#a5aed3', '#232e5c'), font: 'sora', weight: 700, tracking: '-0.03em', italic: false, radius: R('22px', '999px', '10px'), texture: 'glow', art: ['#4f46e5', '#22d3ee'], layouts: L('pill', 'center', 'mosaic', 'cards', 'cards') },
    { id: 'garden', name: 'Garden', blurb: 'Calm greens, outdoor events', dark: false, accent: '#38602f', colors: P('#eef1e8', '#e4e9db', '#fbfcf8', '#1f2a1c', '#4e5b48', '#d3dbc6'), font: 'fraunces', weight: 500, tracking: '-0.02em', italic: true, radius: R('18px', '999px', '6px'), texture: 'dots', art: ['#a9bf8f', '#4f6b4a'], layouts: L('pill', 'full', 'grid', 'cards', 'quote') },
    { id: 'mono', name: 'Mono', blurb: 'Sharp black and white', dark: false, accent: '#000000', colors: P('#ffffff', '#f2f2f2', '#ffffff', '#000000', '#525252', '#111111'), font: 'grotesk', weight: 700, tracking: '-0.045em', italic: false, radius: R('0px', '0px', '0px'), texture: 'grid', art: ['#bdbdbd', '#262626'], layouts: L('accent', 'split', 'grid', 'list', 'cards') },
    { id: 'sunset', name: 'Sunset', blurb: 'Dusk colors for after-parties', dark: true, accent: '#ff9a62', colors: P('#1f0f24', '#29142f', '#33193a', '#fff1e8', '#c9abc2', '#4b2b54'), font: 'syne', weight: 700, tracking: '-0.025em', italic: false, radius: R('16px', '999px', '8px'), texture: 'glow', art: ['#ff9a62', '#a63d8f'], layouts: L('bar', 'full', 'reel', 'cards', 'quote') },
];

export const ACCENT_CHOICES = ['#d4ff3a', '#6d5cff', '#cf3413', '#a82f58', '#0f8a5f', '#1d63d8', '#d9b78a', '#ff9a62'];

const HEX = /^#[0-9a-f]{6}$/i;
const hex = (v: unknown): string | null => (typeof v === 'string' && HEX.test(v) ? v.toLowerCase() : null);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

function luminance(color: string): number {
    const [r, g, b] = [1, 3, 5].map((i) => {
        const c = parseInt(color.slice(i, i + 2), 16) / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
}

export interface AppearanceInput {
    section_styles?: unknown;
    accent_color?: unknown;
    dark_mode?: unknown;
    custom_colors?: unknown;
}

export interface Appearance {
    theme: Theme;
    /** accent the owner chose, or null to follow the theme */
    ownAccent: string | null;
    accent: string;
    /** text color to put on top of the accent */
    accentInk: string;
    /** accent when used as text on the page background (falls back to the text color if unreadable) */
    accentText: string;
    colors: Palette;
    overrides: Partial<Palette>;
    order: SectionId[];
    hidden: Set<string>;
    layouts: Layouts;
}

/** Old pages used other section names; hiding them still counts. */
const HIDE_KEYS: Record<string, string[]> = {
    nav: ['hide_nav', 'hide_navbar'],
    hero: ['hide_hero'],
    gallery: ['hide_gallery', 'hide_portfolio'],
    packages: ['hide_packages', 'hide_services'],
    reviews: ['hide_reviews', 'hide_testimonials'],
    how: ['hide_how', 'hide_how_it_works'],
    contact: ['hide_contact'],
};

export function resolveAppearance(input: AppearanceInput): Appearance {
    const saved = obj(input.section_styles);
    const themed = THEMES.find((t) => t.id === saved.theme);
    const theme = themed ?? THEMES.find((t) => t.id === (input.dark_mode === true ? 'flash' : 'gallery'))!;

    // Before themes, the accent lived in accent_color ('#171717' was the untouched default)
    const legacyAccent = hex(input.accent_color) === '#171717' ? null : hex(input.accent_color);
    const ownAccent = themed ? hex(saved.accent) : legacyAccent;
    const accent = ownAccent ?? theme.accent;

    const overrides: Partial<Palette> = {};
    const custom = obj(input.custom_colors);
    for (const key of Object.keys(theme.colors) as (keyof Palette)[]) {
        const v = hex(custom[key]);
        if (v) overrides[key] = v;
    }
    const colors = { ...theme.colors, ...overrides };

    const all = SECTIONS.map((s) => s.id);
    const wanted = typeof saved.order === 'string' ? saved.order.split(',') : [];
    const order = [...new Set(wanted.filter((id): id is SectionId => (all as string[]).includes(id)))];
    for (const id of all) if (!order.includes(id)) order.push(id);

    const layouts = { ...theme.layouts };
    for (const key of Object.keys(LAYOUTS) as LayoutKey[]) {
        const v = saved[key];
        if (LAYOUTS[key].some((o) => o.id === v)) layouts[key] = v as string;
    }

    return {
        theme,
        ownAccent,
        accent,
        accentInk: contrast(accent, '#ffffff') >= contrast(accent, '#000000') ? '#ffffff' : '#000000',
        accentText: contrast(accent, colors.bg) >= 3 ? accent : colors.text,
        colors,
        overrides,
        order,
        hidden: new Set(Object.entries(HIDE_KEYS).filter(([, keys]) => keys.some((k) => saved[k] === 'true')).map(([id]) => id)),
        layouts,
    };
}

/** What gets written back to profiles. No new columns: the choices live in section_styles. */
export function appearanceToProfile(a: { theme: Theme; ownAccent: string | null; order: SectionId[]; hidden: Set<string>; layouts: Layouts; overrides: Partial<Palette> }) {
    const section_styles: Record<string, string> = { theme: a.theme.id, order: a.order.join(','), ...a.layouts };
    if (a.ownAccent) section_styles.accent = a.ownAccent;
    for (const id of a.hidden) section_styles[`hide_${id}`] = 'true';
    return {
        section_styles,
        accent_color: a.ownAccent ?? a.theme.accent,
        dark_mode: a.theme.dark,
        custom_colors: Object.keys(a.overrides).length ? a.overrides : null,
    };
}
