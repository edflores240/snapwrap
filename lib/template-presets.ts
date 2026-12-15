// The starting designs offered in the template editor, and the booth's fallback when an event has none.
// Positions are percent of the canvas; text sizes are pixels on a canvas 420 wide (210 for strips).
import type { ShapeElement, TemplateConfig } from '@/components/templates/TemplateDesigner';

type Text = TemplateConfig['textElements'][number];
type Slot = TemplateConfig['slots'][number];

interface Design {
    name: string;
    background: string;
    strip?: boolean;
    /** A4 designs: canvas size and the paper they print on */
    a4?: boolean;
    /** With a4: the sheet is fed sideways (wider than tall) */
    landscape?: boolean;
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
        width: d.strip ? 210 : d.a4 && d.landscape ? 594 : 420,
        height: d.a4 ? (d.landscape ? 420 : 594) : 630,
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
        ...(d.a4 ? { print: { paper: d.landscape ? { name: 'A4 landscape', width: 297, height: 210, landscape: true } : { name: 'A4', width: 210, height: 297 }, fit: 'fill' as const, perSheet: 1, margin: 0 } } : {}),
    };
}

const serif = "'Cormorant Garamond', serif";
const sans = "'Inter', sans-serif";
const caps = (letterSpacing: number, fontWeight = '700'): Partial<Text> => ({ letterSpacing, fontWeight });

