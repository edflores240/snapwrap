// Links that ask for a new tab: pages with no way back open in their own window, which can simply be closed.
import http from 'node:http';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { _electron as electron } from 'playwright-core';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 39875;
const BASE = `http://localhost:${PORT}`;
const tmp = mkdtempSync(join(tmpdir(), 'snapwrap-links-'));
const server = http.createServer((req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(`<!doctype html><title>${req.url}</title><body>page ${req.url}<a id="guest" href="/g/wedding" target="_blank">guest camera</a></body>`); });
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));

const app = await electron.launch({ args: [root, `--user-data-dir=${join(tmp, 'profile')}`], env: { ...process.env, SNAPWRAP_URL: `${BASE}/admin/dashboard` } });
const page = await app.firstWindow();
let failures = 0;
const check = async (name, fn) => { try { await fn(); console.log('PASS', name); } catch (e) { failures++; console.log('FAIL', name, '-', e.message); } };
const path = (p) => new URL(p.url()).pathname;
const windows = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length);

try {
    await page.waitForLoadState('load');
    let child;
    await check('a "new tab" link to the guest camera opens a second window and leaves the admin page alone', async () => {
        [child] = await Promise.all([app.waitForEvent('window'), page.click('#guest')]);
        await child.waitForLoadState('load');
        assert.equal(path(child), '/g/wedding');
        assert.equal(path(page), '/admin/dashboard');
    });
    await check('the second window is ours: the desktop bridge is there, and a link inside it stays in it', async () => {
        assert.equal(await child.evaluate(() => typeof window.snapwrapDesktop), 'object');
        await child.click('#guest');
        await child.waitForTimeout(600);
        assert.equal(await windows(), 2);
    });
    await check('closing it returns to the admin page, still usable', async () => {
        await child.close();
        await page.waitForTimeout(300);
        assert.equal(await windows(), 1);
        assert.equal(await page.evaluate(() => document.title), '/admin/dashboard');
    });
    await check('the booth itself opens in the main window', async () => {
        await page.evaluate(() => { window.open('/e/wedding', '_blank'); });
        await page.waitForURL('**/e/wedding');
        assert.equal(await windows(), 1);
    });
    await check('from a PIN-locked booth a second window cannot be used to reach the admin area', async () => {
        await page.evaluate(() => window.snapwrapDesktop.admin.configureBooth(true));
        const [locked] = await Promise.all([app.waitForEvent('window'), page.evaluate(() => { window.open('/e/wedding/gallery', '_blank'); })]);
        await locked.waitForLoadState('load');
        await locked.evaluate(() => { location.href = '/admin/dashboard'; });
        await locked.waitForTimeout(600);
        assert.equal(path(locked), '/e/wedding/gallery');
        await page.evaluate(() => { window.open('/g/wedding', '_blank'); });
        await page.waitForTimeout(600);
        assert.equal(await windows(), 2);
        await locked.close();
    });
} finally {
    await app.close();
}

// The installed app starts in kiosk mode: the operator in the admin area still must not get stuck
mkdirSync(join(tmp, 'kiosk'), { recursive: true });
writeFileSync(join(tmp, 'kiosk', 'settings.json'), JSON.stringify({ kioskOn: true }));
const kiosk = await electron.launch({ args: [root, `--user-data-dir=${join(tmp, 'kiosk')}`], env: { ...process.env, SNAPWRAP_URL: `${BASE}/admin/dashboard`, SNAPWRAP_KIOSK: '1' } });
try {
    const k = await kiosk.firstWindow();
    await k.waitForLoadState('load');
    const count = () => kiosk.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length);
    await check('kiosk, in the admin area: a new-tab link opens a window that can be closed', async () => {
        const [c] = await Promise.all([kiosk.waitForEvent('window'), k.click('#guest')]);
        await c.waitForLoadState('load');
        await c.close();
        assert.equal(path(k), '/admin/dashboard');
    });
    await check('kiosk, on the booth: no second window', async () => {
        await k.evaluate(() => { location.href = '/e/wedding'; });
        await k.waitForURL('**/e/wedding');
        await k.waitForLoadState('load');
        await k.evaluate(() => { window.open('/g/wedding', '_blank'); });
        await k.waitForTimeout(600);
        assert.equal(await count(), 1);
    });
} finally {
    await kiosk.close();
    server.close();
}
console.log(failures ? `${failures} FAILED` : 'ALL PASS');
process.exit(failures ? 1 : 0);
