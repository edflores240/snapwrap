import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

export interface FoundPhoto { name: string; path: string; size: number }
export interface FolderWatcher { stop(): void }

/** JPEG and PNG only: the formats the booth can show (RAW files, partial uploads and hidden files are skipped) */
export function isPhotoFile(name: string): boolean {
    return !name.startsWith('.') && /\.(jpe?g|png)$/i.test(name);
}

/**
 * Reports each new photo in a folder once. A camera or its tether software may still be writing the file, so a photo
 * counts only when its size and time have stopped changing for `stableMs`. Photos already in the folder at the start
 * are ignored, and a file that is replaced (same name, new content) counts again. Polling, not fs.watch, because
 * network shares and some cameras' drivers do not send reliable change events.
 */
export function createFolderWatcher(
    dir: string,
    onPhoto: (photo: FoundPhoto) => void,
    opts: { pollMs?: number; stableMs?: number } = {},
): FolderWatcher {
    const pollMs = opts.pollMs ?? 500;
    const stableMs = opts.stableMs ?? 800;

    const scan = (): Map<string, { size: number; mtimeMs: number }> => {
        const out = new Map<string, { size: number; mtimeMs: number }>();
        for (const name of readdirSync(dir)) {
            if (!isPhotoFile(name)) continue;
            try {
                const st = statSync(join(dir, name));
                if (st.isFile()) out.set(name, { size: st.size, mtimeMs: st.mtimeMs });
            } catch { /* vanished while scanning */ }
        }
        return out;
    };

    let initial: Map<string, { size: number; mtimeMs: number }>;
    try { initial = scan(); } catch { throw new Error('The camera folder cannot be read. Choose another folder.'); }

    const keyOf = (name: string, v: { size: number; mtimeMs: number }) => `${name}|${v.size}|${v.mtimeMs}`;
    const done = new Set<string>([...initial].map(([n, v]) => keyOf(n, v)));
    const pending = new Map<string, { size: number; mtimeMs: number; since: number }>();

    const tick = () => {
        let now: Map<string, { size: number; mtimeMs: number }>;
        try { now = scan(); } catch { return; }
        const t = Date.now();
        for (const [name, v] of now) {
            if (done.has(keyOf(name, v)) || v.size === 0) { pending.delete(name); continue; }
            const p = pending.get(name);
            if (!p || p.size !== v.size || p.mtimeMs !== v.mtimeMs) { pending.set(name, { ...v, since: t }); continue; }
            if (t - p.since >= stableMs) {
                pending.delete(name);
                done.add(keyOf(name, v));
                onPhoto({ name, path: join(dir, name), size: v.size });
            }
        }
        for (const name of pending.keys()) if (!now.has(name)) pending.delete(name);
    };

    const timer = setInterval(tick, pollMs);
    return { stop: () => clearInterval(timer) };
}
