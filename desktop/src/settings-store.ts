import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export interface StoredSettings { printer: string | null; kiosk: boolean; exitPinHash: string | null; cameraFolder: string | null; ftpEnabled: boolean; ftpPort: number; ftpPassword: string | null }

const DEFAULTS: StoredSettings = { printer: null, kiosk: true, exitPinHash: null, cameraFolder: null, ftpEnabled: false, ftpPort: 2121, ftpPassword: null };

/** 21 is what cameras expect when they cannot set a port; otherwise any ordinary port */
export function isFtpPort(v: unknown): v is number { return typeof v === 'number' && Number.isInteger(v) && (v === 21 || (v >= 1024 && v <= 65535)); }

/** Keeps only well-formed values; anything else falls back to its default. */
function clean(raw: unknown): StoredSettings {
    const r = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
    return {
        printer: typeof r.printer === 'string' && r.printer ? r.printer : DEFAULTS.printer,
        kiosk: typeof r.kiosk === 'boolean' ? r.kiosk : DEFAULTS.kiosk,
        exitPinHash: typeof r.exitPinHash === 'string' && r.exitPinHash ? r.exitPinHash : DEFAULTS.exitPinHash,
        cameraFolder: typeof r.cameraFolder === 'string' && r.cameraFolder ? r.cameraFolder : DEFAULTS.cameraFolder,
        ftpEnabled: typeof r.ftpEnabled === 'boolean' ? r.ftpEnabled : DEFAULTS.ftpEnabled,
        ftpPort: isFtpPort(r.ftpPort) ? r.ftpPort : DEFAULTS.ftpPort,
        ftpPassword: typeof r.ftpPassword === 'string' && r.ftpPassword ? r.ftpPassword : DEFAULTS.ftpPassword,
    };
}

/** Per-machine settings in one small JSON file, written atomically (temp file, then rename). */
export function createSettingsStore(filePath: string) {
    const read = (): StoredSettings => {
        try { return clean(JSON.parse(readFileSync(filePath, 'utf8'))); } catch { return { ...DEFAULTS }; }
    };
    return {
        get: read,
        update(patch: Partial<StoredSettings>) {
            const next = clean({ ...read(), ...patch });
            mkdirSync(dirname(filePath), { recursive: true });
            const tmp = filePath + '.tmp';
            writeFileSync(tmp, JSON.stringify(next, null, 2));
            renameSync(tmp, filePath);
        },
    };
}
