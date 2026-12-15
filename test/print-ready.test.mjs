import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPrintHtml } from '../lib/print-ready.ts';

test('page size and body are in the document, with no auto print when asked', () => {
    const html = buildPrintHtml('<p>x</p>', 102, 152, { autoPrint: false });
    assert.ok(html.includes('@page { size: 102mm 152mm; margin: 0 }'));
    assert.ok(html.includes('<p>x</p>'));
    assert.ok(!html.includes('window.print'));
});

test('auto print adds the print-when-ready script', () => {
    assert.ok(buildPrintHtml('<p>x</p>', 102, 152, { autoPrint: true }).includes('window.print()'));
});

test('decimal sizes keep their decimals', () => {
    const html = buildPrintHtml('', 101.6, 152.4, { autoPrint: false });
    assert.ok(html.includes('size: 101.6mm 152.4mm'));
    assert.ok(html.includes('width: 101.6mm'));
});
