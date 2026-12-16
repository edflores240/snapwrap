import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

/** One finished print job (the page's `PrintRecord` in lib/print-stats.ts has the same shape) */
export interface PrintRecord {
    at: number;
    copies: number;
    printer: string | null;
    event: string | null;
    sendMs: number | null;
    printMs: number | null;
    ok: boolean;
}

const num = (v: unknown, max: number): number | null | undefined =>
    v === null || v === undefined ? null : typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max ? v : undefined;
const str = (v: unknown): string | null | undefined =>
    v === null || v === undefined ? null : typeof v === 'string' && v.length <= 200 ? v : undefined;

/** A record sent by the page; null when it is not a valid one */
export function parseRecord(raw: unknown): PrintRecord | null {
    if (typeof raw !== 'object' || raw === null) return null;
    const r = raw as Record<string, unknown>;
    if (typeof r.at !== 'number' || !Number.isFinite(r.at) || r.at < 0) return null;
    if (typeof r.copies !== 'number' || !Number.isInteger(r.copies) || r.copies < 1 || r.copies > 100) return null;
    if (typeof r.ok !== 'boolean') return null;
    const printer = str(r.printer), event = str(r.event);
    const sendMs = num(r.sendMs, 86_400_000), printMs = num(r.printMs, 86_400_000);
    if (printer === undefined || event === undefined || sendMs === undefined || printMs === undefined) return null;
    return { at: r.at, copies: r.copies, printer, event, sendMs, printMs, ok: r.ok };
}



const KEEP = 5000;

/** Print records on this computer in one small JSON file (newest 5000), written atomically */
export function createStatsStore(filePath: string) {
    const read = (): PrintRecord[] => {
        try {
            const raw = JSON.parse(readFileSync(filePath, 'utf8'));
            return Array.isArray(raw) ? raw.flatMap((r) => { const p = parseRecord(r); return p ? [p] : []; }) : [];
        } catch { return []; }
    };
    return {
        list: read,
        add(record: PrintRecord) {
            const next = [...read(), record].slice(-KEEP);
            mkdirSync(dirname(filePath), { recursive: true });
            const tmp = filePath + '.tmp';
            writeFileSync(tmp, JSON.stringify(next));
            renameSync(tmp, filePath);
        },
    };
}
