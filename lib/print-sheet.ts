/**
 * One-tap printing: place a finished booth photo on the template's paper and print it.
 *
 * The sheet is laid out in the paper's chosen orientation (portrait by default, or landscape for paper that
 * feeds sideways like 6×4) and the photo is turned to fit, so nobody has to pick portrait/landscape. The whole sheet is rendered to one image so the printout matches the preview exactly.
 */
import { PRINT_WHEN_READY, htmlAttr } from './print-ready';

export interface PaperSize { name: string; width: number; height: number; /** Page fed sideways (wider than tall) */ landscape?: boolean }

/** Sizes in mm, portrait */
export const PAPER_SIZES: PaperSize[] = [
    { name: '102mm x 152mm', width: 101.6, height: 152.4 },
    { name: '152mm x 102mm', width: 152.4, height: 101.6, landscape: true },
    { name: '127mm x 178mm', width: 127, height: 177.8 },
    { name: 'A4', width: 210, height: 297 },
    { name: 'Letter', width: 215.9, height: 279.4 },
    { name: 'Legal', width: 215.9, height: 355.6 },
    { name: 'Custom', width: 150, height: 150 },
];

/** Labels people recognise for the sizes above */
export const PAPER_LABELS: Record<string, string> = {
    '102mm x 152mm': '4×6 in (102×152 mm)',
    '152mm x 102mm': '6×4 in landscape (152×102 mm)',
    '127mm x 178mm': '5×7 in (127×178 mm)',
    A4: 'A4',
    Letter: 'US Letter',
    Legal: 'US Legal',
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

/**
 * Prints the rendered sheet from a hidden frame. The page is the exact paper size with no margins, so the
 * browser preselects the right paper; with Chrome started with --kiosk-printing there's no dialog at all.
 */
export function printSheet(sheetUrl: string, plan: SheetPlan, copies = 1) {
    const frame = document.createElement('iframe');
    frame.setAttribute('aria-hidden', 'true');
    frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
    document.body.appendChild(frame);
    const doc = frame.contentDocument!;
    const pages = Array.from({ length: Math.max(1, copies) }, () => `<div class="page"><img src="${htmlAttr(sheetUrl)}"></div>`).join('');
    // PRINT_WHEN_READY closes the window afterwards; in a frame that's a no-op, so remove the frame ourselves
    doc.open();
    doc.write(`<!doctype html><html><head><title>Print</title><style>
        @page { size: ${plan.width}mm ${plan.height}mm; margin: 0 }
        * { margin: 0; padding: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact }
        .page { width: ${plan.width}mm; height: ${plan.height}mm; overflow: hidden; page-break-after: always; break-after: page }
        .page:last-child { page-break-after: auto; break-after: auto }
        img { display: block; width: 100%; height: 100% }
    </style></head><body>${pages}${PRINT_WHEN_READY}</body></html>`);
    doc.close();
    // Some browsers keep printing after print() returns; tidy up once the dialog is done (or after 10 minutes)
    const cleanup = () => frame.remove();
    frame.contentWindow?.addEventListener('afterprint', () => setTimeout(cleanup, 1000));
    setTimeout(cleanup, 600_000);
}
