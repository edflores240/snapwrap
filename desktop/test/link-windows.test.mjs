import test from 'node:test';
import assert from 'node:assert/strict';
import { opensInOwnWindow } from '../src/security.ts';

const O = ['https://www.snapwrap.online'];
const at = (path) => `https://www.snapwrap.online${path}`;

test('pages with no way back open in their own window', () => {
    for (const p of ['/g/wedding', '/g/wedding/album', '/g/wedding/live', '/gallery/wedding', '/u/jay', '/u/jay/book', '/explore', '/e/wedding/gallery', '/e/wedding/slideshow']) {
        assert.equal(opensInOwnWindow(at(p), O, false), true, p);
    }
});

test('the booth itself and the admin area stay in the main window', () => {
    for (const p of ['/e/wedding', '/e/wedding/', '/e/wedding?x=1', '/admin', '/admin/dashboard', '/admin/events/1']) {
        assert.equal(opensInOwnWindow(at(p), O, false), false, p);
    }
});

test('a kiosk guest never gets another window, and other sites are not ours to open', () => {
    assert.equal(opensInOwnWindow(at('/g/wedding'), O, true), false);
    assert.equal(opensInOwnWindow('https://evil.example/g/wedding', O, false), false);
    assert.equal(opensInOwnWindow('about:blank', O, false), false);
});
