// Camera folder: a photo written into the chosen folder reaches the page; nothing else does.
import http from 'node:http';
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { _electron as electron } from 'playwright-core';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 39873;
const tmp = mkdtempSync(join(tmpdir(), 'snapwrap-camera-'));
const folder = join(tmp, 'camera');
mkdirSync(folder);

const server = http.createServer((req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(`<!doctype html><title>x</title><body>${req.url}</body>`); });
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
const app = await electron.launch({ args: [root, `--user-data-dir=${join(tmp, 'profile')}`], env: { ...process.env, SNAPWRAP_URL: `http://localhost:${PORT}/e/test`, SNAPWRAP_TEST_CHOOSE_FOLDER: folder } });
const page = await app.firstWindow();
let failures = 0;
const check = async (name, fn) => { try { await fn(); console.log('PASS', name); } catch (e) { failures++; console.log('FAIL', name, '-', e.message); } };

try {
    await page.waitForLoadState('load');
    await check('start without a folder says so', async () => {
        assert.deepEqual(await page.evaluate(() => window.snapwrapDesktop.camera.start()), { ok: false, error: 'no_folder' });
    });
    await check('choosing a folder saves it in the settings', async () => {
        assert.equal((await page.evaluate(() => window.snapwrapDesktop.camera.chooseFolder())).folder, folder);
        assert.equal((await page.evaluate(() => window.snapwrapDesktop.settings.get())).cameraFolder, folder);
    });
    await check('a new photo in the folder reaches the page (and nothing else does)', async () => {
        await page.evaluate(() => { window.__got = []; window.snapwrapDesktop.camera.onPhoto((p) => window.__got.push({ name: p.name, n: p.bytes.length })); });
        assert.equal((await page.evaluate(() => window.snapwrapDesktop.camera.start())).ok, true);
        writeFileSync(join(folder, 'notes.txt'), 'x');
        writeFileSync(join(folder, 'raw.cr3'), 'x');
        writeFileSync(join(folder, 'IMG_0001.JPG'), Buffer.alloc(5000, 7));
        await page.waitForFunction(() => window.__got.length > 0, null, { timeout: 8000 });
        await page.waitForTimeout(1500);
        assert.deepEqual(await page.evaluate(() => window.__got), [{ name: 'IMG_0001.JPG', n: 5000 }]);
    });
    await check('after stop, new photos are not sent', async () => {
        await page.evaluate(() => window.snapwrapDesktop.camera.stop());
        writeFileSync(join(folder, 'IMG_0002.JPG'), Buffer.alloc(10, 1));
        await page.waitForTimeout(2500);
        assert.equal(await page.evaluate(() => window.__got.length), 1);
    });
} finally {
    await app.close();
    server.close();
}
console.log(failures ? `${failures} FAILED` : 'ALL PASS');
process.exit(failures ? 1 : 0);
