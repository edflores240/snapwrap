import test from 'node:test';
import assert from 'node:assert/strict';
import { summarize } from '../../lib/print-stats.ts';
import { createPrintTracker } from '../../lib/print-status.ts';
import { createStatsStore, parseRecord } from '../src/stats-store.ts';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const H = 3600_000;
const NOW = new Date(2026, 11, 16, 15, 30).getTime(); // a Wednesday afternoon, local time
const rec = (minsAgo, over = {}) => ({ at: NOW - minsAgo * 60_000, copies: 1, printer: 'Canon', event: 'wedding', sendMs: 2000, printMs: 40_000, ok: true, ...over });

test('no records gives zeros and nulls, never NaN', () => {
    const s = summarize([], NOW, 'all');
    assert.equal(s.prints, 0);
    assert.equal(s.avgPrintMs, null);
    assert.equal(s.perActiveHour, null);
    assert.equal(s.bestHour, null);
    assert.equal(s.failed, 0);
});

test('prints count copies, and the average time only uses jobs whose time is known', () => {
    const s = summarize([rec(10, { copies: 2, printMs: 30_000 }), rec(20, { printMs: 50_000 }), rec(30, { printMs: null })], NOW, 'all');
    assert.equal(s.prints, 4);
    assert.equal(s.jobs, 3);
    assert.equal(s.avgPrintMs, 40_000);
    assert.equal(s.fastestMs, 30_000);
    assert.equal(s.slowestMs, 50_000);
});

test('failed jobs are counted apart and add no prints or times', () => {
    const s = summarize([rec(5), rec(6, { ok: false, printMs: null, copies: 3 })], NOW, 'all');
    assert.equal(s.prints, 1);
    assert.equal(s.failed, 1);
});

test('ranges: today, the last 7 days and all', () => {
    const records = [rec(60), rec(60 * 24 * 3), rec(60 * 24 * 40)];
    assert.equal(summarize(records, NOW, 'today').prints, 1);
    assert.equal(summarize(records, NOW, '7d').prints, 2);
    assert.equal(summarize(records, NOW, 'all').prints, 3);
});

test('last hour, per active hour and the best hour', () => {
    // 3 prints in the 14:00 hour (65, 50 and 40 min ago), 1 at 15:10 (20 min ago), 1 earlier at 10:30
    const s = summarize([rec(40), rec(50), rec(60 + 5), rec(20), rec(60 * 5)], NOW, 'today');
    assert.equal(s.lastHour, 3); // within 60 min of 15:30: 40, 50 and 20 minutes ago
    assert.equal(s.prints, 5);
    assert.equal(s.perActiveHour, 5 / 3); // 10h, 14h, 15h
    assert.deepEqual(s.bestHour, { hour: 14, prints: 3 });
    assert.equal(s.byHour.length, 24);
    assert.equal(s.byHour[14], 3);
});

test('per event and per printer breakdowns, busiest first', () => {
    const s = summarize([rec(1, { event: 'a' }), rec(2, { event: 'b', copies: 3 }), rec(3, { event: 'b' }), rec(4, { event: null })], NOW, 'all');
    assert.deepEqual(s.events.map(e => [e.name, e.prints]), [['b', 4], ['a', 1], ['No event', 1]]);
    assert.deepEqual(s.printers[0], { name: 'Canon', prints: 6, avgPrintMs: 40_000 });
});

test('parseRecord accepts a good record and refuses anything else', () => {
    assert.deepEqual(parseRecord({ at: 5, copies: 2, printer: 'P', event: 'e', sendMs: 10, printMs: 20, ok: true }), { at: 5, copies: 2, printer: 'P', event: 'e', sendMs: 10, printMs: 20, ok: true });
    assert.deepEqual(parseRecord({ at: 5, copies: 1, ok: false }), { at: 5, copies: 1, printer: null, event: null, sendMs: null, printMs: null, ok: false });
    for (const bad of [null, 'x', {}, { at: 'now', copies: 1, ok: true }, { at: 5, copies: 0, ok: true }, { at: 5, copies: 1000, ok: true }, { at: 5, copies: 1, ok: 'yes' }, { at: 5, copies: 1, ok: true, printer: 'x'.repeat(300) }, { at: 5, copies: 1, ok: true, printMs: -1 }]) {
        assert.equal(parseRecord(bad), null, JSON.stringify(bad));
    }
});

test('the store keeps records across restarts and keeps only the newest 5000', () => {
    const dir = mkdtempSync(join(tmpdir(), 'sw-stats-'));
    try {
        const file = join(dir, 'stats.json');
        const a = createStatsStore(file);
        assert.deepEqual(a.list(), []);
        a.add(rec(1));
        assert.equal(createStatsStore(file).list().length, 1);
        for (let i = 0; i < 5005; i++) a.add({ ...rec(1), at: i });
        const all = createStatsStore(file).list();
        assert.equal(all.length, 5000);
        assert.equal(all[all.length - 1].at, 5004);
    } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('a damaged stats file reads as empty instead of crashing', () => {
    const dir = mkdtempSync(join(tmpdir(), 'sw-stats-'));
    try {
        const file = join(dir, 'stats.json');
        writeFileSync(file, '{not json');
        assert.deepEqual(createStatsStore(file).list(), []);
    } finally { rmSync(dir, { recursive: true, force: true }); }
});

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const until = async (cond, ms = 2000) => { const end = Date.now() + ms; while (!cond() && Date.now() < end) await sleep(5); };

test('the tracker reports one finished record per job: send time, and print time once the queue is empty', async () => {
    const got = [];
    const t = createPrintTracker({ pollMs: 5, pollQueue: async () => 0, onJob: r => got.push(r) });
    await t.track(sleep(20).then(() => ({ ok: true, printer: 'P', before: [] })), { copies: 2, event: 'wedding' });
    await until(() => got.length === 1);
    assert.equal(got.length, 1);
    assert.equal(got[0].ok, true);
    assert.equal(got[0].copies, 2);
    assert.equal(got[0].event, 'wedding');
    assert.equal(got[0].printer, 'P');
    assert.ok(got[0].sendMs >= 15);
    assert.ok(got[0].printMs >= got[0].sendMs);
});

test('without a readable queue the record has a send time but no print time', async () => {
    const got = [];
    const t = createPrintTracker({ pollMs: 5, pollQueue: async () => null, onJob: r => got.push(r) });
    await t.track(Promise.resolve({ ok: true, printer: 'P', before: [] }), { copies: 1 });
    await until(() => got.length === 1);
    assert.equal(got[0].printMs, null);
    assert.ok(got[0].sendMs !== null);
});

test('a failed job is reported as failed straight away', async () => {
    const got = [];
    const t = createPrintTracker({ pollMs: 5, onJob: r => got.push(r) });
    await t.track(Promise.resolve({ ok: false, message: 'no' }), { copies: 1 });
    assert.equal(got.length, 1);
    assert.equal(got[0].ok, false);
});

test('giving up after the time limit leaves the print time unknown', async () => {
    const got = [];
    const t = createPrintTracker({ pollMs: 5, maxWatchMs: 40, pollQueue: async () => 2, onJob: r => got.push(r) });
    await t.track(Promise.resolve({ ok: true, printer: 'P', before: [] }), { copies: 1 });
    await until(() => got.length === 1);
    assert.equal(got[0].printMs, null);
});
