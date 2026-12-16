/**
 * One-tap printing: place a finished booth photo on the template's paper and print it.
 *
 * The sheet is laid out in the paper's chosen orientation (portrait by default, or landscape for paper that
 * feeds sideways like 6×4) and the photo is turned to fit, so nobody has to pick portrait/landscape. The whole sheet is rendered to one image so the printout matches the preview exactly.
 */
import { buildPrintHtml, htmlAttr } from './print-ready';
import { getDesktop, type DesktopPrintResult } from './desktop';
import { createPrintTracker } from './print-status';

export interface PaperSize { name: string; width: number; height: number; /** Page fed sideways (wider than tall) */ landscape?: boolean }

/** Sizes in mm, portrait */
export const PAPER_SIZES: PaperSize[] = [
    { name: '102mm x 152mm', width: 101.6, height: 152.4 },
    { name: '152mm x 102mm', width: 152.4, height: 101.6, landscape: true },
    { name: '127mm x 178mm', width: 127, height: 177.8 },
    { name: 'A4', width: 210, height: 297 },
    { name: 'A4 landscape', width: 297, height: 210, landscape: true },
    { name: 'Letter', width: 215.9, height: 279.4 },
    { name: 'Legal', width: 215.9, height: 355.6 },
    // Small prints and instant-film shapes
    { name: 'Instax Mini', width: 54, height: 86 },
    { name: 'Instax Square', width: 72, height: 86 },
    { name: 'Instax Wide', width: 86, height: 108 },
    { name: '51mm x 152mm', width: 50.8, height: 152.4 },
    { name: '89mm x 127mm', width: 88.9, height: 127 },
    { name: '102mm x 102mm', width: 101.6, height: 101.6 },
    { name: '127mm x 127mm', width: 127, height: 127 },
    { name: '152mm x 152mm', width: 152.4, height: 152.4 },
    { name: '203mm x 203mm', width: 203.2, height: 203.2 },
    // Larger photo prints
    { name: '203mm x 254mm', width: 203.2, height: 254 },
    { name: '203mm x 305mm', width: 203.2, height: 304.8 },
    { name: '254mm x 305mm', width: 254, height: 304.8 },
    { name: '279mm x 356mm', width: 279.4, height: 355.6 },
    { name: '305mm x 457mm', width: 304.8, height: 457.2 },
    // ISO, B and US office sizes
    { name: 'A6', width: 105, height: 148 },
    { name: 'A5', width: 148, height: 210 },
    { name: 'A3', width: 297, height: 420 },
    { name: 'A2', width: 420, height: 594 },
    { name: 'B5', width: 176, height: 250 },
    { name: 'B4', width: 250, height: 353 },
    { name: 'Statement', width: 139.7, height: 215.9 },
    { name: 'Executive', width: 184.2, height: 266.7 },
    { name: 'Tabloid', width: 279.4, height: 431.8 },
    { name: 'Custom', width: 150, height: 150 },
];

/** Labels people recognise for the sizes above */
export const PAPER_LABELS: Record<string, string> = {
    '102mm x 152mm': '4×6 in (102×152 mm)',
    '152mm x 102mm': '6×4 in landscape (152×102 mm)',
    '127mm x 178mm': '5×7 in (127×178 mm)',
    A4: 'A4',
    'A4 landscape': 'A4 landscape (297×210 mm)',
    Letter: 'US Letter',
    Legal: 'US Legal',
    'Instax Mini': 'Instax Mini (54×86 mm)',
    'Instax Square': 'Instax Square (72×86 mm)',
    'Instax Wide': 'Instax Wide (86×108 mm)',
    '51mm x 152mm': '2×6 in strip (51×152 mm)',
    '89mm x 127mm': '3.5×5 in (89×127 mm)',
    '102mm x 102mm': '4×4 in square (102×102 mm)',
    '127mm x 127mm': '5×5 in square (127×127 mm)',
    '152mm x 152mm': '6×6 in square (152×152 mm)',
    '203mm x 203mm': '8×8 in square (203×203 mm)',
    '203mm x 254mm': '8×10 in (203×254 mm)',
    '203mm x 305mm': '8×12 in (203×305 mm)',
    '254mm x 305mm': '10×12 in (254×305 mm)',
    '279mm x 356mm': '11×14 in (279×356 mm)',
    '305mm x 457mm': '12×18 in (305×457 mm)',
    A6: 'A6 (105×148 mm)',
    A5: 'A5 (148×210 mm)',
    A3: 'A3 (297×420 mm)',
    A2: 'A2 (420×594 mm)',
    B5: 'B5 (176×250 mm)',
    B4: 'B4 (250×353 mm)',
    Statement: 'US Statement (140×216 mm)',
    Executive: 'US Executive (184×267 mm)',
    Tabloid: 'US Tabloid (279×432 mm)',
    Custom: 'Custom size',
};

