import { app, BrowserWindow, dialog, ipcMain, Menu, powerMonitor, powerSaveBlocker, session, shell, type Input, type IpcMainInvokeEvent } from 'electron';
import { appendFileSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { appStartUrl, isAllowedUrl, isBoothUrl, opensInOwnWindow, isExternalUrl } from './security.ts';
import { createBoothLock, type BoothLock } from './booth-lock.ts';
import { createSettingsStore } from './settings-store.ts';
import { parsePhotoBackup, parsePrepareRequest, parsePrintJob, parseSettingsPatch } from './validate.ts';
import { createPrinter } from './print.ts';
import { createThrottle, hashPin, verifyPin } from './pin.ts';
import { isVirtualPrinter, parseWindowsPrinters, preferencesAction, printerState } from './printers.ts';
import { execFile } from 'node:child_process';
import { createFtpServer, type FtpServer } from './ftp-server.ts';
import { randomInt } from 'node:crypto';
import { networkInterfaces } from 'node:os';
import { createStatsStore, parseRecord } from './stats-store.ts';
import { countNewJobs, defaultPrinterCommand, parseLpstatDefault, parseLpstatJobIds, parseWindowsDefault, parseWindowsJobIds, queueCommand, type QueueCommand } from './queue.ts';
import { createDiskCache } from './disk-cache.ts';
import { installNetCache } from './net-cache.ts';
import { createPackStore } from './offline-pack.ts';
import { prepareEvent } from './prepare.ts';
import { backupPhoto } from './photo-backup.ts';
import { createFolderWatcher, type FolderWatcher } from './folder-watch.ts';
import { cacheKey, classifyRequest } from './cache-policy.ts';
import { createUpdater, pickInstaller, releaseVersion, type AutoAdapter, type ManualSource, type ReleaseAsset } from './updater.ts';
import { AUTH_SCHEME, findAuthLink, isSignInUrl, parseAuthLink, type AuthLink } from './auth-link.ts';

/** Where new versions are published (the website's download page reads the same releases) */
const RELEASES_REPO = 'edflores240/snapwrap';
const SITE_URL = process.env.SNAPWRAP_URL || 'https://www.snapwrap.online';
const START_URL = appStartUrl(SITE_URL);
// The public project address (the same one the website uses); only its public storage is ever recorded
const SUPABASE_ORIGIN = new URL(process.env.SNAPWRAP_SUPABASE_URL || 'https://bflapladkadonukddknj.supabase.co').origin;
const ALLOWED_ORIGINS = [new URL(START_URL).origin];
if (process.env.SNAPWRAP_SUPABASE_URL) ALLOWED_ORIGINS.push(new URL(process.env.SNAPWRAP_SUPABASE_URL).origin);

/** A sign-in code that came back from the browser, until a sign-in page picks it up (or 10 minutes pass) */
let pendingAuth: { link: AuthLink; at: number } | null = null;
const AUTH_LINK_LIFETIME_MS = 10 * 60_000;

/** The window the person is using: not a popup of ours, and not one of the hidden helper windows (offline pages, printing) */
function mainWindow(): BrowserWindow | undefined {
    return BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && !w.isModal() && w.isVisible());
}

/** A snapwrap:// link opened this app: keep what it carries and nudge the main window to collect it */
function deliverAuthLink(raw: string) {
    const link = parseAuthLink(raw);
    if (!link) return;
    pendingAuth = { link, at: Date.now() };
    const win = mainWindow();
    if (!win) return; // the window is not up yet: the sign-in page asks for it when it opens
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
    if (isAllowedUrl(win.webContents.getURL(), ALLOWED_ORIGINS)) win.webContents.send('signin:link');
}
// macOS hands the link over here, even before the window exists
app.on('open-url', (event, url) => { event.preventDefault(); deliverAuthLink(url); });
if (app.isPackaged) app.setAsDefaultProtocolClient(AUTH_SCHEME);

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
    void win.loadFile(join(__dirname, '..', 'assets', 'offline.html'), { query: { target: boothLock.locked && lockedBoothUrl ? lockedBoothUrl : START_URL } });
}

