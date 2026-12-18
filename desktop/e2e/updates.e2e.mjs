// In-app updates (the notice on a Mac, or any computer that cannot install by itself): finds a newer release and opens the right installer.
import http from 'node:http';
import { mkdtempSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { _electron as electron } from 'playwright-core';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 39878;
const tmp = mkdtempSync(join(tmpdir(), 'snapwrap-updates-'));
const log = join(tmp, 'external.log');
const dl = (name) => `https://github.com/edflores240/snapwrap/releases/download/desktop-v9.9.9/${name}`;
const release = { tag_name: 'desktop-v9.9.9', assets: ['SnapWrapBooth-9.9.9-arm64.dmg', 'SnapWrapBooth-9.9.9-x64.dmg', 'SnapWrapBooth-Setup-9.9.9.exe', 'latest.yml'].map((name) => ({ name, browser_download_url: dl(name) })) };
let answer = { status: 200, body: release };
const server = http.createServer((req, res) => {
    if (req.url === '/latest') { res.writeHead(answer.status, { 'content-type': 'application/json' }); res.end(JSON.stringify(answer.body)); return; }
    res.writeHead(200, { 'content-type': 'text/html' }); res.end('<!doctype html><title>admin</title><body>admin');
});
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));

const app = await electron.launch({ args: [root, `--user-data-dir=${join(tmp, 'profile')}`], env: { ...process.env, SNAPWRAP_URL: `http://localhost:${PORT}/admin/dashboard`, SNAPWRAP_RELEASES_URL: `http://127.0.0.1:${PORT}/latest`, SNAPWRAP_TEST_EXTERNAL_LOG: log } });
const page = await app.firstWindow();
let failures = 0;
const check = async (name, fn) => { try { await fn(); console.log('PASS', name); } catch (e) { failures++; console.log('FAIL', name, '-', e.message); } };
const call = (fn) => page.evaluate(fn);
const opened = () => (existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n').filter(Boolean) : []);

try {
    await page.waitForLoadState('load');
    await page.evaluate(() => { window.__states = []; window.snapwrapDesktop.updates.onState((s) => window.__states.push(s)); });

    await check('before looking, nothing is offered', async () => {
        assert.deepEqual(await call(() => window.snapwrapDesktop.updates.state()), { kind: 'idle' });
    });
    await check('a newer release is found, and the page is told', async () => {
        const state = await call(() => window.snapwrapDesktop.updates.check());
        assert.equal(state.kind, 'available');
        assert.equal(state.version, '9.9.9');
        assert.equal(typeof state.auto, 'boolean');
        await page.waitForFunction(() => window.__states.some((s) => s.kind === 'available'));
    });
    await check('Update opens the installer for this computer, from our own releases', async () => {
        await call(() => window.snapwrapDesktop.updates.download());
        const urls = opened();
        assert.equal(urls.length, 1);
        assert.match(urls[0], process.platform === 'win32' ? /Setup-9\.9\.9\.exe$/ : process.arch === 'arm64' ? /-arm64\.dmg$/ : /-x64\.dmg$/);
        assert.ok(urls[0].startsWith('https://github.com/edflores240/snapwrap/releases/download/'));
    });
    await check('restart does nothing when there is nothing downloaded', async () => {
        await call(() => window.snapwrapDesktop.updates.restart());
        assert.equal((await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)), 1);
    });
    await check('a release that is not a desktop version is ignored', async () => {
        answer = { status: 200, body: { tag_name: 'something-else', assets: [] } };
        await call(() => window.snapwrapDesktop.updates.check());
        assert.deepEqual(await call(() => window.snapwrapDesktop.updates.state()), { kind: 'idle' });
    });
    await check('when GitHub does not answer, nothing is shown and nothing breaks', async () => {
        answer = { status: 500, body: {} };
        assert.deepEqual(await call(() => window.snapwrapDesktop.updates.check()), { kind: 'idle' });
    });
    await check('the same version, or an older one, is not offered', async () => {
        answer = { status: 200, body: { ...release, tag_name: 'desktop-v0.0.1' } };
        assert.deepEqual(await call(() => window.snapwrapDesktop.updates.check()), { kind: 'idle' });
    });
} finally {
    await app.close();
    server.close();
}
console.log(failures ? `${failures} FAILED` : 'ALL PASSED');
process.exit(failures ? 1 : 0);
