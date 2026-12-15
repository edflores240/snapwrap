import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { prepareEvent } from '../src/prepare.ts';
import { createPackStore } from '../src/offline-pack.ts';

const store = () => createPackStore(mkdtempSync(join(tmpdir(), 'snapwrap-prep-')));
const event = { slug: 'ev', name: 'Ev', config: { templates: [{ bg: 'https://a/bg.png', stickers: ['https://a/s1.png', 'https://a/s2.png'] }] } };
const deps = (over = {}) => ({ packs: store(), fetchUrl: async () => ({ ok: true, bytes: 100 }), warmBoothPage: async () => ({ ok: true }), ...over });

test('everything downloaded and the booth page warmed: ready, with the total size, and the pack is saved', async () => {
    const d = deps();
    const r = await prepareEvent(d, 'ev', event);
    assert.deepEqual(r, { ready: true, bytes: 300, failed: [] });
    assert.equal(d.packs.status('ev').ready, true);
    assert.deepEqual(d.packs.load('ev').event, event);
});

test('one file that fails to download means not ready, and it is listed', async () => {
    const d = deps({ fetchUrl: async (u) => (u.endsWith('s2.png') ? { ok: false, bytes: 0 } : { ok: true, bytes: 100 }) });
    const r = await prepareEvent(d, 'ev', event);
    assert.equal(r.ready, false);
    assert.deepEqual(r.failed, ['https://a/s2.png']);
    assert.equal(d.packs.status('ev').ready, false);
    assert.deepEqual(d.packs.status('ev').failed, ['https://a/s2.png']);
});

test('a download that throws counts as failed, not as a crash', async () => {
    const d = deps({ fetchUrl: async () => { throw new Error('boom'); } });
    const r = await prepareEvent(d, 'ev', event);
    assert.equal(r.ready, false);
    assert.equal(r.failed.length, 3);
});

test('a booth page that will not load means not ready', async () => {
    const d = deps({ warmBoothPage: async () => ({ ok: false }) });
    const r = await prepareEvent(d, 'ev', event);
    assert.equal(r.ready, false);
    assert.ok(r.failed.includes('booth page'));
});

test('downloads run a few at a time, never all at once', async () => {
    let running = 0, peak = 0;
    const many = { slug: 'ev', name: 'Ev', urls: Array.from({ length: 20 }, (_, i) => `https://a/${i}.png`) };
    const d = deps({ fetchUrl: async () => { running++; peak = Math.max(peak, running); await new Promise((r) => setTimeout(r, 5)); running--; return { ok: true, bytes: 1 }; } });
    const r = await prepareEvent(d, 'ev', many);
    assert.equal(r.ready, true);
    assert.ok(peak > 1 && peak <= 4, 'peak ' + peak);
});

test('the reported size is what is really on disk when the app can say so', async () => {
    const d = deps({ totalBytes: () => 12345 });
    const r = await prepareEvent(d, 'ev', event);
    assert.equal(r.bytes, 12345);
    assert.equal(d.packs.status('ev').bytes, 12345);
});

test('a booth page that loaded but was not saved to disk (404/500/redirect) is not ready', async () => {
    const d = deps({ boothPageSaved: () => false });
    const r = await prepareEvent(d, 'ev', event);
    assert.equal(r.ready, false);
    assert.ok(r.failed.includes('booth page'));
    assert.equal(d.packs.status('ev').ready, false);
});
