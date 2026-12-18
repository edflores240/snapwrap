import test from 'node:test';
import assert from 'node:assert/strict';
import { isStudioKey, studioHref, mergeConfig, saveEventConfig, STUDIO_KEYS } from '../lib/studio-config.ts';

test('mergeConfig keeps keys the patch does not mention', () => {
    const out = mergeConfig({ guestCamera: { enabled: true }, colorScheme: { primary: '#111111' } }, { boothSettings: { welcomeStyle: 'neon' } });
    assert.deepEqual(out.guestCamera, { enabled: true });
    assert.deepEqual(out.colorScheme, { primary: '#111111' });
    assert.deepEqual(out.boothSettings, { welcomeStyle: 'neon' });
});

test('mergeConfig shallow-merges boothSettings so behaviour fields survive a welcome change', () => {
    const out = mergeConfig({ boothSettings: { countdown: 5, printer: 'Canon', welcomeStyle: 'classic' } }, { boothSettings: { welcomeStyle: 'film' } });
    assert.deepEqual(out.boothSettings, { countdown: 5, printer: 'Canon', welcomeStyle: 'film' });
});

test('mergeConfig replaces arrays and does not mutate its input', () => {
    const current = { list: [1, 2], boothSettings: { a: 1 } };
    const copy = JSON.parse(JSON.stringify(current));
    const out = mergeConfig(current, { list: [3], boothSettings: { b: 2 } });
    assert.deepEqual(out.list, [3]);
    assert.deepEqual(current, copy);
});

test('mergeConfig treats null as empty', () => {
    assert.deepEqual(mergeConfig(null, { x: { a: 1 } }), { x: { a: 1 } });
    assert.deepEqual(mergeConfig(undefined, {}), {});
});

test('isStudioKey accepts the four names only', () => {
    assert.deepEqual([...STUDIO_KEYS], ['welcome', 'guest', 'gallery', 'designs']);
    for (const k of STUDIO_KEYS) assert.ok(isStudioKey(k));
    for (const k of ['', 'booth', 'Welcome', '../x']) assert.ok(!isStudioKey(k));
});

test('studioHref builds the route', () => {
    assert.equal(studioHref('abc', 'welcome'), '/admin/events/abc/studio/welcome');
});

// A client shaped like supabase's: from('events').select().eq().eq().maybeSingle() and .update().eq().eq().select()
const fakeClient = ({ row, readError, updated = [{ id: 'e1' }], updateError = null }) => {
    const calls = { wrote: null };
    return {
        calls,
        from: () => ({
            select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: readError ? null : row, error: readError ?? null }) }) }) }),
            update: (values) => ({ eq: () => ({ eq: () => ({ select: async () => { calls.wrote = values; return { data: updateError ? null : updated, error: updateError }; } }) }) }),
        }),
    };
};

test('saveEventConfig writes the merge of the fresh config and the patch', async () => {
    const c = fakeClient({ row: { config: { boothSettings: { countdown: 5 }, guestCamera: { enabled: true } } } });
    const saved = await saveEventConfig(c, 'e1', 'u1', { boothSettings: { welcomeStyle: 'neon' } });
    assert.deepEqual(c.calls.wrote.config, { boothSettings: { countdown: 5, welcomeStyle: 'neon' }, guestCamera: { enabled: true } });
    assert.deepEqual(saved, c.calls.wrote.config);
});

test('saveEventConfig throws the signed-out message when no row is updated', async () => {
    const c = fakeClient({ row: { config: {} }, updated: [] });
    await assert.rejects(() => saveEventConfig(c, 'e1', 'u1', { a: { b: 1 } }), /signed out/);
});

test('saveEventConfig writes nothing when the read fails', async () => {
    const c = fakeClient({ row: null, readError: new Error('offline') });
    await assert.rejects(() => saveEventConfig(c, 'e1', 'u1', { a: { b: 1 } }), /offline/);
    assert.equal(c.calls.wrote, null);
});
