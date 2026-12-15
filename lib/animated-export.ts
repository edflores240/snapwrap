/**
 * Makes a looping GIF from a booth session's shots, on the guest's own phone.
 * No server and no libraries: the GIF encoder below is small enough to live here.
 */

async function loadBitmap(url: string): Promise<ImageBitmap> {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Could not load a shot (${res.status})`);
    return createImageBitmap(await res.blob());
}

export async function loadFrames(urls: string[]): Promise<ImageBitmap[]> {
    return Promise.all(urls.map(loadBitmap));
}

// ── GIF ──────────────────────────────────────────────────────

/** Picks up to 256 colors for all frames (median cut on 6-bit colors, weighted by how common each is). */
function buildPalette(frames: Uint8ClampedArray[]): { palette: Uint8Array; nearest: (r: number, g: number, b: number) => number } {
    const hist = new Map<number, number>();
    for (const px of frames) {
        for (let i = 0; i < px.length; i += 4) {
            const key = ((px[i] >> 2) << 12) | ((px[i + 1] >> 2) << 6) | (px[i + 2] >> 2);
            hist.set(key, (hist.get(key) ?? 0) + 1);
        }
    }
    type Box = { keys: number[]; count: number };
    const all = [...hist.keys()];
    let boxes: Box[] = [{ keys: all, count: all.reduce((n, k) => n + hist.get(k)!, 0) }];
    const chan = (k: number, c: number) => (c === 0 ? k >> 12 : c === 1 ? (k >> 6) & 63 : k & 63);
    while (boxes.length < 256) {
        // Split the box holding the most pixels that still has more than one color
        let bi = -1;
        for (let i = 0; i < boxes.length; i++) if (boxes[i].keys.length > 1 && (bi < 0 || boxes[i].count > boxes[bi].count)) bi = i;
        if (bi < 0) break;
        const box = boxes[bi];
        let best = 0, bestRange = -1;
        for (let c = 0; c < 3; c++) {
            let lo = 63, hi = 0;
            for (const k of box.keys) { const v = chan(k, c); if (v < lo) lo = v; if (v > hi) hi = v; }
            if (hi - lo > bestRange) { bestRange = hi - lo; best = c; }
        }
        box.keys.sort((a, b) => chan(a, best) - chan(b, best));
        let acc = 0, cut = 1;
        for (let i = 0; i < box.keys.length - 1; i++) { acc += hist.get(box.keys[i])!; cut = i + 1; if (acc >= box.count / 2) break; }
        const left = box.keys.slice(0, cut), right = box.keys.slice(cut);
        const sum = (ks: number[]) => ks.reduce((n, k) => n + hist.get(k)!, 0);
        boxes.splice(bi, 1, { keys: left, count: sum(left) }, { keys: right, count: sum(right) });
    }
    boxes = boxes.filter(b => b.keys.length > 0);
    const palette = new Uint8Array(256 * 3);
    boxes.forEach((b, i) => {
        let r = 0, g = 0, bl = 0;
        for (const k of b.keys) { const w = hist.get(k)!; r += (k >> 12) * w; g += ((k >> 6) & 63) * w; bl += (k & 63) * w; }
        const e = (v: number) => { const x = Math.round(v / b.count); return (x << 2) | (x >> 4); };
        palette[i * 3] = e(r); palette[i * 3 + 1] = e(g); palette[i * 3 + 2] = e(bl);
    });
    const used = boxes.length;
    const cache = new Int16Array(262144).fill(-1);
    const nearest = (r: number, g: number, b: number) => {
        const key = ((r >> 2) << 12) | ((g >> 2) << 6) | (b >> 2);
        const hit = cache[key];
        if (hit >= 0) return hit;
        let bestI = 0, bestD = Infinity;
        for (let i = 0; i < used; i++) {
            const dr = palette[i * 3] - r, dg = palette[i * 3 + 1] - g, db = palette[i * 3 + 2] - b;
            const d = dr * dr * 2 + dg * dg * 4 + db * db * 3; // eyes notice green most
            if (d < bestD) { bestD = d; bestI = i; }
        }
        cache[key] = bestI;
        return bestI;
    };
    return { palette, nearest };
}

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/** GIF's flavour of LZW with 8-bit pixels: returns the data split into the 255-byte blocks a GIF wants. */
function lzwEncode(pixels: Uint8Array, out: number[]) {
    const MIN = 8, CLEAR = 256, EOI = 257;
    let size = MIN + 1, next = EOI + 1, bits = 0, nbits = 0;
    let dict = new Map<number, number>();
    const bytes: number[] = [];
    const emit = (code: number) => {
        bits |= code << nbits; nbits += size;
        while (nbits >= 8) { bytes.push(bits & 255); bits >>>= 8; nbits -= 8; }
    };
    emit(CLEAR);
    let prefix = pixels[0];
    for (let i = 1; i < pixels.length; i++) {
        const k = pixels[i], key = (prefix << 8) | k, hit = dict.get(key);
        if (hit !== undefined) { prefix = hit; continue; }
        emit(prefix);
        if (next < 4096) {
            dict.set(key, next++);
            if (next - 1 === (1 << size) && size < 12) size++;
        } else {
            emit(CLEAR); dict = new Map(); size = MIN + 1; next = EOI + 1;
        }
        prefix = k;
    }
    emit(prefix);
    emit(EOI);
    if (nbits > 0) bytes.push(bits & 255);
    for (let i = 0; i < bytes.length; i += 255) {
        const n = Math.min(255, bytes.length - i);
        out.push(n);
        for (let j = 0; j < n; j++) out.push(bytes[i + j]);
    }
    out.push(0);
}

/** Encodes same-sized RGBA frames as a looping GIF. delayMs is how long each frame shows. */
export function encodeGif(width: number, height: number, rgba: Uint8ClampedArray[], delayMs: number): Uint8Array {
    const { palette, nearest } = buildPalette(rgba);
    const out: number[] = [];
    const w16 = (v: number) => out.push(v & 255, (v >> 8) & 255);
    out.push(0x47, 0x49, 0x46, 0x38, 0x39, 0x61); // GIF89a
    w16(width); w16(height);
    out.push(0xf7, 0, 0); // global palette of 256 colors
    for (let i = 0; i < 768; i++) out.push(palette[i]);
    out.push(0x21, 0xff, 0x0b, ...Array.from('NETSCAPE2.0', c => c.charCodeAt(0)), 3, 1, 0, 0, 0); // loop forever
    for (const px of rgba) {
        out.push(0x21, 0xf9, 4, 0, 0, 0, 0, 0); // frame delay is patched below
        const at = out.length - 5;
        const cs = Math.max(2, Math.round(delayMs / 10));
        out[at + 1] = cs & 255; out[at + 2] = (cs >> 8) & 255;
        out.push(0x2c, 0, 0, 0, 0); w16(width); w16(height); out.push(0, 8);
        const idx = new Uint8Array(width * height);
        // Ordered dithering: a fine pattern that hides banding when 256 colors have to stand in for millions
        for (let i = 0, p = 0; i < idx.length; i++, p += 4) {
            const d = (BAYER[((i / width | 0) & 3) * 4 + (i % width & 3)] - 7.5) * 2.2;
            const c = (v: number) => (v + d < 0 ? 0 : v + d > 255 ? 255 : (v + d) | 0);
            idx[i] = nearest(c(px[p]), c(px[p + 1]), c(px[p + 2]));
        }
        lzwEncode(idx, out);
    }
    out.push(0x3b);
    return Uint8Array.from(out);
}

/** A looping GIF of the shots: forward, then back again, so the loop feels smooth. */
export async function makeGif(frames: ImageBitmap[], opts: { width?: number; delayMs?: number } = {}): Promise<Blob> {
    const width = Math.min(opts.width ?? 540, frames[0].width);
    const height = Math.round((width * frames[0].height) / frames[0].width);
    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    const rgba = frames.map(f => {
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(f, 0, 0, width, height);
        return ctx.getImageData(0, 0, width, height).data;
    });
    const order = frames.length > 2 ? [...rgba, ...rgba.slice(1, -1).reverse()] : rgba;
    // Let the phone paint between the heavy steps
    await new Promise(r => setTimeout(r, 0));
    return new Blob([encodeGif(width, height, order, opts.delayMs ?? 700) as BlobPart], { type: 'image/gif' });
}
