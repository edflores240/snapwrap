// The colours derived from an event's accent: used by the booth's big buttons and the welcome preview.

/** Hue, saturation and lightness (0-360, 0-100, 0-100) of a #rrggbb colour */
export function hexToHSL(hex: string): { h: number; s: number; l: number } {
    const r = parseInt(hex.slice(1, 3), 16) / 255;
    const g = parseInt(hex.slice(3, 5), 16) / 255;
    const b = parseInt(hex.slice(5, 7), 16) / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let h = 0, s = 0;
    const l = (max + min) / 2;
    if (max !== min) {
        const d = max - min;
        s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
        switch (max) {
            case r: h = ((g - b) / d + (g < b ? 6 : 0)) / 6; break;
            case g: h = ((b - r) / d + 2) / 6; break;
            case b: h = ((r - g) / d + 4) / 6; break;
        }
    }
    return { h: Math.round(h * 360), s: Math.round(s * 100), l: Math.round(l * 100) };
}

/** The gradient and glow of the booth's main buttons for an accent colour */
export function themeButton(accent: string): { background: string; boxShadow: string } {
    const hsl = hexToHSL(accent);
    return {
        background: `linear-gradient(135deg, ${accent}, hsl(${(hsl.h + 30) % 360}, ${hsl.s}%, ${hsl.l}%))`,
        boxShadow: `0 10px 40px ${accent}40`,
    };
}
