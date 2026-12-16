import test from 'node:test';
import assert from 'node:assert/strict';
import { appStartUrl, isAllowedUrl, isExternalUrl } from '../src/security.ts';

const ORIGINS = ['https://www.snapwrap.online'];

test('pages on our own origin are allowed', () => {
    assert.equal(isAllowedUrl('https://www.snapwrap.online/e/x?y=1', ORIGINS), true);
});

test('other sites, downgrades, look-alike hosts, credentials and non-web schemes are not', () => {
    for (const url of [
        'https://evil.com/',
        'http://www.snapwrap.online/',
        'https://www.snapwrap.online.evil.com/',
        'https://user:pw@www.snapwrap.online/',
        'javascript:alert(1)',
        'file:///etc/passwd',
        'not a url',
    ]) assert.equal(isAllowedUrl(url, ORIGINS), false, url);
});

test('http is only allowed for localhost when it is in the allowed list', () => {
    assert.equal(isAllowedUrl('http://localhost:3000/e/x', ['http://localhost:3000']), true);
    assert.equal(isAllowedUrl('http://localhost:3000/e/x', ORIGINS), false);
    assert.equal(isAllowedUrl('http://example.com/', ['http://example.com']), false);
});

test('external means a valid web link that is not allowed', () => {
    assert.equal(isExternalUrl('https://evil.com/', ORIGINS), true);
    assert.equal(isExternalUrl('https://www.snapwrap.online/', ORIGINS), false);
    assert.equal(isExternalUrl('not a url', ORIGINS), false);
    assert.equal(isExternalUrl('javascript:alert(1)', ORIGINS), false);
});

test('the app opens on the admin area instead of the marketing home page', () => {
    assert.equal(appStartUrl('https://www.snapwrap.online'), 'https://www.snapwrap.online/admin/dashboard');
    assert.equal(appStartUrl('http://localhost:3000/'), 'http://localhost:3000/admin/dashboard');
});

test('an address that already points at a page is left alone', () => {
    assert.equal(appStartUrl('http://localhost:3000/e/jay-flores-wedding'), 'http://localhost:3000/e/jay-flores-wedding');
    assert.equal(appStartUrl('http://localhost:3988/optest5'), 'http://localhost:3988/optest5');
});
