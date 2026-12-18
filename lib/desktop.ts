/**
 * The bridge the SnapWrap desktop app adds to the page (window.snapwrapDesktop). In a normal browser it does
 * not exist, so everything that uses it goes through getDesktop() and keeps a browser fallback.
 * The desktop package keeps its own copy of these shapes (desktop/src/validate.ts): change both together.
 */
export type DesktopPrintResult =
    | { ok: true; printer?: string | null; before?: string[] | null }
    | { ok: false; error: 'printer_missing' | 'invalid' | 'failed'; message: string };

/** displayName is what people recognise; name is what the system (and a print job) needs */
export interface DesktopPrinter { name: string; displayName: string; /** Whether it can print right now. Older builds, and a system that does not say, omit these. */ state?: 'ready' | 'offline' | 'attention'; note?: string }
/** `kiosk` is the saved setting; `kioskActive` is whether this run is actually a kiosk (a dev run never is). Older builds omit it. */
export interface DesktopSettings { printer: string | null; kiosk: boolean; cameraFolder?: string | null; kioskActive?: boolean; hasExitPin: boolean; ftp?: DesktopFtp }
/** currentPin is required for any change once an exit PIN is set */
export type DesktopSettingsPatch = { printer?: string | null; kiosk?: boolean; exitPin?: string | null; currentPin?: string; ftpEnabled?: boolean; ftpPort?: number; ftpNewPassword?: boolean };

/** The Wi-Fi camera receiver: what to type into the camera, and whether it is listening */
export interface DesktopFtp { enabled: boolean; port: number; user: string; password: string | null; addresses: string[]; running: boolean; error: string | null }

export type DesktopUpdateState =
    | { kind: 'idle' }
    | { kind: 'available'; version: string; auto: boolean }
    | { kind: 'downloading'; version: string; percent: number }
    | { kind: 'ready'; version: string }
    | { kind: 'error' };

export interface DesktopOfflineStatus { prepared: boolean; ready: boolean; preparedAt: number | null; bytes: number; failed: string[] }
export interface DesktopPrepareResult { ready: boolean; bytes: number; failed: string[] }

export interface SnapwrapDesktop {
    app: { version: string };
    printers: {
        list(): Promise<DesktopPrinter[]>;
        /** Opens the chosen printer's own settings window (paper type, quality ...). Needs the PIN once one is set. Older builds do not have this. */
        /** Jobs of ours the printer still has waiting or printing (those in `before` don't count); null when the system does not say. Older builds do not have this. */
        queue?(opts: { printer: string | null; before: string[] | null }): Promise<{ jobs: number | null }>;
        openPreferences?(opts?: { pin?: string; printer?: string | null }): Promise<{ ok: boolean }>;
    };
    print(job: { html: string; widthMm: number; heightMm: number; copies?: number; printer?: string | null }): Promise<DesktopPrintResult>;
    offline: {
        prepareEvent(slug: string, event: unknown): Promise<DesktopPrepareResult>;
        status(slug: string): Promise<DesktopOfflineStatus>;
        /** The saved event, or null when it was never prepared or the last Prepare did not finish */
        loadEvent(slug: string): Promise<unknown | null>;
        /** Keeps admin screens for use with no internet. Older builds do not have this. */
        savePages?(paths: string[]): Promise<{ saved: number }>;
    };
    photos: { backup(slug: string, fileName: string, bytes: Uint8Array): Promise<{ ok: boolean }> };
    /** Leave the booth for the admin area. Needs the operator PIN once one is set; older builds do not have this. */
    admin?: { unlock(pin?: string): Promise<{ ok: boolean }>; isLocked(): Promise<{ locked: boolean; hasPin: boolean }>; configureBooth(requirePin: boolean): Promise<void> };
    /** Photos from a camera arrive as files in a folder on this computer. Older builds do not have this. */
    camera?: {
        chooseFolder(pin?: string): Promise<{ folder: string | null }>;
        start(): Promise<{ ok: true; folder: string } | { ok: false; error: 'no_folder' | 'unreadable'; folder?: string }>;
        stop(): Promise<void>;
        /** Returns a function that stops listening */
        onPhoto(cb: (photo: { name: string; bytes: Uint8Array }) => void): () => void;
    };
    /** Print statistics kept on this computer. Older builds do not have this. */
    stats?: {
        record(record: { at: number; copies: number; printer: string | null; event: string | null; sendMs: number | null; printMs: number | null; ok: boolean }): Promise<{ ok: boolean }>;
        list(): Promise<{ at: number; copies: number; printer: string | null; event: string | null; sendMs: number | null; printMs: number | null; ok: boolean }[]>;
    };
    /** Sign in with Google or Facebook in the person's own browser. Older builds do not have this. */
    signIn?: {
        /** Opens Supabase's sign-in address in the browser; refuses anything else */
        open(url: string): Promise<{ ok: boolean }>;
        /** The code (or failure) the browser handed back, once; null when there is none */
        take(): Promise<{ kind: 'code'; code: string } | { kind: 'error' } | null>;
        /** Called when a link from the browser arrives; returns a function that stops listening */
        onLink(cb: () => void): () => void;
    };
    /** Updating the app from inside it. Older builds do not have this. */
    updates?: {
        state(): Promise<DesktopUpdateState>;
        /** Looks for a newer version now */
        check(): Promise<DesktopUpdateState>;
        /** Windows: downloads it here. Elsewhere: opens the installer download in the browser. */
        download(): Promise<DesktopUpdateState>;
        /** Windows only, once the download is ready: closes the app and installs */
        restart(): Promise<void>;
        onState(cb: (state: DesktopUpdateState) => void): () => void;
    };
    settings: { get(): Promise<DesktopSettings>; set(patch: DesktopSettingsPatch): Promise<DesktopSettings> };
}

declare global {
    interface Window { snapwrapDesktop?: SnapwrapDesktop }
}

/** The desktop bridge, or null in a browser (and on the server). */
export function getDesktop(): SnapwrapDesktop | null {
    return typeof window === 'undefined' ? null : window.snapwrapDesktop ?? null;
}
