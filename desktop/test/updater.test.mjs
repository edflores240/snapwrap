import test from 'node:test';
import assert from 'node:assert/strict';
import { isNewer, releaseVersion, pickInstaller, isInstallerUrl, createUpdater } from '../src/updater.ts';

const REPO = 'edflores240/snapwrap';
const asset = (name) => ({ name, browser_download_url: `https://github.com/${REPO}/releases/download/desktop-v0.6.0/${name}` });
const ASSETS = [asset('SnapWrapBooth-0.6.0-arm64.dmg'), asset('SnapWrapBooth-0.6.0-x64.dmg'), asset('SnapWrapBooth-Setup-0.6.0.exe'), asset('latest.yml'), asset('SnapWrapBooth-Setup-0.6.0.exe.blockmap')];

test('versions compare as numbers, not as text', () => {
    assert.equal(isNewer('0.5.2', '0.5.1'), true);
    assert.equal(isNewer('0.10.0', '0.9.9'), true);
    assert.equal(isNewer('1.0.0', '0.99.99'), true);
    assert.equal(isNewer('0.5.1', '0.5.1'), false);
    assert.equal(isNewer('0.5.0', '0.5.1'), false);
});

test('anything that is not a plain version is never treated as newer', () => {
    for (const bad of ['', 'latest', '1.x', '1.2', '1.2.3.4', '../../x', '1.2.3-beta']) assert.equal(isNewer(bad, '0.1.0'), false, bad);
    assert.equal(isNewer('0.2.0', 'dev'), false);
});

test('the version comes out of the release tag', () => {
    assert.equal(releaseVersion('desktop-v0.5.2'), '0.5.2');
    assert.equal(releaseVersion('v0.5.2'), null);
    assert.equal(releaseVersion('desktop-v'), null);
    assert.equal(releaseVersion('desktop-vlatest'), null);
});

test('each computer gets its own installer', () => {
    assert.match(pickInstaller(ASSETS, 'win32', 'x64'), /Setup-0\.6\.0\.exe$/);
    assert.match(pickInstaller(ASSETS, 'darwin', 'arm64'), /-arm64\.dmg$/);
    assert.match(pickInstaller(ASSETS, 'darwin', 'x64'), /-x64\.dmg$/);
    assert.equal(pickInstaller(ASSETS, 'linux', 'x64'), null);
    assert.equal(pickInstaller([], 'win32', 'x64'), null);
});

test('only a download from our own releases may be opened', () => {
    assert.equal(isInstallerUrl(`https://github.com/${REPO}/releases/download/desktop-v0.6.0/SnapWrapBooth-0.6.0-arm64.dmg`, REPO), true);
    for (const bad of [
        'https://evil.example/releases/download/x.dmg', `https://github.com/other/repo/releases/download/x/y.dmg`, `http://github.com/${REPO}/releases/download/x/y.dmg`,
        `https://github.com.evil.example/${REPO}/releases/download/x/y.dmg`, `https://github.com/${REPO}/issues`, 'file:///x', '',
        `https://user:pw@github.com/${REPO}/releases/download/x/y.dmg`,
    ]) assert.equal(isInstallerUrl(bad, REPO), false, bad);
});

function make({ current = '0.5.1', auto = null, latest = { version: '0.6.0', url: 'https://github.com/edflores240/snapwrap/releases/download/desktop-v0.6.0/a.dmg' } } = {}) {
    const states = [], opened = [];
    const manual = { latest: async () => { if (latest instanceof Error) throw latest; return latest; } };
    const u = createUpdater({ currentVersion: current, auto, manual, repo: REPO, openExternal: (url) => opened.push(url), onChange: (s) => states.push(s) });
    return { u, states, opened };
}

test('nothing is offered when this is already the newest version', async () => {
    const { u } = make({ latest: { version: '0.5.1', url: null } });
    assert.deepEqual(await u.check(), { kind: 'idle' });
});

test('a newer release is offered; the person is told whether it installs itself', async () => {
    const m = make();
    assert.deepEqual(await m.u.check(), { kind: 'available', version: '0.6.0', auto: false });
    const w = make({ auto: { check: async () => '0.6.0', download: async () => { }, install: () => { } } });
    assert.deepEqual(await w.u.check(), { kind: 'available', version: '0.6.0', auto: true });
});

test('when the internet or GitHub does not answer, nothing is shown', async () => {
    const { u } = make({ latest: new Error('offline') });
    assert.deepEqual(await u.check(), { kind: 'idle' });
});

test('without automatic updates, Update opens the right installer in the browser', async () => {
    const m = make();
    await m.u.check();
    await m.u.download();
    assert.deepEqual(m.opened, ['https://github.com/edflores240/snapwrap/releases/download/desktop-v0.6.0/a.dmg']);
    assert.equal(m.u.state().kind, 'available');
});

test('a release with no installer for this computer opens the releases page instead', async () => {
    const m = make({ latest: { version: '0.6.0', url: null } });
    await m.u.check();
    await m.u.download();
    assert.deepEqual(m.opened, [`https://github.com/${REPO}/releases/latest`]);
});

test('a link that is not from our releases is never opened', async () => {
    const m = make({ latest: { version: '0.6.0', url: 'https://evil.example/a.dmg' } });
    await m.u.check();
    await m.u.download();
    assert.deepEqual(m.opened, [`https://github.com/${REPO}/releases/latest`]);
});

test('automatic update: downloads with progress, then waits for the person to restart', async () => {
    let installed = 0;
    const auto = { check: async () => '0.6.0', download: async (progress) => { progress(10); progress(60); }, install: () => { installed++; } };
    const m = make({ auto });
    await m.u.check();
    await m.u.download();
    assert.deepEqual(m.states.filter((s) => s.kind === 'downloading').map((s) => s.percent), [0, 10, 60]);
    assert.deepEqual(m.u.state(), { kind: 'ready', version: '0.6.0' });
    assert.equal(installed, 0, 'never restarts by itself');
    m.u.restart();
    assert.equal(installed, 1);
});

test('restart does nothing until the update is downloaded', async () => {
    let installed = 0;
    const m = make({ auto: { check: async () => '0.6.0', download: async () => { }, install: () => { installed++; } } });
    m.u.restart();
    await m.u.check();
    m.u.restart();
    assert.equal(installed, 0);
});

test('a download that fails says so and can be tried again', async () => {
    let n = 0;
    const auto = { check: async () => '0.6.0', download: async () => { if (n++ === 0) throw new Error('disk full'); }, install: () => { } };
    const m = make({ auto });
    await m.u.check();
    await m.u.download();
    assert.deepEqual(m.u.state(), { kind: 'error' });
    await m.u.check();
    await m.u.download();
    assert.equal(m.u.state().kind, 'ready');
});

test('a check during a download does not restart it or lose its progress', async () => {
    let release;
    const auto = { check: async () => '0.6.0', download: () => new Promise((r) => { release = r; }), install: () => { } };
    const m = make({ auto });
    await m.u.check();
    const downloading = m.u.download();
    await m.u.check();
    assert.equal(m.u.state().kind, 'downloading');
    release();
    await downloading;
    assert.equal(m.u.state().kind, 'ready');
});
