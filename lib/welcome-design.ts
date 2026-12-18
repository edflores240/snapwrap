// The welcome screen as a poster: a template-shaped design with no photo slots, saved at boothSettings.welcomeDesign.
import type { TemplateConfig } from '@/components/templates/TemplateDesigner';
import type { ColorScheme } from './event-theme';

// Black or white, whichever reads better on a #rrggbb colour. (Kept here because tests load this file without a bundler,
// so it cannot import its neighbours at run time.)
const inkOn = (hex: string) => {
    const lin = (i: number) => { const c = (parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) || 0) / 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
    return 0.2126 * lin(0) + 0.7152 * lin(1) + 0.0722 * lin(2) > 0.179 ? '#000000' : '#ffffff';
};

export const WELCOME_CANVAS = { width: 1280, height: 800 } as const;

/** Where the booth draws the real Start button, as percent of the screen. Designs keep their words out of it. */
export const START_ZONE = { x: 30, y: 78, width: 40, height: 16 } as const;

type Text = TemplateConfig['textElements'][number];
type Shape = NonNullable<TemplateConfig['shapes']>[number];

/** A saved welcome design, or null when there is none or it is not usable */
export function readWelcomeDesign(raw: unknown): TemplateConfig | null {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const r = raw as Record<string, unknown>;
    if (typeof r.id !== 'string' || typeof r.width !== 'number' || typeof r.height !== 'number' || !(r.width > 0) || !(r.height > 0)) return null;
    if (Array.isArray(r.slots) && r.slots.length) return null;
    const list = (v: unknown) => (Array.isArray(v) ? v : []);
    return { ...(r as unknown as TemplateConfig), slots: [], textElements: list(r.textElements), stickers: list(r.stickers), shapes: list(r.shapes) } as TemplateConfig;
}

const serif = "'Cormorant Garamond', serif";
const sans = "'Inter', sans-serif";

const text = (key: string, i: number, value: string, y: number, fontSize: number, fontFamily: string, color: string, extra: Partial<Text> = {}): Text => ({
    id: `txt_${key}_${i}`, text: value, x: 50, y, fontSize, fontFamily, color, fontWeight: '400', fontStyle: 'normal', textAlign: 'center',
    letterSpacing: 0, textShadow: 'none', opacity: 1, rotation: 0, zIndex: 40 + i, ...extra,
});
const shape = (key: string, i: number, shapeType: Shape['shapeType'], x: number, y: number, width: number, height: number, fillColor: string, extra: Partial<Shape> = {}): Shape => ({
    id: `shp_${key}_${i}`, shapeType, x, y, width, height, fillColor, strokeColor: fillColor, strokeWidth: 0, borderRadius: 0, rotation: 0, opacity: 1, zIndex: 1 + i, ...extra,
});

const base = (id: string, name: string, background: string, textElements: Text[], shapes: Shape[]): TemplateConfig => ({
    id: `welcome_${id}`, name, ...WELCOME_CANVAS, layout: { rows: 0, cols: 0 }, slots: [], background, borderColor: '#ffffff', borderWidth: 0, borderRadius: 0, gap: 0, padding: 0,
    textElements, stickers: [], shapes, watermarkText: '',
});

export interface WelcomeDesignPreset { id: string; name: string; make: (scheme: ColorScheme) => TemplateConfig }

export const WELCOME_DESIGN_PRESETS: WelcomeDesignPreset[] = [
    { id: 'blank', name: 'Blank', make: (s) => base('blank', 'Blank', s.secondary, [], []) },
    {
        id: 'clean', name: 'Clean',
        make: (s) => {
            const ink = inkOn(s.secondary);
            return base('clean', 'Clean', s.secondary, [
                text('clean', 0, 'WELCOME', 30, 26, sans, ink, { fontWeight: '700', letterSpacing: 8, opacity: 0.6 }),
                text('clean', 1, 'Say cheese!', 46, 120, sans, ink, { fontWeight: '800' }),
                text('clean', 2, 'Step up and strike a pose', 62, 34, sans, ink, { opacity: 0.7 }),
            ], [shape('clean', 0, 'rect', 44, 36, 12, 0.6, s.primary)]);
        },
    },
    {
        id: 'wedding', name: 'Wedding',
        make: (s) => {
            const ink = inkOn(s.secondary);
            return base('wedding', 'Wedding', s.secondary, [
                text('wedding', 0, 'join us for', 22, 36, serif, ink, { fontStyle: 'italic', opacity: 0.7 }),
                text('wedding', 1, 'Maria & Leo', 40, 130, serif, ink, { fontStyle: 'italic', fontWeight: '500' }),
                text('wedding', 2, 'Take a photo with us', 62, 36, serif, ink, { letterSpacing: 2, opacity: 0.8 }),
            ], [shape('wedding', 0, 'rect', 40, 54, 20, 0.4, s.primary), shape('wedding', 1, 'rect', 2, 3, 96, 94, 'transparent', { strokeColor: s.primary, strokeWidth: 2, opacity: 0.5 })]);
        },
    },
    {
        id: 'party', name: 'Party',
        make: (s) => base('party', 'Party', `linear-gradient(135deg, ${s.primary}, ${s.secondary})`, [
            text('party', 0, "LET'S PARTY", 34, 120, sans, '#ffffff', { fontWeight: '900', letterSpacing: 3, textShadow: '0 6px 30px rgba(0,0,0,0.35)' }),
            text('party', 1, 'Photos start here', 56, 44, sans, '#ffffff', { fontWeight: '600', opacity: 0.9 }),
        ], [shape('party', 0, 'circle', 4, 8, 14, 22, '#ffffff', { opacity: 0.15 }), shape('party', 1, 'circle', 82, 40, 18, 30, '#ffffff', { opacity: 0.12 }), shape('party', 2, 'star', 76, 8, 8, 12, '#ffffff', { opacity: 0.4 })]),
    },
    {
        id: 'night', name: 'Neon night',
        make: (s) => base('night', 'Neon night', '#08080f', [
            text('night', 0, 'STEP IN', 32, 170, sans, '#ffffff', { fontWeight: '900', letterSpacing: 6, textShadow: `0 0 12px ${s.primary}, 0 0 40px ${s.primary}` }),
            text('night', 1, 'Your photo is waiting', 56, 40, sans, '#ffffff', { opacity: 0.8 }),
        ], [shape('night', 0, 'rect', 10, 70, 80, 0.5, s.primary, { opacity: 0.8 })]),
    },
];
