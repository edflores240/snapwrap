// The booth's public files keep working with the server gone, and private pages are never kept.
import http from 'node:http';
import { mkdtempSync, readdirSync, readFileSync, truncateSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { _electron as electron } from 'playwright-core';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 39874, SB = 39875;
const userData = mkdtempSync(join(tmpdir(), 'snapwrap-offline-'));
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

const state = { counter: 0, slowPageMs: 0, posts: 0 };
const BOOTH = '<!doctype html><title>Booth</title><p id="ready">booth</p><script src="/_next/static/app.js"></script><img id="bg" src="/templates/bg.png"><img id="st" src="http://localhost:' + SB + '/storage/v1/object/public/sticker.png">';
const siteHandler = (req, res) => {
    const url = req.url.split('?')[0];
    if (req.method === 'POST') { state.posts++; res.writeHead(200); return res.end('posted'); }
    if (url === '/e/test') { setTimeout(() => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(BOOTH); }, state.slowPageMs); return; }
    if (url === '/_next/static/app.js') { res.writeHead(200, { 'content-type': 'text/javascript' }); return res.end('window.__js = 1;'); }
    if (url === '/templates/bg.png') { res.writeHead(200, { 'content-type': 'image/png' }); return res.end(PNG); }
    if (url === '/admin/secret' || url === '/api/data') { res.writeHead(200, { 'content-type': 'text/plain' }); return res.end('secret-' + (++state.counter)); }
    res.writeHead(404); res.end('nope');
};
const sbHandler = (req, res) => {
    res.writeHead(200, { 'content-type': 'image/png', 'access-control-allow-origin': '*' });
    res.end(PNG);
};
const servers = {};
const up = (name, port, h) => new Promise((r) => { servers[name] = http.createServer(h).listen(port, '127.0.0.1', r); });
const down = (name) => new Promise((r) => { servers[name]?.closeAllConnections?.(); servers[name] ? servers[name].close(r) : r(); servers[name] = null; });
const upAll = async () => { await up('site', SITE, siteHandler); await up('sb', SB, sbHandler); };
const downAll = async () => { await down('site'); await down('sb'); };

const launch = (env = {}) => electron.launch({
    args: [root, `--user-data-dir=${userData}`],
    env: { ...process.env, SNAPWRAP_URL: `http://localhost:${SITE}`, SNAPWRAP_SUPABASE_URL: `http://localhost:${SB}`, ...env },
});
// The app's own start-up load may still be finishing (it lands on the offline page when the site is down), so retry if it interrupts
const loadBooth = async (page) => {
    for (let i = 0; ; i++) {
        try { await page.goto(`http://localhost:${SITE}/e/test`, { waitUntil: 'load', timeout: 15000 }); await page.waitForSelector('#ready', { timeout: 15000 }); return; }
        catch (e) { if (i >= 3 || !/interrupted|detached|destroyed/i.test(String(e))) throw e; await new Promise((r) => setTimeout(r, 500)); }
    }
};
const imagesOk = (page) => page.evaluate(() => ['bg', 'st'].every((id) => { const i = document.getElementById(id); return i.complete && i.naturalWidth > 0; }));

let failures = 0;
async function check(name, fn) { try { await fn(); console.log('PASS', name); } catch (e) { failures++; console.log('FAIL', name, '-', e.message); } }

// A. online: the booth loads and everything it uses is recorded
await upAll();
{
    const app = await launch();
    const page = await app.firstWindow();
    await check('online: the booth page, script and both images load', async () => {
        await loadBooth(page);
        await page.waitForFunction(() => window.__js === 1 && ['bg', 'st'].every((id) => document.getElementById(id).complete));
        assert.equal(await imagesOk(page), true);
    });
    await check('private pages are fetched fresh every time while online', async () => {
        const a = await page.evaluate(() => fetch('/admin/secret').then((r) => r.text()));
        const b = await page.evaluate(() => fetch('/admin/secret').then((r) => r.text()));
        assert.notEqual(a, b);
    });
    await check('a POST is never cached: both reach the server', async () => {
        const before = state.posts;
        await page.evaluate(() => fetch('/e/test', { method: 'POST', body: new Blob(['photo-bytes']) }).then((r) => r.text()));
        await page.evaluate(() => fetch('/e/test', { method: 'POST', body: new Blob(['photo-bytes']) }).then((r) => r.text()));
        assert.equal(state.posts, before + 2);
    });
    await app.close();
}

