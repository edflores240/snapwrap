/**
 * Where the paper's white margin and any trimmed edges fall on the design canvas, so the editor shows what will print.
 * All results are in canvas pixels, centred on the canvas.
 */
export interface FramePlan { rotate: boolean; cells: { x: number; y: number; w: number; h: number }[] }

export interface PrintFrame {
    /** The white border around the printed copy */
    margin: number;
    /** The paper around one copy (the copy's space plus the margin) */
    paper: { w: number; h: number };
    /** The part of the canvas that ends up on paper */
    printed: { w: number; h: number };
    trimmed: boolean;
}

export function printFrame(photoW: number, photoH: number, plan: FramePlan, fit: 'fill' | 'fit'): PrintFrame {
    const cell = plan.cells[0];
    // The space for the copy, seen from the canvas (a turned copy swaps the sides)
    const spaceW = plan.rotate ? cell.h : cell.w;
    const spaceH = plan.rotate ? cell.w : cell.h;
    // Millimetres of paper per canvas pixel
    const scale = fit === 'fill' ? Math.max(spaceW / photoW, spaceH / photoH) : Math.min(spaceW / photoW, spaceH / photoH);
    const margin = cell.x / scale;
    const printed = { w: Math.min(photoW, spaceW / scale), h: Math.min(photoH, spaceH / scale) };
    return {
        margin,
        paper: { w: spaceW / scale + 2 * margin, h: spaceH / scale + 2 * margin },
        printed,
        trimmed: photoW - printed.w > 0.5 || photoH - printed.h > 0.5,
    };
}
