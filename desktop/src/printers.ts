/** "Printers" that save a file or open a dialog instead of printing. Never offered, never used, in a booth. */
const VIRTUAL = /pdf|xps|onenote|\bfax\b|document writer|save to|print to file/i;

export function isVirtualPrinter(p: { name: string; displayName?: string }): boolean {
    return VIRTUAL.test(p.name) || VIRTUAL.test(p.displayName ?? '');
}

export type PrinterState = { state: 'ready' } | { state: 'offline' } | { state: 'attention'; note: string };

/**
 * Whether a printer can be used right now, from the CUPS data macOS and Linux give (a state and a list of reasons).
 * Warnings such as "ink is low" are not a problem; the printer still prints. Null when the system gives no such data.
 */
export function printerState(info: { options?: Record<string, string> }): PrinterState | null {
    const o = info.options ?? {};
    if (o['printer-state'] === undefined) return null;
    const reasons = (o['printer-state-reasons'] || 'none').split(',').map((r) => r.trim());
    const has = (re: RegExp) => reasons.some((r) => re.test(r) && !/-(warning|report)$/.test(r));
    if (reasons.some((r) => /^(offline-report|shutdown|connecting-to-device)/.test(r))) return { state: 'offline' };
    if (has(/^paused/)) return { state: 'attention', note: 'Paused' };
    if (has(/^media-jam/)) return { state: 'attention', note: 'Paper jam' };
    if (has(/^(media-empty|media-needed)/)) return { state: 'attention', note: 'Out of paper' };
    if (has(/^(marker-supply-empty|toner-empty)/)) return { state: 'attention', note: 'Out of ink' };
    if (has(/^(cover-open|door-open)/)) return { state: 'attention', note: 'Cover open' };
    if (o['printer-state'] === '5') return { state: 'attention', note: 'Stopped' };
    if (o['printer-is-accepting-jobs'] === 'false') return { state: 'attention', note: 'Not accepting jobs' };
    return { state: 'ready' };
}

/** Windows: Get-Printer's PrinterStatus numbers (0 normal, 1 paused, 4 paper jam, 5 paper out, 8 offline, 13 not available ...) */
export function windowsPrinterState(row: { PrinterStatus?: unknown; WorkOffline?: unknown }): PrinterState {
    if (row.WorkOffline === true) return { state: 'offline' };
    switch (Number(row.PrinterStatus)) {
        case 8: case 13: case 24: return { state: 'offline' };
        case 1: return { state: 'attention', note: 'Paused' };
        case 4: return { state: 'attention', note: 'Paper jam' };
        case 5: case 7: return { state: 'attention', note: 'Out of paper' };
        case 19: return { state: 'attention', note: 'Out of ink' };
        case 23: return { state: 'attention', note: 'Cover open' };
        case 2: case 21: return { state: 'attention', note: 'Needs attention' };
        default: return { state: 'ready' };
    }
}

/** The output of `Get-Printer | Select Name,PrinterStatus,WorkOffline | ConvertTo-Json` (one printer comes back as a single object) */
export function parseWindowsPrinters(text: string): Map<string, PrinterState> {
    const out = new Map<string, PrinterState>();
    try {
        const parsed: unknown = JSON.parse(text);
        for (const row of Array.isArray(parsed) ? parsed : [parsed]) {
            if (row && typeof row === 'object' && typeof (row as { Name?: unknown }).Name === 'string') out.set((row as { Name: string }).Name, windowsPrinterState(row as object));
        }
    } catch { /* no usable answer: no indicator */ }
    return out;
}

export type PreferencesAction = { kind: 'run'; file: string; args: string[] } | { kind: 'open'; url: string } | { kind: 'dialog'; printer: string };

/**
 * How to show a printer's own settings window (paper type, quality and the rest live in the driver). The name is only
 * ever passed as an argument or URL-encoded, never through a shell.
 */
export function preferencesAction(platform: string, printer: string | null): PreferencesAction {
    if (platform === 'win32') {
        return printer
            ? { kind: 'run', file: 'rundll32.exe', args: ['printui.dll,PrintUIEntry', '/e', '/n', printer] }
            : { kind: 'open', url: 'ms-settings:printers' };
    }
    // macOS and Linux have no separate driver dialog: the system print dialog (paper type, quality, ...) is the place
    if (printer) return { kind: 'dialog', printer };
    if (platform === 'darwin') return { kind: 'open', url: 'x-apple.systempreferences:com.apple.preference.printfax' };
    return { kind: 'open', url: 'http://localhost:631/printers/' };
}