// B. server gone: the same files come from the cache, private pages do not
await downAll();
{
    const app = await launch();
    const page = await app.firstWindow();
    await check('offline: the booth page, script and both images load from the cache', async () => {
        await loadBooth(page);
        await page.waitForFunction(() => window.__js === 1 && ['bg', 'st'].every((id) => document.getElementById(id).complete));
        assert.equal(await imagesOk(page), true);
    });
    await check('offline: private pages and POSTs are not served from anywhere', async () => {
        for (const [path, method] of [['/admin/secret', 'GET'], ['/api/data', 'GET'], ['/e/test', 'POST']]) {
            const r = await page.evaluate(([p, m]) => fetch(p, { method: m }).then(() => 'answered', () => 'failed'), [path, method]);
            assert.equal(r, 'failed', `${method} ${path}`);
        }
    });
    await app.close();
}

// C. server up but answering slowly: the cached copy is used after the timeout
await upAll();
state.slowPageMs = 8000;
{
    const app = await launch({ SNAPWRAP_TEST_NET_TIMEOUT_MS: '1500' });
    const page = await app.firstWindow();
    await check('a slow server falls back to the cached page within a few seconds', async () => {
        const t = Date.now();
        await loadBooth(page);
        assert.ok(Date.now() - t < 5000, `took ${Date.now() - t} ms`);
    });
    await app.close();
}

// D. a damaged cache entry is ignored, not served
state.slowPageMs = 0;
{
    const cacheDir = join(userData, 'net-cache');
    for (const f of readdirSync(cacheDir).filter((f) => f.endsWith('.bin'))) {
        if (readFileSync(join(cacheDir, f), 'latin1').includes('id="ready"')) truncateSync(join(cacheDir, f), 10);
    }
    await downAll();
    let app = await launch();
    let page = await app.firstWindow();
    await check('a truncated cache entry is not served and the app keeps running', async () => {
        const loaded = await page.goto(`http://localhost:${SITE}/e/test`, { timeout: 8000 }).then(() => page.locator('#ready').count().then((n) => n > 0), () => false);
        assert.equal(loaded, false);
        assert.equal(await app.evaluate(({ app: a }) => a.isReady()), true);
    });
    await app.close();
    await upAll();
    app = await launch();
    page = await app.firstWindow();
    await check('with the server back, the damaged entry is replaced by a fresh copy', async () => { await loadBooth(page); });
    await app.close();
}

// E. cold start with no network: a prepared booth opens by itself; with nothing prepared the friendly page shows
await downAll();
{
    const fresh = mkdtempSync(join(tmpdir(), 'snapwrap-cold-'));
    const launchFresh = () => electron.launch({
        args: [root, `--user-data-dir=${fresh}`],
        env: { ...process.env, SNAPWRAP_URL: `http://localhost:${SITE}`, SNAPWRAP_SUPABASE_URL: `http://localhost:${SB}` },
    });
    let app = await launchFresh();
    let page = await app.firstWindow();
    await check('nothing prepared + no network: the "No connection" page', async () => {
        await page.waitForSelector('text=No connection', { timeout: 10000 });
    });
    await app.close();

    await upAll();
    app = await launchFresh();
    page = await app.firstWindow();
    await check('online: open the booth and Prepare it', async () => {
        await loadBooth(page);
        const ev = { id: 'e1', slug: 'test', name: 'Test', config: { bg: `http://localhost:${SITE}/templates/bg.png`, sticker: `http://localhost:${SB}/storage/v1/object/public/sticker.png` } };
        const r = await page.evaluate((e) => window.snapwrapDesktop.offline.prepareEvent('test', e), ev);
        assert.equal(r.ready, true, JSON.stringify(r));
    });
    await app.close();
    await downAll();

    app = await launchFresh();
    page = await app.firstWindow();
    await check('prepared + no network: the app opens the last booth by itself', async () => {
        await page.waitForSelector('#ready', { timeout: 15000 });
        assert.match(page.url(), /\/e\/test$/);
        assert.equal(await page.evaluate(() => window.__js), 1);
    });
    await app.close();
}

process.exit(failures ? 1 : 0);
