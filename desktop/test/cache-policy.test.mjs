import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyRequest, cacheKey } from '../src/cache-policy.ts';

const OUR = 'https://www.snapwrap.online';
const SB = 'https://proj.supabase.co';
const c = (url, method = 'GET') => classifyRequest(url, method, OUR, SB);

test('build files with hashed names are cached for good', () => {
    assert.equal(c(`${OUR}/_next/static/chunks/app-123.js`), 'immutable');
    assert.equal(c('https://fonts.gstatic.com/s/inter/v1/x.woff2'), 'immutable');
});

test('the booth page, its data requests and public files are network-first', () => {
    for (const u of [`${OUR}/e/my-event`, `${OUR}/e/my-event?_rsc=abc`, `${OUR}/_next/image?url=%2Fa.png&w=640&q=75`, `${OUR}/favicon.ico`, `${OUR}/templates/x.png`,
        `${SB}/storage/v1/object/public/booth/sticker.png`, 'https://fonts.googleapis.com/css2?family=Inter:wght@400;700']) {
        assert.equal(c(u), 'network-first', u);
    }
});

test('private pages, APIs and other sites are never cached', () => {
    for (const u of [`${OUR}/admin/bookings`, `${OUR}/superadmin`, `${OUR}/auth/callback`, `${OUR}/api/x`, `${OUR}/u/someone`, `${OUR}/`, `${OUR}/e`, `${OUR}/g/abc`,
        `${SB}/rest/v1/events?select=*`, `${SB}/auth/v1/token`, `${SB}/realtime/v1/websocket`, `${SB}/storage/v1/object/authenticated/x`, `${SB}/storage/v1/object/sign/x`,
        'https://example.org/e/my-event', 'data:text/plain,hi', 'blob:https://www.snapwrap.online/x', 'file:///etc/passwd', 'not a url']) {
        assert.equal(c(u), 'bypass', u);
    }
});

test('the admin screens used offline are kept: they are empty shells, the data is read separately', () => {
    for (const path of ['/admin/dashboard', '/admin/events', '/admin/events/new', '/admin/events/3f2a9c10-1111-2222-3333-444455556666', '/admin/events?_rsc=abc', '/admin/templates/new', '/admin/settings', '/admin/login']) {
        assert.equal(c(`${OUR}${path}`), 'network-first', path);
    }
});

test('anything but GET is never cached', () => {
    for (const m of ['POST', 'PUT', 'DELETE', 'PATCH', 'HEAD']) assert.equal(c(`${OUR}/e/my-event`, m), 'bypass', m);
});

test('a path that only looks like a booth path is not one', () => {
    for (const u of [`${OUR}/e/../admin/x`, `${OUR}//admin`, `${OUR}/events/x`, `${OUR}/_nextfoo/x`]) assert.equal(c(u), 'bypass', u);
});

test('cacheKey: same URL same key, different query different key, fragment ignored', () => {
    assert.equal(cacheKey(`${OUR}/e/a?x=1`), cacheKey(`${OUR}/e/a?x=1`));
    assert.notEqual(cacheKey(`${OUR}/e/a?x=1`), cacheKey(`${OUR}/e/a?x=2`));
    assert.equal(cacheKey(`${OUR}/e/a#top`), cacheKey(`${OUR}/e/a`));
    assert.match(cacheKey(`${OUR}/e/a`), /^[0-9a-f]{64}$/);
});

test('build files from a local dev server are never served from the saved copy (their names are reused)', () => {
    assert.equal(classifyRequest('http://localhost:3000/_next/static/chunks/app_page.js', 'GET', 'http://localhost:3000', null), 'network-first');
    assert.equal(classifyRequest('http://127.0.0.1:3000/_next/static/chunks/app_page.js', 'GET', 'http://127.0.0.1:3000', null), 'network-first');
});
