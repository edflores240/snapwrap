// A normal (non-kiosk) run: an event that requires the PIN keeps the window on the booth until the PIN is entered.
import http from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { _electron as electron } from 'playwright-core';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 39873;
const BASE = `http://localhost:${PORT}`;
const tmp = mkdtempSync(join(tmpdir(), 'snapwrap-lockn-'));

const server = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end(`<!doctype html><title>${req.url}</title><body>page ${req.url}</body>`);
});
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));

const app = await electron.launch({ args: [root, `--user-data-dir=${join(tmp, 'profile')}`], env: { ...process.env, SNAPWRAP_URL: `${BASE}/admin/dashboard` } });
const page = await app.firstWindow();
let failures = 0;
const check = async (name, fn) => { try { await fn(); console.log('PASS', name); } catch (e) { failures++; console.log('FAIL', name, '-', e.message); } };
const go = async (path) => { await page.evaluate((p) => { location.href = p; }, path); await page.waitForTimeout(800); return new URL(page.url()).pathname; };
const back = async () => { await page.evaluate(() => history.back()); await page.waitForTimeout(800); return new URL(page.url()).pathname; };
const state = () => page.evaluate(() => window.snapwrapDesktop.admin.isLocked());

try {
    await page.waitForLoadState('load');
    await check('this is a normal run, not a kiosk', async () => assert.equal((await page.evaluate(() => window.snapwrapDesktop.settings.get())).kioskActive, false));
    await check('set an operator PIN', async () => { await page.evaluate(() => window.snapwrapDesktop.settings.set({ exitPin: '1234' })); });
    await check('a booth that does not require the PIN lets the operator go back freely', async () => {
        await go('/e/test');
        await page.evaluate(() => window.snapwrapDesktop.admin.configureBooth(false));
        assert.deepEqual(await state(), { locked: false, hasPin: true });
        assert.equal(await back(), '/admin/dashboard');
    });
    await check('a booth that requires the PIN is locked: no going back, no jumping to admin', async () => {
        await go('/e/test');
        await page.evaluate(() => window.snapwrapDesktop.admin.configureBooth(true));
        assert.deepEqual(await state(), { locked: true, hasPin: true });
        assert.equal(await back(), '/e/test');
        assert.equal(await go('/admin/dashboard'), '/e/test');
    });
    await check('a wrong PIN keeps it locked, the right PIN lets the operator back', async () => {
        assert.equal((await page.evaluate(() => window.snapwrapDesktop.admin.unlock('0000'))).ok, false);
        assert.equal(await back(), '/e/test');
        assert.equal((await page.evaluate(() => window.snapwrapDesktop.admin.unlock('1234'))).ok, true);
        assert.equal(await back(), '/admin/dashboard');
    });
    await check('with no PIN set, the switch cannot lock anyone in: unlock needs nothing', async () => {
        await page.evaluate(() => window.snapwrapDesktop.settings.set({ exitPin: null, currentPin: '1234' }));
        await go('/e/test');
        await page.evaluate(() => window.snapwrapDesktop.admin.configureBooth(true));
        assert.deepEqual(await state(), { locked: true, hasPin: false });
        assert.equal((await page.evaluate(() => window.snapwrapDesktop.admin.unlock())).ok, true);
        assert.equal(await go('/admin/dashboard'), '/admin/dashboard');
    });
} finally {
    await app.close();
    server.close();
}
console.log(failures ? `${failures} FAILED` : 'ALL PASS');
process.exit(failures ? 1 : 0);
