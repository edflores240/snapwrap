// Kiosk lock: once the booth is showing, guests cannot be taken to the admin area without the operator PIN.
import http from 'node:http';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { _electron as electron } from 'playwright-core';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 39872;
const BASE = `http://localhost:${PORT}`;
const tmp = mkdtempSync(join(tmpdir(), 'snapwrap-lock-'));

const server = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end(`<!doctype html><title>${req.url}</title><body>page ${req.url}</body>`);
});
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));

mkdirSync(join(tmp, 'profile'), { recursive: true });
writeFileSync(join(tmp, 'profile', 'settings.json'), JSON.stringify({ kioskOn: true }));
const app = await electron.launch({ args: [root, `--user-data-dir=${join(tmp, 'profile')}`], env: { ...process.env, SNAPWRAP_URL: `${BASE}/e/test`, SNAPWRAP_KIOSK: '1' } });
const page = await app.firstWindow();
let failures = 0;
const check = async (name, fn) => { try { await fn(); console.log('PASS', name); } catch (e) { failures++; console.log('FAIL', name, '-', e.message); } };
const go = async (path) => { await page.evaluate((p) => { location.href = p; }, path); await page.waitForTimeout(800); return new URL(page.url()).pathname; };

try {
    await page.waitForLoadState('load');
    await check('kiosk is active', async () => assert.equal((await page.evaluate(() => window.snapwrapDesktop.settings.get())).kioskActive, true));
    await check('set an operator PIN', async () => { await page.evaluate(() => window.snapwrapDesktop.settings.set({ exitPin: '1234' })); });
    await check('the booth cannot be left for the admin area', async () => assert.equal(await go('/admin/dashboard'), '/e/test'));
    await check('other booth pages are fine', async () => assert.equal(await go('/e/test/gallery'), '/e/test/gallery'));
    await check('a wrong PIN does not unlock', async () => {
        assert.equal((await page.evaluate(() => window.snapwrapDesktop.admin.unlock('0000'))).ok, false);
        assert.equal(await go('/admin/dashboard'), '/e/test/gallery');
    });
    await check('the right PIN unlocks the admin area', async () => {
        assert.equal((await page.evaluate(() => window.snapwrapDesktop.admin.unlock('1234'))).ok, true);
        assert.equal(await go('/admin/dashboard'), '/admin/dashboard');
    });
    await check('opening a booth again locks it again', async () => {
        assert.equal(await go('/e/test'), '/e/test');
        assert.equal(await go('/admin/dashboard'), '/e/test');
    });
    await check('an event that does not require the PIN is not locked, and the next booth page asks again', async () => {
        await page.evaluate(() => window.snapwrapDesktop.admin.configureBooth(false));
        assert.equal(await go('/admin/dashboard'), '/admin/dashboard');
        assert.equal(await go('/e/test'), '/e/test');
        assert.equal(await go('/admin/dashboard'), '/e/test');
        await page.evaluate(() => window.snapwrapDesktop.admin.configureBooth(true));
        assert.equal(await go('/admin/dashboard'), '/e/test');
    });
} finally {
    await app.close();
    server.close();
}
console.log(failures ? `${failures} FAILED` : 'ALL PASS');
process.exit(failures ? 1 : 0);
