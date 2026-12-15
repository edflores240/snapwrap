import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { collectUrls, createPackStore } from '../src/offline-pack.ts';

const dir = () => mkdtempSync(join(tmpdir(), 'snapwrap-pack-'));
const pack = (over = {}) => ({ event: { slug: 'my-event', name: 'My Event' }, urls: ['https://a/x.png'], ready: true, failed: [], preparedAt: 1000, bytes: 42, ...over });

test('collectUrls finds whole-string http(s) URLs anywhere, once each, in order', () => {
    const v = { a: 'https://x/1.png', b: [{ c: 'http://y/2.jpg' }, 'https://x/1.png'], d: 5, e: null, f: 'data:image/png;base64,AAA', g: 'blob:https://x/1', h: '/relative.png', i: 'see https://x/in-a-sentence.png here', j: 'ftp://x/y' };
    assert.deepEqual(collectUrls(v), ['https://x/1.png', 'http://y/2.jpg']);
});

test('collectUrls copes with non-objects', () => {
    assert.deepEqual(collectUrls(null), []);
    assert.deepEqual(collectUrls('https://x/a'), ['https://x/a']);
    assert.deepEqual(collectUrls(7), []);
});

test('a pack round-trips through save, load and status', () => {
    const s = createPackStore(dir());
    s.save('my-event', pack());
    assert.deepEqual(s.load('my-event').event, { slug: 'my-event', name: 'My Event' });
    assert.deepEqual(s.status('my-event'), { prepared: true, ready: true, preparedAt: 1000, bytes: 42, failed: [] });
});

test('an event with no pack is unprepared', () => {
    assert.deepEqual(createPackStore(dir()).status('nope'), { prepared: false, ready: false, preparedAt: null, bytes: 0, failed: [] });
    assert.equal(createPackStore(dir()).load('nope'), null);
});

test('a failed Prepare is kept as not ready, with what failed', () => {
    const s = createPackStore(dir());
    s.save('my-event', pack({ ready: false, failed: ['https://a/x.png'] }));
    assert.deepEqual(s.status('my-event'), { prepared: true, ready: false, preparedAt: 1000, bytes: 42, failed: ['https://a/x.png'] });
});

test('a corrupt pack file reads as unprepared without throwing', () => {
    const d = dir();
    const s = createPackStore(d);
    s.save('my-event', pack());
    writeFileSync(join(d, readdirSync(d).find((f) => f.endsWith('.json'))), '{broken');
    assert.equal(s.load('my-event'), null);
    assert.equal(s.status('my-event').prepared, false);
});

test('list returns each event with its name and ready flag', () => {
    const s = createPackStore(dir());
    s.save('a', pack({ event: { slug: 'a', name: 'Alpha' } }));
    s.save('b', pack({ event: { slug: 'b', name: 'Beta' }, ready: false }));
    assert.deepEqual(s.list().sort((x, y) => x.slug.localeCompare(y.slug)), [{ slug: 'a', name: 'Alpha', ready: true }, { slug: 'b', name: 'Beta', ready: false }]);
});

test('a slug with path tricks is refused and nothing is written outside the folder', () => {
    const d = dir();
    const s = createPackStore(d);
    for (const bad of ['../x', 'a/b', '..', '', 'x'.repeat(100)]) {
        assert.throws(() => s.save(bad, pack()), /slug/i, bad);
        assert.equal(s.load(bad), null, bad);
    }
    assert.deepEqual(readdirSync(d), []);
});
