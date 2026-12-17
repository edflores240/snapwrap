// Kiosk behaviour and the PIN-protected exit.
import http from 'node:http';
import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { _electron as electron } from 'playwright-core';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 39873;
let hits = 0;
const server = http.createServer((_q, res) => { hits++; res.writeHead(200, { 'content-type': 'text/html' }); res.end('<!doctype html><title>t</title><p id="ready">x</p><a id="dl" download="x.txt" href="data:text/plain,hello">save</a>'); });
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));

let failures = 0;
async function check(name, fn) { try { await fn(); console.log('PASS', name); } catch (e) { failures++; console.log('FAIL', name, '-', e.message); } }

const launch = (userData = mkdtempSync(join(tmpdir(), 'snapwrap-kiosk-'))) => {
    // Kiosk is off until the operator turns it on
    const settings = join(userData, 'settings.json');
    if (!existsSync(settings)) writeFileSync(settings, JSON.stringify({ kioskOn: true }));
    return electron.launch({
        args: [root, `--user-data-dir=${userData}`],
        env: { ...process.env, SNAPWRAP_URL: `http://localhost:${PORT}`, SNAPWRAP_KIOSK: '1', SNAPWRAP_TEST_PIN_LOCK_MS: '4000' },
    });
};
// Real key events through Electron's own input path (Playwright's keyboard skips it)
const press = (app, keyCode, modifiers = []) => app.evaluate(({ BrowserWindow }, [k, m]) => {
    const wc = BrowserWindow.getAllWindows()[0].webContents;
    wc.sendInputEvent({ type: 'keyDown', keyCode: k, modifiers: m });
    wc.sendInputEvent({ type: 'keyUp', keyCode: k, modifiers: m });
}, [keyCode, modifiers]);
const exited = (app) => new Promise((resolve) => app.process().once('exit', () => resolve(true)));
const stillRunning = async (app, ms = 1500) => !(await Promise.race([exited(app), new Promise((r) => setTimeout(() => r(false), ms))]));

// 0. A fresh install, and one updated from a version that saved kiosk by default, open a normal window
for (const [what, saved] of [['a fresh install', null], ['an updated install', { printer: 'Canon', kiosk: true }]]) {
    const userData = mkdtempSync(join(tmpdir(), 'snapwrap-normal-'));
    writeFileSync(join(userData, 'settings.json'), JSON.stringify(saved ?? {}));
    const app = await launch(userData);
    await (await app.firstWindow()).waitForSelector('#ready');
    await check(`${what} opens a normal window that can be closed`, async () => {
        const full = await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; return w.isKiosk() || w.isFullScreen(); });
        assert.equal(full, false);
        const gone = exited(app);
        await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close()).catch(() => { });
        await Promise.race([gone, new Promise((_, rej) => setTimeout(() => rej(new Error('still running')), 5000))]);
    });
}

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
    await check('app.quit() (e.g. from the installer or the OS) is not blocked by kiosk mode; Windows session-end is not covered', async () => {
        const second = await launch();
        await (await second.firstWindow()).waitForSelector('#ready');
        const gone = exited(second);
        await second.evaluate(({ app: a }) => a.quit());
        await Promise.race([gone, new Promise((_, rej) => setTimeout(() => rej(new Error('still running')), 5000))]);
    });
    await check('a download is refused instead of opening a Save As dialog', async () => {
        await app.evaluate(({ session }) => {
            globalThis.__downloads = [];
            session.defaultSession.on('will-download', (_e, item) => { item.on('done', (_e2, state) => globalThis.__downloads.push(state)); });
        });
        await page.click('#dl');
        await page.waitForTimeout(800);
        const states = await app.evaluate(() => globalThis.__downloads);
        assert.ok(states.length >= 1 && states.every((st) => st === 'cancelled'), JSON.stringify(states));
    });
    await check('with no PIN set the exit shortcut quits straight away', async () => {
        const gone = exited(app);
        await press(app, 'Q', ['control', 'shift']);
        await Promise.race([gone, new Promise((_, rej) => setTimeout(() => rej(new Error('still running')), 5000))]);
    });
}

// 1c. A crashed page recovers
{
    const app = await launch();
    await (await app.firstWindow()).waitForSelector('#ready');
    await check('a crashed page comes back by itself', async () => {
        await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.forcefullyCrashRenderer());
        let ok = false;
        for (let i = 0; i < 40 && !ok; i++) {
            await new Promise((r) => setTimeout(r, 250));
            ok = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.executeJavaScript('!!document.getElementById("ready")').catch(() => false));
        }
        assert.equal(ok, true);
    });
    await app.evaluate(({ app: a }) => a.quit()).catch(() => {});
}

// 1b. Only one copy runs
{
    const dir = mkdtempSync(join(tmpdir(), 'snapwrap-single-'));
    const first = await launch(dir);
    await (await first.firstWindow()).waitForSelector('#ready');
    await check('a second copy started with the same data exits and leaves the first running', async () => {
        const second = await launch(dir).catch(() => null);
        const secondGone = second ? exited(second) : Promise.resolve(true);
        await Promise.race([secondGone, new Promise((_, rej) => setTimeout(() => rej(new Error('second copy stayed open')), 6000))]);
        assert.equal(await stillRunning(first, 500), true);
        assert.equal(first.windows().length, 1);
    });
    await first.evaluate(({ app: a }) => a.quit()).catch(() => {});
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

    await check('with a PIN set, changing settings needs the PIN', async () => {
        const set = (patch) => page.evaluate((p) => window.snapwrapDesktop.settings.set(p).then((s) => ({ ok: true, s }), () => ({ ok: false })), patch);
        assert.equal((await set({ kiosk: false })).ok, false, 'no PIN');
        assert.equal((await set({ kiosk: false, currentPin: '9999' })).ok, false, 'wrong PIN');
        assert.equal((await set({ exitPin: '0000' })).ok, false, 'new PIN without the old one');
        const state = await page.evaluate(() => window.snapwrapDesktop.settings.get());
        assert.equal(state.kiosk, true);
        const good = await set({ kiosk: false, currentPin: '1234' });
        assert.equal(good.ok, true);
        assert.equal(good.s.kiosk, false);
        await set({ kiosk: true, currentPin: '1234' });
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