/** Kiosk mode: the operator's setting, but only in the installed app (or when a test forces it) */
const kioskAllowed = () => app.isPackaged || process.env.SNAPWRAP_KIOSK === '1';

/** Set once at start-up; read by openExternally and the download block */
let kioskActive = false;
/** Keeps guests on the booth pages; created with the window */
let boothLock: BoothLock = createBoothLock(() => false, false);
/** Where a locked kiosk goes back to after a crash or a lost connection (never the admin area) */
let lockedBoothUrl: string | null = null;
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

/** Where the app opens when the site cannot be reached: the booth that was open last, if it was prepared */
interface OfflineHooks {
    offlineStartUrl(): string | null;
    boothOpened(slug: string): void;
}

/** A second window for one of our pages; closing it leaves the admin area where it was */
function openPageWindow(parent: BrowserWindow, url: string) {
    const child = new BrowserWindow({
        parent, width: 1000, height: 760, autoHideMenuBar: true, backgroundColor: '#000000',
        webPreferences: { preload: join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, devTools: !app.isPackaged },
    });
    const wc = child.webContents;
    wc.setWindowOpenHandler(({ url: next }) => {
        if (isAllowedUrl(next, ALLOWED_ORIGINS)) { if (boothLock.allows(next)) void wc.loadURL(next).catch(() => { }); }
        else openExternally(next);
        return { action: 'deny' };
    });
    // The same rules as the main window: other sites go to the browser, and a locked booth cannot be left from here
    const guard = (event: { preventDefault(): void }, next: string) => {
        if (isAllowedUrl(next, ALLOWED_ORIGINS)) { if (!boothLock.allows(next)) event.preventDefault(); return; }
        event.preventDefault();
        openExternally(next);
    };
    wc.on('will-navigate', guard);
    wc.on('will-redirect', guard);
    void child.loadURL(url).catch(() => { });
}

