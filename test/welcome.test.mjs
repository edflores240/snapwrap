import test from 'node:test';
import assert from 'node:assert/strict';
import { WELCOME_STYLES, welcomeLook } from '../lib/welcome.ts';

test('an event saved before this feature keeps today\'s look', () => {
    assert.deepEqual(welcomeLook({}), { style: 'classic', title: '', button: 'Take photos', animate: true });
    assert.deepEqual(welcomeLook(undefined), { style: 'classic', title: '', button: 'Take photos', animate: true });
    assert.deepEqual(welcomeLook(null), { style: 'classic', title: '', button: 'Take photos', animate: true });
});

test('every preset is accepted and anything else falls back to classic', () => {
    for (const style of WELCOME_STYLES) assert.equal(welcomeLook({ welcomeStyle: style }).style, style);
    assert.equal(welcomeLook({ welcomeStyle: 'disco' }).style, 'classic');
    assert.equal(welcomeLook({ welcomeStyle: 42 }).style, 'classic');
});

test('title and button text are trimmed and kept short', () => {
    const look = welcomeLook({ welcomeTitle: '  Maria & Leo  ', welcomeButton: '  Smile!  ' });
    assert.equal(look.title, 'Maria & Leo');
    assert.equal(look.button, 'Smile!');
    assert.equal(welcomeLook({ welcomeTitle: 'x'.repeat(200) }).title.length, 60);
    assert.equal(welcomeLook({ welcomeButton: 'y'.repeat(200) }).button.length, 24);
});

test('an empty or blank button label goes back to the default', () => {
    assert.equal(welcomeLook({ welcomeButton: '' }).button, 'Take photos');
    assert.equal(welcomeLook({ welcomeButton: '   ' }).button, 'Take photos');
    assert.equal(welcomeLook({ welcomeButton: 7 }).button, 'Take photos');
});

test('animation is on unless it was switched off', () => {
    assert.equal(welcomeLook({ welcomeAnimate: false }).animate, false);
    assert.equal(welcomeLook({ welcomeAnimate: true }).animate, true);
    assert.equal(welcomeLook({ welcomeAnimate: 'no' }).animate, true);
});

import { brandColors, contrastRatio } from '../lib/welcome-brand.ts';
import { WELCOME_STYLE_INFO } from '../lib/welcome.ts';

test('contrastRatio of black on white is 21 and of a colour on itself is 1', () => {
    assert.equal(Math.round(contrastRatio('#000000', '#ffffff')), 21);
    assert.equal(contrastRatio('#336699', '#336699'), 1);
    assert.equal(contrastRatio('red', '#ffffff'), 1);
});

test('Event colours is one of the welcome looks and an unknown look still falls back to classic', () => {
    assert.ok(WELCOME_STYLES.includes('brand'));
    assert.equal(WELCOME_STYLE_INFO.brand.name, 'Event colours');
    assert.equal(welcomeLook({ welcomeStyle: 'brand' }).style, 'brand');
    assert.equal(welcomeLook({ welcomeStyle: 'nope' }).style, 'classic');
});

test('brandColors on a dark background gives white ink', () => {
    assert.equal(brandColors({ preset: 'x', primary: '#ffffff', secondary: '#171717' }).ink, '#ffffff');
});

test('brandColors on a light background gives black ink', () => {
    const c = brandColors({ preset: 'x', primary: '#171717', secondary: '#FFF8F0' });
    assert.equal(c.ink, '#000000');
    assert.equal(c.background, '#FFF8F0');
});

test('brandColors keeps a readable primary and swaps a low-contrast one for the ink', () => {
    assert.equal(brandColors({ preset: 'x', primary: '#171717', secondary: '#FFF8F0' }).accent, '#171717');
    assert.equal(brandColors({ preset: 'x', primary: '#FFE4E1', secondary: '#FFFFFF' }).accent, '#000000');
});
