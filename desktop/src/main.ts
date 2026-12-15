import { app, BrowserWindow, ipcMain, Menu, powerMonitor, powerSaveBlocker, session, shell, type Input, type IpcMainInvokeEvent } from 'electron';
import { appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { isAllowedUrl, isExternalUrl } from './security.ts';
import { createSettingsStore } from './settings-store.ts';
import { parsePrintJob, parseSettingsPatch } from './validate.ts';
import { createPrinter } from './print.ts';
import { createThrottle, hashPin, verifyPin } from './pin.ts';
import { isVirtualPrinter } from './printers.ts';
import { createDiskCache } from './disk-cache.ts';
import { installNetCache } from './net-cache.ts';

const START_URL = process.env.SNAPWRAP_URL || 'https://www.snapwrap.online';
// The public project address (the same one the website uses); only its public storage is ever recorded
const SUPABASE_ORIGIN = new URL(process.env.SNAPWRAP_SUPABASE_URL || 'https://bflapladkadonukddknj.supabase.co').origin;
const ALLOWED_ORIGINS = [new URL(START_URL).origin];
if (process.env.SNAPWRAP_SUPABASE_URL) ALLOWED_ORIGINS.push(new URL(process.env.SNAPWRAP_SUPABASE_URL).origin);

/** Links to other sites open in the system browser (tests record them in a file instead). */
function openExternally(url: string) {
    if (!isExternalUrl(url, ALLOWED_ORIGINS)) return;
    const log = process.env.SNAPWRAP_TEST_EXTERNAL_LOG;
    if (log) appendFileSync(log, url + '\n');
    // A kiosk never hands the screen to a browser: a guest could wander off from there
    else if (!kioskActive) void shell.openExternal(url);
}

/** Bridge calls are only honoured for our own pages. */
function fromOurPage(event: IpcMainInvokeEvent): boolean {
    return isAllowedUrl(event.senderFrame?.url ?? '', ALLOWED_ORIGINS);
}

function showOfflinePage(win: BrowserWindow) {
    void win.loadFile(join(__dirname, '..', 'assets', 'offline.html'), { query: { target: START_URL } });
}

/** Kiosk mode: the operator's setting, but only in the installed app (or when a test forces it) */
const kioskAllowed = () => app.isPackaged || process.env.SNAPWRAP_KIOSK === '1';

/** Set once at start-up; read by openExternally and the download block */
let kioskActive = false;
let exiting = false;
const quitNow = () => { exiting = true; app.quit(); };
// Any quit (OS shutdown, installer update, the PIN exit) must get through the close block below
app.on('before-quit', () => { exiting = true; });
// Windows logoff/shutdown does not send before-quit; without this the close block holds the shutdown up
powerMonitor.on('shutdown', () => { exiting = true; });

/** Keys that would let a guest reload, close or inspect the booth */
function isBlockedKioskKey(input: Input): boolean {
    const mod = input.control || input.meta;
    const key = input.key.toLowerCase();
    if (['f5', 'f11', 'f12'].includes(key)) return true;
    if (mod && ['r', 'w', 'q'].includes(key) && !(input.shift && key === 'q')) return true;
    if (mod && input.shift && ['r', 'i', 'j', 'c'].includes(key)) return true;
    return input.alt && key === 'f4';
}

function createWindow(kiosk: boolean, onExitShortcut: () => void) {
    const win = new BrowserWindow({
        width: 1280,
        height: 800,
        show: false,
        backgroundColor: '#000000',
        ...(kiosk ? { kiosk: true, fullscreen: true, autoHideMenuBar: true } : {}),
        webPreferences: {
            preload: join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
            // Developer tools give full access to the bridge: development runs only
            devTools: !app.isPackaged,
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

    // A renderer crash (out of memory on a small PC, GPU trouble) would leave a blank window nobody can fix
    wc.on('render-process-gone', (_e, details) => {
        if (details.reason === 'clean-exit' || win.isDestroyed()) return;
        setTimeout(() => { if (!win.isDestroyed()) void win.loadURL(START_URL); }, 1000);
    });

    if (kiosk) {
        // A guest can't close it; only the PIN-protected shortcut (or a restart) can
        win.on('close', (e) => { if (!exiting) e.preventDefault(); });
        win.on('session-end', () => { exiting = true; });
        wc.on('before-input-event', (event, input) => {
            if (input.type !== 'keyDown') return;
            const mod = input.control || input.meta;
            if (mod && input.shift && input.key.toLowerCase() === 'q') { event.preventDefault(); onExitShortcut(); return; }
            if (isBlockedKioskKey(input)) event.preventDefault();
        });
    }

    void win.loadURL(START_URL);
    return win;
}

// A second copy would fight over the camera and the settings file: bring the first one forward instead
if (!app.requestSingleInstanceLock()) {
    app.quit();
} else {
    app.on('second-instance', () => {
        const win = BrowserWindow.getAllWindows().find((w) => !w.isModal());
        if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
    });
}

app.whenReady().then(() => {
    // Keeps a copy of the booth's public files so it still opens when the network is down
    installNetCache({ session: session.defaultSession, ourOrigin: new URL(START_URL).origin, supabaseOrigin: SUPABASE_ORIGIN, cache: createDiskCache(join(app.getPath('userData'), 'net-cache')) });

    // The camera is for our pages only; every other permission is refused
    session.defaultSession.setPermissionRequestHandler((_wc, permission, callback, details) => {
        callback(permission === 'media' && isAllowedUrl(details.requestingUrl, ALLOWED_ORIGINS));
    });
    session.defaultSession.setPermissionCheckHandler((_wc, permission, requestingOrigin) => {
        return permission === 'media' && isAllowedUrl(requestingOrigin, ALLOWED_ORIGINS);
    });

    // No dialogs over the kiosk: a download (e.g. a saved photo) is refused rather than opening Save As
    session.defaultSession.on('will-download', (e) => { if (kioskActive) e.preventDefault(); });

    const settings = createSettingsStore(join(app.getPath('userData'), 'settings.json'));
    const printer = createPrinter({
        listPrinters: async () => {
            const win = BrowserWindow.getAllWindows()[0];
            return win ? (await win.webContents.getPrintersAsync()).map((p) => ({ name: p.name, displayName: p.displayName })) : [];
        },
        getPrinterName: () => settings.get().printer,
        pdfDir: process.env.SNAPWRAP_PRINT_TO_PDF_DIR,
    });
    const throttle = createThrottle(Date.now, Number(process.env.SNAPWRAP_TEST_PIN_LOCK_MS) || undefined);
    const publicSettings = () => { const s = settings.get(); return { printer: s.printer, kiosk: s.kiosk, hasExitPin: s.exitPinHash !== null }; };

    ipcMain.on('app:version', (event) => { event.returnValue = app.getVersion(); });
    ipcMain.handle('printers:list', async (event) => {
        if (!fromOurPage(event)) throw new Error('invalid');
        const win = BrowserWindow.fromWebContents(event.sender);
        // Printers that save a file or open a dialog are never offered
        return win ? (await win.webContents.getPrintersAsync()).map((p) => ({ name: p.name, displayName: p.displayName })).filter((p) => !isVirtualPrinter(p)) : [];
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
        if (!patch) throw new Error('invalid');
        // Once an exit PIN exists, every change needs it: the operator panel is reachable by guests
        const hash = settings.get().exitPinHash;
        if (hash) {
            const ok = patch.currentPin !== undefined && verifyPin(patch.currentPin, hash);
            if (!throttle.attempt(ok).allowed || !ok) throw new Error('pin');
        }
        settings.update({
            ...(patch.printer !== undefined ? { printer: patch.printer } : {}),
            ...(patch.kiosk !== undefined ? { kiosk: patch.kiosk } : {}),
            // Only a hash is kept; null removes the PIN
            ...(patch.exitPin !== undefined ? { exitPinHash: patch.exitPin === null ? null : hashPin(patch.exitPin) } : {}),
        });
        return publicSettings();
    });

    const kiosk = settings.get().kiosk && kioskAllowed();
    kioskActive = kiosk;
    let pinWindow: BrowserWindow | null = null;

    // Ctrl+Shift+Q: no PIN set means quit; otherwise ask for it in a small window of its own
    const askToExit = () => {
        const hash = settings.get().exitPinHash;
        if (!hash) { quitNow(); return; }
        if (pinWindow && !pinWindow.isDestroyed()) { pinWindow.focus(); return; }
        pinWindow = new BrowserWindow({
            width: 360, height: 280, resizable: false, minimizable: false, maximizable: false,
            parent: BrowserWindow.getAllWindows()[0], modal: true, autoHideMenuBar: true, title: 'Exit SnapWrap Booth',
            webPreferences: { preload: join(__dirname, 'pin-preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, devTools: false },
        });
        pinWindow.setMenu(null);
        const win = pinWindow;
        win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
        win.webContents.on('will-navigate', (e) => e.preventDefault());
        void win.loadFile(join(__dirname, '..', 'assets', 'pin.html'));
        ipcMain.removeHandler('pin:submit');
        ipcMain.handle('pin:submit', (event, pin: unknown) => {
            if (event.sender !== win.webContents) return { ok: false, message: 'Not allowed.' };
            const ok = typeof pin === 'string' && /^\d{4}$/.test(pin) && verifyPin(pin, settings.get().exitPinHash ?? '');
            const t = throttle.attempt(ok);
            if (!t.allowed) return { ok: false, message: `Too many tries. Try again in ${Math.ceil(t.retryInMs / 1000)} s.` };
            if (!ok) return { ok: false, message: 'Wrong PIN.' };
            quitNow();
            return { ok: true, message: '' };
        });
        ipcMain.removeAllListeners('pin:cancel');
        ipcMain.once('pin:cancel', () => { if (!win.isDestroyed()) win.close(); });
    };

    // The default menu has Reload, Toggle Developer Tools and links to the web: never in the installed app
    if (app.isPackaged) Menu.setApplicationMenu(null);
    if (kiosk) {
        // The screen must never go to sleep in the middle of an event
        powerSaveBlocker.start('prevent-display-sleep');
    }
    createWindow(kiosk, askToExit);
    app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(kiosk, askToExit); });
});

app.on('window-all-closed', () => app.quit());
