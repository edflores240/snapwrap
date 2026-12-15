import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_PRINT_HTML_BYTES, parsePrintJob, parseSettingsPatch } from '../src/validate.ts';

const job = { html: '<p>x</p>', widthMm: 101.6, heightMm: 152.4 };

test('a normal print job is accepted as is', () => {
    assert.deepEqual(parsePrintJob(job), job);
});

test('print jobs that are not plain well-formed objects are rejected', () => {
    for (const bad of [null, undefined, 5, 'x', [], { ...job, html: '' }, { ...job, html: 5 }, { ...job, html: null }]) {
        assert.equal(parsePrintJob(bad), null, JSON.stringify(bad));
    }
});

test('print sizes must be finite and between 20 and 1000 mm', () => {
    for (const v of [NaN, -1, 0, 5, 19.9, 1000.1, 5000, Infinity, '100', null]) {
        assert.equal(parsePrintJob({ ...job, widthMm: v }), null, 'width ' + v);
        assert.equal(parsePrintJob({ ...job, heightMm: v }), null, 'height ' + v);
    }
    assert.ok(parsePrintJob({ ...job, widthMm: 20, heightMm: 1000 }));
});

test('a print job over the size limit is rejected, one just under is accepted', () => {
    assert.equal(parsePrintJob({ ...job, html: 'a'.repeat(MAX_PRINT_HTML_BYTES + 1) }), null);
    assert.ok(parsePrintJob({ ...job, html: 'a'.repeat(MAX_PRINT_HTML_BYTES) }));
});

test('settings patches accept the three known keys with the right types', () => {
    assert.deepEqual(parseSettingsPatch({ exitPin: '1234' }), { exitPin: '1234' });
    assert.deepEqual(parseSettingsPatch({ printer: null }), { printer: null });
    assert.deepEqual(parseSettingsPatch({ printer: 'Canon SELPHY', kiosk: false, exitPin: null }), { printer: 'Canon SELPHY', kiosk: false, exitPin: null });
});

test('settings patches with bad values or unknown keys are rejected', () => {
    for (const bad of [null, 5, [], { exitPin: '12' }, { exitPin: '12345' }, { exitPin: 'abcd' }, { exitPin: 1234 }, { other: 1 }, { kiosk: 'yes' }, { printer: 5 }, { printer: 'x'.repeat(300) }, { printer: '' }]) {
        assert.equal(parseSettingsPatch(bad), null, JSON.stringify(bad));
    }
});
