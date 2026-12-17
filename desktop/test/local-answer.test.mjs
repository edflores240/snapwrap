// The website's offline answers (lib/local/answer.ts): what the admin pages get when there is no internet.
import test from 'node:test';
import assert from 'node:assert/strict';
import { answerLocally, offlineFetch } from '../../lib/local/answer.ts';

const BASE = 'https://db.example.co';
const copy = {
    userId: 'u1',
    savedAt: 1,
    profile: { id: 'u1', username: 'sam', business_name: 'Sam' },
    events: [
        { id: 'e1', user_id: 'u1', name: 'Old', slug: 'old', date: '2026-01-01', is_active: false, created_at: '2026-01-01T00:00:00Z', config: { boothSettings: { themeColor: 'red' }, templates: [1] } },
        { id: 'e2', user_id: 'u1', name: 'New', slug: 'new', date: '2026-12-20', is_active: true, created_at: '2026-12-01T00:00:00Z', config: {} },
    ],
    photos: [
        { id: 'p1', event_id: 'e1', user_id: 'u1', image_url: 'a', thumb_url: 'at', created_at: '2026-01-01T10:00:00Z' },
        { id: 'p2', event_id: 'e1', user_id: 'u1', image_url: 'b', thumb_url: null, created_at: '2026-01-02T10:00:00Z' },
    ],
    eventPhotoCounts: { e1: 40, e2: 0 },
    userPhotoCount: 40,
};
const ask = (path, headers = {}, method = 'GET') => answerLocally(new URL(BASE + path), method, new Headers(headers), copy);
const one = { accept: 'application/vnd.pgrst.object+json' };

test('the event list, newest first, with parts of the settings picked out', async () => {
    const r = ask('/rest/v1/events?select=id%2Cname%2Cconfig-%3EboothSettings&user_id=eq.u1&order=created_at.desc');
    assert.deepEqual(await r.json(), [
        { id: 'e2', name: 'New', boothSettings: null },
        { id: 'e1', name: 'Old', boothSettings: { themeColor: 'red' } },
    ]);
});

test('one event by id, whole', async () => {
    const r = ask('/rest/v1/events?select=*&id=eq.e1&user_id=eq.u1', one);
    assert.deepEqual((await r.json()).config.templates, [1]);
});

test('asking for one that is not there says so the way the server does', async () => {
    const r = ask('/rest/v1/events?select=*&id=eq.nope', one);
    assert.equal(r.status, 406);
    assert.equal((await r.json()).code, 'PGRST116');
});

test('photo counts come from the saved totals, not from the few photos kept', async () => {
    const head = ask('/rest/v1/photos?select=*&event_id=eq.e1', { prefer: 'count=exact' }, 'HEAD');
    assert.equal(head.headers.get('content-range'), '*/40');
    const all = ask('/rest/v1/photos?select=*&user_id=eq.u1', { prefer: 'count=exact' }, 'HEAD');
    assert.equal(all.headers.get('content-range'), '*/40');
    const newest = ask('/rest/v1/photos?select=thumb_url%2Cimage_url&event_id=eq.e1&order=created_at.desc&limit=1', { prefer: 'count=exact' });
    assert.equal(newest.headers.get('content-range'), '0-0/40');
    assert.deepEqual(await newest.json(), [{ thumb_url: null, image_url: 'b' }]);
});

test('the profile, only for the person the copy belongs to', async () => {
    assert.equal((await ask('/rest/v1/profiles?select=*&id=eq.u1', one).json()).username, 'sam');
    assert.equal(ask('/rest/v1/profiles?select=*&id=eq.someone-else', one).status, 406);
});

test('anything it cannot answer exactly is not guessed at', () => {
    assert.equal(ask('/rest/v1/bookings?select=*'), null);
    assert.equal(ask('/rest/v1/events?select=*,photos(*)'), null);
    assert.equal(ask('/rest/v1/events?select=*&or=(a.eq.1,b.eq.2)'), null);
    assert.equal(ask('/rest/v1/events?id=eq.e1', {}, 'PATCH'), null);
    assert.equal(answerLocally(new URL(BASE + '/rest/v1/events?select=*'), 'GET', new Headers(), null), null);
});

test('the network is used when it works; the copy only when it cannot be reached', async () => {
    const url = BASE + '/rest/v1/events?select=id&id=eq.e1';
    const online = offlineFetch({ network: async () => new Response('[{"id":"live"}]'), load: async () => copy });
    assert.deepEqual(await (await online(url)).json(), [{ id: 'live' }]);
    const offline = offlineFetch({ network: async () => { throw new TypeError('Failed to fetch'); }, load: async () => copy });
    assert.deepEqual(await (await offline(url)).json(), [{ id: 'e1' }]);
    const down = offlineFetch({ network: async () => new Response('bad gateway', { status: 502 }), load: async () => copy });
    assert.deepEqual(await (await down(url)).json(), [{ id: 'e1' }]);
    // A refusal is an answer, not an outage
    const refused = offlineFetch({ network: async () => new Response('no', { status: 401 }), load: async () => copy });
    assert.equal((await refused(url)).status, 401);
    await assert.rejects(offline(BASE + '/rest/v1/bookings?select=*'), /Failed to fetch/);
    await assert.rejects(offline(BASE + '/rest/v1/events?id=eq.e1', { method: 'PATCH', body: '{}' }), /Failed to fetch/);
});

test('a connection that hangs counts as no connection', async () => {
    const hangs = offlineFetch({ network: (_u, init) => new Promise((_res, rej) => init.signal.addEventListener('abort', () => rej(new Error('aborted')))), load: async () => copy, timeoutMs: 20 });
    assert.equal((await (await hangs(BASE + '/rest/v1/events?select=id&id=eq.e2')).json())[0].id, 'e2');
});

test('the booth, which asks by link name, is left to its own offline copy', () => {
    assert.equal(ask('/rest/v1/events?select=*&slug=eq.old&is_active=eq.true', one), null);
});

test('it reports whether the server or the copy answered', async () => {
    const seen = [];
    const url = BASE + '/rest/v1/events?select=id&id=eq.e1';
    let up = true;
    const f = offlineFetch({ network: async () => { if (!up) throw new TypeError('Failed to fetch'); return new Response('[]'); }, load: async () => copy, onSource: (s) => seen.push(s) });
    await f(url);
    up = false;
    await f(url);
    assert.deepEqual(seen, ['server', 'copy']);
});