export interface PrintSetup {
    paper: PaperSize;
    /** fill: cover the cell edge to edge (may trim a little); fit: show the whole photo with a white border */
    fit: 'fill' | 'fit';
    /** Copies of the photo on each sheet (two 2×6 strips on 4×6 paper, four 4×6 on A4) */
    perSheet: number;
    /** White margin around the sheet, mm */
    margin: number;
}

export const DEFAULT_PRINT_SETUP: PrintSetup = { paper: PAPER_SIZES[0], fit: 'fill', perSheet: 1, margin: 0 };

export const PER_SHEET_OPTIONS = [1, 2, 3, 4, 6, 8];

/** The print setup a template stores, with defaults for templates saved before it existed */
export function readPrintSetup(raw: Partial<PrintSetup> | null | undefined): PrintSetup {
    const paper = raw?.paper && raw.paper.width > 0 && raw.paper.height > 0 ? raw.paper : DEFAULT_PRINT_SETUP.paper;
    return {
        paper: paper.landscape
            ? { ...paper, width: Math.max(paper.width, paper.height), height: Math.min(paper.width, paper.height) }
            : { ...paper, width: Math.min(paper.width, paper.height), height: Math.max(paper.width, paper.height), landscape: undefined },
        fit: raw?.fit === 'fit' ? 'fit' : 'fill',
        perSheet: PER_SHEET_OPTIONS.includes(Number(raw?.perSheet)) ? Number(raw?.perSheet) : 1,
        margin: Math.max(0, Math.min(20, Number(raw?.margin) || 0)),
    };
}

export interface SheetCell { x: number; y: number; w: number; h: number }
export interface SheetPlan {
    /** Page size in mm */
    width: number;
    height: number;
    /** Turn the photo 90° to suit the page */
    rotate: boolean;
    cells: SheetCell[];
}

/** Lays the copies out in the grid and orientation that shows each one biggest */
export function planSheet(photoW: number, photoH: number, setup: PrintSetup): SheetPlan {
    const { width: pw, height: ph } = setup.paper;
    // A margin can't eat the whole page (a small custom paper with a wide margin)
    const m = Math.min(setup.margin, Math.max(0, Math.min(pw, ph) / 2 - 5));
    const n = setup.perSheet;
    // Copies sit a few mm apart so they can be cut
    const gap = n > 1 ? Math.max(m, 3) : 0;
    const innerW = pw - m * 2;
    const innerH = ph - m * 2;

    let best: { size: number; rotate: boolean; cols: number; rows: number } | null = null;
    for (let cols = 1; cols <= n; cols++) {
        if (n % cols) continue;
        const rows = n / cols;
        const cw = (innerW - gap * (cols - 1)) / cols;
        const ch = (innerH - gap * (rows - 1)) / rows;
        if (cw <= 0 || ch <= 0) continue;
        for (const rotate of [false, true]) {
            const aspect = rotate ? photoH / photoW : photoW / photoH;
            // Area of one copy shown whole inside its cell; turning only wins when it's clearly bigger
            const fitW = Math.min(cw, ch * aspect);
            const size = fitW * (fitW / aspect) * (rotate ? 0.98 : 1);
            if (!best || size > best.size) best = { size, rotate, cols, rows };
        }
    }
    // Too many copies for the space left: print one, as big as fits
    const { rotate, cols, rows } = best ?? { rotate: false, cols: 1, rows: 1 };
    const cw = (innerW - gap * (cols - 1)) / cols;
    const ch = (innerH - gap * (rows - 1)) / rows;
    const cells: SheetCell[] = [];
    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) cells.push({ x: m + c * (cw + gap), y: m + r * (ch + gap), w: cw, h: ch });
    }
    return { width: pw, height: ph, rotate, cells };
}

