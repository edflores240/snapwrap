/**
 * The bridge the SnapWrap desktop app adds to the page (window.snapwrapDesktop). In a normal browser it does
 * not exist, so everything that uses it goes through getDesktop() and keeps a browser fallback.
 * The desktop package keeps its own copy of these shapes (desktop/src/validate.ts): change both together.
 */
export type DesktopPrintResult =
    | { ok: true }
    | { ok: false; error: 'printer_missing' | 'invalid' | 'failed'; message: string };

/** displayName is what people recognise; name is what the system (and a print job) needs */
export interface DesktopPrinter { name: string; displayName: string }
/** `kiosk` is the saved setting; `kioskActive` is whether this run is actually a kiosk (a dev run never is). Older builds omit it. */
export interface DesktopSettings { printer: string | null; kiosk: boolean; kioskActive?: boolean; hasExitPin: boolean }
/** currentPin is required for any change once an exit PIN is set */
export type DesktopSettingsPatch = { printer?: string | null; kiosk?: boolean; exitPin?: string | null; currentPin?: string };

export interface DesktopOfflineStatus { prepared: boolean; ready: boolean; preparedAt: number | null; bytes: number; failed: string[] }
export interface DesktopPrepareResult { ready: boolean; bytes: number; failed: string[] }

export interface SnapwrapDesktop {
    app: { version: string };
    printers: { list(): Promise<DesktopPrinter[]> };
    print(job: { html: string; widthMm: number; heightMm: number; copies?: number }): Promise<DesktopPrintResult>;
    offline: {
        prepareEvent(slug: string, event: unknown): Promise<DesktopPrepareResult>;
        status(slug: string): Promise<DesktopOfflineStatus>;
        /** The saved event, or null when it was never prepared or the last Prepare did not finish */
        loadEvent(slug: string): Promise<unknown | null>;
    };
    photos: { backup(slug: string, fileName: string, bytes: Uint8Array): Promise<{ ok: boolean }> };
    /** Leave the booth for the admin area. Needs the operator PIN once one is set; older builds do not have this. */
    admin?: { unlock(pin?: string): Promise<{ ok: boolean }>; configureBooth(requirePin: boolean): Promise<void> };
    settings: { get(): Promise<DesktopSettings>; set(patch: DesktopSettingsPatch): Promise<DesktopSettings> };
}

declare global {
    interface Window { snapwrapDesktop?: SnapwrapDesktop }
}

/** The desktop bridge, or null in a browser (and on the server). */
export function getDesktop(): SnapwrapDesktop | null {
    return typeof window === 'undefined' ? null : window.snapwrapDesktop ?? null;
}
