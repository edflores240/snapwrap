import test from 'node:test';
import assert from 'node:assert/strict';
import { WELCOME_CANVAS, START_ZONE, readWelcomeDesign, WELCOME_DESIGN_PRESETS } from '../lib/welcome-design.ts';

const scheme = { preset: 'modern', primary: '#7c3aed', secondary: '#FFF8F0' };

test('readWelcomeDesign returns null for junk and for strip templates with slots', () => {
    for (const v of [null, undefined, 'x', 5, [], {}, { id: 'a' }, { id: 'a', width: 0, height: 5 }, { id: 'a', width: 'big', height: 5 }]) assert.equal(readWelcomeDesign(v), null);
    assert.equal(readWelcomeDesign({ id: 'a', width: 420, height: 630, slots: [{ id: 's1' }] }), null);
});

test('readWelcomeDesign fills missing arrays and always has no slots', () => {
    const d = readWelcomeDesign({ id: 'a', width: 1280, height: 800, background: '#000' });
    assert.deepEqual([d.slots, d.textElements, d.stickers, d.shapes], [[], [], [], []]);
    assert.equal(d.background, '#000');
});

test('every preset is a full-size screen with no slots and a unique id', () => {
    const ids = new Set();
    for (const p of WELCOME_DESIGN_PRESETS) {
        const d = p.make(scheme);
        assert.equal(d.width, WELCOME_CANVAS.width); assert.equal(d.height, WELCOME_CANVAS.height);
        assert.deepEqual(d.slots, []);
        assert.ok(readWelcomeDesign(d), `${p.name} should read back`);
        ids.add(p.id);
    }
    assert.equal(ids.size, WELCOME_DESIGN_PRESETS.length);
    assert.ok(WELCOME_DESIGN_PRESETS.some((p) => p.id === 'blank'));
});

test('every preset keeps its text clear of the Start button zone', () => {
    for (const p of WELCOME_DESIGN_PRESETS) for (const t of p.make(scheme).textElements) assert.ok(t.y < START_ZONE.y - 6, `${p.name}: "${t.text}" at y=${t.y}`);
});

test('presets use the event colours', () => {
    const json = WELCOME_DESIGN_PRESETS.filter((p) => p.id !== 'blank').map((p) => JSON.stringify(p.make(scheme)).toLowerCase());
    assert.ok(json.some((j) => j.includes('#7c3aed')));
    assert.ok(WELCOME_DESIGN_PRESETS.find((p) => p.id === 'blank').make(scheme).background.toLowerCase() === '#fff8f0');
});

test('light and dark event colours both give readable text in the presets', () => {
    for (const s of [scheme, { preset: 'x', primary: '#ffffff', secondary: '#101010' }]) {
        const d = WELCOME_DESIGN_PRESETS.find((p) => p.id === 'clean').make(s);
        const ink = d.textElements[0].color.toLowerCase();
        assert.ok(ink === (s.secondary === '#101010' ? '#ffffff' : '#000000'));
    }
});
