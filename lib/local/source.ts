// Whether the last database read came from the server or from the copy on this computer.
/** counts answers from the copy, so a sync can tell that what it just read was not fresh */
export let copyAnswers = 0;
export let readingCopy = false;

export function noteSource(source: 'server' | 'copy') {
    if (source === 'copy') copyAnswers++;
    const next = source === 'copy';
    if (next === readingCopy) return;
    readingCopy = next;
    window.dispatchEvent(new Event('sw-source'));
}
