import test from 'node:test';
import assert from 'node:assert/strict';
import { desktopBounce } from '../lib/desktop-link.ts';

const CODE = '7c1f6d2e-3b44-4c0a-9a53-0d8e2f1b6a90';

test('a sign-in code is handed to the desktop app', () => {
    assert.equal(desktopBounce(`?code=${CODE}`), `snapwrap://auth?code=${CODE}`);
});

test('a refused or failed sign-in tells the app so, without passing any text on', () => {
    assert.equal(desktopBounce('?error=access_denied&error_description=Call+this+number'), 'snapwrap://auth?error=1');
    assert.equal(desktopBounce(`?code=${CODE}&error=server_error`), 'snapwrap://auth?error=1');
});

test('a visit with nothing to hand over, or a strange code, goes nowhere', () => {
    for (const bad of ['', '?', '?code=', '?code=short', '?code=<script>', `?code=${'a'.repeat(400)}`, '?other=1']) assert.equal(desktopBounce(bad), null, bad);
});
