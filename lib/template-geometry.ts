// Pure maths behind dragging, resizing and rotating in the template editor. All points are screen pixels.

export type Handle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

export interface Point { x: number; y: number }
export interface Bounds { l: number; t: number; r: number; b: number }
export interface Frame { cx: number; cy: number; w: number; h: number; rotation: number }
export interface Guide { axis: 'x' | 'y'; at: number }

export const handleDirection = (handle: Handle) => ({
    hx: handle.includes('e') ? 1 : handle.includes('w') ? -1 : 0,
    hy: handle.includes('s') ? 1 : handle.includes('n') ? -1 : 0,
});

const rotate = (x: number, y: number, degrees: number): Point => {
    const a = degrees * Math.PI / 180;
    return { x: x * Math.cos(a) - y * Math.sin(a), y: x * Math.sin(a) + y * Math.cos(a) };
};

/** Resize a box by one handle, in its own rotated frame, keeping the opposite side where it is. */
export function resizeFrame(f: Frame, handle: Handle, dx: number, dy: number, keepRatio = false, min = 16): Frame {
    const { hx, hy } = handleDirection(handle);
    const local = rotate(dx, dy, -f.rotation);
    let w = hx ? Math.max(min, f.w + hx * local.x) : f.w;
    let h = hy ? Math.max(min, f.h + hy * local.y) : f.h;
    if (keepRatio && hx && hy) {
        const k = Math.max(w / f.w, h / f.h);
        w = f.w * k;
        h = f.h * k;
    }
    const shift = rotate(hx * (w - f.w) / 2, hy * (h - f.h) / 2, f.rotation);
    return { cx: f.cx + shift.x, cy: f.cy + shift.y, w, h, rotation: f.rotation };
}

/** Scale in proportion from a corner: the opposite corner stays put and the dragged one follows the pointer. */
export function scaleFromCorner(f: Frame, handle: Handle, start: Point, now: Point, min = 0.1, max = 8) {
    const { hx, hy } = handleDirection(handle);
    const half = rotate(hx * f.w / 2, hy * f.h / 2, f.rotation);
    const anchor = { x: f.cx - half.x, y: f.cy - half.y };
    const diagonal = { x: half.x * 2, y: half.y * 2 };
    const length = diagonal.x ** 2 + diagonal.y ** 2 || 1;
    const travelled = ((now.x - start.x) * diagonal.x + (now.y - start.y) * diagonal.y) / length;
    const scale = Math.min(max, Math.max(min, 1 + travelled));
    return { scale, cx: anchor.x + half.x * scale, cy: anchor.y + half.y * scale };
}

/** Degrees in -180..180; sticks to every 45°, or steps by 15° when `step` is held. */
export function snapAngle(degrees: number, step = false, magnet = 4): number {
    let d = ((((degrees + 180) % 360) + 360) % 360) - 180;
    if (step) d = Math.round(d / 15) * 15;
    else {
        const near = Math.round(d / 45) * 45;
        if (Math.abs(d - near) <= magnet) d = near;
    }
    d = Math.round(d);
    return d === -180 ? 180 : d || 0;
}

function nearest(edges: number[], targets: number[], threshold: number) {
    let best: { delta: number; at: number } | null = null;
    for (const edge of edges) {
        for (const at of targets) {
            const delta = at - edge;
            if (Math.abs(delta) <= threshold && (!best || Math.abs(delta) < Math.abs(best.delta))) best = { delta, at };
        }
    }
    return best;
}

/** Pull a dragged box onto nearby lines (its sides or its middle) and say which lines it landed on. */
export function snapBounds(box: Bounds, xs: number[], ys: number[], threshold = 6) {
    const x = nearest([(box.l + box.r) / 2, box.l, box.r], xs, threshold);
    const y = nearest([(box.t + box.b) / 2, box.t, box.b], ys, threshold);
    const guides: Guide[] = [];
    if (x) guides.push({ axis: 'x', at: x.at });
    if (y) guides.push({ axis: 'y', at: y.at });
    return { dx: x?.delta ?? 0, dy: y?.delta ?? 0, guides };
}

/** The resize cursor that matches a handle on a rotated element. */
export function resizeCursor(handle: Handle, rotation: number): string {
    const { hx, hy } = handleDirection(handle);
    const angle = (Math.atan2(hy, hx) * 180 / Math.PI + rotation + 360) % 180;
    return ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize'][Math.round(angle / 45) % 4];
}