function loadImage(src: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = src;
    });
}

/** Renders the sheet as one JPEG at print resolution */
export async function renderSheet(photoUrl: string, setup: PrintSetup, dpi = 300): Promise<{ url: string; plan: SheetPlan }> {
    const img = await loadImage(photoUrl);
    const plan = planSheet(img.naturalWidth, img.naturalHeight, setup);
    const pxPerMm = dpi / 25.4;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(plan.width * pxPerMm);
    canvas.height = Math.round(plan.height * pxPerMm);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingQuality = 'high';

    const iw = plan.rotate ? img.naturalHeight : img.naturalWidth;
    const ih = plan.rotate ? img.naturalWidth : img.naturalHeight;
    for (const cell of plan.cells) {
        const cx = cell.x * pxPerMm, cy = cell.y * pxPerMm, cw = cell.w * pxPerMm, ch = cell.h * pxPerMm;
        const scale = setup.fit === 'fill' ? Math.max(cw / iw, ch / ih) : Math.min(cw / iw, ch / ih);
        const dw = iw * scale, dh = ih * scale;
        ctx.save();
        ctx.beginPath();
        ctx.rect(cx, cy, cw, ch);
        ctx.clip();
        ctx.translate(cx + cw / 2, cy + ch / 2);
        if (plan.rotate) ctx.rotate(Math.PI / 2);
        // After rotating, the photo's own width runs along the cell's height
        const [w, h] = plan.rotate ? [dh, dw] : [dw, dh];
        ctx.drawImage(img, -w / 2, -h / 2, w, h);
        ctx.restore();
    }
    return { url: canvas.toDataURL('image/jpeg', 0.92), plan };
}

/* ── Print studio: many photos, several pages ── */

/**
 * Which photo goes in which space. One photo fills its page (two 2×6 strips on a 4×6), so copies means pages;
 * several photos run one after another, each printed `copies` times.
 */
export function paginate(photos: string[], copies: number, perPage: number): string[][] {
    if (!photos.length || perPage < 1) return [];
    if (photos.length === 1) return Array.from({ length: copies }, () => Array<string>(perPage).fill(photos[0]));
    const all = photos.flatMap(photo => Array<string>(copies).fill(photo));
    const pages: string[][] = [];
    for (let i = 0; i < all.length; i += perPage) pages.push(all.slice(i, i + perPage));
    return pages;
}

/** Where the picture sits inside its space, as CSS. Turned 90° when that shows it clearly bigger. */
export function cellImageCss(cell: SheetCell, aspect: number, fit: PrintSetup['fit']): string {
    const shown = (a: number) => { const w = Math.min(cell.w, cell.h * a); return w * (w / a); };
    const turn = shown(1 / aspect) * 0.98 > shown(aspect);
    const box = turn
        ? `left:50%;top:50%;width:${(cell.h / cell.w) * 100}%;height:${(cell.w / cell.h) * 100}%;transform:translate(-50%,-50%) rotate(90deg)`
        : 'left:0;top:0;width:100%;height:100%';
    return `position:absolute;display:block;max-width:none;max-height:none;${box};object-fit:${fit === 'fill' ? 'cover' : 'contain'}`;
}

