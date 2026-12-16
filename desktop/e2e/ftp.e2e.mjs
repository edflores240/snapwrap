// Wi-Fi camera: turn the receiver on, send a photo to it over FTP (curl), and see it arrive in the app.
import http from 'node:http';
import net from 'node:net';
import { execFile } from 'node:child_process';
import { mkdtempSync, writeFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { _electron as electron } from 'playwright-core';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 39874;
const FTP_PORT = 39921;
const tmp = mkdtempSync(join(tmpdir(), 'snapwrap-ftp-'));
const folder = join(tmp, 'camera');
const shot = join(tmp, 'IMG_1.jpg');
writeFileSync(shot, Buffer.alloc(200_000, 5));

const server = http.createServer((req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<!doctype html><body>x</body>'); });
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
// Something else holding a port on every interface, as another program would
const squatter = net.createServer();
await new Promise((r) => squatter.listen(0, r));
const curl = (password, name) => new Promise((resolve) => execFile('curl', ['-sS', '--max-time', '15', '-T', shot, `ftp://snapwrap:${password}@127.0.0.1:${FTP_PORT}/${name}`], (e) => resolve(!e)));

const app = await electron.launch({ args: [root, `--user-data-dir=${join(tmp, 'profile')}`], env: { ...process.env, SNAPWRAP_URL: `http://localhost:${PORT}/admin/dashboard`, SNAPWRAP_TEST_CHOOSE_FOLDER: folder } });
const page = await app.firstWindow();
let failures = 0;
const check = async (name, fn) => { try { await fn(); console.log('PASS', name); } catch (e) { failures++; console.log('FAIL', name, '-', e.message); } };
const ftp = () => page.evaluate(async () => (await window.snapwrapDesktop.settings.get()).ftp);

try {
    await page.waitForLoadState('load');
    await check('the receiver is off to begin with', async () => assert.equal((await ftp()).running, false));
    let password;
    await check('turning it on starts it and makes a password', async () => {
        const r = await page.evaluate((p) => window.snapwrapDesktop.settings.set({ ftpPort: p }).then(() => window.snapwrapDesktop.camera.chooseFolder()).then(() => window.snapwrapDesktop.settings.set({ ftpEnabled: true })), FTP_PORT);
        assert.equal(r.ftp.running, true, JSON.stringify(r.ftp));
        assert.match(r.ftp.password, /^[a-z0-9]{8}$/);
        password = r.ftp.password;
    });
    await check('a wrong password is refused', async () => assert.equal(await curl('wrong', 'x.jpg'), false));
    await check('a photo sent by the camera reaches the page', async () => {
        await page.evaluate(() => { window.__got = []; window.snapwrapDesktop.camera.onPhoto((p) => window.__got.push({ name: p.name, size: p.bytes.length })); return window.snapwrapDesktop.camera.start(); });
        assert.equal(await curl(password, 'IMG_1.jpg'), true);
        await page.waitForFunction(() => window.__got.length > 0, null, { timeout: 8000 });
        assert.deepEqual(await page.evaluate(() => window.__got[0]), { name: 'IMG_1.jpg', size: 200_000 });
        assert.deepEqual(readdirSync(folder), ['IMG_1.jpg']);
    });
    await check('a port already in use is reported, not crashed on', async () => {
        const r = await page.evaluate((p) => window.snapwrapDesktop.settings.set({ ftpPort: p }), squatter.address().port);
        assert.equal(r.ftp.running, false);
        assert.match(r.ftp.error, /in use/);
    });
    await check('turning it off stops it', async () => {
        await page.evaluate((p) => window.snapwrapDesktop.settings.set({ ftpPort: p }), FTP_PORT);
        const r = await page.evaluate(() => window.snapwrapDesktop.settings.set({ ftpEnabled: false }));
        assert.equal(r.ftp.running, false);
        assert.equal(await curl(password, 'y.jpg'), false);
    });
} finally {
    await app.close();
    server.close();
    squatter.close();
}
console.log(failures ? `${failures} FAILED` : 'ALL PASS');
process.exit(failures ? 1 : 0);
