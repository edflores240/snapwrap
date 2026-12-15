/** "Printers" that save a file or open a dialog instead of printing. Never offered, never used, in a booth. */
const VIRTUAL = /pdf|xps|onenote|\bfax\b|document writer|save to|print to file/i;

export function isVirtualPrinter(p: { name: string; displayName?: string }): boolean {
    return VIRTUAL.test(p.name) || VIRTUAL.test(p.displayName ?? '');
}