/** A month laid out as text: weekday initials and a day number for every date (weeks start on Sunday) */
function calendarMonth(year: number, month: number, top: number, rowGap: number, ink: string, muted: string, accent: string): { text: Design['text']; today: [x: number, y: number] } {
    const first = new Date(year, month, 1).getDay();
    const days = new Date(year, month + 1, 0).getDate();
    const col = (i: number) => 8 + 12 * (i + 0.5);
    const text: Design['text'] = ['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i): Design['text'][number] => [d, top, 9, sans, i === 0 ? accent : muted, caps(2)]);
    for (let day = 1; day <= days; day++) {
        const cell = first + day - 1;
        text.push([String(day), top + rowGap * (1 + Math.floor(cell / 7)), 13, serif, cell % 7 === 0 ? accent : ink, { fontWeight: '700', x: col(cell % 7) }]);
    }
    // Weekday initials sit in the same columns
    for (let i = 0; i < 7; i++) text[i][5] = { ...(text[i][5] ?? {}), x: col(i) };
    return { text, today: [col((first + 11) % 7), top + rowGap * (1 + Math.floor((first + 11) / 7))] };
}

/** All twelve months as small text blocks: a title and one monospace block per month (weeks start on Sunday) */
function calendarYear(year: number, o: { left: number; width: number; cols: number; top: number; pitch: number; canvasH: number; font: number; ink: string; accents: string[] }): Design['text'] {
    const out: Design['text'] = [];
    const colW = o.width / o.cols;
    const bodyHeightPct = (7 * o.font * 1.2) / o.canvasH * 100;
    const titleOffset = (o.font * 1.6) / o.canvasH * 100;
    for (let m = 0; m < 12; m++) {
        const x = o.left + colW * (m % o.cols + 0.5);
        const t = o.top + o.pitch * Math.floor(m / o.cols);
        const first = new Date(year, m, 1).getDay();
        const days = new Date(year, m + 1, 0).getDate();
        const lines = [[' S', ' M', ' T', ' W', ' T', ' F', ' S'].join(' ')];
        for (let w = 0; w < 6; w++) {
            const row: string[] = [];
            for (let d = 0; d < 7; d++) {
                const day = w * 7 + d - first + 1;
                row.push(day >= 1 && day <= days ? String(day).padStart(2, ' ') : '  ');
            }
            lines.push(row.join(' '));
        }
        // Every block is seven lines of the same length, so the months line up
        out.push([new Date(year, m, 1).toLocaleString('en-US', { month: 'long' }).toUpperCase(), t + titleOffset / 2, o.font + 2, sans, o.accents[m], { x, fontWeight: '800', letterSpacing: 3 }]);
        out.push([lines.join('\n'), t + titleOffset + bodyHeightPct / 2, o.font, "'Space Mono', monospace", o.ink, { x, textAlign: 'left' }]);
    }
    return out;
}

const JUNE = calendarMonth(2027, 5, 72.5, 4.1, '#3b332a', '#9a8c78', '#b4483a');
const serif2 = "'Playfair Display', serif";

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
    // ── A4 wall prints ──
    {
        name: 'A4 Calendar', a4: true, background: '#faf6ef',
        slots: [[6, 4, 88, 52, { borderRadius: 6 }]],
        text: [
            ['JUNE', 62.5, 40, serif, '#3b332a', caps(10)],
            ['2 0 2 7', 67.5, 11, sans, '#9a8c78', caps(4, '400')],
            ...JUNE.text,
            ['our favourite moments', 97.6, 11, serif, '#9a8c78', { fontStyle: 'italic' }],
        ],
        shapes: [['circle', JUNE.today[0] - 3.2, JUNE.today[1] - 2.2, 6.4, 4.5, 'transparent', outline('#b4483a', 1.4)]],
    },
    {
        name: 'A4 Year 2027', a4: true, landscape: true, background: '#f7f0e4',
        slots: [[5.2, 9.6, 37.4, 64, { rotation: -2, borderRadius: 2 }]],
        text: [
            ['best year yet', 84, 24, "'Caveat', cursive", '#5c4a38', { x: 24, rotation: -2, fontWeight: '700' }],
            ['2027', 11, 66, "'Abril Fatface', serif", '#d9553b', { x: 73 }],
            ['twelve months  ·  one great story', 20.5, 9, sans, '#8a7a66', { ...caps(4), x: 73 }],
            ...calendarYear(2027, {
                left: 49, width: 48, cols: 3, top: 25.2, pitch: 18, canvasH: 420, font: 6.8, ink: '#3b332a',
                accents: ['#4f86b5', '#4f86b5', '#5f9c62', '#5f9c62', '#5f9c62', '#e29a1f', '#e29a1f', '#e29a1f', '#c4622d', '#c4622d', '#c4622d', '#4f86b5'],
            }),
        ],
        shapes: [
            // The photo sits on a white print with two strips of tape
            ['rect', 3, 5.5, 41.4, 78, '#ffffff', { rotation: -2, strokeColor: '#e6dcc9', strokeWidth: 1 }],
            ['rect', 17, 3, 11, 5.5, '#f2b441', { rotation: -5, opacity: 0.8 }],
            ['rect', 36, 80, 9, 5, '#e29a1f', { rotation: 38, opacity: 0.75 }],
            ['rect', 49, 16.2, 48, 0.4, '#d9553b'],
            ['star', 46, 2.5, 4, 5.6, '#f2b441'], ['circle', 94, 4, 3, 4.2, '#4f86b5'], ['triangle', 2, 90, 4, 5.6, '#4f86b5'], ['circle', 40, 91.5, 3, 4.2, '#d9553b'],
        ],
    },
    {
        name: 'A4 Magazine Cover', a4: true, background: '#111111',
        slots: [[0, 0, 100, 100]],
        text: [
            ['THE PARTY', 8, 62, "'Bodoni Moda', serif", '#ffffff', { fontWeight: '700', letterSpacing: 3, textShadow: '0 2px 14px rgba(0,0,0,0.55)' }],
            ['THE CELEBRATION ISSUE  ·  VOL. 01', 14, 9, sans, '#ffffff', { ...caps(4), textShadow: '0 1px 8px rgba(0,0,0,0.6)' }],
            ['Mika turns 18', 79, 46, serif2, '#ffffff', { fontStyle: 'italic', textShadow: '0 2px 14px rgba(0,0,0,0.6)' }],
            ['the party everyone was waiting for', 86, 14, sans, '#ffffff', { opacity: 0.92, textShadow: '0 1px 8px rgba(0,0,0,0.6)' }],
            ['INSIDE: 100 PHOTOS YOU WILL NEVER DELETE', 94, 8, sans, '#ffffff', { ...caps(3), textShadow: '0 1px 8px rgba(0,0,0,0.6)' }],
        ],
        shapes: [['rect', 0, 70, 100, 30, '#000000', { opacity: 0.35 }]],
    },
    {
        name: 'A4 Movie Poster', a4: true, background: '#0a0a10',
        slots: [[0, 0, 100, 100]],
        text: [
            ['A SNAPWRAP FILM', 4, 9, sans, '#ffffff', caps(6)],
            ['THE NIGHT', 78, 78, "'Bebas Neue', sans-serif", '#ffffff', { letterSpacing: 6 }],
            ['WE’LL NEVER FORGET', 86, 30, "'Bebas Neue', sans-serif", '#f2b441', { letterSpacing: 8 }],
            ['STARRING YOU AND THE PEOPLE YOU LOVE', 93.5, 7, sans, '#ffffff', { ...caps(3, '400'), opacity: 0.85 }],
        ],
        shapes: [['rect', 0, 66, 100, 34, '#000000', { opacity: 0.55 }], ['rect', 0, 0, 100, 8, '#000000', { opacity: 0.45 }]],
    },
    {
        name: 'A4 Photo Wall', a4: true, background: '#f5efe6',
        slots: [[6, 5, 88, 52, { borderRadius: 4 }], [6, 59, 28, 20, { borderRadius: 4 }], [36, 59, 28, 20, { borderRadius: 4 }], [66, 59, 28, 20, { borderRadius: 4 }]],
        text: [
            ['Summer Memories', 88, 56, "'Great Vibes', cursive", '#5c4a38'],
            ['AUGUST 2027  ·  WITH ALL OUR FAVOURITE PEOPLE', 95, 8, sans, '#8a7a66', caps(4)],
        ],
    },
    {
        name: 'A4 Wedding Day', a4: true, background: '#fbf7f0',
        slots: [[11, 9, 78, 56, { borderRadius: 2 }]],
        text: [
            ['Anna & Daniel', 77, 60, "'Great Vibes', cursive", '#9c7a3c'],
            ['ARE MARRIED', 85, 14, "'Cinzel', serif", '#5c4a38', caps(8)],
            ['SEPTEMBER 18, 2027', 91, 10, sans, '#8a7a66', caps(5)],
        ],
        shapes: [
            ['rect', 4, 2.7, 92, 94.6, 'transparent', outline('#c9a95c', 1.4)],
            ['rect', 6, 4.2, 88, 91.6, 'transparent', outline('#c9a95c', 0.6)],
            ['rect', 30, 95, 40, 0.2, '#c9a95c'],
        ],
    },
    {
        name: 'A4 Birthday Poster', a4: true, landscape: true, background: '#fff3d6',
        slots: [[4.5, 8, 44, 74, { rotation: -2, borderRadius: 4 }]],
        text: [
            ['HAPPY', 14, 32, "'Bebas Neue', sans-serif", '#2b4a8b', { x: 75, letterSpacing: 14 }],
            ['Birthday', 37, 62, "'Pacifico', cursive", '#e0553d', { x: 75, rotation: -3 }],
            ['HERE’S TO ANOTHER GREAT YEAR', 58, 9, sans, '#2b4a8b', { x: 75, ...caps(3) }],
            ['★  30  ★', 74, 44, "'Abril Fatface', serif", '#f2a413', { x: 75 }],
            ['cake  ·  friends  ·  good times', 92, 13, "'Caveat', cursive", '#5c4a38', { x: 75 }],
        ],
        shapes: [
            ['rect', 2.5, 5, 48, 80, '#ffffff', { rotation: -2, strokeColor: '#f1dcae', strokeWidth: 1 }],
            ['circle', 54, 5, 5, 7, '#4bb8a9'], ['circle', 93, 7, 4, 5.6, '#e0553d'], ['star', 90, 86, 6, 8.5, '#f2a413'],
            ['triangle', 55, 88, 4, 5.6, '#2b4a8b'], ['star', 47, 90, 4, 5.6, '#4bb8a9'], ['circle', 96, 45, 3, 4.2, '#f2a413'],
            ['rect', 58, 23, 34, 0.4, '#e0553d'],
        ],
    },
    {
        name: 'A4 Holiday Card', a4: true, landscape: true, background: '#173e2d',
        slots: [[5, 8, 45, 78, { rotation: 2, borderRadius: 3 }]],
        text: [
            ['SEASON’S GREETINGS', 17, 10, "'Cinzel', serif", '#f5d98b', { x: 76, ...caps(4) }],
            ['Merry', 35, 62, "'Great Vibes', cursive", '#ffffff', { x: 76 }],
            ['Christmas', 53, 62, "'Great Vibes', cursive", '#ffffff', { x: 76 }],
            ['from our family to yours', 71, 16, serif, '#f5d98b', { x: 76, fontStyle: 'italic' }],
            ['2027', 80, 11, "'Cinzel', serif", '#ffffff', { x: 76, ...caps(8) }],
        ],
        shapes: [
            ['rect', 3, 5, 49, 84, '#ffffff', { rotation: 2 }],
            ['rect', 62, 25, 28, 0.4, '#f5d98b'],
            ...[[56, 5, 2], [92, 10, 1.6], [96, 60, 1.8], [54, 92, 1.8], [88, 90, 2.2], [60, 70, 1.4], [94, 35, 1.4]]
                .map(([x, y, r]): NonNullable<Design['shapes']>[number] => ['circle', x, y, r * 1.4, r * 2, '#ffffff', { opacity: 0.85 }]),
            ['star', 90, 3, 6, 8.5, '#f5d98b'], ['star', 55, 78, 4, 5.6, '#f5d98b'],
        ],
    },
    // ── More 4×6 designs ──
    {
        name: 'Movie Ticket', background: '#1b2340', radius: 6,
        slots: [[8, 18, 84, 32], [8, 53, 84, 32]],
        text: [
            ['ADMIT ONE', 8, 40, "'Bebas Neue', sans-serif", '#f2b441', { letterSpacing: 8 }],
            ['PREMIERE NIGHT  ·  ROW A  ·  SEAT 1', 13, 9, "'Space Mono', monospace", '#c9d1f2', caps(2)],
            ['NO. 000427  ·  THANKS FOR COMING', 93, 10, "'Space Mono', monospace", '#c9d1f2', caps(3, '400')],
        ],
        shapes: [
            ['circle', -4, 44, 8, 5.3, '#ffffff'], ['circle', 96, 44, 8, 5.3, '#ffffff'],
            ...Array.from({ length: 22 }, (_, i): NonNullable<Design['shapes']>[number] => ['rect', 7 + i * 3.8, 88.5, 1.6, 0.5, '#c9d1f2', { opacity: 0.7 }]),
        ],
    },
    {
        name: 'Newspaper', background: '#efe8d8',
        slots: [[7, 27, 86, 50, { borderRadius: 0 }]],
        text: [
            ['The Daily Moment', 7, 40, "'Old Standard TT', serif", '#1d1b17', { fontWeight: '700' }],
            ['VOL. 1  ·  EXTRA EDITION  ·  PRICE: ONE SMILE', 13.2, 8, "'Old Standard TT', serif", '#1d1b17', caps(2)],
            ['LOCAL LEGENDS OWN THE NIGHT', 82, 20, "'Playfair Display', serif", '#1d1b17', { fontWeight: '900' }],
            ['Witnesses report endless dancing and the best photos in town.', 89, 10, "'Old Standard TT', serif", '#4a443a'],
        ],
        shapes: [['rect', 7, 15, 86, 0.5, '#1d1b17'], ['rect', 7, 3.3, 86, 0.5, '#1d1b17'], ['rect', 7, 78.6, 86, 0.3, '#1d1b17'], ['rect', 7, 93.5, 86, 0.3, '#1d1b17']],
    },
    {
        name: 'Vintage Postcard', background: '#f4ead7', border: ['#c6482b', 5],
        slots: [[8, 7, 84, 56, { borderRadius: 2 }]],
        text: [
            ['Greetings from', 70, 36, "'Great Vibes', cursive", '#c6482b'],
            ['THE BEST DAY EVER', 78, 30, "'Alfa Slab One', serif", '#2f4a6b', { letterSpacing: 2 }],
            ['WISH YOU WERE HERE', 83, 8, sans, '#2f4a6b', caps(5)],
        ],
        shapes: [
            ['rect', 76, 3.5, 17, 10, '#c6482b', { rotation: 6, strokeColor: '#f4ead7', strokeWidth: 3 }],
            ['circle', 67, 4.5, 14, 9.3, 'transparent', outline('#2f4a6b', 1.2)],
            ['rect', 52, 90, 40, 0.3, '#2f4a6b'], ['rect', 52, 93.5, 40, 0.3, '#2f4a6b'],
        ],
    },
    {
        name: 'Y2K Sparkle', background: 'linear-gradient(165deg, #ffc2e2 0%, #c9b6ff 55%, #a8e6ff 100%)', radius: 22, border: ['#ffffff', 5],
        slots: [[10, 13, 80, 22], [10, 37, 80, 22], [10, 61, 80, 22]],
        text: [
            ['BFF 4EVER', 7, 38, "'Unbounded', sans-serif", '#ffffff', { fontWeight: '900', textShadow: '0 2px 0 #8a5cff' }],
            ['photobooth  ·  2027', 91, 12, "'Space Mono', monospace", '#5b3b8c', caps(3)],
        ],
        shapes: [
            ['star', 2, 2, 10, 6.6, '#ffffff'], ['star', 86, 4, 8, 5.3, '#ffffff'], ['star', 84, 87, 12, 8, '#ffffff'],
            ['star', 4, 89, 7, 4.7, '#ffffff'],
        ],
    },
    {
        name: 'Snow Globe', background: '#12204a',
        slots: [[12, 12, 76, 50.7, { clipShape: 'circle' }]],
        text: [
            ['Merry & Bright', 76, 44, "'Great Vibes', cursive", '#f5d98b'],
            ['HAPPY HOLIDAYS', 84, 12, "'Cinzel', serif", '#ffffff', caps(6)],
            ['2027', 91, 12, "'Cinzel', serif", '#f5d98b', caps(8)],
        ],
        shapes: [
            ['circle', 10.5, 10.5, 79, 52.7, 'transparent', outline('#f5d98b', 2)],
            ...[[8, 6, 2], [90, 14, 1.6], [16, 70, 1.4], [84, 66, 1.8], [50, 3, 1.4], [30, 94, 1.4], [72, 95, 1.8], [5, 40, 1.4], [95, 45, 1.6]]
                .map(([x, y, r]): NonNullable<Design['shapes']>[number] => ['circle', x, y, r * 2, r * 1.3, '#ffffff', { opacity: 0.85 }]),
        ],
    },
    {
        name: 'Wedding Monogram', background: '#fbf7f0',
        slots: [[12, 17, 76, 52, { borderRadius: 2 }]],
        text: [
            ['A & D', 8, 40, "'Cinzel', serif", '#9c7a3c', caps(6)],
            ['Anna & Daniel', 78, 40, "'Great Vibes', cursive", '#5c4a38'],
            ['TOGETHER FOREVER', 85.5, 9, sans, '#8a7a66', caps(5)],
            ['09 . 18 . 2027', 91, 10, "'Cinzel', serif", '#9c7a3c', caps(4, '400')],
        ],
        shapes: [['rect', 5, 3, 90, 94, 'transparent', outline('#c9a95c', 1.2)], ['rect', 30, 13, 40, 0.3, '#c9a95c'], ['rect', 30, 95, 40, 0.2, '#c9a95c']],
    },
    {
        name: 'Birthday Banner', background: '#fff3d6', radius: 14,
        slots: [[7, 19, 41, 32], [52, 19, 41, 32], [7, 55, 86, 29]],
        text: [
            ['HAPPY BIRTHDAY', 13, 36, "'Fredoka', sans-serif", '#e0553d', { fontWeight: '700', letterSpacing: 1 }],
            ['make a wish!', 91, 36, "'Pacifico', cursive", '#2b4a8b'],
        ],
        shapes: [
            ...['#e0553d', '#f2a413', '#4bb8a9', '#2b4a8b', '#e0553d', '#f2a413', '#4bb8a9', '#2b4a8b', '#e0553d', '#f2a413'].map((c, i): NonNullable<Design['shapes']>[number] => ['triangle', 2 + i * 9.6, 0.6, 9, 4.2, c, { rotation: 180 }]),
            ['circle', 4, 94, 6, 4, '#4bb8a9'], ['star', 90, 93, 7, 4.5, '#f2a413'], ['circle', 84, 87, 4, 2.6, '#e0553d'],
        ],
    },
    {
        name: 'Holiday Cheer', background: '#173e2d', radius: 6,
        slots: [[9, 18, 82, 36], [9, 56, 82, 28]],
        text: [
            ['Merry & Bright', 9, 40, "'Great Vibes', cursive", '#f5d98b'],
            ['SEASON’S GREETINGS', 91, 12, "'Cinzel', serif", '#ffffff', caps(5)],
            ['2027', 96, 9, "'Cinzel', serif", '#f5d98b', caps(8)],
        ],
        shapes: [
            ['rect', 0, 0, 100, 2.4, '#b3202a'], ['rect', 0, 97.6, 100, 2.4, '#b3202a'],
            ['rect', 6, 14, 88, 0.3, '#f5d98b'], ['rect', 6, 87, 88, 0.3, '#f5d98b'],
            ['star', 3, 5, 5, 3.2, '#f5d98b'], ['star', 92, 5, 5, 3.2, '#f5d98b'],
        ],
    },
    {
        name: 'Halloween Night', background: '#140f1f', radius: 10, border: ['#ff7a1a', 4],
        slots: [[9, 19, 82, 33], [9, 55, 82, 29]],
        text: [
            ['TRICK OR TREAT', 10, 40, "'Bebas Neue', sans-serif", '#ff7a1a', { letterSpacing: 6 }],
            ['boo-th', 91, 40, "'Pacifico', cursive", '#b6f23a'],
            ['OCTOBER 31', 96, 9, "'Space Mono', monospace", '#c9b6ff', caps(5)],
        ],
        shapes: [
            ['circle', 80, 85, 14, 9.3, '#ff7a1a', { opacity: 0.9 }],
            ['triangle', 6, 87, 6, 3.5, '#c9b6ff'], ['triangle', 14, 89, 4, 2.4, '#c9b6ff'], ['star', 70, 90, 5, 3.3, '#b6f23a'],
            ['rect', 8, 15.4, 84, 0.4, '#ff7a1a'],
        ],
    },
    {
        name: 'Baby Shower', background: '#f4f0fb', radius: 18,
        slots: [[12, 12, 76, 50.7, { clipShape: 'circle' }], [12, 66, 36, 19, { borderRadius: 14 }], [52, 66, 36, 19, { borderRadius: 14 }]],
        text: [
            ['Oh Baby!', 90, 40, "'Pacifico', cursive", '#7a63c9'],
            ['A LITTLE ONE IS ON THE WAY', 97.4, 8, sans, '#7a63c9', caps(4)],
        ],
        shapes: [
            ['circle', 10.5, 10.5, 79, 52.7, 'transparent', outline('#b9a8f0', 2)],
            ['star', 4, 4, 8, 5.3, '#ffd6a5'], ['star', 88, 6, 7, 4.7, '#a8e6cf'], ['circle', 90, 70, 5, 3.3, '#ffd6a5'], ['circle', 4, 72, 4, 2.7, '#a8e6cf'],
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
    {
        name: 'Blush Strip', strip: true, background: '#fde4ea',
        slots: [[8, 3.5, 84, 25, { borderRadius: 10 }], [8, 30.5, 84, 25, { borderRadius: 10 }], [8, 57.5, 84, 25, { borderRadius: 10 }]],
        text: [
            ['xoxo', 89, 40, "'Pacifico', cursive", '#d6457a'],
            ['photo booth', 95.5, 9, sans, '#d6457a', caps(4)],
        ],
        shapes: [['star', 4, 1.2, 9, 3.4, '#d6457a'], ['star', 86, 84, 9, 3.4, '#d6457a']],
    },
];

export const PRESET_TEMPLATES: Omit<TemplateConfig, 'id'>[] = DESIGNS.map(build);
