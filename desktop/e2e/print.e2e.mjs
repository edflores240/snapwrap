// Silent printing through the bridge. Jobs go to PDF files (SNAPWRAP_PRINT_TO_PDF_DIR) so size and pages can be checked.
import http from 'node:http';
import { readFileSync, readdirSync, mkdtempSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { _electron as electron } from 'playwright-core';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 39872;
const tmp = mkdtempSync(join(tmpdir(), 'snapwrap-print-'));
const pdfDir = join(tmp, 'pdf');
const userData = join(tmp, 'userdata');

const server = http.createServer((q, res) => {
    if (q.url === '/hang') return; // never answers: a photo that will not load
    res.writeHead(200, { 'content-type': 'text/html' }); res.end('<!doctype html><title>t</title><p id="ready">x</p>');
});
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));

const app = await electron.launch({
    args: [root, `--user-data-dir=${userData}`],
    env: { ...process.env, SNAPWRAP_URL: `http://localhost:${PORT}`, SNAPWRAP_PRINT_TO_PDF_DIR: pdfDir, SNAPWRAP_TEST_PRINT_DEADLINE_MS: '4000' },
});
const page = await app.firstWindow();
await page.waitForSelector('#ready');

const doc = (pages, w, h, extra = '') => `<!doctype html><html><head><style>@page { size: ${w}mm ${h}mm; margin: 0 }
* { margin: 0; padding: 0 } .page { position: relative; width: ${w}mm; height: ${h}mm; overflow: hidden; page-break-after: always }
.page:last-of-type { page-break-after: auto }</style></head><body>${Array.from({ length: pages }, (_, i) => `<div class="page"><h1>Page ${i + 1}</h1>${extra}</div>`).join('')}</body></html>`;
const print = (job) => page.evaluate((j) => window.snapwrapDesktop.print(j), job);
const pdfs = () => (existsSync(pdfDir) ? readdirSync(pdfDir) : []).filter((f) => f.endsWith('.pdf')).sort();
const pdfText = (f) => readFileSync(join(pdfDir, f), 'latin1');
const mm = (pt) => pt / 72 * 25.4;

let failures = 0;
async function check(name, fn) { try { await fn(); console.log('PASS', name); } catch (e) { failures++; console.log('FAIL', name, '-', e.message); } }

await check('a 102 x 152 mm job makes one PDF of that paper size', async () => {
    const r = await print({ html: doc(1, 101.6, 152.4), widthMm: 101.6, heightMm: 152.4 });
    assert.deepEqual(r, { ok: true });
    const files = pdfs();
    assert.equal(files.length, 1);
    const box = pdfText(files[0]).match(/\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/);
    assert.ok(box, 'no MediaBox found');
    assert.ok(Math.abs(mm(+box[1]) - 101.6) < 1, 'width ' + mm(+box[1]));
    assert.ok(Math.abs(mm(+box[2]) - 152.4) < 1, 'height ' + mm(+box[2]));
});

await check('a two-page document makes a two-page PDF', async () => {
    const before = pdfs().length;
    assert.deepEqual(await print({ html: doc(2, 101.6, 152.4), widthMm: 101.6, heightMm: 152.4 }), { ok: true });
    const f = pdfs()[before];
    const pages = (pdfText(f).match(/\/Type\s*\/Page[^s]/g) || []).length;
    assert.equal(pages, 2);
});

await check('a large job (about 11 MB of image data) prints', async () => {
    const side = 1700, row = side * 3, size = 54 + row * side;
    const bmp = Buffer.alloc(size, 255);
    bmp.write('BM'); bmp.writeUInt32LE(size, 2); bmp.writeUInt32LE(54, 10); bmp.writeUInt32LE(40, 14);
    bmp.writeInt32LE(side, 18); bmp.writeInt32LE(side, 22); bmp.writeUInt16LE(1, 26); bmp.writeUInt16LE(24, 28);
    const html = doc(1, 210, 297, `<img style="width:100mm" src="data:image/bmp;base64,${bmp.toString('base64')}">`);
    assert.ok(html.length > 10_000_000);
    const before = pdfs().length;
    assert.deepEqual(await print({ html, widthMm: 210, heightMm: 297 }), { ok: true });
    assert.equal(pdfs().length, before + 1);
});

await check('two prints fired together both finish, in the order they were sent', async () => {
    const before = pdfs();
    // A portrait job first, a landscape job second: the files must come out in that order
    const [r1, r2] = await page.evaluate(([a, b]) => Promise.all([
        window.snapwrapDesktop.print({ html: a, widthMm: 101.6, heightMm: 152.4 }),
        window.snapwrapDesktop.print({ html: b, widthMm: 152.4, heightMm: 101.6 }),
    ]), [doc(1, 101.6, 152.4), doc(1, 152.4, 101.6)]);
    assert.deepEqual([r1, r2], [{ ok: true }, { ok: true }]);
    const added = pdfs().filter((f) => !before.includes(f));
    assert.equal(added.length, 2);
    const size = (f) => { const m = pdfText(f).match(/\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/); return [mm(+m[1]), mm(+m[2])]; };
    const [first, second] = added.map(size);
    assert.ok(first[0] < first[1], 'first should be portrait');
    assert.ok(second[0] > second[1], 'second should be landscape');
});

