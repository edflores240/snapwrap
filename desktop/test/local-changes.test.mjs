// Offline creating and editing (lib/local/answer.ts) and sending it back (lib/local/push.ts)
import test from 'node:test';
import assert from 'node:assert/strict';
import { offlineFetch } from '../../lib/local/answer.ts';
import { dropUnsent, mergeConfig, pushPending, settle, uploadable } from '../../lib/local/push.ts';
import { shellFor } from '../src/cache-policy.ts';

const BASE = 'https://db.example.co/rest/v1/events';
const base = () => ({
    userId: 'u1', savedAt: 1, profile: { id: 'u1' }, photos: [], eventPhotoCounts: { e1: 0 }, userPhotoCount: 0, eventsLeft: null,
    events: [{ id: 'e1', user_id: 'u1', name: 'Party', slug: 'party', date: '2026-12-20', visibility: 'public', config: { a: 1 } }],
});
function rig(copy = base()) {
    const state = { copy, up: false, sent: [] };
    state.fetch = offlineFetch({
        network: async (_u, init) => { if (!state.up) throw new TypeError('Failed to fetch'); state.sent.push(init); return new Response('[]'); },
        load: async () => state.copy, save: async (c) => { state.copy = structuredClone(c); }, newId: () => 'new-id',
    });
    return state;
}
const write = (s, method, query, body, headers = {}) => s.fetch(BASE + query, { method, body: JSON.stringify(body), headers });

test('an event created offline is there to read, and waits to be sent', async () => {
    const s = rig();
    const r = await write(s, 'POST', '?columns=%22name%22', [{ name: 'Gala', slug: 'gala', user_id: 'u1', config: {} }]);
    assert.equal(r.status, 201);
    assert.equal(s.copy.events.length, 2);
    assert.equal(s.copy.pending['new-id'].kind, 'create');
    assert.equal(s.copy.eventPhotoCounts['new-id'], 0);
    const read = await s.fetch(BASE + '?select=id,name&id=eq.new-id');
    assert.deepEqual(await read.json(), [{ id: 'new-id', name: 'Gala' }]);
});

test('a link already used on this computer is refused like the server refuses it', async () => {
    const r = await write(rig(), 'POST', '', { name: 'Again', slug: 'party', user_id: 'u1' });
    assert.equal(r.status, 409);
    assert.equal((await r.json()).code, '23505');
});

test('a free account with no events left cannot create one offline either', async () => {
    const r = await write(rig({ ...base(), eventsLeft: 0 }), 'POST', '', { name: 'Third', slug: 'third', user_id: 'u1' });
    assert.match((await r.json()).message, /plan_event_limit/);
});

test('editing offline changes the copy and remembers what it was before', async () => {
    const s = rig();
    const r = await write(s, 'PATCH', '?id=eq.e1&user_id=eq.u1&select=id', { config: { a: 2 } }, { prefer: 'return=representation' });
    assert.deepEqual(await r.json(), [{ id: 'e1' }]);
    await write(s, 'PATCH', '?id=eq.e1', { config: { a: 3 } });
    assert.deepEqual(s.copy.events[0].config, { a: 3 });
    assert.deepEqual(s.copy.pending.e1.before.config, { a: 1 });
    assert.deepEqual(s.copy.pending.e1.columns, ['config']);
});

test('while changes wait, events are read and written here even with a connection, but sync goes to the server', async () => {
    const s = rig();
    await write(s, 'PATCH', '?id=eq.e1', { name: 'Offline name' });
    s.up = true;
    assert.equal((await (await s.fetch(BASE + '?select=name&id=eq.e1')).json())[0].name, 'Offline name');
    await write(s, 'PATCH', '?id=eq.e1', { name: 'Still local' });
    assert.equal(s.sent.length, 0);
    await s.fetch(BASE + '?select=*&id=eq.e1', { headers: { 'x-sw-direct': '1' } });
    assert.equal(s.sent.length, 1);
    assert.equal(new Headers(s.sent[0].headers).has('x-sw-direct'), false);
});

test('a new row gets its id before it is sent, so a lost answer cannot make it twice', async () => {
    const s = rig(); s.up = true;
    await write(s, 'POST', '', { name: 'Gala', slug: 'gala', user_id: 'u1' });
    assert.equal(JSON.parse(s.sent[0].body).id, 'new-id');
});

test('changes to different parts are both kept; the same part takes this computer and is reported', () => {
    const before = { booth: { t: 3 }, page: 'a', templates: [{ id: 't1', n: 'one' }] };
    const mine = { booth: { t: 3 }, page: 'a', templates: [{ id: 't1', n: 'one' }, { id: 't2', n: 'mine' }] };
    const theirs = { page: 'web', booth: { t: 3 }, templates: [{ id: 't1', n: 'renamed on web' }] };
    assert.deepEqual(mergeConfig(before, mine, theirs), { value: { page: 'web', booth: { t: 3 }, templates: [{ id: 't1', n: 'renamed on web' }, { id: 't2', n: 'mine' }] }, clashed: false });
    assert.deepEqual(mergeConfig({ page: 'a' }, { page: 'b' }, { page: 'c' }), { value: { page: 'b' }, clashed: true });
    assert.deepEqual(mergeConfig({ templates: [{ id: 't1' }] }, { templates: [] }, { templates: [{ id: 't1' }], x: 1 }), { value: { templates: [], x: 1 }, clashed: false });
});

