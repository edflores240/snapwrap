import { app, BrowserWindow, ipcMain, session, shell, type IpcMainInvokeEvent } from 'electron';
import { appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { isAllowedUrl, isExternalUrl } from './security.ts';
import { createSettingsStore } from './settings-store.ts';
import { parsePrintJob, parseSettingsPatch } from './validate.ts';
import { createPrinter } from './print.ts';

const START_URL = process.env.SNAPWRAP_URL || 'https://www.snapwrap.online';
const ALLOWED_ORIGINS = [new URL(START_URL).origin];
if (process.env.SNAPWRAP_SUPABASE_URL) ALLOWED_ORIGINS.push(new URL(process.env.SNAPWRAP_SUPABASE_URL).origin);

/** Links to other sites open in the system browser (tests record them in a file instead). */
function openExternally(url: string) {
    if (!isExternalUrl(url, ALLOWED_ORIGINS)) return;
    const log = process.env.SNAPWRAP_TEST_EXTERNAL_LOG;
    if (log) appendFileSync(log, url + '\n');
    else void shell.openExternal(url);
}

/** Bridge calls are only honoured for our own pages. */
function fromOurPage(event: IpcMainInvokeEvent): boolean {
    return isAllowedUrl(event.senderFrame?.url ?? '', ALLOWED_ORIGINS);
}

function showOfflinePage(win: BrowserWindow) {
    void win.loadFile(join(__dirname, '..', 'assets', 'offline.html'), { query: { target: START_URL } });
}

function createWindow() {
    const win = new BrowserWindow({
        width: 1280,
        height: 800,
        show: false,
        backgroundColor: '#000000',
        webPreferences: {
            preload: join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
        },
    });
    win.once('ready-to-show', () => win.show());

    const wc = win.webContents;
    wc.setVisualZoomLevelLimits(1, 1);
    wc.setWindowOpenHandler(({ url }) => { openExternally(url); return { action: 'deny' }; });
    const guard = (event: { preventDefault(): void }, url: string) => {
        if (isAllowedUrl(url, ALLOWED_ORIGINS)) return;
        event.preventDefault();
        openExternally(url);
    };
    wc.on('will-navigate', guard);
    wc.on('will-redirect', guard);
    // The site cannot be reached (no network, server down): show a page that keeps trying
    wc.on('did-fail-load', (_e, code, _desc, url, isMainFrame) => {
        if (!isMainFrame || code === -3 /* aborted */ || url.startsWith('file:')) return;
        showOfflinePage(win);
    });

    void win.loadURL(START_URL);
    return win;
}

app.whenReady().then(() => {
    // The camera is for our pages only; every other permission is refused
    session.defaultSession.setPermissionRequestHandler((_wc, permission, callback, details) => {
        callback(permission === 'media' && isAllowedUrl(details.requestingUrl, ALLOWED_ORIGINS));
    });
    session.defaultSession.setPermissionCheckHandler((_wc, permission, requestingOrigin) => {
        return permission === 'media' && isAllowedUrl(requestingOrigin, ALLOWED_ORIGINS);
    });

    const settings = createSettingsStore(join(app.getPath('userData'), 'settings.json'));
    const printer = createPrinter({
        listPrinters: async () => {
            const win = BrowserWindow.getAllWindows()[0];
            return win ? (await win.webContents.getPrintersAsync()).map((p) => ({ name: p.name, displayName: p.displayName })) : [];
        },
        getPrinterName: () => settings.get().printer,
        pdfDir: process.env.SNAPWRAP_PRINT_TO_PDF_DIR,
    });
    const publicSettings = () => { const s = settings.get(); return { printer: s.printer, kiosk: s.kiosk, hasExitPin: s.exitPinHash !== null }; };

    ipcMain.on('app:version', (event) => { event.returnValue = app.getVersion(); });
    ipcMain.handle('printers:list', async (event) => {
        if (!fromOurPage(event)) throw new Error('invalid');
        const win = BrowserWindow.fromWebContents(event.sender);
        return win ? (await win.webContents.getPrintersAsync()).map((p) => ({ name: p.name, displayName: p.displayName })) : [];
    });
    ipcMain.handle('print:run', async (event, raw: unknown) => {
        const job = fromOurPage(event) ? parsePrintJob(raw) : null;
        if (!job) return { ok: false, error: 'invalid', message: 'The print request was not valid.' };
        return printer.print(job);
    });
    ipcMain.handle('settings:get', (event) => {
        if (!fromOurPage(event)) throw new Error('invalid');
        return publicSettings();
    });
    ipcMain.handle('settings:set', (event, raw: unknown) => {
        const patch = fromOurPage(event) ? parseSettingsPatch(raw) : null;
        // The exit PIN arrives with kiosk mode (Task 5); until then it is refused
        if (!patch || patch.exitPin !== undefined) throw new Error('invalid');
        settings.update({ ...(patch.printer !== undefined ? { printer: patch.printer } : {}), ...(patch.kiosk !== undefined ? { kiosk: patch.kiosk } : {}) });
        return publicSettings();
    });

    createWindow();
    app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('window-all-closed', () => app.quit());
