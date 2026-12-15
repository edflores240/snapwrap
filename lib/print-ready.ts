/**
 * Script for a print popup: prints once every image and font has loaded. Printing from the body's
 * onload fires before the photos have downloaded, which printed blank pages.
 */
export const PRINT_WHEN_READY = `<script>
(function () {
    var imgs = Array.prototype.slice.call(document.images);
    var loaded = imgs.map(function (img) {
        return img.complete ? Promise.resolve() : new Promise(function (done) { img.onload = img.onerror = done; });
    });
    var fonts = document.fonts ? document.fonts.ready : Promise.resolve();
    Promise.all(loaded.concat([fonts])).then(function () {
        return Promise.all(imgs.map(function (img) { return img.decode ? img.decode().catch(function () {}) : null; }));
    }).then(function () {
        setTimeout(function () { window.print(); setTimeout(function () { window.close(); }, 1000); }, 250);
    });
})();
</script>`;

/** Makes a value safe inside a double-quoted HTML attribute of a print popup (photo links come from the database) */
export function htmlAttr(value: string): string {
    return String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/**
 * A complete print document: every page is the exact paper size with no margins, so the printer picks the
 * right paper. `autoPrint` adds the script that prints once everything has loaded (browser frames); the
 * desktop app prints from its own window and asks for none.
 */
export function buildPrintHtml(body: string, widthMm: number, heightMm: number, opts: { autoPrint: boolean }): string {
    return `<!doctype html><html><head><title>Print</title><style>
        @page { size: ${widthMm}mm ${heightMm}mm; margin: 0 }
        * { margin: 0; padding: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact }
        .page { position: relative; width: ${widthMm}mm; height: ${heightMm}mm; overflow: hidden; page-break-after: always; break-after: page }
        .page:last-of-type { page-break-after: auto; break-after: auto }
        .full { display: block; width: 100%; height: 100% }
    </style></head><body>${body}${opts.autoPrint ? PRINT_WHEN_READY : ''}</body></html>`;
}