await check('a saved printer that does not exist gives "printer_missing" and prints nothing', async () => {
    await page.evaluate(() => window.snapwrapDesktop.settings.set({ printer: 'Does Not Exist' }));
    const before = pdfs().length;
    const r = await print({ html: doc(1, 101.6, 152.4), widthMm: 101.6, heightMm: 152.4 });
    assert.equal(r.ok, false);
    assert.equal(r.error, 'printer_missing');
    assert.ok(r.message.includes('Does Not Exist'));
    assert.equal(pdfs().length, before);
    await page.evaluate(() => window.snapwrapDesktop.settings.set({ printer: null }));
});

await check('an event\'s own printer that does not exist gives "printer_missing" even though the computer has a valid choice', async () => {
    const before = pdfs().length;
    const r = await print({ html: doc(1, 101.6, 152.4), widthMm: 101.6, heightMm: 152.4, printer: 'Event Printer Gone' });
    assert.equal(r.ok, false);
    assert.equal(r.error, 'printer_missing');
    assert.ok(r.message.includes('Event Printer Gone'));
    assert.equal(pdfs().length, before);
});

await check('the printer queue answers with a job count (or null when the system does not say) and never trusts bad input', async () => {
    for (const arg of [undefined, null, 'Does Not Exist', { printer: 'Does Not Exist', before: [] }, { printer: 'x'.repeat(300), before: [] }, { printer: 'P', before: [1, 2] }, { printer: 'P', before: null }]) {
        const r = await page.evaluate((a) => window.snapwrapDesktop.printers.queue(a), arg);
        assert.ok(r && (r.jobs === null || Number.isInteger(r.jobs)), JSON.stringify(r));
    }
});

await check('print statistics: a good record is kept, bad ones are refused, and the list survives', async () => {
    const good = { at: Date.now(), copies: 2, printer: 'P', event: 'e2e', sendMs: 1000, printMs: 20000, ok: true };
    assert.deepEqual(await page.evaluate((r) => window.snapwrapDesktop.stats.record(r), good), { ok: true });
    for (const bad of [null, { at: 1, copies: 0, ok: true }, { ...good, printer: 'x'.repeat(300) }]) {
        assert.deepEqual(await page.evaluate((r) => window.snapwrapDesktop.stats.record(r), bad), { ok: false });
    }
    const list = await page.evaluate(() => window.snapwrapDesktop.stats.list());
    assert.ok(list.some((r) => r.event === 'e2e' && r.copies === 2));
    assert.ok(list.every((r) => r.event !== null || r.at > 0));
});

await check('a job whose photo never loads is cancelled, and the next job still prints', async () => {
    const before = pdfs().length;
    const stuck = doc(1, 101.6, 152.4, `<img src="http://127.0.0.1:${PORT}/hang">`);
    const [a, b] = await page.evaluate(([s, ok]) => Promise.all([
        window.snapwrapDesktop.print({ html: s, widthMm: 101.6, heightMm: 152.4 }),
        window.snapwrapDesktop.print({ html: ok, widthMm: 101.6, heightMm: 152.4 }),
    ]), [stuck, doc(1, 101.6, 152.4)]);
    assert.equal(a.ok, false); assert.equal(a.error, 'failed'); assert.match(a.message, /too long/i);
    assert.deepEqual(b, { ok: true });
    assert.equal(pdfs().length, before + 1);
});

await check('malformed jobs are refused as "invalid"', async () => {
    const before = pdfs().length;
    for (const bad of [{ html: 5, widthMm: 100, heightMm: 100 }, { html: 'x', widthMm: NaN, heightMm: 100 }, { html: 'x', widthMm: 100, heightMm: -4 }, { html: 'x', widthMm: 100, heightMm: 100, copies: 0 }, { html: 'x', widthMm: 100, heightMm: 100, copies: 1.5 }, null]) {
        const r = await print(bad);
        assert.equal(r.ok, false); assert.equal(r.error, 'invalid');
    }
    assert.equal(pdfs().length, before);
});

await check('settings keep a chosen printer and refuse bad values', async () => {
    const s = await page.evaluate(() => window.snapwrapDesktop.settings.set({ printer: 'X Printer', kiosk: false }));
    assert.equal(s.printer, 'X Printer'); assert.equal(s.kiosk, false); assert.equal(s.hasExitPin, false);
    const rejected = await page.evaluate(() => window.snapwrapDesktop.settings.set({ kiosk: 'yes' }).then(() => false, () => true));
    assert.equal(rejected, true);
    await page.evaluate(() => window.snapwrapDesktop.settings.set({ printer: null, kiosk: true }));
});

await check('the printer list is an array of { name, displayName }', async () => {
    const list = await page.evaluate(() => window.snapwrapDesktop.printers.list());
    assert.ok(Array.isArray(list));
    for (const p of list) assert.ok(typeof p.name === 'string' && typeof p.displayName === 'string');
});

await app.close();
server.close();
process.exit(failures ? 1 : 0);
