import test from 'node:test';
import assert from 'node:assert/strict';
import { hashPin, verifyPin, createThrottle } from '../src/pin.ts';

test('a PIN verifies against its own hash and a wrong one does not', () => {
    const stored = hashPin('1234');
    assert.equal(verifyPin('1234', stored), true);
    assert.equal(verifyPin('1235', stored), false);
    assert.equal(verifyPin('', stored), false);
});

test('hashing the same PIN twice gives different hashes (random salt)', () => {
    assert.notEqual(hashPin('1234'), hashPin('1234'));
});

test('the stored value never contains the PIN', () => {
    assert.ok(!hashPin('9876').includes('9876'));
});

test('a malformed stored value verifies false and does not throw', () => {
    for (const bad of ['', 'nothex', 'abc:def', ':', 'a:b:c', 'zz:zz']) assert.equal(verifyPin('1234', bad), false, bad);
});

test('five wrong attempts lock further tries for 30 seconds, then it opens again', () => {
    let t = 1_000_000;
    const throttle = createThrottle(() => t);
    for (let i = 0; i < 4; i++) assert.deepEqual(throttle.attempt(false), { allowed: true, retryInMs: 0 });
    // The fifth wrong try is still judged, then the door closes
    assert.deepEqual(throttle.attempt(false), { allowed: true, retryInMs: 0 });
    let r = throttle.attempt(true);
    assert.equal(r.allowed, false);
    assert.equal(r.retryInMs, 30_000);
    t += 10_000;
    r = throttle.attempt(true);
    assert.equal(r.allowed, false);
    assert.equal(r.retryInMs, 20_000);
    t += 20_000;
    assert.equal(throttle.attempt(true).allowed, true);
});

test('a correct PIN resets the count', () => {
    const throttle = createThrottle(() => 5);
    for (let i = 0; i < 4; i++) throttle.attempt(false);
    throttle.attempt(true);
    for (let i = 0; i < 4; i++) assert.equal(throttle.attempt(false).allowed, true);
});
