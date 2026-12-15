import test from 'node:test';
import assert from 'node:assert/strict';
import { isVirtualPrinter } from '../src/printers.ts';
import { withDeadline } from '../src/deadline.ts';

test('printers that save to a file or show a dialog are virtual', () => {
    for (const name of ['Microsoft Print to PDF', 'Microsoft XPS Document Writer', 'OneNote (Desktop)', 'OneNote for Windows 10', 'Fax', 'Adobe PDF', 'CutePDF Writer']) {
        assert.equal(isVirtualPrinter({ name, displayName: name }), true, name);
    }
});

test('real photo and office printers are not virtual', () => {
    for (const name of ['DNP DS620', 'Canon SELPHY CP1500', 'EPSON L3250 Series', 'HP LaserJet Pro', 'Canon_G3070_series']) {
        assert.equal(isVirtualPrinter({ name, displayName: name }), false, name);
    }
});

test('withDeadline returns the result when the work finishes in time', async () => {
    assert.equal(await withDeadline(Promise.resolve('done'), 1000, () => 'late'), 'done');
});

test('withDeadline gives the fallback and runs onTimeout when the work never finishes', async () => {
    let cleaned = false;
    const r = await withDeadline(new Promise(() => {}), 50, () => { cleaned = true; return 'timed out'; });
    assert.equal(r, 'timed out');
    assert.equal(cleaned, true);
});
