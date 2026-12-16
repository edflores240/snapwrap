'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { getDesktop } from '@/lib/desktop';
import { summarize, type PrintRecord, type StatsRange } from '@/lib/print-stats';
import { useNow } from '@/lib/use-now';

const RANGES: { id: StatsRange; label: string }[] = [{ id: 'today', label: 'Today' }, { id: '7d', label: 'Last 7 days' }, { id: 'all', label: 'All time' }];

/** 40000 → "40 s", 95000 → "1 min 35 s"; a dash when unknown */
export function formatDuration(ms: number | null): string {
    if (ms === null) return '–';
    const s = Math.round(ms / 1000);
    if (s < 60) return `${s} s`;
    const m = Math.floor(s / 60), rest = s % 60;
    return rest === 0 ? `${m} min` : `${m} min ${rest} s`;
}

const hourLabel = (h: number) => `${h % 12 === 0 ? 12 : h % 12}${h < 12 ? 'am' : 'pm'}`;

function Tile({ label, value, hint }: { label: string; value: string; hint?: string }) {
    return (
        <div className="rounded-xl border border-[var(--sw-line)] bg-[var(--sw-surface)] p-4">
            <p className="text-xs font-medium text-[var(--sw-muted)]">{label}</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-[var(--sw-ink)]">{value}</p>
            {hint && <p className="mt-1 text-xs text-[var(--sw-muted)]">{hint}</p>}
        </div>
    );
}

/** How much this computer prints and how fast: from the print jobs the desktop app has recorded. With `event` (its slug): only that event's prints. */
export default function PrintStats({ event }: { event?: string }) {
    const desktop = getDesktop();
    const [records, setRecords] = useState<PrintRecord[] | null>(null);
    const [range, setRange] = useState<StatsRange>('today');
    const now = useNow(30_000);

    useEffect(() => {
        if (!desktop?.stats) return;
        let live = true;
        const load = () => { desktop.stats!.list().then(r => { if (live) setRecords(r); }).catch(() => { }); };
        load();
        const timer = setInterval(load, 10_000);
        window.addEventListener('focus', load);
        return () => { live = false; clearInterval(timer); window.removeEventListener('focus', load); };
    }, [desktop]);

    const s = useMemo(() => records ? summarize(event ? records.filter(r => r.event === event) : records, now, range) : null, [records, now, range, event]);

    if (!desktop?.stats) {
        return <p className="text-sm text-[var(--sw-muted)]">Print statistics are kept on the booth computer. Open this page in the SnapWrap desktop app on that computer (this needs the latest version of the app).</p>;
    }
    if (!s) return <p className="text-sm text-[var(--sw-muted)]">Loading…</p>;

    const peak = Math.max(1, ...s.byHour);
    return (
        <div className="space-y-5">
            <div className="flex flex-wrap gap-2" role="group" aria-label="Time range">
                {RANGES.map(r => (
                    <button key={r.id} onClick={() => setRange(r.id)} aria-pressed={range === r.id}
                        className={`h-9 rounded-full px-4 text-sm font-semibold transition-colors ${range === r.id ? 'bg-[var(--sw-ink)] text-[var(--sw-surface)]' : 'border border-[var(--sw-line)] text-[var(--sw-ink)]'}`}>{r.label}</button>
                ))}
            </div>

            {s.prints === 0 && s.failed === 0 ? (
                <p className="rounded-xl border border-dashed border-[var(--sw-line)] p-6 text-center text-sm text-[var(--sw-muted)]">Nothing printed in this time yet. Prints from the booth appear here as they happen.</p>
            ) : (
                <>
                    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                        <Tile label="Prints" value={String(s.prints)} hint={`${s.jobs} print job${s.jobs === 1 ? '' : 's'}`} />
                        <Tile label="Average time per print" value={formatDuration(s.avgPrintMs)} hint={s.avgPrintMs === null ? 'The printer does not report when it finishes' : `Fastest ${formatDuration(s.fastestMs)} · slowest ${formatDuration(s.slowestMs)}`} />
                        <Tile label="Prints in the last hour" value={String(s.lastHour)} />
                        <Tile label="Per hour when printing" value={s.perActiveHour === null ? '–' : (Math.round(s.perActiveHour * 10) / 10).toString()} hint={s.bestHour ? `Busiest: ${hourLabel(s.bestHour.hour)} (${s.bestHour.prints})` : undefined} />
                    </div>
                    {s.failed > 0 && <p role="status" className="text-sm font-medium text-red-600">{s.failed} print{s.failed === 1 ? '' : 's'} did not go through.</p>}

                    <div>
                        <p className="mb-2 text-xs font-medium text-[var(--sw-muted)]">Prints by hour of the day</p>
                        <div className="flex h-24 items-end gap-1" role="img" aria-label={`Prints by hour of the day. ${s.bestHour ? `Busiest hour ${hourLabel(s.bestHour.hour)} with ${s.bestHour.prints}.` : ''}`}>
                            {s.byHour.map((n, h) => (
                                <div key={h} className="flex h-full flex-1 flex-col justify-end" title={`${hourLabel(h)}: ${n}`}>
                                    <div className="w-full rounded-t bg-[var(--sw-ink)]" style={{ height: `${(n / peak) * 100}%`, minHeight: n > 0 ? 3 : 0, opacity: n > 0 ? 1 : 0.1 }} />
                                </div>
                            ))}
                        </div>
                        <div className="mt-1 flex justify-between text-[10px] text-[var(--sw-muted)]"><span>12am</span><span>6am</span><span>12pm</span><span>6pm</span><span>11pm</span></div>
                    </div>

                    <div className="grid gap-5 md:grid-cols-2">
                        {!event && <Breakdown title="By event" rows={s.events.map(e => ({ name: e.name, prints: e.prints }))} />}
                        <Breakdown title="By printer" rows={s.printers.map(p => ({ name: p.name, prints: p.prints, note: p.avgPrintMs === null ? undefined : `avg ${formatDuration(p.avgPrintMs)}` }))} />
                    </div>
                </>
            )}
            <p className="text-xs text-[var(--sw-muted)]">Time per print runs from sending until the printer&apos;s queue is empty. Kept on this computer only (the latest 5,000 jobs).{event ? ' Only prints made from this computer count.' : ''}</p>
        </div>
    );
}

function Breakdown({ title, rows }: { title: string; rows: { name: string; prints: number; note?: string }[] }) {
    if (rows.length === 0) return null;
    return (
        <div>
            <p className="mb-2 text-xs font-medium text-[var(--sw-muted)]">{title}</p>
            <ul className="divide-y divide-[var(--sw-line)] border-y border-[var(--sw-line)]">
                {rows.slice(0, 8).map(r => (
                    <li key={r.name} className="flex items-center justify-between gap-3 py-2 text-sm">
                        <span className="min-w-0 truncate text-[var(--sw-ink)]">{r.name}</span>
                        <span className="shrink-0 tabular-nums text-[var(--sw-muted)]">{r.prints}{r.note ? ` · ${r.note}` : ''}</span>
                    </li>
                ))}
            </ul>
        </div>
    );
}
