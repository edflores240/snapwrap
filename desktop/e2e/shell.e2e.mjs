// Smoke test: the app window is locked down and shows a friendly page with no connection.
import http from 'node:http';
import { readFileSync, mkdtempSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { _electron as electron } from 'playwright-core';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const PORT = 39871;
const URL_ = `http://localhost:${PORT}`;
const tmp = mkdtempSync(join(tmpdir(), 'snapwrap-e2e-'));
const externalLog = join(tmp, 'external.log');

const PAGE = `<!doctype html><title>Booth</title><body>
<a id="own" href="/e/launched" target="_blank">launch</a>
<a id="ext" href="https://example.org/x" target="_blank">external</a>
<button id="open" onclick="window.open('https://example.org/y')">open</button>
<p id="ready">booth page</p></body>`;

function startServer() {
    return new Promise((resolve) => {
        const s = http.createServer((_req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(PAGE); });
        s.listen(PORT, '127.0.0.1', () => resolve(s));
    });
}
const closeServer = (s) => new Promise((r) => { s.closeAllConnections?.(); s.close(r); });

// SNAPWRAP_APP_PATH runs the same checks against a packaged app (the binary inside the build folder)
const launch = (profile = 'profile') => electron.launch({
    ...(process.env.SNAPWRAP_APP_PATH ? { executablePath: process.env.SNAPWRAP_APP_PATH, args: [] } : { args: [root, `--user-data-dir=${join(tmp, profile)}`] }),
    env: { ...process.env, SNAPWRAP_URL: URL_, SNAPWRAP_TEST_EXTERNAL_LOG: externalLog },
});

let failures = 0;
async function check(name, fn) {
    try { await fn(); console.log('PASS', name); } catch (e) { failures++; console.log('FAIL', name, '-', e.message); }
}

// 1. The page, the bridge and the lock-down
{
    const server = await startServer();
    const app = await launch();
    const page = await app.firstWindow();
    await page.waitForSelector('#ready');

    await check('the page sees the bridge and its version', async () => {
        const v = await page.evaluate(() => window.snapwrapDesktop?.app.version);
        assert.match(v, /^\d+\.\d+\.\d+/);
    });
    await check('the page has no Node access', async () => {
        const r = await page.evaluate(() => ({ req: typeof window.require, proc: typeof window.process }));
        assert.deepEqual(r, { req: 'undefined', proc: 'undefined' });
    });
    await check('external links and window.open do not open app windows, and go to the system browser', async () => {
        let opened = 0;
        app.on('window', () => { opened++; });
        await page.click('#ext');
        await page.click('#open');
        await page.waitForTimeout(1500);
        assert.equal(opened, 0, 'a new app window was opened');
        assert.equal(app.windows().length, 1);
        const log = existsSync(externalLog) ? readFileSync(externalLog, 'utf8') : '';
        assert.ok(log.includes('https://example.org/x') && log.includes('https://example.org/y'), 'log: ' + log);
    });
    await check('a link to our own pages that asks for a new tab (Launch booth) opens in the same window', async () => {
        await page.click('#own');
        await page.waitForURL(/\/e\/launched$/, { timeout: 5000 });
        assert.equal(app.windows().length, 1);
    });
    await app.close();
    await closeServer(server);
}

// 2. Opened before, then no connection: the saved screen
{
    const app = await launch();
    const page = await app.firstWindow();
    await check('an app that has opened before shows its saved screen with no connection', async () => {
        await page.waitForSelector('#ready', { timeout: 10000 });
    });
    await app.close();
}

// 3. Never opened and no connection: friendly page, then the booth by itself once the site answers
{
    const app = await launch('new-profile');
    const page = await app.firstWindow();
    await check('shows "No connection" when the site cannot be reached', async () => {
        await page.waitForSelector('text=No connection', { timeout: 10000 });
    });
    const server = await startServer();
    await check('opens the booth by itself within 8 seconds of the site coming back', async () => {
        await page.waitForSelector('#ready', { timeout: 8000 });
    });
    await app.close();
    await closeServer(server);
}

process.exit(failures ? 1 : 0);
