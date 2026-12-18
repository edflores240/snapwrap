// Colours for the "Event colours" welcome look: the event's own scheme, with text that stays readable on it.
// Self-contained on purpose (no other imports) so a test can load it directly.
import type { ColorScheme } from './event-theme';

const channel = (hex: string, i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) || 0;
const linear = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); };
const isHex = (hex: string) => /^#[0-9a-f]{6}$/i.test(hex);
const luminance = (hex: string) => 0.2126 * linear(channel(hex, 0)) + 0.7152 * linear(channel(hex, 1)) + 0.0722 * linear(channel(hex, 2));

/** WCAG contrast ratio of two #rrggbb colours, 1 to 21. Anything that is not #rrggbb gives 1. */
export function contrastRatio(a: string, b: string): number {
    if (!isHex(a) || !isHex(b)) return 1;
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
}

/** Black or white, whichever reads better on `hex` */
export const inkOn = (hex: string) => (contrastRatio('#000000', hex) >= contrastRatio('#ffffff', hex) ? '#000000' : '#ffffff');

export function brandColors(scheme: ColorScheme): { background: string; ink: string; accent: string } {
    const ink = inkOn(scheme.secondary);
    return { background: scheme.secondary, ink, accent: contrastRatio(scheme.primary, scheme.secondary) >= 3 ? scheme.primary : ink };
}
