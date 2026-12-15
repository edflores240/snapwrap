import { mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const MAX_PHOTO_BYTES = 40 * 1024 * 1024;

const SLUG = /^[a-z0-9][a-z0-9_-]{0,80}$/i;
const FILE = /^[A-Za-z0-9_-]{1,80}\.jpg$/;

/** The folder name for an event, or null if it is not a plain slug (nothing with slashes, dots or spaces) */
export function safeEventFolder(slug: unknown): string | null {
    return typeof slug === 'string' && SLUG.test(slug) ? slug.toLowerCase() : null;
}

export type BackupResult = { ok: true; path: string } | { ok: false; reason: 'invalid' | 'too_large' | 'failed' };

/** Writes one photo to <root>/<event>/<name>.jpg: only JPEG bytes, only plain names, only inside that folder. */
export function backupPhoto(root: string, slug: string, fileName: string, bytes: Uint8Array): BackupResult {
    const folder = safeEventFolder(slug);
    if (!folder || typeof fileName !== 'string' || !FILE.test(fileName)) return { ok: false, reason: 'invalid' };
    if (!(bytes instanceof Uint8Array) || bytes.length < 3 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return { ok: false, reason: 'invalid' };
    if (bytes.length > MAX_PHOTO_BYTES) return { ok: false, reason: 'too_large' };
    try {
        const dir = join(root, folder);
        mkdirSync(dir, { recursive: true });
        const path = join(dir, fileName);
        const tmp = path + '.tmp';
        writeFileSync(tmp, bytes);
        renameSync(tmp, path);
        return { ok: true, path };
    } catch {
        return { ok: false, reason: 'failed' };
    }
}
