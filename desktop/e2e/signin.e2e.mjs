// Sign in with Google/Facebook through the browser: the app opens only Supabase's sign-in address, and takes the code back from a snapwrap:// link.
import http from 'node:http';
import { mkdtempSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { _electron as electron } from 'playwright-core';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 39877;
const SUPABASE = 'http://127.0.0.1:39879';
const tmp = mkdtempSync(join(tmpdir(), 'snapwrap-signin-'));
const log = join(tmp, 'external.log');
const server = http.createServer((_req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<!doctype html><title>login</title><body>login'); });
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));

const app = await electron.launch({ args: [root, `--user-data-dir=${join(tmp, 'profile')}`], env: { ...process.env, SNAPWRAP_URL: `http://localhost:${PORT}/admin/login`, SNAPWRAP_SUPABASE_URL: SUPABASE, SNAPWRAP_TEST_EXTERNAL_LOG: log } });
const page = await app.firstWindow();
let failures = 0;
const check = async (name, fn) => { try { await fn(); console.log('PASS', name); } catch (e) { failures++; console.log('FAIL', name, '-', e.message); } };
const CODE = '7c1f6d2e-3b44-4c0a-9a53-0d8e2f1b6a90';
const macLink = (url) => app.evaluate(({ app: a }, u) => { a.emit('open-url', { preventDefault() { } }, u); }, url);
const argvLink = (url) => app.evaluate(({ app: a }, u) => { a.emit('second-instance', {}, ['SnapWrap', u], ''); }, url);
const take = () => page.evaluate(() => window.snapwrapDesktop.signIn.take());
const nudges = () => page.evaluate(() => window.__nudges);

try {
    await page.waitForLoadState('load');
    await page.evaluate(() => { window.__nudges = 0; window.snapwrapDesktop.signIn.onLink(() => { window.__nudges++; }); });

    await check('the page can open Supabase\'s sign-in address in the browser', async () => {
        const url = `${SUPABASE}/auth/v1/authorize?provider=google&redirect_to=x`;
        assert.deepEqual(await page.evaluate((u) => window.snapwrapDesktop.signIn.open(u), url), { ok: true });
        assert.match(readFileSync(log, 'utf8'), /\/auth\/v1\/authorize\?provider=google/);
    });
    await check('any other address is refused and never opened', async () => {
        const before = readFileSync(log, 'utf8');
        for (const bad of ['https://evil.example/auth/v1/authorize?provider=google', `${SUPABASE}/auth/v1/token`, 'file:///etc/passwd', 'javascript:alert(1)', 42, null]) {
            assert.deepEqual(await page.evaluate((u) => window.snapwrapDesktop.signIn.open(u), bad), { ok: false });
        }
        assert.equal(readFileSync(log, 'utf8'), before);
    });
    await check('a code that comes back on macOS reaches the page once', async () => {
        await macLink(`snapwrap://auth?code=${CODE}`);
        await page.waitForFunction(() => window.__nudges === 1);
        assert.deepEqual(await take(), { kind: 'code', code: CODE });
        assert.equal(await take(), null);
    });
    await check('a code that comes back on Windows or Linux (a start-up argument) reaches the page too', async () => {
        await argvLink(`snapwrap://auth?code=${CODE}`);
        await page.waitForFunction(() => window.__nudges === 2);
        assert.deepEqual(await take(), { kind: 'code', code: CODE });
    });
    await check('a cancelled sign-in is reported, with none of the link\'s text', async () => {
        await macLink('snapwrap://auth?error=access_denied&error_description=Call+this+number');
        await page.waitForFunction(() => window.__nudges === 3);
        assert.deepEqual(await take(), { kind: 'error' });
    });
    await check('links that are not ours are ignored', async () => {
        for (const bad of ['snapwrap://admin?code=' + CODE, 'https://auth/?code=' + CODE, 'snapwrap://auth?code=short', 'snapwrap://auth?code=<script>']) await macLink(bad);
        await page.waitForTimeout(400);
        assert.equal(await nudges(), 3);
        assert.equal(await take(), null);
    });
} finally {
    await app.close();
    server.close();
}
if (!existsSync(log)) failures++;
console.log(failures ? `${failures} FAILED` : 'ALL PASSED');
process.exit(failures ? 1 : 0);
