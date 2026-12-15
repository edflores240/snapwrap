import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export interface CachedResponse { status: number; contentType: string; body: Buffer; storedAt: number }

const KEY = /^[0-9a-f]{64}$/;

/**
 * Responses on disk, one body file and one small metadata file per key. Writes go through a temp file and a
 * rename, and a body only counts if its length and checksum match, so a crash mid-write reads as "not there".
 */
export function createDiskCache(dir: string, opts: { maxEntryBytes?: number } = {}) {
    const maxEntryBytes = opts.maxEntryBytes ?? 25 * 1024 * 1024;
    const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex');

    function writeAtomic(path: string, data: Buffer | string) {
        const tmp = path + '.tmp';
        writeFileSync(tmp, data);
        renameSync(tmp, path);
    }

    return {
        get(key: string): CachedResponse | null {
            if (!KEY.test(key)) return null;
            try {
                const meta = JSON.parse(readFileSync(join(dir, key + '.json'), 'utf8')) as { status: number; contentType: string; storedAt: number; length: number; sha: string };
                const body = readFileSync(join(dir, key + '.bin'));
                if (body.length !== meta.length || sha(body) !== meta.sha) return null;
                return { status: meta.status, contentType: meta.contentType, body, storedAt: meta.storedAt };
            } catch { return null; }
        },
        put(key: string, r: CachedResponse): boolean {
            if (!KEY.test(key) || r.body.length > maxEntryBytes) return false;
            try {
                mkdirSync(dir, { recursive: true });
                // Body first: an entry is only visible once its metadata exists
                writeAtomic(join(dir, key + '.bin'), r.body);
                writeAtomic(join(dir, key + '.json'), JSON.stringify({ status: r.status, contentType: r.contentType, storedAt: r.storedAt, length: r.body.length, sha: sha(r.body) }));
                return true;
            } catch { return false; }
        },
        sizeBytes(): number {
            try { return readdirSync(dir).filter((f) => f.endsWith('.bin')).reduce((n, f) => n + statSync(join(dir, f)).size, 0); } catch { return 0; }
        },
        clear() {
            try { rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ }
        },
    };
}
