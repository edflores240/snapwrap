import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAuthLink, findAuthLink, isSignInUrl } from '../src/auth-link.ts';

const CODE = '7c1f6d2e-3b44-4c0a-9a53-0d8e2f1b6a90';

test('the link the website sends back carries a sign-in code', () => {
    assert.deepEqual(parseAuthLink(`snapwrap://auth?code=${CODE}`), { kind: 'code', code: CODE });
    assert.deepEqual(parseAuthLink(`snapwrap://auth/?code=${CODE}`), { kind: 'code', code: CODE });
});

test('a sign-in that was cancelled or failed is reported without any text from the link', () => {
    assert.deepEqual(parseAuthLink('snapwrap://auth?error=1'), { kind: 'error' });
    assert.deepEqual(parseAuthLink('snapwrap://auth?error=access_denied&error_description=Call+this+number'), { kind: 'error' });
});

test('anything that is not our sign-in link is ignored', () => {
    for (const bad of [
        '', 'not a url', `https://auth/?code=${CODE}`, `snapwrap://admin?code=${CODE}`, `snapwrap://evil.example?code=${CODE}`,
        `snapwrap://user:pw@auth?code=${CODE}`, 'snapwrap://auth', 'snapwrap://auth?code=', 'snapwrap://auth?code=short',
        `snapwrap://auth?code=${'a'.repeat(400)}`, 'snapwrap://auth?code=<script>alert(1)</script>', `snapwrap://auth/extra?code=${CODE}`,
    ]) assert.equal(parseAuthLink(bad), null, bad);
});

test('when both are present an error wins, so a half-finished sign-in is never used', () => {
    assert.deepEqual(parseAuthLink(`snapwrap://auth?code=${CODE}&error=1`), { kind: 'error' });
});

test('the link is found among the start-up arguments (Windows and Linux)', () => {
    assert.equal(findAuthLink(['C:\\Apps\\SnapWrap.exe', '--flag', `snapwrap://auth?code=${CODE}`]), `snapwrap://auth?code=${CODE}`);
    assert.equal(findAuthLink(['SnapWrap', '--inspect']), null);
    assert.equal(findAuthLink([]), null);
});

test('a local test server may use plain http, the real project may not', () => {
    assert.equal(isSignInUrl('http://127.0.0.1:54340/auth/v1/authorize?provider=google', 'http://127.0.0.1:54340'), true);
    assert.equal(isSignInUrl('http://abc.supabase.co/auth/v1/authorize', 'http://abc.supabase.co'), false);
});

test('only Supabase\'s own sign-in address may be opened in the browser', () => {
    const origin = 'https://abc.supabase.co';
    assert.equal(isSignInUrl(`${origin}/auth/v1/authorize?provider=google&redirect_to=https%3A%2F%2Fwww.snapwrap.online%2Fauth%2Fdesktop`, origin), true);
    for (const bad of [
        'https://evil.example/auth/v1/authorize?provider=google', `${origin}/auth/v1/token`, `${origin}/other`, `http://abc.supabase.co/auth/v1/authorize`,
        'https://user:pw@abc.supabase.co/auth/v1/authorize', 'file:///etc/passwd', 'javascript:alert(1)', '', 'nonsense',
    ]) assert.equal(isSignInUrl(bad, origin), false, bad);
});
