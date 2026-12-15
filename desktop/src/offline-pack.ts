import { mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { safeEventFolder } from './photo-backup.ts';

export interface Pack { event: unknown; urls: string[]; ready: boolean; failed: string[]; preparedAt: number; bytes: number }
export interface PackStatus { prepared: boolean; ready: boolean; preparedAt: number | null; bytes: number; failed: string[] }

/** Every http(s) address in the JSON (whole strings only), each once, in the order first seen */
export function collectUrls(value: unknown): string[] {
    const seen = new Set<string>();
    const walk = (v: unknown) => {
        if (typeof v === 'string') {
            if (/^https?:\/\/\S+$/i.test(v)) seen.add(v);
        } else if (Array.isArray(v)) {
            v.forEach(walk);
        } else if (v && typeof v === 'object') {
            Object.values(v as Record<string, unknown>).forEach(walk);
        }
    };
    walk(value);
    return [...seen];
}

/** One JSON file per prepared event, written atomically */
export function createPackStore(dir: string) {
    const file = (slug: string) => {
        const safe = safeEventFolder(slug);
        return safe ? join(dir, `pack-${safe}.json`) : null;
    };
    const readPack = (path: string): Pack | null => {
        try {
            const p = JSON.parse(readFileSync(path, 'utf8')) as Pack;
            return p && typeof p === 'object' && Array.isArray(p.urls) && typeof p.ready === 'boolean' ? p : null;
        } catch { return null; }
    };
    return {
        save(slug: string, pack: Pack) {
            const path = file(slug);
            if (!path) throw new Error('Invalid event slug');
            mkdirSync(dir, { recursive: true });
            const tmp = path + '.tmp';
            writeFileSync(tmp, JSON.stringify(pack));
            renameSync(tmp, path);
        },
        load(slug: string): Pack | null {
            const path = file(slug);
            return path ? readPack(path) : null;
        },
        status(slug: string): PackStatus {
            const p = this.load(slug);
            return p
                ? { prepared: true, ready: p.ready, preparedAt: p.preparedAt, bytes: p.bytes, failed: p.failed }
                : { prepared: false, ready: false, preparedAt: null, bytes: 0, failed: [] };
        },
        list(): { slug: string; name: string; ready: boolean }[] {
            let names: string[] = [];
            try { names = readdirSync(dir); } catch { return []; }
            const out: { slug: string; name: string; ready: boolean }[] = [];
            for (const f of names) {
                const m = /^pack-(.+)\.json$/.exec(f);
                const p = m ? readPack(join(dir, f)) : null;
                if (!m || !p) continue;
                const ev = (p.event ?? {}) as { name?: unknown };
                out.push({ slug: m[1], name: typeof ev.name === 'string' ? ev.name : m[1], ready: p.ready });
            }
            return out;
        },
    };
}
