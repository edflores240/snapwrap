// Shared booking types + helpers. All public access goes through the SECURITY DEFINER RPCs
// (see supabase/migrations/20261212000000_bookings.sql) — the browser never reads the table anonymously.

export type BookingStatus = 'pending' | 'confirmed' | 'declined' | 'cancelled' | 'completed';

export interface BookingSettings {
    enabled: boolean;
    autoConfirm: boolean;
    weekdays: number[];        // 0 = Sunday
    blackout: string[];        // YYYY-MM-DD
    minNoticeDays: number;
    maxAdvanceDays: number;
    maxPerDay: number;
    requirePhone: boolean;
    intro: string;
}

export const DEFAULT_BOOKING_SETTINGS: BookingSettings = {
    enabled: false,
    autoConfirm: false,
    weekdays: [0, 1, 2, 3, 4, 5, 6],
    blackout: [],
    minNoticeDays: 2,
    maxAdvanceDays: 365,
    maxPerDay: 1,
    requirePhone: false,
    intro: '',
};

export function normalizeBookingSettings(raw: unknown): BookingSettings {
    const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<BookingSettings>;
    const num = (v: unknown, d: number, lo: number, hi: number) => {
        const n = typeof v === 'number' ? v : Number(v);
        return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : d;
    };
    return {
        enabled: r.enabled === true,
        autoConfirm: r.autoConfirm === true,
        weekdays: Array.isArray(r.weekdays)
            ? r.weekdays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
            : DEFAULT_BOOKING_SETTINGS.weekdays,
        blackout: Array.isArray(r.blackout) ? r.blackout.filter((d) => typeof d === 'string') : [],
        minNoticeDays: num(r.minNoticeDays, 2, 0, 365),
        maxAdvanceDays: num(r.maxAdvanceDays, 365, 1, 730),
        maxPerDay: num(r.maxPerDay, 1, 1, 20),
        requirePhone: r.requirePhone === true,
        intro: typeof r.intro === 'string' ? r.intro.slice(0, 600) : '',
    };
}

export interface BookingRow {
    id: string;
    public_token: string;
    service_id: string | null;
    service_title: string | null;
    event_date: string;          // YYYY-MM-DD
    start_time: string | null;   // HH:MM:SS
    event_type: string | null;
    guest_count: number | null;
    location: string | null;
    client_name: string;
    client_email: string;
    client_phone: string | null;
    message: string | null;
    owner_notes: string | null;
    status: BookingStatus;
    source: 'public' | 'manual';
    event_id: string | null;
    created_at: string;
}

export const STATUS_LABEL: Record<BookingStatus, string> = {
    pending: 'Pending',
    confirmed: 'Confirmed',
    declined: 'Declined',
    cancelled: 'Cancelled',
    completed: 'Completed',
};

// ── Dates (local, never via toISOString which shifts the day across timezones) ──
export function ymd(d: Date): string {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function parseYmd(s: string): Date {
    const [y, m, d] = s.split('-').map(Number);
    return new Date(y, (m || 1) - 1, d || 1);
}
export function addDays(d: Date, n: number): Date {
    const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    x.setDate(x.getDate() + n);
    return x;
}
export function formatLongDate(s: string): string {
    return parseYmd(s).toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
}
export function formatShortDate(s: string): string {
    return parseYmd(s).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}
export function formatTime(t: string | null): string {
    if (!t) return '';
    const [h, m] = t.split(':').map(Number);
    const d = new Date(2000, 0, 1, h, m || 0);
    return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

/** Friendly message for the error codes raised by submit_booking. */
export function bookingErrorMessage(raw: string | undefined | null): string {
    const m = (raw || '').toLowerCase();
    if (m.includes('bookings_closed')) return 'This business is not taking online bookings right now.';
    if (m.includes('date_unavailable')) return 'That date was just taken or is not available. Please pick another date.';
    if (m.includes('date_out_of_range')) return 'That date is outside the booking window.';
    if (m.includes('too_many_requests')) return 'Too many requests from this email. Please try again tomorrow or contact the business directly.';
    if (m.includes('duplicate')) return 'You already have a request for this date.';
    if (m.includes('invalid_email')) return 'Please enter a valid email address.';
    if (m.includes('invalid_name')) return 'Please enter your name.';
    if (m.includes('phone_required')) return 'A phone number is required.';
    if (m.includes('invalid') || m.includes('too_long')) return 'Some details look invalid. Please check the form.';
    return 'Something went wrong. Please try again.';
}

// ── Calendar file (.ics) for the client ─────────────────────────────────────
const icsEscape = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

export function buildIcs(opts: {
    uid: string; title: string; date: string; startTime?: string | null; location?: string | null; description?: string;
}): string {
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    const day = opts.date.replace(/-/g, '');
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//SnapWrap//Booking//EN', 'BEGIN:VEVENT', `UID:${opts.uid}@snapwrap`, `DTSTAMP:${stamp}`];
    if (opts.startTime) {
        const t = opts.startTime.slice(0, 5).replace(':', '') + '00';
        const [h, m] = opts.startTime.split(':').map(Number);
        const end = String(Math.min(23, (h || 0) + 3)).padStart(2, '0') + String(m || 0).padStart(2, '0') + '00';
        lines.push(`DTSTART:${day}T${t}`, `DTEND:${day}T${end}`);
    } else {
        const next = ymd(addDays(parseYmd(opts.date), 1)).replace(/-/g, '');
        lines.push(`DTSTART;VALUE=DATE:${day}`, `DTEND;VALUE=DATE:${next}`);
    }
    lines.push(`SUMMARY:${icsEscape(opts.title)}`);
    if (opts.location) lines.push(`LOCATION:${icsEscape(opts.location)}`);
    if (opts.description) lines.push(`DESCRIPTION:${icsEscape(opts.description)}`);
    lines.push('END:VEVENT', 'END:VCALENDAR');
    return lines.join('\r\n');
}

export function downloadIcs(filename: string, ics: string) {
    const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}
