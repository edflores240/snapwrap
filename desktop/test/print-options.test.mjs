import test from 'node:test';
import assert from 'node:assert/strict';
import { pagePrintOptions } from '../src/print-options.ts';

test('a landscape sheet is sent as portrait paper plus the landscape flag (US Letter landscape)', () => {
    assert.deepEqual(pagePrintOptions(279.4, 215.9), { pageSize: { width: 215900, height: 279400 }, landscape: true });
});

test('a portrait sheet is sent as is, not landscape (4x6 portrait)', () => {
    assert.deepEqual(pagePrintOptions(101.6, 152.4), { pageSize: { width: 101600, height: 152400 }, landscape: false });
});

test('a sideways photo paper (6x4) is landscape too', () => {
    assert.deepEqual(pagePrintOptions(152.4, 101.6), { pageSize: { width: 101600, height: 152400 }, landscape: true });
});

test('a square sheet is portrait', () => {
    assert.deepEqual(pagePrintOptions(100, 100), { pageSize: { width: 100000, height: 100000 }, landscape: false });
});
