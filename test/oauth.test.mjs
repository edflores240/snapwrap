import test from 'node:test';
import assert from 'node:assert/strict';
import { enabledProviders, oauthError, hasPassword } from '../lib/oauth.ts';

test('only the providers switched on in Supabase are offered, Google first', () => {
    assert.deepEqual(enabledProviders({ external: { facebook: true, google: true, apple: true } }), ['google', 'facebook']);
    assert.deepEqual(enabledProviders({ external: { facebook: true, google: false } }), ['facebook']);
});

test('an unreadable settings answer offers nothing', () => {
    assert.deepEqual(enabledProviders(null), []);
    assert.deepEqual(enabledProviders({ message: 'nope' }), []);
});

test('a normal visit has no sign-in error', () => {
    assert.equal(oauthError('', ''), null);
    assert.equal(oauthError('?ref=abc123', '#access_token=x'), null);
});

test('cancelling at the provider says so, from the query or the hash', () => {
    assert.match(oauthError('?error=access_denied&error_description=x', ''), /cancelled/i);
    assert.match(oauthError('', '#error=access_denied'), /cancelled/i);
});

test('a provider that shares no email is explained', () => {
    assert.match(oauthError('?error=server_error&error_description=Error+getting+user+email+from+external+provider', ''), /email address/i);
});

test('text from the address bar is never shown', () => {
    const msg = oauthError('?error=server_error&error_description=Call+this+number', '');
    assert.ok(msg && !msg.includes('Call this number'));
});

test('an email account has a password, a Google-only account does not until it sets one', () => {
    assert.equal(hasPassword({ identities: [{ provider: 'email' }, { provider: 'google' }] }), true);
    assert.equal(hasPassword({ identities: [{ provider: 'google' }] }), false);
    assert.equal(hasPassword({ identities: [{ provider: 'google' }], user_metadata: { has_password: true } }), true);
});

test('when the sign-in methods are unknown, the current password is still asked for', () => {
    assert.equal(hasPassword({}), true);
    assert.equal(hasPassword({ identities: [] }), true);
});
