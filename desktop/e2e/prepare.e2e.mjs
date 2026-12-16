// Prepare for offline, reading the pack back with no server, and the photo backup, through the bridge.
import http from 'node:http';
import { mkdtempSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { _electron as electron } from 'playwright-core';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const SITE = 39876, SB = 39877, FOREIGN = 39878;
const tmp = mkdtempSync(join(tmpdir(), 'snapwrap-prepare-'));
const userData = join(tmp, 'userdata');
const docs = join(tmp, 'docs');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const BOOTH = '<!doctype html><title>Booth</title><p id="ready">booth</p><script src="/_next/static/app.js"></script>';

const servers = [];
const serve = (port, handler) => new Promise((r) => { const s = http.createServer(handler).listen(port, '127.0.0.1', r); servers.push(s); });
await serve(SITE, (req, res) => {
    const url = req.url.split('?')[0];
    if (url.startsWith('/e/') || url === '/' || url === '/admin/dashboard') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(BOOTH); }
    if (url === '/_next/static/app.js') { res.writeHead(200, { 'content-type': 'text/javascript' }); return res.end('window.__js = 1;'); }
    if (url === '/templates/bg.png') { res.writeHead(200, { 'content-type': 'image/png' }); return res.end(PNG); }
    res.writeHead(404); res.end('nope');
});
await serve(SB, (req, res) => {
    if (req.url.includes('missing')) { res.writeHead(404); return res.end('nope'); }
    res.writeHead(200, { 'content-type': 'image/png', 'access-control-allow-origin': '*' }); res.end(PNG);
});
await serve(FOREIGN, (_q, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<!doctype html><p id="ready">foreign</p>'); });

const launch = () => electron.launch({
    args: [root, `--user-data-dir=${userData}`],
    env: { ...process.env, SNAPWRAP_URL: `http://localhost:${SITE}`, SNAPWRAP_SUPABASE_URL: `http://localhost:${SB}`, SNAPWRAP_TEST_DOCUMENTS_DIR: docs },
});
const event = (slug, sticker) => ({ id: 'e1', slug, name: 'Event ' + slug, config: { templates: [{ bg: `http://localhost:${SITE}/templates/bg.png`, stickers: [`http://localhost:${SB}/storage/v1/object/public/${sticker}`], website: 'https://example.org/not-kept' }] } });
const jpeg = [0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4];

let failures = 0;
async function check(name, fn) { try { await fn(); console.log('PASS', name); } catch (e) { failures++; console.log('FAIL', name, '-', e.message); } }

let app = await launch();
let page = await app.firstWindow();
await page.waitForSelector('#ready');

await check('Prepare downloads everything and reports ready with a size', async () => {
    const r = await page.evaluate((ev) => window.snapwrapDesktop.offline.prepareEvent('test', ev), event('test', 'sticker.png'));
    assert.equal(r.ready, true, JSON.stringify(r));
    assert.ok(r.bytes > 0);
    assert.deepEqual(r.failed, []);
    const s = await page.evaluate(() => window.snapwrapDesktop.offline.status('test'));
    assert.equal(s.prepared, true); assert.equal(s.ready, true); assert.ok(s.preparedAt > 0);
});

await check('an event with a file that cannot be downloaded is not ready and lists it', async () => {
    const r = await page.evaluate((ev) => window.snapwrapDesktop.offline.prepareEvent('bad', ev), event('bad', 'missing.png'));
    assert.equal(r.ready, false);
    assert.deepEqual(r.failed, [`http://localhost:${SB}/storage/v1/object/public/missing.png`]);
    assert.equal(await page.evaluate(() => window.snapwrapDesktop.offline.loadEvent('bad')), null);
    assert.equal((await page.evaluate(() => window.snapwrapDesktop.offline.status('bad'))).ready, false);
});

await check('an event that was never prepared reads as unprepared and loads as null', async () => {
    assert.equal((await page.evaluate(() => window.snapwrapDesktop.offline.status('never'))).prepared, false);
    assert.equal(await page.evaluate(() => window.snapwrapDesktop.offline.loadEvent('never')), null);
});

await check('invalid prepare requests are refused', async () => {
    for (const [slug, ev] of [['../x', { slug: '../x' }], ['a', null], ['a', { slug: 'b' }]]) {
        const r = await page.evaluate(([s, e]) => window.snapwrapDesktop.offline.prepareEvent(s, e).then(() => 'ok', () => 'refused'), [slug, ev]);
        assert.equal(r, 'refused', slug);
    }
});

await app.close();
for (const s of servers) { s.closeAllConnections?.(); s.close(); }

// With every server gone, in a fresh start, the pack is still there
app = await launch();
page = await app.firstWindow();
await check('with no server at all, the prepared event still loads from disk, the unready one does not', async () => {
    // The prepared booth page itself comes from the cache, so it has the bridge even with every server down
    for (let i = 0; ; i++) {
        try { await page.goto(`http://localhost:${SITE}/e/test`, { timeout: 15000 }); await page.waitForSelector('#ready', { timeout: 15000 }); break; }
        catch (e) { if (i >= 3) throw e; await new Promise((r) => setTimeout(r, 500)); }
    }
    const { good, bad } = await page.evaluate(async () => ({ good: await window.snapwrapDesktop.offline.loadEvent('test'), bad: await window.snapwrapDesktop.offline.loadEvent('bad') }));
    assert.equal(good.slug, 'test'); assert.equal(bad, null);
});
await app.close();

// Photo backup and who may call the bridge (new servers for the page)
const servers2 = [];
await new Promise((r) => servers2.push(http.createServer((q, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<!doctype html><p id="ready">x</p>'); }).listen(SITE, '127.0.0.1', r)));
await new Promise((r) => servers2.push(http.createServer((q, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<!doctype html><p id="ready">foreign</p>'); }).listen(FOREIGN, '127.0.0.1', r)));
app = await launch();
page = await app.firstWindow();
await page.waitForSelector('#ready');

await check('a photo is written to Documents/SnapWrap/<event>/, bad names and bytes are refused', async () => {
    const ok = await page.evaluate((b) => window.snapwrapDesktop.photos.backup('my-event', 'p_1.jpg', new Uint8Array(b)), jpeg);
    assert.deepEqual(ok, { ok: true });
    assert.deepEqual([...readFileSync(join(docs, 'my-event', 'p_1.jpg'))], jpeg);
    for (const [slug, name, bytes] of [['../x', 'a.jpg', jpeg], ['my-event', '../a.jpg', jpeg], ['my-event', 'a.png', jpeg], ['my-event', 'a.jpg', [1, 2, 3, 4]]]) {
        const r = await page.evaluate(([s, n, b]) => window.snapwrapDesktop.photos.backup(s, n, new Uint8Array(b)), [slug, name, bytes]);
        assert.deepEqual(r, { ok: false }, `${slug} ${name}`);
    }
    assert.equal(existsSync(join(docs, '..', 'x')), false);
});

await check('the bridge refuses a page of another site and the app\'s own local pages', async () => {
    await page.goto(`http://localhost:${FOREIGN}/`);
    const foreign = await page.evaluate(() => (window.snapwrapDesktop ? window.snapwrapDesktop.offline.status('test').then(() => 'answered', () => 'refused') : 'no bridge'));
    assert.notEqual(foreign, 'answered');
    await page.goto('file://' + join(root, 'assets', 'offline.html'));
    const local = await page.evaluate(() => (window.snapwrapDesktop ? window.snapwrapDesktop.offline.status('test').then(() => 'answered', () => 'refused') : 'no bridge'));
    assert.notEqual(local, 'answered');
});
await app.close();
for (const s of servers2) { s.closeAllConnections?.(); s.close(); }
process.exit(failures ? 1 : 0);
