import { BrowserWindow } from 'electron';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { PrintJob } from './validate.ts';

export interface PrinterInfo { name: string; displayName: string }
export type PrintResult = { ok: true } | { ok: false; error: 'printer_missing' | 'invalid' | 'failed'; message: string };

export interface PrinterDeps {
    listPrinters(): Promise<PrinterInfo[]>;
    /** The printer the operator chose, or null for the system default */
    getPrinterName(): string | null;
    /** Tests only: write each job as a PDF here instead of printing */
    pdfDir?: string;
}

const LOAD_TIMEOUT_MS = 30_000;

const failed = (message: string): PrintResult => ({ ok: false, error: 'failed', message });

/**
 * Silent printing: each job is shown in a hidden window at the exact paper size, then sent to the chosen
 * printer with no dialog. Jobs run one after another, so a double tap never overlaps two prints.
 */
export function createPrinter(deps: PrinterDeps) {
    let chain: Promise<unknown> = Promise.resolve();
    let counter = 0;

    async function run(job: PrintJob): Promise<PrintResult> {
        const wanted = deps.getPrinterName();
        if (wanted) {
            const known = await deps.listPrinters();
            // Never fall back to another printer: a photo on the wrong printer is worse than an error
            if (!known.some((p) => p.name === wanted)) {
                return { ok: false, error: 'printer_missing', message: `Printer not found: ${wanted}. Choose another in the operator panel.` };
            }
        }

        // A file, not a data: URL, so a job of many megabytes loads reliably
        const dir = mkdtempSync(join(tmpdir(), 'snapwrap-job-'));
        const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true } });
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

            return await new Promise<PrintResult>((resolve) => {
                win.webContents.print({
                    silent: true,
                    deviceName: wanted ?? '',
                    printBackground: true,
                    margins: { marginType: 'none' },
                    // Microns: 1 mm = 1000
                    pageSize: { width: Math.round(job.widthMm * 1000), height: Math.round(job.heightMm * 1000) },
                }, (success, reason) => resolve(success ? { ok: true } : failed(`The printer did not accept the job${reason ? ` (${reason})` : ''}.`)));
            });
        } catch (e) {
            return failed(e instanceof Error ? e.message : 'The print failed.');
        } finally {
            if (!win.isDestroyed()) win.destroy();
            rmSync(dir, { recursive: true, force: true });
        }
    }

    return {
        print(job: PrintJob): Promise<PrintResult> {
            const result = chain.then(() => run(job));
            chain = result.catch(() => undefined);
            return result;
        },
    };
}
