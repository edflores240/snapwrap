// The starting designs offered in the template editor, and the booth's fallback when an event has none.
// Positions are percent of the canvas; text sizes are pixels on a canvas 420 wide (210 for strips).
import type { ShapeElement, TemplateConfig } from '@/components/templates/TemplateDesigner';

type Text = TemplateConfig['textElements'][number];
type Slot = TemplateConfig['slots'][number];

interface Design {
    name: string;
    background: string;
    strip?: boolean;
    border?: [string, number];
    radius?: number;
    slots: [x: number, y: number, width: number, height: number, extra?: Partial<Slot>][];
    text: [text: string, y: number, size: number, font: string, color: string, extra?: Partial<Text>][];
    shapes?: [type: ShapeElement['shapeType'], x: number, y: number, width: number, height: number, fill: string, extra?: Partial<ShapeElement>][];
}

const outline = (strokeColor: string, strokeWidth = 1.5): Partial<ShapeElement> => ({ strokeColor, strokeWidth });

function build(d: Design): Omit<TemplateConfig, 'id'> {
    const key = d.name.toLowerCase().replace(/[^a-z0-9]+/g, '');
    const slots: Slot[] = d.slots.map(([x, y, width, height, extra], i) => ({
        id: `s${i + 1}`, x, y, width, height, rotation: 0, zIndex: 10 + i, borderRadius: d.radius ?? 0, ...extra,
    }));
    return {
        name: d.name,
        width: d.strip ? 210 : 420,
        height: 630,
        layout: { rows: d.slots.length, cols: 1 },
        slots,
        background: d.background,
        borderColor: d.border?.[0] ?? '#ffffff',
        borderWidth: d.border?.[1] ?? 0,
        borderRadius: 0,
        gap: 0,
        padding: 0,
        textElements: d.text.map(([text, y, fontSize, fontFamily, color, extra], i) => ({
            id: `txt_${key}_${i}`, text, x: 50, y, fontSize, fontFamily, color, fontWeight: '400', fontStyle: 'normal',
            textAlign: 'center', letterSpacing: 0, textShadow: 'none', opacity: 1, rotation: 0, zIndex: 40 + i, ...extra,
        })),
        stickers: [],
        shapes: (d.shapes ?? []).map(([shapeType, x, y, width, height, fillColor, extra], i) => ({
            id: `shp_${key}_${i}`, shapeType, x, y, width, height, fillColor, strokeColor: fillColor, strokeWidth: 0,
            borderRadius: 0, rotation: 0, opacity: 1, zIndex: 1 + i, ...extra,
        })),
        watermarkText: '',
    };
}

const serif = "'Cormorant Garamond', serif";
const sans = "'Inter', sans-serif";
const caps = (letterSpacing: number, fontWeight = '700'): Partial<Text> => ({ letterSpacing, fontWeight });

