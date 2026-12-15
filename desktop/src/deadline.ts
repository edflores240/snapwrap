/** Resolves with `work`'s result, or, after `ms`, calls `onTimeout` (to clean up) and resolves with what it returns. */
export function withDeadline<T>(work: Promise<T>, ms: number, onTimeout: () => T): Promise<T> {
    let timer: ReturnType<typeof setTimeout>;
    const late = new Promise<T>((resolve) => { timer = setTimeout(() => resolve(onTimeout()), ms); });
    return Promise.race([work, late]).finally(() => clearTimeout(timer));
}
