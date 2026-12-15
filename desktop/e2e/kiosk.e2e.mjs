// Kiosk behaviour and the PIN-protected exit.
import http from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { _electron as electron } from 'playwright-core';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 39873;
let hits = 0;
const server = http.createServer((_q, res) => { hits++; res.writeHead(200, { 'content-type': 'text/html' }); res.end('<!doctype html><title>t</title><p id="ready">x</p>'); });
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));

let failures = 0;
async function check(name, fn) { try { await fn(); console.log('PASS', name); } catch (e) { failures++; console.log('FAIL', name, '-', e.message); } }

const launch = () => electron.launch({
    args: [root, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'snapwrap-kiosk-'))}`],
    env: { ...process.env, SNAPWRAP_URL: `http://localhost:${PORT}`, SNAPWRAP_KIOSK: '1', SNAPWRAP_TEST_PIN_LOCK_MS: '4000' },
});
// Real key events through Electron's own input path (Playwright's keyboard skips it)
const press = (app, keyCode, modifiers = []) => app.evaluate(({ BrowserWindow }, [k, m]) => {
    const wc = BrowserWindow.getAllWindows()[0].webContents;
    wc.sendInputEvent({ type: 'keyDown', keyCode: k, modifiers: m });
    wc.sendInputEvent({ type: 'keyUp', keyCode: k, modifiers: m });
}, [keyCode, modifiers]);
const exited = (app) => new Promise((resolve) => app.process().once('exit', () => resolve(true)));
const stillRunning = async (app, ms = 1500) => !(await Promise.race([exited(app), new Promise((r) => setTimeout(() => r(false), ms))]));

// 1. Window behaviour
{
    const app = await launch();
    const page = await app.firstWindow();
    await page.waitForSelector('#ready');

    await check('the window is a fullscreen kiosk', async () => {
        const kiosk = await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; return w.isKiosk() || w.isFullScreen(); });
        assert.equal(kiosk, true);
    });
    await check('reload shortcuts do not reload the page', async () => {
        const before = hits;
        for (const [k, m] of [['F5', []], ['R', ['control']], ['R', ['meta']], ['R', ['control', 'shift']]]) { await press(app, k, m); await page.waitForTimeout(300); }
        assert.equal(hits, before);
    });
    await check('closing the window (Alt+F4 / Ctrl+W) does not quit', async () => {
        await press(app, 'W', ['control']);
        await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
        assert.equal(await stillRunning(app), true);
    });
    await check('an OS-level quit (shutdown, installer update) is not blocked by kiosk mode', async () => {
        const second = await launch();
        await (await second.firstWindow()).waitForSelector('#ready');
        const gone = exited(second);
        await second.evaluate(({ app: a }) => a.quit());
        await Promise.race([gone, new Promise((_, rej) => setTimeout(() => rej(new Error('still running')), 5000))]);
    });
    await check('with no PIN set the exit shortcut quits straight away', async () => {
        const gone = exited(app);
        await press(app, 'Q', ['control', 'shift']);
        await Promise.race([gone, new Promise((_, rej) => setTimeout(() => rej(new Error('still running')), 5000))]);
    });
}

// 2. PIN-protected exit
{
    const app = await launch();
    const page = await app.firstWindow();
    await page.waitForSelector('#ready');
    const saved = await page.evaluate(() => window.snapwrapDesktop.settings.set({ exitPin: '1234' }));
    await check('setting a PIN is accepted and only reports that one is set', async () => {
        assert.equal(saved.hasExitPin, true);
        assert.ok(!JSON.stringify(saved).includes('1234'));
    });

    const tryPin = async (pin) => {
        const known = new Set(app.windows());
        await press(app, 'Q', ['control', 'shift']);
        let pinWin;
        for (let i = 0; i < 40 && !pinWin; i++) { pinWin = app.windows().find((w) => !known.has(w)); if (!pinWin) await new Promise((r) => setTimeout(r, 100)); }
        assert.ok(pinWin, 'the PIN window did not open');
        await pinWin.waitForSelector('#pin');
        await pinWin.fill('#pin', pin);
        await pinWin.click('#ok');
        // The right PIN quits the app, which closes this window mid-wait
        await pinWin.waitForTimeout(500).catch(() => {});
        return pinWin;
    };

    await check('a wrong PIN keeps the app open and says so', async () => {
        const w = await tryPin('0000');
        assert.match(await w.innerText('#msg'), /wrong pin/i);
        assert.equal(await stillRunning(app, 800), true);
        await w.click('#cancel');
    });
    await check('five wrong PINs lock even the right one for a while', async () => {
        let w;
        for (let i = 0; i < 4; i++) { w = await tryPin('1111'); await w.click('#cancel'); await page.waitForTimeout(200); }
        w = await tryPin('1234');
        assert.match(await w.innerText('#msg'), /try again in/i);
        assert.equal(await stillRunning(app, 800), true);
        await w.click('#cancel');
    });
    await check('after the wait the right PIN quits the app', async () => {
        await page.waitForTimeout(4200);
        const gone = exited(app);
        await tryPin('1234');
        await Promise.race([gone, new Promise((_, rej) => setTimeout(() => rej(new Error('still running')), 5000))]);
    });
}

server.close();
process.exit(failures ? 1 : 0);