const remote = (rows, fail) => ({
    rows,
    get: async (id) => rows[id] ?? null,
    insert: async (row) => { if (fail) throw fail; rows[row.id] = row; },
    update: async (id, values) => { rows[id] = { ...rows[id], ...values }; },
    prepare: async (config) => config,
});

test('pushing sends new events and merged edits', async () => {
    const s = rig();
    await write(s, 'POST', '', { name: 'Gala', slug: 'gala', user_id: 'u1', config: {} });
    await write(s, 'PATCH', '?id=eq.e1', { config: { a: 2 } });
    const server = remote({ e1: { id: 'e1', name: 'Party', config: { a: 1, web: true } } });
    const results = await pushPending(s.copy, server);
    assert.deepEqual(results.map((r) => r.problem), [undefined, undefined]);
    assert.equal(server.rows['new-id'].slug, 'gala');
    assert.deepEqual(server.rows.e1.config, { a: 2, web: true });
    assert.deepEqual(settle(s.copy, results).pending, {});
});

test('a taken link or a plan limit stays waiting with the reason', async () => {
    const s = rig();
    await write(s, 'POST', '', { name: 'Gala', slug: 'gala', user_id: 'u1' });
    for (const [error, problem] of [[{ code: '23505' }, 'link'], [{ message: 'plan_event_limit' }, 'plan']]) {
        const results = await pushPending(s.copy, remote({}, error));
        assert.equal(results[0].problem, problem);
        assert.equal(settle(s.copy, results).pending['new-id'].problem, problem);
    }
});

test('a change made while it was being sent is not lost', async () => {
    const s = rig();
    await write(s, 'PATCH', '?id=eq.e1', { name: 'first' });
    const results = await pushPending(s.copy, remote({ e1: { id: 'e1', name: 'Party' } }));
    await write(s, 'PATCH', '?id=eq.e1', { name: 'second' });
    assert.ok(settle(s.copy, results).pending.e1);
});

test('an event deleted on the web is reported and dropped', async () => {
    const s = rig();
    await write(s, 'PATCH', '?id=eq.e1', { name: 'x' });
    const results = await pushPending(s.copy, remote({}));
    assert.equal(results[0].problem, 'deleted');
    const after = settle(s.copy, results);
    assert.deepEqual([after.pending, after.events], [{}, []]);
});

test('a screen never saved for this event or booth is served from the empty one', () => {
    const o = 'https://www.snapwrap.online';
    const id = '3f2a9c10-1111-2222-3333-444455556666';
    assert.deepEqual(shellFor(`${o}/admin/events/${id}`, o), { url: `${o}/admin/events/00000000-0000-0000-0000-000000000000`, find: '00000000-0000-0000-0000-000000000000', put: id });
    assert.equal(shellFor(`${o}/admin/events/new`, o), null);
    assert.equal(shellFor(`https://other.example/admin/events/${id}`, o), null);
});

test('deleting an event that was never sent forgets it; any other is left to the server', async () => {
    const s = rig();
    await write(s, 'POST', '', { name: 'Gala', slug: 'gala', user_id: 'u1' });
    const after = dropUnsent(s.copy, 'new-id');
    assert.deepEqual([after.pending, after.events.map((e) => e.id)], [{}, ['e1']]);
    assert.equal(dropUnsent(s.copy, 'e1'), null);
});

test('the booth of an event made offline uses the empty booth screen', () => {
    const o = 'https://www.snapwrap.online';
    assert.deepEqual(shellFor(`${o}/e/new-gala`, o), { url: `${o}/e/sw-offline-shell`, find: 'sw-offline-shell', put: 'new-gala' });
    for (const path of ['/e/new-gala/gallery', '/e/sw-offline-shell', '/e/a%22b', '/e/']) assert.equal(shellFor(o + path, o), null, path);
});

test('photos wait for their event to reach the server, and follow a renamed link', () => {
    const copy = { ...base(), events: [...base().events, { id: 'new-id', slug: 'gala-2' }], pending: { 'new-id': { kind: 'create' }, e1: { kind: 'edit' } } };
    const items = [{ id: 'p1', eventId: 'new-id', eventSlug: 'gala' }, { id: 'p2', eventId: 'e1', eventSlug: 'party' }, { id: 'p3', eventId: 'unknown', eventSlug: 'x' }];
    assert.deepEqual(uploadable(items, copy).map((i) => i.id), ['p2', 'p3']);
    assert.deepEqual(uploadable(items, { ...copy, pending: {} }).map((i) => [i.id, i.eventSlug]), [['p1', 'gala-2'], ['p2', 'party'], ['p3', 'x']]);
    assert.equal(uploadable(items, null), items);
});

test('a new event reaches the server before its pictures go to storage, so a taken link receives nothing', async () => {
    const s = rig();
    await write(s, 'POST', '', { name: 'Gala', slug: 'gala', user_id: 'u1', config: { logo: 'data:x' } });
    const uploads = [];
    const prepare = async (config, slug) => { uploads.push(slug); return { logo: 'https://files/x' }; };
    await pushPending(s.copy, { ...remote({}, { code: '23505' }), prepare });
    assert.deepEqual(uploads, []);
    const server = { ...remote({}), prepare };
    await pushPending(s.copy, server);
    assert.deepEqual([uploads, server.rows['new-id'].config], [['gala'], { logo: 'https://files/x' }]);
});
