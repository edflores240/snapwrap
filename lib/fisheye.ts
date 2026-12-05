/**
 * Fisheye lens used by the booth. One formula, two implementations (GPU for the live preview, CPU for the
 * saved photo), so the picture a guest sees is the picture they get.
 *
 * Distances are measured from the centre as a fraction of the half-diagonal, in real pixels (no separate
 * x/y stretching, which is what made faces look smeared). A pixel at distance d shows the source at
 * d * (A + K * d²): the middle is magnified a little and the edges are squeezed, like a wide lens.
 * A + K = 1, so the corners always stay inside the picture.
 */
export const FISHEYE_A = 0.74;
export const FISHEYE_K = 0.26;

/** Distorts the pixels already on the canvas, in place. */
export function applyFisheyeToCanvas(canvas: HTMLCanvasElement) {
    const W = canvas.width, H = canvas.height;
    const ctx = canvas.getContext('2d');
    if (!ctx || !W || !H) return;
    const src = ctx.getImageData(0, 0, W, H).data;
    const out = ctx.createImageData(W, H);
    const dst = out.data;
    const cx = (W - 1) / 2, cy = (H - 1) / 2;
    const R = Math.hypot(cx, cy);
    for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
            const dx = x - cx, dy = y - cy;
            const d = Math.hypot(dx, dy) / R;
            const s = d === 0 ? FISHEYE_A : FISHEYE_A + FISHEYE_K * d * d; // source distance / output distance
            const sx = cx + dx * s, sy = cy + dy * s;
            const x0 = Math.floor(sx), y0 = Math.floor(sy);
            const fx = sx - x0, fy = sy - y0;
            const x1 = Math.min(W - 1, x0 + 1), y1 = Math.min(H - 1, y0 + 1);
            const i00 = (y0 * W + x0) * 4, i10 = (y0 * W + x1) * 4, i01 = (y1 * W + x0) * 4, i11 = (y1 * W + x1) * 4;
            const di = (y * W + x) * 4;
            for (let c = 0; c < 4; c++) {
                dst[di + c] = (src[i00 + c] * (1 - fx) + src[i10 + c] * fx) * (1 - fy) + (src[i01 + c] * (1 - fx) + src[i11 + c] * fx) * fy;
            }
        }
    }
    ctx.putImageData(out, 0, 0);
}
