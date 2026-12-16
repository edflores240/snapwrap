// Printer preferences: the app opens the settings of the printer saved in its settings, and asks for the PIN once one is set.
import http from 'node:http';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { _electron as electron } from 'playwright-core';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 39874;
const tmp = mkdtempSync(join(tmpdir(), 'snapwrap-prefs-'));
const log = join(tmp, 'prefs.log');
const server = http.createServer((_q, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<!doctype html><body>x'); });
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
const app = await electron.launch({ args: [root, `--user-data-dir=${join(tmp, 'profile')}`], env: { ...process.env, SNAPWRAP_URL: `http://localhost:${PORT}/e/t`, SNAPWRAP_TEST_PREFS_LOG: log } });
const page = await app.firstWindow();
let failures = 0;
const check = async (name, fn) => { try { await fn(); console.log('PASS', name); } catch (e) { failures++; console.log('FAIL', name, '-', e.message); } };
try {
    await page.waitForLoadState('load');
    await check('opens the preferences without a PIN when none is set', async () => {
        assert.deepEqual(await page.evaluate(() => window.snapwrapDesktop.printers.openPreferences()), { ok: true });
        assert.equal(readFileSync(log, 'utf8').trim().split('\n').length, 1);
    });
    await check('with a PIN set, a missing or wrong PIN is refused and the right one works', async () => {
        await page.evaluate(() => window.snapwrapDesktop.settings.set({ exitPin: '1234' }));
        const before = readFileSync(log, 'utf8').trim().split('\n').length;
        for (const pin of [undefined, '0000']) {
            const refused = await page.evaluate((p) => window.snapwrapDesktop.printers.openPreferences(p === undefined ? undefined : { pin: p }).then(() => false, () => true), pin);
            assert.equal(refused, true);
        }
        assert.equal(readFileSync(log, 'utf8').trim().split('\n').length, before);
        assert.deepEqual(await page.evaluate(() => window.snapwrapDesktop.printers.openPreferences({ pin: '1234' })), { ok: true });
        assert.equal(readFileSync(log, 'utf8').trim().split('\n').length, before + 1);
    });
} finally { await app.close(); server.close(); }
console.log(failures ? `${failures} FAILED` : 'ALL PASS');
process.exit(failures ? 1 : 0);