const DESIGNS: Design[] = [
    {
        name: 'Linen', background: '#f4efe6', radius: 4,
        slots: [[7, 5, 86, 72]],
        text: [
            ['Maria & James', 84, 40, serif, '#3b332a', { fontStyle: 'italic' }],
            ['12 . 06 . 2027', 92, 11, sans, '#8a7d6b', caps(5, '400')],
        ],
    },
    {
        name: 'Editorial', background: '#ffffff',
        slots: [[6, 17, 88, 71]],
        text: [
            ['THE PARTY', 8.5, 50, "'Bodoni Moda', serif", '#111111', { fontWeight: '700', letterSpacing: 2 }],
            ['ISSUE NO. 01  —  ONE NIGHT ONLY', 93.5, 10, sans, '#111111', caps(3)],
        ],
        shapes: [['rect', 6, 14.4, 88, 0.35, '#111111'], ['rect', 6, 90.4, 88, 0.2, '#111111']],
    },
    {
        name: 'Soft Circle', background: '#fbe9ea',
        slots: [[9, 7, 82, 54.7, { clipShape: 'circle' }], [9, 64, 39, 21, { borderRadius: 14 }], [52, 64, 39, 21, { borderRadius: 14 }]],
        text: [
            ['Sweet Eighteen', 90, 38, "'Great Vibes', cursive", '#8e2f4c'],
            ['A NIGHT TO REMEMBER', 96, 9, sans, '#8e2f4c', caps(4)],
        ],
    },
    {
        name: 'Midnight Gold', background: '#12121a',
        slots: [[10, 12, 80, 36], [10, 51, 80, 36]],
        text: [
            ['THE CELEBRATION', 7.5, 17, "'Cinzel', serif", '#dcc188', caps(3)],
            ['with love, always', 93, 24, serif, '#dcc188', { fontStyle: 'italic' }],
        ],
        shapes: [['rect', 4, 2.6, 92, 94.8, 'transparent', outline('#dcc188', 1.2)]],
    },
    {
        name: 'Confetti', background: '#fff6e8', radius: 16,
        slots: [[7, 17, 41, 33], [52, 17, 41, 33], [7, 53, 41, 33], [52, 53, 41, 33]],
        text: [
            ['let’s party!', 8.5, 44, "'Fredoka', sans-serif", '#e0553d', { fontWeight: '700' }],
            ['HAPPY BIRTHDAY, MIKA', 92.5, 12, sans, '#2b4a8b', caps(3)],
        ],
        shapes: [
            ['circle', 5, 3, 8, 5.3, '#ffc247'], ['circle', 88, 9, 6, 4, '#4bb8a9'], ['star', 84, 1.5, 9, 6, '#e0553d'],
            ['triangle', 3, 87, 8, 4.6, '#4bb8a9'], ['circle', 89, 88, 7, 4.7, '#ffc247'], ['star', 46, 95, 8, 4.5, '#e0553d'],
        ],
    },
    {
        name: 'Sage Garden', background: '#e6ebe0', radius: 10,
        slots: [[13, 14, 74, 23], [13, 39, 74, 23], [13, 64, 74, 23]],
        text: [
            ['Ana & Luis', 7.5, 34, "'DM Serif Display', serif", '#33452f'],
            ['JOINED IN THE GARDEN', 93, 10, sans, '#5d7055', caps(5)],
        ],
    },
    {
        name: 'Sunset Club', background: 'linear-gradient(160deg, #ff9a62 0%, #e2547a 55%, #5b3b8c 100%)', radius: 18,
        slots: [[7, 6, 86, 52], [7, 61, 41.5, 22], [51.5, 61, 41.5, 22]],
        text: [
            ['GOLDEN HOUR', 89, 28, "'Unbounded', sans-serif", '#ffffff', { fontWeight: '700' }],
            ['summer 2027', 95, 13, sans, '#ffffff', { opacity: 0.85, letterSpacing: 3 }],
        ],
    },
    {
        name: 'Polaroid', background: '#fbfaf7',
        slots: [[6, 4.5, 88, 74]],
        text: [
            ['best night ever ♡', 86, 40, "'Caveat', cursive", '#33302b', { rotation: -3 }],
            ['08.14.2027', 94, 12, "'Courier Prime', monospace", '#8b857a', { letterSpacing: 2 }],
        ],
    },
    {
        name: 'Retro Arcade', background: '#f3e2c1', radius: 8, border: ['#2f2a24', 6],
        slots: [[8, 19, 40, 31], [52, 19, 40, 31], [8, 53, 40, 31], [52, 53, 40, 31]],
        text: [
            ['GOOD TIMES', 9.5, 42, "'Righteous', sans-serif", '#c6482b'],
            ['★ PHOTO BOOTH ★', 93, 14, "'Righteous', sans-serif", '#2f2a24', { letterSpacing: 3 }],
        ],
        shapes: [['rect', 8, 15, 84, 0.9, '#e6a23c'], ['rect', 8, 86.3, 84, 0.9, '#c6482b'], ['rect', 8, 87.9, 84, 0.9, '#e6a23c']],
    },
    {
        name: 'Neon Night', background: '#0d0b1e', radius: 12,
        slots: [[7, 16, 86, 34], [7, 53, 86, 34]],
        text: [
            ['AFTER DARK', 8.5, 56, "'Bebas Neue', sans-serif", '#ff5fae', { letterSpacing: 4, textShadow: '0 0 12px #ff5fae' }],
            ['#WEOUTSIDE', 93.5, 14, "'Space Mono', monospace", '#63e6ff', caps(4)],
        ],
    },
    {
        name: 'Classic Strip', strip: true, background: '#ffffff',
        slots: [[8, 3.5, 84, 25], [8, 30.5, 84, 25], [8, 57.5, 84, 25]],
        text: [
            ['Forever', 88.5, 36, "'Great Vibes', cursive", '#1d1d1d'],
            ['06 . 12 . 2027', 95, 8, sans, '#777777', caps(3, '400')],
        ],
    },
    {
        name: 'Film Strip', strip: true, background: '#141414',
        slots: [[11, 6, 78, 26], [11, 34, 78, 26], [11, 62, 78, 26]],
        text: [
            ['SNAP 400', 3, 9, "'Space Mono', monospace", '#f2b441', caps(3)],
            ['roll no. 27', 93.5, 14, "'Special Elite', monospace", '#f4efe6'],
        ],
        shapes: Array.from({ length: 12 }, (_, i): NonNullable<Design['shapes']>[number][] => [
            ['rect', 3, 1.5 + i * 8.2, 4.5, 2.4, '#f4efe6', { borderRadius: 2, opacity: 0.85 }],
            ['rect', 92.5, 1.5 + i * 8.2, 4.5, 2.4, '#f4efe6', { borderRadius: 2, opacity: 0.85 }],
        ]).flat(),
    },
];

export const PRESET_TEMPLATES: Omit<TemplateConfig, 'id'>[] = DESIGNS.map(build);