/** Prints whole pages of photos laid out by planSheet and paginate */
export function printPages(pages: string[][], plan: SheetPlan, fit: PrintSetup['fit'], aspects: Record<string, number>): Promise<DesktopPrintResult> {
    const body = pages.map(page => `<div class="page">${page.map((url, i) => {
        const c = plan.cells[i];
        return `<div style="position:absolute;overflow:hidden;left:${c.x}mm;top:${c.y}mm;width:${c.w}mm;height:${c.h}mm"><img src="${htmlAttr(url)}" style="${cellImageCss(c, aspects[url], fit)}"></div>`;
    }).join('')}</div>`).join('');
    return printDocument(body, plan.width, plan.height);
}

/**
 * Prints pages. In the desktop app they go straight to the chosen printer with no dialog; in a browser they
 * print from a hidden frame (no pop-up to be blocked). Each page is the exact paper size with no margins, so
 * the browser preselects the right paper; with Chrome's --kiosk-printing there's no dialog at all.
 */
/** What the printer is doing right now: feeds the "Printing…" indicator (desktop app only) */
export const printTracker = createPrintTracker({
    // Every finished job goes into this computer's print statistics (Settings → Print statistics)
    onJob: (record) => { void getDesktop()?.stats?.record(record).catch(() => { }); },
    pollQueue: (printer, before) => getDesktop()?.printers.queue?.({ printer, before }).then(r => r.jobs).catch(() => null) ?? Promise.resolve(null),
});

let eventPrinter: string | null = null;
let eventLabel: string | null = null;
/** The printer the open event wants (desktop app); null means the computer's own choice. Set by the page that knows the event. */
export function setEventPrinter(name: string | null | undefined, event?: string | null): void { eventPrinter = name || null; eventLabel = event || null; }

function printDocument(body: string, width: number, height: number, copies = 1): Promise<DesktopPrintResult> {
    const desktop = getDesktop();
    if (desktop) {
        // The job holds the pages once; the printer makes the copies (repeating big photos in the job hits the size limit)
        return printTracker.track(desktop.print({ html: buildPrintHtml(body, width, height, { autoPrint: false }), widthMm: width, heightMm: height, copies, printer: eventPrinter })
            .catch((): DesktopPrintResult => ({ ok: false, error: 'failed', message: 'The print could not be sent. Try again.' })), { copies, event: eventLabel });
    }
    const frame = document.createElement('iframe');
    frame.setAttribute('aria-hidden', 'true');
    frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
    document.body.appendChild(frame);
    const doc = frame.contentDocument!;
    // PRINT_WHEN_READY closes the window afterwards; in a frame that's a no-op, so remove the frame ourselves
    doc.open();
    doc.write(buildPrintHtml(body.repeat(copies), width, height, { autoPrint: true }));
    doc.close();
    // Some browsers keep printing after print() returns; tidy up once the dialog is done (or after 10 minutes)
    const cleanup = () => frame.remove();
    frame.contentWindow?.addEventListener('afterprint', () => setTimeout(cleanup, 1000));
    setTimeout(cleanup, 600_000);
    return Promise.resolve({ ok: true });
}

/**
 * Prints a complete document of your own (table cards, for example) straight to the printer in the desktop app.
 * Returns null in a browser, where the caller opens its own print window.
 */
export function printWholeDocument(html: string, widthMm: number, heightMm: number): Promise<DesktopPrintResult> | null {
    const desktop = getDesktop();
    if (!desktop) return null;
    return printTracker.track(desktop.print({ html, widthMm, heightMm, copies: 1, printer: eventPrinter })
        .catch((): DesktopPrintResult => ({ ok: false, error: 'failed', message: 'The print could not be sent. Try again.' })), { copies: 1, event: eventLabel });
}

/** Prints one already-rendered sheet, `copies` times */
export function printSheet(sheetUrl: string, plan: SheetPlan, copies = 1): Promise<DesktopPrintResult> {
    const page = `<div class="page"><img class="full" src="${htmlAttr(sheetUrl)}"></div>`;
    return printDocument(page, plan.width, plan.height, Math.max(1, copies));
}
