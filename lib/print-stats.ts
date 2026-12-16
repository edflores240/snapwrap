/** Print statistics for the desktop app: one record per print job, summarised for the Settings page. */

export interface PrintRecord {
    /** When the job was sent (ms since 1970) */
    at: number;
    /** Copies in the job (prints on paper) */
    copies: number;
    printer: string | null;
    /** The event (slug) it was printed for, if any */
    event: string | null;
    /** Time to hand the job to the printer */
    sendMs: number | null;
    /** Time from sending until the printer's queue was empty (null when the system can't say) */
    printMs: number | null;
    ok: boolean;
}

export type StatsRange = 'today' | '7d' | 'all';

export interface PrintSummary {
    prints: number;
    jobs: number;
    failed: number;
    avgPrintMs: number | null;
    fastestMs: number | null;
    slowestMs: number | null;
    /** Prints in the 60 minutes before now */
    lastHour: number;
    /** Prints divided by the number of hours in which something was printed */
    perActiveHour: number | null;
    bestHour: { hour: number; prints: number } | null;
    /** Prints by hour of the day (local time), 24 entries */
    byHour: number[];
    events: { name: string; prints: number }[];
    printers: { name: string; prints: number; avgPrintMs: number | null }[];
}

const mean = (xs: number[]) => xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;

export function summarize(records: PrintRecord[], now: number, range: StatsRange): PrintSummary {
    const startOfToday = new Date(now); startOfToday.setHours(0, 0, 0, 0);
    const from = range === 'today' ? startOfToday.getTime() : range === '7d' ? now - 7 * 86_400_000 : -Infinity;
    const inRange = records.filter(r => r.at >= from && r.at <= now);
    const done = inRange.filter(r => r.ok);
    const times = done.flatMap(r => r.printMs === null ? [] : [r.printMs]);

    const byHour = new Array<number>(24).fill(0);
    const hourSlots = new Set<number>();
    for (const r of done) { byHour[new Date(r.at).getHours()] += r.copies; hourSlots.add(Math.floor(r.at / 3_600_000)); }
    const prints = done.reduce((n, r) => n + r.copies, 0);
    let bestHour: PrintSummary['bestHour'] = null;
    byHour.forEach((n, hour) => { if (n > 0 && (!bestHour || n > bestHour.prints)) bestHour = { hour, prints: n }; });

    const group = (key: (r: PrintRecord) => string) => {
        const map = new Map<string, PrintRecord[]>();
        for (const r of done) { const k = key(r); map.set(k, [...(map.get(k) ?? []), r]); }
        return [...map.entries()];
    };
    const copies = (rs: PrintRecord[]) => rs.reduce((n, r) => n + r.copies, 0);

    return {
        prints,
        jobs: done.length,
        failed: inRange.length - done.length,
        avgPrintMs: mean(times),
        fastestMs: times.length ? Math.min(...times) : null,
        slowestMs: times.length ? Math.max(...times) : null,
        lastHour: done.filter(r => r.at > now - 3_600_000).reduce((n, r) => n + r.copies, 0),
        perActiveHour: hourSlots.size ? prints / hourSlots.size : null,
        bestHour,
        byHour,
        events: group(r => r.event ?? 'No event').map(([name, rs]) => ({ name, prints: copies(rs) })).sort((a, b) => b.prints - a.prints),
        printers: group(r => r.printer ?? 'System default').map(([name, rs]) => ({
            name, prints: copies(rs), avgPrintMs: mean(rs.flatMap(r => r.printMs === null ? [] : [r.printMs])),
        })).sort((a, b) => b.prints - a.prints),
    };
}
