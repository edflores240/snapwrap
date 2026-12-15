import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSettingsStore } from '../src/settings-store.ts';

const dir = () => mkdtempSync(join(tmpdir(), 'snapwrap-settings-'));

test('defaults when the file is missing', () => {
    const store = createSettingsStore(join(dir(), 'settings.json'));
    assert.deepEqual(store.get(), { printer: null, kiosk: true, exitPinHash: null });
});

test('an update is read back by a new store on the same file', () => {
    const file = join(dir(), 'settings.json');
    createSettingsStore(file).update({ printer: 'Canon SELPHY', kiosk: false });
    assert.deepEqual(createSettingsStore(file).get(), { printer: 'Canon SELPHY', kiosk: false, exitPinHash: null });
});

test('a corrupt or wrongly shaped file falls back to defaults without throwing', () => {
    const d = dir();
    const file = join(d, 'settings.json');
    writeFileSync(file, '{not json');
    assert.deepEqual(createSettingsStore(file).get(), { printer: null, kiosk: true, exitPinHash: null });
    writeFileSync(file, JSON.stringify({ printer: 5, kiosk: 'yes', exitPinHash: {} }));
    assert.deepEqual(createSettingsStore(file).get(), { printer: null, kiosk: true, exitPinHash: null });
});

test('writes are atomic: no temporary file is left behind', () => {
    const d = dir();
    createSettingsStore(join(d, 'settings.json')).update({ kiosk: false });
    assert.deepEqual(readdirSync(d), ['settings.json']);
});
