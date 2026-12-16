import { BrowserWindow } from 'electron';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { PrintJob } from './validate.ts';
import { isVirtualPrinter } from './printers.ts';
import { withDeadline } from './deadline.ts';
import { pagePrintOptions } from './print-options.ts';

export interface PrinterInfo { name: string; displayName: string }
export type PrintResult = { ok: true; /** The printer that took the job (null: not known), so its queue can be watched */ printer?: string | null; /** Ids of the jobs already in its queue before ours (null: not known) */ before?: string[] | null } | { ok: false; error: 'printer_missing' | 'invalid' | 'failed'; message: string };

export interface PrinterDeps {
    listPrinters(): Promise<PrinterInfo[]>;
    /** The printer the operator chose, or null for the system default */
    getPrinterName(): string | null;
    /** The printer's queue just before a job goes in (the system default when null), to tell our job from old ones */
    snapshotQueue?(printer: string | null): Promise<{ printer: string | null; ids: string[] | null }>;
    /** Tests only: write each job as a PDF here instead of printing */
    pdfDir?: string;
}

const LOAD_TIMEOUT_MS = 30_000;
/** One job, from first byte to the printer accepting it. A stuck job must not block the ones behind it. */
const JOB_DEADLINE_MS = Number(process.env.SNAPWRAP_TEST_PRINT_DEADLINE_MS) || 90_000;

const failed = (message: string): PrintResult => ({ ok: false, error: 'failed', message });

/**
 * Silent printing: each job is shown in a hidden window at the exact paper size, then sent to the chosen
 * printer with no dialog. Jobs run one after another, so a double tap never overlaps two prints.
 */
export function createPrinter(deps: PrinterDeps) {
    let chain: Promise<unknown> = Promise.resolve();
    let counter = 0;

    async function run(job: PrintJob, win: BrowserWindow): Promise<PrintResult> {
        const wanted = job.printer ?? deps.getPrinterName();
        if (wanted) {
            const known = (await deps.listPrinters()).filter((p) => !isVirtualPrinter(p));
            // Never fall back to another printer: a photo on the wrong printer is worse than an error
            if (!known.some((p) => p.name === wanted)) {
                return { ok: false, error: 'printer_missing', message: `Printer not found: ${wanted}. Choose another in the printer settings.` };
            }
        }

        // A file, not a data: URL, so a job of many megabytes loads reliably
        const dir = mkdtempSync(join(tmpdir(), 'snapwrap-job-'));
        try {
            const file = join(dir, 'job.html');
            writeFileSync(file, job.html);
            win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
            win.webContents.on('will-navigate', (e) => e.preventDefault());
            await win.loadFile(file);

            const ready = win.webContents.executeJavaScript(`Promise.all([...document.images].map(i => i.complete ? null : new Promise(d => { i.onload = i.onerror = d; })))
                .then(() => document.fonts ? document.fonts.ready : null).then(() => true)`);
            await Promise.race([ready, new Promise((_, reject) => setTimeout(() => reject(new Error('The print took too long to load.')), LOAD_TIMEOUT_MS))]);

            if (deps.pdfDir) {
                const pdf = await win.webContents.printToPDF({ preferCSSPageSize: true, printBackground: true });
                mkdirSync(deps.pdfDir, { recursive: true });
                writeFileSync(join(deps.pdfDir, `job-${String(++counter).padStart(3, '0')}.pdf`), pdf);
                return { ok: true };
            }

            const snap = await (deps.snapshotQueue?.(wanted) ?? Promise.resolve({ printer: wanted, ids: null })).catch(() => ({ printer: wanted, ids: null }));
            return await new Promise<PrintResult>((resolve) => {
                win.webContents.print({
                    silent: true,
                    deviceName: wanted ?? '',
                    copies: job.copies,
                    printBackground: true,
                    margins: { marginType: 'none' },
                    ...pagePrintOptions(job.widthMm, job.heightMm),
                }, (success, reason) => resolve(success ? { ok: true, printer: snap.printer, before: snap.ids } : failed(`The printer did not accept the job${reason ? ` (${reason})` : ''}.`)));
            });
        } catch (e) {
            return failed(e instanceof Error ? e.message : 'The print failed.');
        } finally {
            if (!win.isDestroyed()) win.destroy();
            // Antivirus can hold the file for a moment on Windows; a leftover temp file is not a failed print
            try { rmSync(dir, { recursive: true, force: true, maxRetries: 3 }); } catch { /* ignore */ }
        }
    }

    function runWithDeadline(job: PrintJob): Promise<PrintResult> {
        const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true } });
        return withDeadline(run(job, win), JOB_DEADLINE_MS, () => {
            if (!win.isDestroyed()) win.destroy();
            return failed('The print took too long and was cancelled. Try again.');
        }).finally(() => { if (!win.isDestroyed()) win.destroy(); });
    }

    return {
        print(job: PrintJob): Promise<PrintResult> {
            const result = chain.then(() => runWithDeadline(job));
            chain = result.catch(() => undefined);
            return result;
        },
    };
}
