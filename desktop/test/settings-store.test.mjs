import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSettingsStore } from '../src/settings-store.ts';

const dir = () => mkdtempSync(join(tmpdir(), 'snapwrap-settings-'));

test('defaults when the file is missing', () => {
    const store = createSettingsStore(join(dir(), 'settings.json'));
    assert.deepEqual(store.get(), { printer: null, kiosk: false, exitPinHash: null, cameraFolder: null, ftpEnabled: false, ftpPort: 2121, ftpPassword: null });
});

test('an update is read back by a new store on the same file', () => {
    const file = join(dir(), 'settings.json');
    createSettingsStore(file).update({ printer: 'Canon SELPHY', kiosk: false });
    assert.deepEqual(createSettingsStore(file).get(), { printer: 'Canon SELPHY', kiosk: false, exitPinHash: null, cameraFolder: null, ftpEnabled: false, ftpPort: 2121, ftpPassword: null });
});

test('a corrupt or wrongly shaped file falls back to defaults without throwing', () => {
    const d = dir();
    const file = join(d, 'settings.json');
    writeFileSync(file, '{not json');
    assert.deepEqual(createSettingsStore(file).get(), { printer: null, kiosk: false, exitPinHash: null, cameraFolder: null, ftpEnabled: false, ftpPort: 2121, ftpPassword: null });
    writeFileSync(file, JSON.stringify({ printer: 5, kiosk: 'yes', exitPinHash: {} }));
    assert.deepEqual(createSettingsStore(file).get(), { printer: null, kiosk: false, exitPinHash: null, cameraFolder: null, ftpEnabled: false, ftpPort: 2121, ftpPassword: null });
});

test('writes are atomic: no temporary file is left behind', () => {
    const d = dir();
    createSettingsStore(join(d, 'settings.json')).update({ kiosk: false });
    assert.deepEqual(readdirSync(d), ['settings.json']);
});

test('the camera folder is kept, and a non-text value falls back to none', () => {
    const file = join(dir(), 'settings.json');
    createSettingsStore(file).update({ cameraFolder: '/Users/op/Pictures/Booth' });
    assert.equal(createSettingsStore(file).get().cameraFolder, '/Users/op/Pictures/Booth');
    writeFileSync(file, JSON.stringify({ cameraFolder: 42 }));
    assert.equal(createSettingsStore(file).get().cameraFolder, null);
});

test('the photo receiver settings are kept, and a bad port falls back to the default', () => {
    const dir = mkdtempSync(join(tmpdir(), 'sw-set-'));
    const file = join(dir, 'settings.json');
    createSettingsStore(file).update({ ftpEnabled: true, ftpPort: 21, ftpPassword: 'abc' });
    assert.deepEqual([createSettingsStore(file).get().ftpEnabled, createSettingsStore(file).get().ftpPort], [true, 21]);
    writeFileSync(file, JSON.stringify({ ftpPort: 80 }));
    assert.equal(createSettingsStore(file).get().ftpPort, 2121);
});

test('the kiosk setting older versions saved by default is ignored, so an update opens a normal window', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'settings-')), 'settings.json');
    writeFileSync(file, JSON.stringify({ printer: 'Canon', kiosk: true }));
    assert.equal(createSettingsStore(file).get().kiosk, false);
    assert.equal(createSettingsStore(file).get().printer, 'Canon');
});

test('kiosk turned on by the operator stays on after a restart and other changes', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'settings-')), 'settings.json');
    createSettingsStore(file).update({ kiosk: true });
    createSettingsStore(file).update({ printer: 'Canon' });
    assert.equal(createSettingsStore(file).get().kiosk, true);
});
