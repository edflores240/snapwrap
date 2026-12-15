/**
 * Everything the web page sends to the app is untrusted: it is checked here before anything happens.
 * The shapes mirror lib/desktop.ts in the website (change both together).
 */
export const MAX_PRINT_HTML_BYTES = 40 * 1024 * 1024;
const MIN_MM = 20;
const MAX_MM = 1000;

export interface PrintJob { html: string; widthMm: number; heightMm: number }
export interface SettingsPatch { printer?: string | null; kiosk?: boolean; exitPin?: string | null }

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const validMm = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= MIN_MM && v <= MAX_MM;

export function parsePrintJob(raw: unknown): PrintJob | null {
    if (!isObject(raw)) return null;
    const { html, widthMm, heightMm } = raw;
    if (typeof html !== 'string' || html.length === 0 || html.length > MAX_PRINT_HTML_BYTES) return null;
    if (!validMm(widthMm) || !validMm(heightMm)) return null;
    return { html, widthMm, heightMm };
}

export function parseSettingsPatch(raw: unknown): SettingsPatch | null {
    if (!isObject(raw)) return null;
    const out: SettingsPatch = {};
    for (const [key, value] of Object.entries(raw)) {
        if (key === 'printer') {
            if (value !== null && !(typeof value === 'string' && value.length > 0 && value.length <= 200)) return null;
            out.printer = value as string | null;
        } else if (key === 'kiosk') {
            if (typeof value !== 'boolean') return null;
            out.kiosk = value;
        } else if (key === 'exitPin') {
            if (value !== null && !(typeof value === 'string' && /^\d{4}$/.test(value))) return null;
            out.exitPin = value as string | null;
        } else {
            return null;
        }
    }
    return out;
}
