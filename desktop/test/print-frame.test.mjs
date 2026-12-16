import test from 'node:test';
import assert from 'node:assert/strict';
import { printFrame } from '../../lib/print-frame.ts';

const near = (a, b) => assert.ok(Math.abs(a - b) < 0.01, `${a} != ${b}`);
// a 100x150 mm sheet with one copy; the canvas is 420x630 (same shape)
const plan = (m, over = {}) => ({ width: 100, height: 150, rotate: false, cells: [{ x: m, y: m, w: 100 - 2 * m, h: 150 - 2 * m }], ...over });

test('no margin and a matching shape: the paper is exactly the canvas and nothing is trimmed', () => {
    const f = printFrame(420, 630, plan(0), 'fill');
    near(f.paper.w, 420); near(f.paper.h, 630); near(f.printed.w, 420); near(f.printed.h, 630);
    assert.equal(f.trimmed, false);
    near(f.margin, 0);
});

test('a margin with "fit" shows white paper around the whole canvas', () => {
    const f = printFrame(420, 630, plan(5), 'fit');
    // cell 90x140; the canvas fits by width: 90 mm = 420 px, so 1 mm = 4.667 px
    near(f.margin, 5 * 420 / 90);
    near(f.paper.w, 100 * 420 / 90);
    assert.ok(f.paper.h >= 630);
    assert.equal(f.trimmed, false);
    near(f.printed.w, 420); near(f.printed.h, 630);
});

test('a margin with "fill" trims the canvas where the space has a different shape', () => {
    const f = printFrame(420, 630, plan(5), 'fill');
    // cell 90x140 is taller than 2:3, so it fills by height: 140 mm = 630 px; the sides are trimmed
    near(f.printed.h, 630);
    near(f.printed.w, 90 * 630 / 140);
    assert.equal(f.trimmed, true);
    near(f.margin, 5 * 630 / 140);
});

test('a canvas turned sideways on the sheet is measured in its own orientation', () => {
    // landscape canvas on a portrait sheet: the photo is rotated 90 degrees
    const f = printFrame(630, 420, plan(0, { rotate: true }), 'fill');
    near(f.paper.w, 630); near(f.paper.h, 420);
    assert.equal(f.trimmed, false);
});
