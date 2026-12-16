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

import { printerState, windowsPrinterState, parseWindowsPrinters } from '../src/printers.ts';

const cups = (state, reasons = 'none', extra = {}) => ({ options: { 'printer-state': state, 'printer-state-reasons': reasons, 'printer-is-accepting-jobs': 'true', ...extra } });

test('a printer that is idle or printing is ready (macOS / Linux)', () => {
    assert.deepEqual(printerState(cups('3')), { state: 'ready' });
    assert.deepEqual(printerState(cups('4')), { state: 'ready' });
});

test('a printer that reports offline, shut down or not connected is offline (macOS / Linux)', () => {
    for (const reasons of ['offline-report', 'shutdown', 'connecting-to-device', 'media-empty-warning,offline-report']) {
        assert.equal(printerState(cups('3', reasons)).state, 'offline', reasons);
    }
});

test('a stopped or paused printer, or one with a paper or ink problem, needs attention with a plain reason (macOS / Linux)', () => {
    assert.deepEqual(printerState(cups('5', 'paused')), { state: 'attention', note: 'Paused' });
    assert.deepEqual(printerState(cups('3', 'media-empty-error')), { state: 'attention', note: 'Out of paper' });
    assert.deepEqual(printerState(cups('3', 'media-jam')), { state: 'attention', note: 'Paper jam' });
    assert.deepEqual(printerState(cups('3', 'marker-supply-empty-error')), { state: 'attention', note: 'Out of ink' });
    assert.deepEqual(printerState(cups('3', 'cover-open')), { state: 'attention', note: 'Cover open' });
    assert.deepEqual(printerState(cups('5', 'none')), { state: 'attention', note: 'Stopped' });
    assert.deepEqual(printerState(cups('3', 'none', { 'printer-is-accepting-jobs': 'false' })), { state: 'attention', note: 'Not accepting jobs' });
});

test('warnings alone do not count as a problem', () => {
    assert.equal(printerState(cups('3', 'toner-low-warning,media-low-report')).state, 'ready');
});

test('no CUPS data means no answer', () => {
    assert.equal(printerState({ options: {} }), null);
});

test('Windows: PrinterStatus numbers and the offline switch', () => {
    assert.deepEqual(windowsPrinterState({ PrinterStatus: 0, WorkOffline: false }), { state: 'ready' });
    assert.deepEqual(windowsPrinterState({ PrinterStatus: 11 }), { state: 'ready' }); // printing
    assert.equal(windowsPrinterState({ PrinterStatus: 8 }).state, 'offline');
    assert.equal(windowsPrinterState({ PrinterStatus: 13 }).state, 'offline');
    assert.equal(windowsPrinterState({ PrinterStatus: 0, WorkOffline: true }).state, 'offline');
    assert.deepEqual(windowsPrinterState({ PrinterStatus: 5 }), { state: 'attention', note: 'Out of paper' });
    assert.deepEqual(windowsPrinterState({ PrinterStatus: 4 }), { state: 'attention', note: 'Paper jam' });
    assert.deepEqual(windowsPrinterState({ PrinterStatus: 1 }), { state: 'attention', note: 'Paused' });
});

test('Windows: the PowerShell answer maps printer names to states, one printer or many, and junk gives nothing', () => {
    const many = parseWindowsPrinters(JSON.stringify([{ Name: 'DNP DS620', PrinterStatus: 0, WorkOffline: false }, { Name: 'Old', PrinterStatus: 8, WorkOffline: true }]));
    assert.equal(many.get('DNP DS620').state, 'ready');
    assert.equal(many.get('Old').state, 'offline');
    assert.equal(parseWindowsPrinters(JSON.stringify({ Name: 'One', PrinterStatus: 5 })).get('One').note, 'Out of paper');
    assert.equal(parseWindowsPrinters('not json').size, 0);
    assert.equal(parseWindowsPrinters('').size, 0);
});

import { preferencesAction } from '../src/printers.ts';

test('Windows opens the chosen printer\'s own Printing Preferences', () => {
    assert.deepEqual(preferencesAction('win32', 'EPSON L3150 Series'), { kind: 'run', file: 'rundll32.exe', args: ['printui.dll,PrintUIEntry', '/e', '/n', 'EPSON L3150 Series'] });
});

test('Windows without a chosen printer opens the Printers settings page', () => {
    assert.deepEqual(preferencesAction('win32', null), { kind: 'open', url: 'ms-settings:printers' });
});

test('macOS opens Printers & Scanners, Linux the CUPS page of the printer', () => {
    assert.deepEqual(preferencesAction('darwin', 'Canon_G3070_series'), { kind: 'dialog', printer: 'Canon_G3070_series' });
    assert.deepEqual(preferencesAction('darwin', null), { kind: 'open', url: 'x-apple.systempreferences:com.apple.preference.printfax' });
    assert.deepEqual(preferencesAction('linux', 'My Printer'), { kind: 'dialog', printer: 'My Printer' });
    assert.deepEqual(preferencesAction('linux', null), { kind: 'open', url: 'http://localhost:631/printers/' });
});
