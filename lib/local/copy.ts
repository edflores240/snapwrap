// What the desktop app keeps on this computer for working without internet (IndexedDB).
import type { LocalCopy } from './answer';

const DB = 'sw-local';

function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest): Promise<T> {
    return new Promise((resolve, reject) => {
        const open = indexedDB.open(DB, 1);
        open.onupgradeneeded = () => open.result.createObjectStore('kv');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
            const db = open.result;
            const tx = db.transaction('kv', mode);
            const request = work(tx.objectStore('kv'));
            tx.oncomplete = () => { db.close(); resolve(request.result as T); };
            tx.onerror = tx.onabort = () => { db.close(); reject(tx.error); };
        };
    });
}
const get = <T,>(key: string) => run<T | undefined>('readonly', (s) => s.get(key));
const put = (key: string, value: unknown) => run<void>('readwrite', (s) => s.put(value, key));

export const loadCopy = async () => (await get<LocalCopy>('copy')) ?? null;
export const saveCopy = (copy: LocalCopy) => put('copy', copy);
/** Signing out leaves nothing of the account behind */
export const clearCopy = () => run<void>('readwrite', (s) => s.clear()).catch(() => undefined);

/** Older events the operator asked to keep ready on this computer */
export const keptEvents = async () => (await get<string[]>('kept').catch(() => undefined)) ?? [];
export async function setKept(eventId: string, keep: boolean) {
    const rest = (await keptEvents()).filter((id) => id !== eventId);
    await put('kept', keep ? [...rest, eventId] : rest);
}
/** What was last downloaded for each event, so unchanged events are not downloaded again */
export const downloaded = async () => (await get<Record<string, string>>('downloaded').catch(() => undefined)) ?? {};
export const setDownloaded = (value: Record<string, string>) => put('downloaded', value);
