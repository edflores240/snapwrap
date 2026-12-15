import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_PRINT_HTML_BYTES, parsePrintJob, parseSettingsPatch } from '../src/validate.ts';

const job = { html: '<p>x</p>', widthMm: 101.6, heightMm: 152.4 };

test('a normal print job is accepted as is', () => {
    assert.deepEqual(parsePrintJob(job), { ...job, copies: 1 });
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

test('the size limit counts bytes, not characters', () => {
    // 3 bytes each: under the limit as characters, over it as bytes
    assert.equal(parsePrintJob({ ...job, html: '€'.repeat(Math.floor(MAX_PRINT_HTML_BYTES / 3) + 1) }), null);
});

test('copies default to 1 and must be a whole number from 1 to 99', () => {
    assert.equal(parsePrintJob(job).copies, 1);
    assert.equal(parsePrintJob({ ...job, copies: 10 }).copies, 10);
    for (const bad of [0, -1, 1.5, 100, NaN, '2', null]) assert.equal(parsePrintJob({ ...job, copies: bad }), null, String(bad));
});

test('currentPin must be 4 digits and is passed along with the patch', () => {
    assert.deepEqual(parseSettingsPatch({ printer: 'X', currentPin: '1234' }), { printer: 'X', currentPin: '1234' });
    for (const bad of ['12', 'abcd', 1234, null]) assert.equal(parseSettingsPatch({ printer: 'X', currentPin: bad }), null, String(bad));
});
