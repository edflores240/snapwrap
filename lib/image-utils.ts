export async function getCroppedBlob(
    imageSrc: string,
    pixelCrop: { x: number; y: number; width: number; height: number },
    outputSize = 400,
    quality = 0.92,
): Promise<Blob> {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = imageSrc;
    });
    const canvas = document.createElement('canvas');
    canvas.width = outputSize;
    canvas.height = outputSize;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(image, pixelCrop.x, pixelCrop.y, pixelCrop.width, pixelCrop.height, 0, 0, outputSize, outputSize);
    return new Promise((resolve, reject) => {
        canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error('Canvas empty'))), 'image/jpeg', quality);
    });
}

/** Downscales an image blob to a small JPEG for grids and previews. */
export async function makeThumbnail(blob: Blob, maxWidth = 480, quality = 0.75): Promise<Blob> {
    const bitmap = await createImageBitmap(blob);
    const ratio = Math.min(1, maxWidth / bitmap.width);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * ratio);
    canvas.height = Math.round(bitmap.height * ratio);
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    return new Promise((resolve, reject) => {
        canvas.toBlob(b => (b ? resolve(b) : reject(new Error('Canvas empty'))), 'image/jpeg', quality);
    });
}

/**
 * Applies a simple CSS filter list (grayscale, sepia, saturate, contrast, brightness) to the pixels already
 * drawn. Safari has no canvas `ctx.filter`, so without this the live preview shows the filter but the
 * saved photo doesn't.
 */
export function applyCssFilterByHand(ctx: CanvasRenderingContext2D, w: number, h: number, css: string) {
    const ops = [...css.matchAll(/(grayscale|sepia|saturate|contrast|brightness)\(([\d.]+)\)/g)].map(m => [m[1], parseFloat(m[2])] as const);
    if (ops.length === 0) return;
    const img = ctx.getImageData(0, 0, w, h);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
        let r = d[i], g = d[i + 1], b = d[i + 2];
        for (const [op, v] of ops) {
            if (op === 'brightness') { r *= v; g *= v; b *= v; }
            else if (op === 'contrast') { r = (r - 128) * v + 128; g = (g - 128) * v + 128; b = (b - 128) * v + 128; }
            else if (op === 'grayscale' || op === 'saturate') {
                // grayscale(a) is saturate(1 - a)
                const s = op === 'grayscale' ? 1 - Math.min(1, v) : v;
                const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
                r = l + (r - l) * s; g = l + (g - l) * s; b = l + (b - l) * s;
            } else if (op === 'sepia') {
                const a = Math.min(1, v);
                const sr = 0.393 * r + 0.769 * g + 0.189 * b, sg = 0.349 * r + 0.686 * g + 0.168 * b, sb = 0.272 * r + 0.534 * g + 0.131 * b;
                r += (sr - r) * a; g += (sg - g) * a; b += (sb - b) * a;
            }
            // CSS clamps after every step of the chain
            r = r < 0 ? 0 : r > 255 ? 255 : r; g = g < 0 ? 0 : g > 255 ? 255 : g; b = b < 0 ? 0 : b > 255 ? 255 : b;
        }
        d[i] = r; d[i + 1] = g; d[i + 2] = b;
    }
    ctx.putImageData(img, 0, 0);
}
