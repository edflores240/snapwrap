import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, writeFileSync, truncateSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createDiskCache } from '../src/disk-cache.ts';

const dir = () => mkdtempSync(join(tmpdir(), 'snapwrap-cache-'));
const key = 'a'.repeat(64);
const resp = (text = 'hello') => ({ status: 200, contentType: 'text/plain', body: Buffer.from(text), storedAt: 1 });

test('put then get round-trips status, type and bytes', () => {
    const c = createDiskCache(dir());
    assert.equal(c.put(key, resp('abc')), true);
    const r = c.get(key);
    assert.equal(r.status, 200); assert.equal(r.contentType, 'text/plain'); assert.equal(r.body.toString(), 'abc');
});

test('a missing key is null', () => assert.equal(createDiskCache(dir()).get(key), null));

test('an entry over the limit is refused and nothing is stored', () => {
    const d = dir();
    const c = createDiskCache(d, { maxEntryBytes: 10 });
    assert.equal(c.put(key, resp('x'.repeat(11))), false);
    assert.equal(c.get(key), null);
    assert.deepEqual(readdirSync(d), []);
});

test('a truncated or garbage entry reads as null and never throws', () => {
    const d = dir();
    const c = createDiskCache(d);
    c.put(key, resp('0123456789'));
    truncateSync(join(d, key + '.bin'), 4);
    assert.equal(c.get(key), null);
    c.put(key, resp('fine'));
    writeFileSync(join(d, key + '.json'), '{not json');
    assert.equal(c.get(key), null);
});

test('no temporary files are left behind', () => {
    const d = dir();
    const c = createDiskCache(d);
    for (let i = 0; i < 3; i++) c.put(String(i).repeat(64), resp('x' + i));
    assert.ok(readdirSync(d).every((f) => !f.endsWith('.tmp')));
});

test('a key that is not a 64-char hex string is refused (no path tricks)', () => {
    const c = createDiskCache(dir());
    assert.equal(c.put('../evil', resp()), false);
    assert.equal(c.get('../evil'), null);
});

test('sizeBytes counts stored entries and clear empties the cache', () => {
    const c = createDiskCache(dir());
    c.put(key, resp('12345')); c.put('b'.repeat(64), resp('678'));
    assert.equal(c.sizeBytes(), 8);
    c.clear();
    assert.equal(c.sizeBytes(), 0);
    assert.equal(c.get(key), null);
});
