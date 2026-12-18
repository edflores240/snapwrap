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
