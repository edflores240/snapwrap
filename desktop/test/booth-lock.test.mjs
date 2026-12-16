import test from 'node:test';
import assert from 'node:assert/strict';
import { isBoothUrl } from '../src/security.ts';
import { createBoothLock } from '../src/booth-lock.ts';

const ORIGINS = ['https://www.snapwrap.online'];
const BOOTH = 'https://www.snapwrap.online/e/wedding';
const ADMIN = 'https://www.snapwrap.online/admin/dashboard';

test('booth pages are /e/... on our own site only', () => {
    assert.equal(isBoothUrl(BOOTH, ORIGINS), true);
    assert.equal(isBoothUrl(`${BOOTH}/gallery`, ORIGINS), true);
    assert.equal(isBoothUrl(ADMIN, ORIGINS), false);
    assert.equal(isBoothUrl('https://www.snapwrap.online/', ORIGINS), false);
    assert.equal(isBoothUrl('https://www.snapwrap.online/e', ORIGINS), false);
    assert.equal(isBoothUrl('https://evil.com/e/wedding', ORIGINS), false);
});

test('nothing is blocked until a booth page has been shown (the operator is still setting up)', () => {
    const lock = createBoothLock(url => isBoothUrl(url, ORIGINS), true);
    assert.equal(lock.allows(ADMIN), true);
    assert.equal(lock.locked, false);
});

test('once a booth page has loaded in kiosk mode, only booth pages are allowed', () => {
    const lock = createBoothLock(url => isBoothUrl(url, ORIGINS), true);
    lock.pageLoaded(BOOTH);
    assert.equal(lock.locked, true);
    assert.equal(lock.allows(ADMIN), false);
    assert.equal(lock.allows('https://www.snapwrap.online/admin/login'), false);
    assert.equal(lock.allows(`${BOOTH}/slideshow`), true);
});

test('unlocking allows the admin area, and showing a booth page locks again', () => {
    const lock = createBoothLock(url => isBoothUrl(url, ORIGINS), true);
    lock.pageLoaded(BOOTH);
    lock.unlock();
    assert.equal(lock.allows(ADMIN), true);
    lock.pageLoaded(ADMIN);
    assert.equal(lock.locked, false);
    lock.pageLoaded(BOOTH);
    assert.equal(lock.allows(ADMIN), false);
});

test('without kiosk mode a booth is not locked until its page says it requires the PIN', () => {
    const lock = createBoothLock(url => isBoothUrl(url, ORIGINS), false);
    lock.pageLoaded(BOOTH);
    assert.equal(lock.locked, false);
    assert.equal(lock.allows(ADMIN), true);
    lock.configure(true);
    assert.equal(lock.locked, true);
    assert.equal(lock.allows(ADMIN), false);
    assert.equal(lock.allows(`${BOOTH}/slideshow`), true);
});

test('without kiosk mode a booth that does not require the PIN stays open', () => {
    const lock = createBoothLock(url => isBoothUrl(url, ORIGINS), false);
    lock.pageLoaded(BOOTH);
    lock.configure(false);
    assert.equal(lock.locked, false);
    assert.equal(lock.allows(ADMIN), true);
});

test('a PIN-required booth in a normal run unlocks with unlock(), and a new booth page starts open again', () => {
    const lock = createBoothLock(url => isBoothUrl(url, ORIGINS), false);
    lock.pageLoaded(BOOTH);
    lock.configure(true);
    lock.unlock();
    assert.equal(lock.allows(ADMIN), true);
    lock.pageLoaded(BOOTH);
    assert.equal(lock.locked, false);
    lock.configure(true);
    assert.equal(lock.locked, true);
});

test('configure before any booth page (admin page) never locks', () => {
    const lock = createBoothLock(url => isBoothUrl(url, ORIGINS), false);
    lock.pageLoaded(ADMIN);
    lock.configure(true);
    assert.equal(lock.locked, false);
});

test('a booth that does not require the PIN is not locked, and the next booth page asks again', () => {
    const lock = createBoothLock(url => isBoothUrl(url, ORIGINS), true);
    lock.pageLoaded(BOOTH);
    assert.equal(lock.locked, true);
    lock.configure(false);
    assert.equal(lock.locked, false);
    assert.equal(lock.allows(ADMIN), true);
    lock.pageLoaded(`${BOOTH}/gallery`);
    assert.equal(lock.locked, true);
    lock.configure(true);
    assert.equal(lock.locked, true);
});

test('configure does nothing on a page that is not a booth', () => {
    const lock = createBoothLock(url => isBoothUrl(url, ORIGINS), true);
    lock.pageLoaded(ADMIN);
    lock.configure(true);
    assert.equal(lock.locked, false);
    const open = createBoothLock(url => isBoothUrl(url, ORIGINS), false);
    open.pageLoaded(ADMIN);
    open.configure(true);
    assert.equal(open.locked, false);
});
