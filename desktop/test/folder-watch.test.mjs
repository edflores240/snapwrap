import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, appendFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createFolderWatcher, isPhotoFile } from '../src/folder-watch.ts';

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const fresh = () => mkdtempSync(join(tmpdir(), 'sw-watch-'));
const until = async (cond, ms = 2000) => { const end = Date.now() + ms; while (!cond() && Date.now() < end) await sleep(20); };

test('only JPEG and PNG files count as photos', () => {
    for (const n of ['a.jpg', 'B.JPEG', 'c.png', 'IMG_0001.Jpg']) assert.equal(isPhotoFile(n), true, n);
    for (const n of ['a.cr3', 'b.heic', 'c.txt', '.hidden.jpg', 'd.jpg.part', 'e.jpg.tmp', 'f']) assert.equal(isPhotoFile(n), false, n);
});

test('a new photo is reported once, after it has stopped growing', async () => {
    const dir = fresh();
    const seen = [];
    const w = createFolderWatcher(dir, (p) => seen.push(p), { pollMs: 20, stableMs: 60 });
    writeFileSync(join(dir, 'a.jpg'), 'x'.repeat(10));
    await sleep(25);
    appendFileSync(join(dir, 'a.jpg'), 'y'.repeat(10)); // still being written
    await sleep(25);
    assert.equal(seen.length, 0);
    await until(() => seen.length > 0);
    await sleep(200);
    w.stop();
    assert.equal(seen.length, 1);
    assert.equal(seen[0].name, 'a.jpg');
    assert.equal(seen[0].path, join(dir, 'a.jpg'));
});

test('photos already in the folder when watching starts are ignored, and other files and folders too', async () => {
    const dir = fresh();
    writeFileSync(join(dir, 'old.jpg'), 'old');
    const seen = [];
    const w = createFolderWatcher(dir, (p) => seen.push(p.name), { pollMs: 20, stableMs: 40 });
    writeFileSync(join(dir, 'raw.cr3'), 'raw');
    writeFileSync(join(dir, 'notes.txt'), 'n');
    mkdirSync(join(dir, 'sub.jpg'));
    writeFileSync(join(dir, 'new.png'), 'new');
    await until(() => seen.length > 0);
    await sleep(200);
    w.stop();
    assert.deepEqual(seen, ['new.png']);
});

test('empty files are not reported until they have content, and stop() ends the watching', async () => {
    const dir = fresh();
    const seen = [];
    const w = createFolderWatcher(dir, (p) => seen.push(p.name), { pollMs: 20, stableMs: 40 });
    writeFileSync(join(dir, 'e.jpg'), '');
    await sleep(200);
    assert.equal(seen.length, 0);
    writeFileSync(join(dir, 'e.jpg'), 'data');
    await until(() => seen.length > 0);
    assert.deepEqual(seen, ['e.jpg']);
    w.stop();
    writeFileSync(join(dir, 'after.jpg'), 'z');
    await sleep(200);
    assert.deepEqual(seen, ['e.jpg']);
});

test('a folder that does not exist is reported as an error, not a crash', () => {
    assert.throws(() => createFolderWatcher(join(tmpdir(), 'sw-nope-' + Date.now()), () => { }), /folder/i);
});
