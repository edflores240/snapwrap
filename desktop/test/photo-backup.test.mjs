import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { backupPhoto, safeEventFolder } from '../src/photo-backup.ts';

const root = () => mkdtempSync(join(tmpdir(), 'snapwrap-docs-'));
const jpeg = (n = 100, fill = 1) => { const b = new Uint8Array(n).fill(fill); b[0] = 0xff; b[1] = 0xd8; b[2] = 0xff; return b; };

test('safeEventFolder accepts plain slugs only', () => {
    for (const ok of ['my-event', 'Event_2026', 'a', '0abc']) assert.equal(safeEventFolder(ok), ok.toLowerCase(), ok);
    for (const bad of ['', '..', '../x', 'a/b', 'a\\b', '-lead', 'has space', 'x'.repeat(82), 'ünï', 'a.b']) assert.equal(safeEventFolder(bad), null, bad);
});

test('a valid JPEG is written inside <root>/<slug>/', () => {
    const r = root();
    const res = backupPhoto(r, 'my-event', 'photo_1-a.jpg', jpeg());
    assert.equal(res.ok, true);
    assert.equal(res.path, join(r, 'my-event', 'photo_1-a.jpg'));
    assert.deepEqual([...readFileSync(res.path)], [...jpeg()]);
});

test('bad slugs and file names are refused and nothing is created', () => {
    const r = root();
    for (const [slug, name] of [['..', 'a.jpg'], ['../x', 'a.jpg'], ['a/b', 'a.jpg'], ['', 'a.jpg'], ['x'.repeat(100), 'a.jpg'], ['ok', '../a.jpg'], ['ok', 'a.png'], ['ok', 'a b.jpg'], ['ok', ''], ['ok', 'x'.repeat(90) + '.jpg'], ['ok', 'a.jpg/..']]) {
        assert.deepEqual(backupPhoto(r, slug, name, jpeg()), { ok: false, reason: 'invalid' }, `${slug} | ${name}`);
    }
    assert.deepEqual(readdirSync(r), []);
});

test('bytes that are not a JPEG are refused', () => {
    const r = root();
    assert.deepEqual(backupPhoto(r, 'ok', 'a.jpg', new Uint8Array([1, 2, 3, 4])), { ok: false, reason: 'invalid' });
    assert.deepEqual(backupPhoto(r, 'ok', 'a.jpg', new Uint8Array(0)), { ok: false, reason: 'invalid' });
    assert.equal(existsSync(join(r, 'ok')), false);
});

test('a file over 40 MB is too_large', () => {
    assert.deepEqual(backupPhoto(root(), 'ok', 'a.jpg', jpeg(40 * 1024 * 1024 + 1)), { ok: false, reason: 'too_large' });
});

test('writing the same name again keeps the later bytes and leaves no temp file', () => {
    const r = root();
    backupPhoto(r, 'ok', 'a.jpg', jpeg(50, 1));
    const second = backupPhoto(r, 'ok', 'a.jpg', jpeg(60, 2));
    assert.equal(readFileSync(second.path).length, 60);
    assert.deepEqual(readdirSync(join(r, 'ok')), ['a.jpg']);
});
