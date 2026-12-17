/**
 * Runs every loader and reports how far along they are (0 to 1). Resolves when all have finished, failed ones
 * included, or when the time limit passes: a slow or missing file must never leave the page covered.
 */
export function preload(loaders: (() => Promise<unknown>)[], onProgress: (done: number) => void, timeoutMs: number): Promise<void> {
    if (!loaders.length) { onProgress(1); return Promise.resolve(); }
    return new Promise((resolve) => {
        let done = 0;
        const timer = setTimeout(resolve, timeoutMs);
        const one = () => {
            onProgress(++done / loaders.length);
            if (done === loaders.length) { clearTimeout(timer); resolve(); }
        };
        loaders.forEach((load) => { load().then(one, one); });
    });
}
