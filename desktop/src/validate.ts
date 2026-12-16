/**
 * Everything the web page sends to the app is untrusted: it is checked here before anything happens.
 * The shapes mirror lib/desktop.ts in the website (change both together).
 */
import { safeEventFolder } from './photo-backup.ts';
import { isFtpPort } from './settings-store.ts';

export const MAX_PRINT_HTML_BYTES = 40 * 1024 * 1024;
const MIN_MM = 20;
const MAX_MM = 1000;

/** printer: the event's own printer; without it the computer's chosen printer is used */
export interface PrintJob { html: string; widthMm: number; heightMm: number; copies: number; printer?: string }
/** currentPin proves the operator is the one changing settings once an exit PIN exists */
export interface SettingsPatch { printer?: string | null; kiosk?: boolean; exitPin?: string | null; currentPin?: string; ftpEnabled?: boolean; ftpPort?: number; ftpNewPassword?: boolean }

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const validMm = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= MIN_MM && v <= MAX_MM;

export function parsePrintJob(raw: unknown): PrintJob | null {
    if (!isObject(raw)) return null;
    const { html, widthMm, heightMm } = raw;
    const copies = raw.copies === undefined ? 1 : raw.copies;
    if (typeof html !== 'string' || html.length === 0 || Buffer.byteLength(html) > MAX_PRINT_HTML_BYTES) return null;
    if (!validMm(widthMm) || !validMm(heightMm)) return null;
    if (typeof copies !== 'number' || !Number.isInteger(copies) || copies < 1 || copies > 99) return null;
    const printer = raw.printer;
    if (printer !== undefined && printer !== null && !(typeof printer === 'string' && printer.length > 0 && printer.length <= 200)) return null;
    return { html, widthMm, heightMm, copies, ...(typeof printer === 'string' ? { printer } : {}) };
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
        } else if (key === 'ftpEnabled' || key === 'ftpNewPassword') {
            if (typeof value !== 'boolean') return null;
            out[key] = value;
        } else if (key === 'ftpPort') {
            if (!isFtpPort(value)) return null;
            out.ftpPort = value;
        } else if (key === 'exitPin') {
            if (value !== null && !(typeof value === 'string' && /^\d{4}$/.test(value))) return null;
            out.exitPin = value as string | null;
        } else if (key === 'currentPin') {
            if (!(typeof value === 'string' && /^\d{4}$/.test(value))) return null;
            out.currentPin = value;
        } else {
            return null;
        }
    }
    return out;
}

const MAX_EVENT_JSON_BYTES = 5 * 1024 * 1024;

export function parsePrepareRequest(raw: unknown): { slug: string; event: Record<string, unknown> } | null {
    if (!isObject(raw)) return null;
    const slug = safeEventFolder(raw.slug);
    const event = raw.event;
    if (!slug || !isObject(event) || event.slug !== raw.slug) return null;
    let size: number;
    try { size = Buffer.byteLength(JSON.stringify(event)); } catch { return null; }
    return size > MAX_EVENT_JSON_BYTES ? null : { slug, event };
}

export function parsePhotoBackup(raw: unknown): { slug: string; fileName: string; bytes: Uint8Array } | null {
    if (!isObject(raw) || typeof raw.slug !== 'string' || typeof raw.fileName !== 'string') return null;
    const b = raw.bytes;
    const bytes = b instanceof Uint8Array ? b : b instanceof ArrayBuffer ? new Uint8Array(b) : null;
    return bytes ? { slug: raw.slug, fileName: raw.fileName, bytes } : null;
}