function createWindow(kiosk: boolean, onExitShortcut: () => void, offline: OfflineHooks) {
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
    boothLock = createBoothLock((u) => isBoothUrl(u, ALLOWED_ORIGINS), kiosk);
    // Rejects when the page is replaced while it is still starting; nothing to do then
    wc.setVisualZoomLevelLimits(1, 1).catch(() => { });
    wc.setWindowOpenHandler(({ url }) => {
        // "Launch booth" and similar links ask for a new tab; the app has one window, so our own pages open in it
        if (isAllowedUrl(url, ALLOWED_ORIGINS)) {
            if (!boothLock.allows(url)) return { action: 'deny' };
            // In a kiosk only the operator, away from the booth, gets a second window
            if (opensInOwnWindow(url, ALLOWED_ORIGINS, kiosk && isBoothUrl(wc.getURL(), ALLOWED_ORIGINS))) openPageWindow(win, url);
            else void wc.loadURL(url).catch(() => { });
        }
        else openExternally(url);
        return { action: 'deny' };
    });
    const guard = (event: { preventDefault(): void }, url: string) => {
        if (isAllowedUrl(url, ALLOWED_ORIGINS)) {
            // A guest on the booth cannot be sent anywhere else in the app (the operator unlocks with the PIN)
            if (!boothLock.allows(url)) event.preventDefault();
            return;
        }
        event.preventDefault();
        openExternally(url);
    };
    // Remember which booth is open, so the next start with no network can go straight back to it
    wc.on('did-finish-load', () => {
        // The "No connection" page is ours too: it must not lift the lock
        if (/^https?:/.test(wc.getURL())) { boothLock.pageLoaded(wc.getURL()); if (boothLock.locked) lockedBoothUrl = wc.getURL(); }
        const m = /^\/e\/([^/?#]+)$/.exec(new URL(wc.getURL() || 'about:blank').pathname);
        if (m && new URL(wc.getURL()).origin === new URL(START_URL).origin) offline.boothOpened(m[1]);
    });
    wc.on('will-navigate', guard);
    wc.on('will-redirect', guard);
    // The site cannot be reached (no network, server down): show a page that keeps trying
    wc.on('did-fail-load', (_e, code, _desc, url, isMainFrame) => {
        if (!isMainFrame || code === -3 /* aborted */ || url.startsWith('file:')) return;
        // A prepared booth is served from the saved copy; if even that fails (or there is none) show the friendly page
        const prepared = offline.offlineStartUrl();
        if (prepared && url !== prepared) void win.loadURL(prepared);
        else showOfflinePage(win);
    });

    // A renderer crash (out of memory on a small PC, GPU trouble) would leave a blank window nobody can fix
    wc.on('render-process-gone', (_e, details) => {
        if (details.reason === 'clean-exit' || win.isDestroyed()) return;
        setTimeout(() => { if (!win.isDestroyed()) void win.loadURL(boothLock.locked && lockedBoothUrl ? lockedBoothUrl : START_URL); }, 1000);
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
    app.on('second-instance', (_event, argv) => {
        const link = findAuthLink(argv);
        if (link) deliverAuthLink(link);
        const win = mainWindow();
        if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
    });
}

app.whenReady().then(() => {
    // Keeps a copy of the booth's public files so it still opens when the network is down
    const diskCache = createDiskCache(join(app.getPath('userData'), 'net-cache'));
    installNetCache({ session: session.defaultSession, ourOrigin: new URL(START_URL).origin, supabaseOrigin: SUPABASE_ORIGIN, cache: diskCache });
    const packs = createPackStore(join(app.getPath('userData'), 'packs'));
    const photoRoot = process.env.SNAPWRAP_TEST_DOCUMENTS_DIR || join(app.getPath('documents'), 'SnapWrap');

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
    // Ask the system about print queues (lpstat / PowerShell). Null when it cannot answer.
    const runQueueCommand = (cmd: QueueCommand | null) => new Promise<string | null>((resolve) => {
        if (!cmd) { resolve(null); return; }
        execFile(cmd.file, cmd.args, { timeout: 4000, windowsHide: true, env: { ...process.env, ...cmd.env } }, (err, stdout) => resolve(err ? null : stdout));
    });
    const queueJobIds = async (printer: string | null): Promise<string[] | null> => {
        const out = await runQueueCommand(queueCommand(process.platform, printer));
        if (out === null) return null;
        return process.platform === 'win32' ? parseWindowsJobIds(out) : parseLpstatJobIds(out);
    };
    // The printer a job will go to (the chosen one, else the system default) and what is already waiting in its queue
    const snapshotQueue = async (wanted: string | null) => {
        let name = wanted;
        if (!name) {
            const out = await runQueueCommand(defaultPrinterCommand(process.platform));
            name = out === null ? null : (process.platform === 'win32' ? parseWindowsDefault(out) : parseLpstatDefault(out));
        }
        return { printer: name, ids: name ? await queueJobIds(name) : null };
    };

    const printer = createPrinter({
        snapshotQueue,
        listPrinters: async () => {
            const win = BrowserWindow.getAllWindows()[0];
            return win ? (await win.webContents.getPrintersAsync()).map((p) => ({ name: p.name, displayName: p.displayName })) : [];
        },
        getPrinterName: () => settings.get().printer,
        pdfDir: process.env.SNAPWRAP_PRINT_TO_PDF_DIR,
    });
    const stats = createStatsStore(join(app.getPath('userData'), 'print-stats.json'));
    const throttle = createThrottle(Date.now, Number(process.env.SNAPWRAP_TEST_PIN_LOCK_MS) || undefined);
    // ── Wi-Fi cameras: a small FTP receiver that drops photos into the camera folder ──
    const FTP_USER = 'snapwrap';
    let ftpServer: FtpServer | null = null;
    let ftpState: { running: boolean; error: string | null } = { running: false, error: null };
    let ftpChain: Promise<void> = Promise.resolve();
    const newFtpPassword = () => Array.from({ length: 8 }, () => 'abcdefghjkmnpqrstuvwxyz23456789'[randomInt(31)]).join('');
    const lanAddresses = () => Object.values(networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => i!.address);
    // Restarts (or stops) the receiver to match the settings; runs one at a time
    const applyFtp = () => (ftpChain = ftpChain.then(async () => {
        await ftpServer?.close();
        ftpServer = null;
        ftpState = { running: false, error: null };
        const s = settings.get();
        if (!s.ftpEnabled) return;
        try {
            let folder = s.cameraFolder;
            if (!folder) folder = join(app.getPath('pictures'), 'SnapWrap Camera');
            mkdirSync(folder, { recursive: true });
            const password = s.ftpPassword ?? newFtpPassword();
            settings.update({ cameraFolder: folder, ftpPassword: password });
            const server = createFtpServer({ dir: folder, user: FTP_USER, password, port: s.ftpPort });
            await server.listen();
            ftpServer = server;
            ftpState = { running: true, error: null };
        } catch (e) {
            const code = (e as NodeJS.ErrnoException).code;
            ftpState = { running: false, error: code === 'EADDRINUSE' ? `Port ${s.ftpPort} is already in use.` : code === 'EACCES' ? `This computer does not allow port ${s.ftpPort}.` : 'The photo receiver could not start.' };
        }
    }));
    app.on('will-quit', () => { void ftpServer?.close(); });
    void applyFtp();

    const publicSettings = () => { const s = settings.get(); return { printer: s.printer, kiosk: s.kiosk, cameraFolder: s.cameraFolder, kioskActive, hasExitPin: s.exitPinHash !== null, ftp: { enabled: s.ftpEnabled, port: s.ftpPort, user: FTP_USER, password: s.ftpPassword, addresses: lanAddresses(), ...ftpState } }; };

    ipcMain.on('app:version', (event) => { event.returnValue = app.getVersion(); });
    // Sign in with Google or Facebook: the page asks for Supabase's sign-in address to be opened in the browser, then collects the code that comes back
    ipcMain.handle('signin:open', (event, url: unknown) => {
        if (!fromOurPage(event) || kioskActive || typeof url !== 'string' || !isSignInUrl(url, SUPABASE_ORIGIN)) return { ok: false };
        const log = process.env.SNAPWRAP_TEST_EXTERNAL_LOG;
        if (log) appendFileSync(log, url + '\n'); else void shell.openExternal(url);
        return { ok: true };
    });
    ipcMain.handle('signin:take', (event) => {
        if (!fromOurPage(event)) return null;
        const taken = pendingAuth;
        pendingAuth = null;
        return taken && Date.now() - taken.at < AUTH_LINK_LIFETIME_MS ? taken.link : null;
    });
    // Windows does not give a printer's state to the page: ask PowerShell (an answer that never comes just means no indicator)
    const windowsStates = () => new Promise<ReturnType<typeof parseWindowsPrinters>>((resolve) => {
        if (process.platform !== 'win32') { resolve(new Map()); return; }
        execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'Get-Printer | Select-Object Name,PrinterStatus,WorkOffline | ConvertTo-Json -Compress'],
            { timeout: 5000, windowsHide: true }, (err, stdout) => resolve(err ? new Map() : parseWindowsPrinters(stdout)));
    });
    ipcMain.handle('printers:list', async (event) => {
        if (!fromOurPage(event)) throw new Error('invalid');
        const win = BrowserWindow.fromWebContents(event.sender);
        if (!win) return [];
        const [list, winStates] = await Promise.all([win.webContents.getPrintersAsync(), windowsStates()]);
        // Printers that save a file or open a dialog are never offered
        return list.filter((p) => !isVirtualPrinter(p)).map((p) => ({ name: p.name, displayName: p.displayName, ...(printerState({ options: p.options as Record<string, string> }) ?? winStates.get(p.name) ?? {}) }));
    });
    // The chosen printer's own settings window (paper type, quality ...): the operator sets them once there
    // The system's own print dialog for one printer, on a small sample page (macOS and Linux: paper type and quality live here)
    const openPrintDialog = (printerName: string) => {
        const w = new BrowserWindow({ show: false, width: 400, height: 300, webPreferences: { sandbox: true, contextIsolation: true } });
        const page = '<body style="font:16px sans-serif;text-align:center;padding:40px">SnapWrap printer settings<br><small>Choose the paper type and quality, then print or cancel.</small></body>';
        void w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(page)).then(() => {
            w.webContents.print({ silent: false, printBackground: true, deviceName: printerName }, () => { if (!w.isDestroyed()) w.close(); });
        }).catch(() => { if (!w.isDestroyed()) w.close(); });
    };
    ipcMain.handle('printers:preferences', async (event, raw: unknown) => {
        if (!fromOurPage(event)) throw new Error('invalid');
        const arg = (typeof raw === 'object' && raw !== null ? raw : {}) as { pin?: unknown; printer?: unknown };
        const hash = settings.get().exitPinHash;
        if (hash) {
            const ok = typeof arg.pin === 'string' && /^\d{4}$/.test(arg.pin) && verifyPin(arg.pin, hash);
            if (!throttle.attempt(ok).allowed || !ok) throw new Error('pin');
        }
        // The event's printer or the computer's: either way only a printer this computer really has
        let name: string | null = settings.get().printer;
        if (typeof arg.printer === 'string' && arg.printer) {
            const win = BrowserWindow.fromWebContents(event.sender);
            const known = win ? (await win.webContents.getPrintersAsync()).some((p) => p.name === arg.printer) : false;
            if (!known) return { ok: false };
            name = arg.printer;
        }
        const action = preferencesAction(process.platform, name);
        if (process.env.SNAPWRAP_TEST_PREFS_LOG) { appendFileSync(process.env.SNAPWRAP_TEST_PREFS_LOG, JSON.stringify(action) + '\n'); return { ok: true }; }
        try {
            if (action.kind === 'run') execFile(action.file, action.args, { windowsHide: false }, () => { });
            else if (action.kind === 'dialog') openPrintDialog(action.printer);
            else await shell.openExternal(action.url);
            return { ok: true };
        } catch { return { ok: false }; }
    });
    // How many of OUR jobs the printer still has (jobs already queued before ours don't count); null: the system does not say
    ipcMain.handle('printers:queue', async (event, raw: unknown) => {
        if (!fromOurPage(event)) throw new Error('invalid');
        const arg = (typeof raw === 'object' && raw !== null ? raw : {}) as { printer?: unknown; before?: unknown };
        const printer = typeof arg.printer === 'string' && arg.printer.length > 0 && arg.printer.length <= 200 ? arg.printer : null;
        const before = Array.isArray(arg.before) && arg.before.length <= 1000 && arg.before.every((x) => typeof x === 'string' && x.length <= 200) ? (arg.before as string[]) : null;
        if (!printer || !before) return { jobs: null };
        const now = await queueJobIds(printer);
        return { jobs: now === null ? null : countNewJobs(now, before) };
    });
    ipcMain.handle('print:run', async (event, raw: unknown) => {
        const job = fromOurPage(event) ? parsePrintJob(raw) : null;
        if (!job) return { ok: false, error: 'invalid', message: 'The print request was not valid.' };
        return printer.print(job);
    });
    // ── Offline ───────────────────────────────────────────────────────────
    const ourOrigin = new URL(START_URL).origin;
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const fetchForPrepare = async (url: string): Promise<{ ok: boolean; bytes: number }> => {
        // Addresses that are never kept (other sites) cannot be made offline; they are not counted as failures
        if (classifyRequest(url, 'GET', ourOrigin, SUPABASE_ORIGIN) === 'bypass') return { ok: true, bytes: 0 };
        const res = await session.defaultSession.fetch(url, { signal: AbortSignal.timeout(20_000) });
        const bytes = (await res.arrayBuffer()).byteLength;
        if (!res.ok) return { ok: false, bytes: 0 };
        // The copy is written just after the answer; ready means it is really on disk
        const key = cacheKey(url);
        for (let i = 0; i < 20; i++) { if (diskCache.get(key)) return { ok: true, bytes }; await sleep(100); }
        return { ok: false, bytes: 0 };
    };
    const warmPage = async (path: string): Promise<{ ok: boolean }> => {
        const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } });
        win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
        try {
            const loaded = new Promise<boolean>((resolve) => {
                win.webContents.once('did-finish-load', () => resolve(true));
                win.webContents.once('did-fail-load', () => resolve(false));
            });
            void win.loadURL(`${ourOrigin}${path}`);
            if (!(await Promise.race([loaded, sleep(40_000).then(() => false)]))) return { ok: false };
            await sleep(2000); // let scripts and styles settle
            // Every font the page declared is downloaded now, not only the ones on screen
            await win.webContents.executeJavaScript('Promise.all([...document.fonts].map((f) => f.load().catch(() => null))).then(() => true)').catch(() => false);
            await sleep(500);
            return { ok: true };
        } finally {
            if (!win.isDestroyed()) win.destroy();
        }
    };
    const warmBoothPage = (slug: string) => warmPage(`/e/${slug}`);
    // Keeps the admin screens (and the scripts they load) so the app can open with no internet
    ipcMain.handle('offline:savePages', async (event, raw: unknown) => {
        if (!fromOurPage(event) || !Array.isArray(raw) || raw.length > 200) throw new Error('invalid');
        let saved = 0;
        for (const path of raw) {
            if (typeof path !== 'string' || !(path.startsWith('/admin/') || path === '/e/sw-offline-shell') || classifyRequest(`${ourOrigin}${path}`, 'GET', ourOrigin, SUPABASE_ORIGIN) === 'bypass') continue;
            if ((await warmPage(path)).ok && diskCache.get(cacheKey(`${ourOrigin}${path}`))) saved++;
        }
        return { saved };
    });
    ipcMain.handle('offline:prepare', async (event, raw: unknown) => {
        const req = fromOurPage(event) ? parsePrepareRequest(raw) : null;
        if (!req) throw new Error('invalid');
        return prepareEvent({ packs, fetchUrl: fetchForPrepare, warmBoothPage, totalBytes: () => diskCache.sizeBytes(), boothPageSaved: (slug) => diskCache.get(cacheKey(`${ourOrigin}/e/${slug}`)) !== null }, req.slug, req.event);
    });
    ipcMain.handle('offline:status', (event, slug: unknown) => {
        if (!fromOurPage(event) || typeof slug !== 'string') throw new Error('invalid');
        return packs.status(slug);
    });
    ipcMain.handle('offline:load', (event, slug: unknown) => {
        if (!fromOurPage(event) || typeof slug !== 'string') throw new Error('invalid');
        const pack = packs.load(slug);
        // A pack that is not ready is never used: half an event is worse than a clear message
        return pack && pack.ready ? pack.event : null;
    });
    ipcMain.handle('photos:backup', (event, raw: unknown) => {
        const req = fromOurPage(event) ? parsePhotoBackup(raw) : null;
        if (!req) return { ok: false };
        return { ok: backupPhoto(photoRoot, req.slug, req.fileName, req.bytes).ok };
    });

    // The operator leaves the booth for the admin area: needs the PIN once one is set
    ipcMain.handle('admin:unlock', (event, pin: unknown) => {
        if (!fromOurPage(event)) throw new Error('invalid');
        const hash = settings.get().exitPinHash;
        if (hash) {
            const ok = typeof pin === 'string' && /^\d{4}$/.test(pin) && verifyPin(pin, hash);
            if (!throttle.attempt(ok).allowed || !ok) return { ok: false };
        }
        boothLock.unlock();
        return { ok: true };
    });

    // Is the window locked to the booth right now? (the page asks when someone presses Back to admin)
    ipcMain.handle('booth:locked', (event) => {
        if (!fromOurPage(event)) throw new Error('invalid');
        return { locked: boothLock.locked, hasPin: settings.get().exitPinHash !== null };
    });

    // The booth page reports whether this event requires the PIN to leave it
    ipcMain.handle('booth:configure', (event, requirePin: unknown) => {
        if (!fromOurPage(event) || typeof requirePin !== 'boolean') throw new Error('invalid');
        boothLock.configure(requirePin);
    });

    // ── Camera folder: photos from a camera (or its tether software) arrive as files in a folder ──
    const MAX_CAMERA_PHOTO_BYTES = 40 * 1024 * 1024;
    let folderWatch: FolderWatcher | null = null;
    const stopFolderWatch = () => { folderWatch?.stop(); folderWatch = null; };
    ipcMain.handle('camera:chooseFolder', async (event, pin: unknown) => {
        if (!fromOurPage(event)) throw new Error('invalid');
        const hash = settings.get().exitPinHash;
        if (hash) {
            const ok = typeof pin === 'string' && /^\d{4}$/.test(pin) && verifyPin(pin, hash);
            if (!throttle.attempt(ok).allowed || !ok) throw new Error('pin');
        }
        // Tests cannot click a system dialog: they name the folder instead
        const forced = process.env.SNAPWRAP_TEST_CHOOSE_FOLDER;
        let folder: string | null = forced || null;
        if (!forced) {
            const parent = BrowserWindow.fromWebContents(event.sender);
            const r = await (parent ? dialog.showOpenDialog(parent, { properties: ['openDirectory', 'createDirectory'] }) : dialog.showOpenDialog({ properties: ['openDirectory', 'createDirectory'] }));
            folder = r.canceled ? null : r.filePaths[0] ?? null;
        }
        if (folder) {
            settings.update({ cameraFolder: folder });
            // The receiver writes into the camera folder: move it along
            if (settings.get().ftpEnabled) await applyFtp();
        }
        return { folder: settings.get().cameraFolder };
    });
    ipcMain.handle('camera:start', (event) => {
        if (!fromOurPage(event)) throw new Error('invalid');
        stopFolderWatch();
        const folder = settings.get().cameraFolder;
        if (!folder) return { ok: false, error: 'no_folder' };
        const sender = event.sender;
        try {
            folderWatch = createFolderWatcher(folder, (photo) => {
                if (sender.isDestroyed() || photo.size > MAX_CAMERA_PHOTO_BYTES) return;
                try {
                    if (!statSync(photo.path).isFile()) return;
                    const bytes = new Uint8Array(readFileSync(photo.path));
                    sender.send('camera:photo', { name: photo.name, bytes });
                } catch { /* gone or unreadable: the camera will write the next one */ }
            });
        } catch { return { ok: false, error: 'unreadable', folder }; }
        // Watching belongs to the page that asked: leaving it ends it
        sender.once('did-start-navigation', (_e, _url, inPlace, isMainFrame) => { if (isMainFrame && !inPlace) stopFolderWatch(); });
        return { ok: true, folder };
    });
    ipcMain.handle('camera:stop', (event) => {
        if (!fromOurPage(event)) throw new Error('invalid');
        stopFolderWatch();
    });

    ipcMain.handle('stats:record', (event, raw: unknown) => {
        if (!fromOurPage(event)) throw new Error('invalid');
        const record = parseRecord(raw);
        if (!record) return { ok: false };
        try { stats.add(record); return { ok: true }; } catch { return { ok: false }; }
    });
    ipcMain.handle('stats:list', (event) => {
        if (!fromOurPage(event)) throw new Error('invalid');
        return stats.list();
    });
    ipcMain.handle('settings:get', (event) => {
        if (!fromOurPage(event)) throw new Error('invalid');
        return publicSettings();
    });
    ipcMain.handle('settings:set', async (event, raw: unknown) => {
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
            ...(patch.ftpEnabled !== undefined ? { ftpEnabled: patch.ftpEnabled } : {}),
            ...(patch.ftpPort !== undefined ? { ftpPort: patch.ftpPort } : {}),
            ...(patch.ftpNewPassword ? { ftpPassword: newFtpPassword() } : {}),
        });
        if (patch.ftpEnabled !== undefined || patch.ftpPort !== undefined || patch.ftpNewPassword) await applyFtp();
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
    // The screen must never go to sleep in the middle of an event, kiosk or not
    if (app.isPackaged || kiosk) powerSaveBlocker.start('prevent-display-sleep');
    const lastBoothFile = join(app.getPath('userData'), 'last-booth.json');
    const offlineHooks: OfflineHooks = {
        offlineStartUrl: () => {
            try {
                const { slug } = JSON.parse(readFileSync(lastBoothFile, 'utf8')) as { slug?: string };
                const pack = typeof slug === 'string' ? packs.load(slug) : null;
                return pack && pack.ready ? `${ourOrigin}/e/${slug}` : null;
            } catch { return null; }
        },
        boothOpened: (slug) => {
            try { mkdirSync(dirname(lastBoothFile), { recursive: true }); writeFileSync(lastBoothFile, JSON.stringify({ slug })); } catch { /* not critical */ }
        },
    };
    // ── Updates from inside the app ──
    // Windows installs a new version by itself; elsewhere the new installer is opened in the browser (macOS only allows silent updates for signed apps)
    const releasesUrl = process.env.SNAPWRAP_RELEASES_URL || `https://api.github.com/repos/${RELEASES_REPO}/releases/latest`;
    const updatesOn = app.isPackaged || !!process.env.SNAPWRAP_RELEASES_URL;
    const manualSource: ManualSource = {
        async latest() {
            const res = await fetch(releasesUrl, { headers: { accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(10_000) });
            if (!res.ok) throw new Error(`releases ${res.status}`);
            const body = await res.json() as { tag_name?: unknown; assets?: unknown };
            const version = typeof body.tag_name === 'string' ? releaseVersion(body.tag_name) : null;
            if (!version) return null;
            const assets = Array.isArray(body.assets)
                ? body.assets.filter((a: unknown): a is ReleaseAsset => typeof (a as ReleaseAsset)?.name === 'string' && typeof (a as ReleaseAsset)?.browser_download_url === 'string')
                : [];
            return { version, url: pickInstaller(assets, process.platform, process.arch) };
        },
    };
    let autoAdapter: AutoAdapter | null = null;
    if (app.isPackaged && process.platform === 'win32') {
        const lib = () => import('electron-updater').then((m) => m.autoUpdater);
        autoAdapter = {
            async check() {
                const u = await lib();
                u.autoDownload = false;
                u.autoInstallOnAppQuit = true;
                const result = await u.checkForUpdates();
                return result?.isUpdateAvailable ? result.updateInfo.version : null;
            },
            async download(progress) {
                const u = await lib();
                const onProgress = (p: { percent: number }) => progress(p.percent);
                u.on('download-progress', onProgress);
                try { await u.downloadUpdate(); } finally { u.removeListener('download-progress', onProgress); }
            },
            install() { exiting = true; void lib().then((u) => u.quitAndInstall(false, true)); },
        };
    }
    const updater = createUpdater({
        currentVersion: app.getVersion(), auto: autoAdapter, manual: manualSource, repo: RELEASES_REPO,
        openExternal: (url) => {
            const log = process.env.SNAPWRAP_TEST_EXTERNAL_LOG;
            if (log) appendFileSync(log, url + '\n'); else void shell.openExternal(url);
        },
        onChange: (state) => {
            for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed() && isAllowedUrl(w.webContents.getURL(), ALLOWED_ORIGINS)) w.webContents.send('updates:state', state);
        },
    });
    // Only the operator's screens use these; nothing happens while a booth is locked for guests
    ipcMain.handle('updates:state', (event) => (fromOurPage(event) ? updater.state() : { kind: 'idle' }));
    ipcMain.handle('updates:check', async (event) => (fromOurPage(event) && updatesOn ? updater.check() : { kind: 'idle' }));
    ipcMain.handle('updates:download', async (event) => { if (fromOurPage(event) && updatesOn && !boothLock.locked) await updater.download(); return updater.state(); });
    ipcMain.handle('updates:restart', (event) => { if (fromOurPage(event) && updatesOn && !boothLock.locked) updater.restart(); });
    if (updatesOn) {
        setTimeout(() => { void updater.check(); }, 20_000);
        setInterval(() => { void updater.check(); }, 6 * 60 * 60 * 1000).unref();
    }

    createWindow(kiosk, askToExit, offlineHooks);
    // Windows and Linux: a sign-in link that started the app
    const startLink = findAuthLink(process.argv);
    if (startLink) deliverAuthLink(startLink);
    app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(kiosk, askToExit, offlineHooks); });
});

app.on('window-all-closed', () => app.quit());
