'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { addDays, parseYmd, ymd } from '@/lib/booking';

/**
 * Month grid used by both the public booking page and the admin bookings page.
 * Colours come from CSS variables so each surface themes it (--bk-ink, --bk-muted, --bk-line,
 * --bk-accent, --bk-accent-ink, --bk-hover).
 */
export interface MonthCalendarProps {
    month: Date;                              // any day inside the month shown
    onMonthChange: (d: Date) => void;
    selected?: string | null;
    onSelect?: (day: string) => void;
    isDisabled?: (day: string) => boolean;    // greyed out, not clickable
    markers?: Record<string, { count: number; tone?: 'pending' | 'confirmed' | 'other' }>;
    minMonth?: Date;
    maxMonth?: Date;
}

const WEEK = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const TONE: Record<string, string> = { pending: '#F59E0B', confirmed: '#22C55E', other: '#94A3B8' };

export default function MonthCalendar({ month, onMonthChange, selected, onSelect, isDisabled, markers, minMonth, maxMonth }: MonthCalendarProps) {
    const first = new Date(month.getFullYear(), month.getMonth(), 1);
    const gridStart = addDays(first, -first.getDay());
    const days = Array.from({ length: 42 }, (_, i) => addDays(gridStart, i));
    // Drop a trailing blank week
    const rows = days[35].getMonth() === first.getMonth() ? 6 : 5;
    const today = ymd(new Date());

    const prev = new Date(first.getFullYear(), first.getMonth() - 1, 1);
    const next = new Date(first.getFullYear(), first.getMonth() + 1, 1);
    const canPrev = !minMonth || prev >= new Date(minMonth.getFullYear(), minMonth.getMonth(), 1);
    const canNext = !maxMonth || next <= new Date(maxMonth.getFullYear(), maxMonth.getMonth(), 1);

    return (
        <div style={{ color: 'var(--bk-ink)' }}>
            <div className="flex items-center justify-between mb-3">
                <button type="button" aria-label="Previous month" disabled={!canPrev}
                    onClick={() => onMonthChange(prev)}
                    className="w-9 h-9 rounded-full flex items-center justify-center transition-colors disabled:opacity-30 hover:[background:var(--bk-hover)] active:scale-95">
                    <ChevronLeft className="w-4 h-4" />
                </button>
                <p className="text-sm font-semibold" aria-live="polite">
                    {first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
                </p>
                <button type="button" aria-label="Next month" disabled={!canNext}
                    onClick={() => onMonthChange(next)}
                    className="w-9 h-9 rounded-full flex items-center justify-center transition-colors disabled:opacity-30 hover:[background:var(--bk-hover)] active:scale-95">
                    <ChevronRight className="w-4 h-4" />
                </button>
            </div>

            <div className="grid grid-cols-7 mb-1">
                {WEEK.map((w, i) => (
                    <div key={i} className="text-center text-[11px] font-medium py-1" style={{ color: 'var(--bk-muted)' }}>{w}</div>
                ))}
            </div>

            <div className="grid grid-cols-7 gap-y-1">
                {days.slice(0, rows * 7).map((d) => {
                    const key = ymd(d);
                    const inMonth = d.getMonth() === first.getMonth();
                    const disabled = !inMonth || (isDisabled ? isDisabled(key) : false);
                    const isSel = selected === key;
                    const marker = markers?.[key];
                    return (
                        <div key={key} className="flex justify-center">
                            <button
                                type="button"
                                disabled={disabled || !onSelect}
                                onClick={() => onSelect?.(key)}
                                aria-label={d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}
                                aria-pressed={isSel}
                                className="relative w-10 h-10 sm:w-11 sm:h-11 rounded-full text-sm tabular-nums transition-[background-color,transform] duration-150 enabled:active:scale-95 enabled:hover:[background:var(--bk-hover)] disabled:cursor-default"
                                style={{
                                    visibility: inMonth ? 'visible' : 'hidden',
                                    background: isSel ? 'var(--bk-accent)' : undefined,
                                    color: isSel ? 'var(--bk-accent-ink)' : disabled ? 'var(--bk-muted)' : 'var(--bk-ink)',
                                    opacity: disabled && !isSel ? 0.4 : 1,
                                    fontWeight: key === today || isSel ? 700 : 500,
                                    textDecoration: disabled && inMonth && !markers ? 'line-through' : undefined,
                                    boxShadow: key === today && !isSel ? 'inset 0 0 0 1.5px var(--bk-line)' : undefined,
                                }}
                            >
                                {d.getDate()}
                                {marker && (
                                    <span className="absolute bottom-1 left-1/2 -translate-x-1/2 flex gap-0.5">
                                        <span className="w-1.5 h-1.5 rounded-full" style={{ background: isSel ? 'var(--bk-accent-ink)' : TONE[marker.tone ?? 'other'] }} />
                                        {marker.count > 1 && <span className="w-1.5 h-1.5 rounded-full" style={{ background: isSel ? 'var(--bk-accent-ink)' : TONE[marker.tone ?? 'other'] }} />}
                                    </span>
                                )}
                            </button>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}

export { parseYmd };
