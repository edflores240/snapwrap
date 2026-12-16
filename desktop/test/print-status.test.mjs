import test from 'node:test';
import assert from 'node:assert/strict';
import { createPrintTracker } from '../../lib/print-status.ts';

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const until = async (cond, ms = 2000) => { const end = Date.now() + ms; while (!cond() && Date.now() < end) await sleep(5); };
const ok = (printer = 'P', before = ['P-1']) => ({ ok: true, printer, before });

test('while a job is being sent the status says so, then it is idle again when there is no queue to watch', async () => {
    const t = createPrintTracker({ pollMs: 5 });
    let release;
    const job = t.track(new Promise(r => { release = r; }));
    assert.equal(t.get().sending, 1);
    release({ ok: true });
    await job;
    assert.equal(t.get().sending, 0);
    assert.equal(t.get().watching, 0);
});

test('after the printer takes a job, it stays "printing" until the queue is empty twice in a row', async () => {
    const answers = [2, 1, 0, 1, 0, 0];
    const seen = [];
    const t = createPrintTracker({ pollMs: 5, pollQueue: async () => { const n = answers.shift() ?? 0; seen.push(n); return n; } });
    await t.track(Promise.resolve(ok()));
    assert.equal(t.get().watching, 1);
    await until(() => t.get().watching === 0);
    assert.equal(t.get().watching, 0);
    assert.deepEqual(seen, [2, 1, 0, 1, 0, 0]);
    assert.equal(t.get().finished, true);
});

test('a system that does not report a queue ends the watching at once', async () => {
    const t = createPrintTracker({ pollMs: 5, pollQueue: async () => null });
    await t.track(Promise.resolve(ok()));
    await until(() => t.get().watching === 0);
    assert.equal(t.get().watching, 0);
});

test('a failed job leaves an error until it is dismissed, and it does not look finished', async () => {
    const t = createPrintTracker({ pollMs: 5 });
    await t.track(Promise.resolve({ ok: false, message: 'Printer not found: X.' }));
    assert.equal(t.get().error, 'Printer not found: X.');
    assert.equal(t.get().finished, false);
    t.dismissError();
    assert.equal(t.get().error, null);
});

test('a new job clears the old error, and two jobs together are both counted', async () => {
    const t = createPrintTracker({ pollMs: 5 });
    await t.track(Promise.resolve({ ok: false, message: 'boom' }));
    let r1, r2;
    const a = t.track(new Promise(r => { r1 = r; }));
    const b = t.track(new Promise(r => { r2 = r; }));
    assert.equal(t.get().sending, 2);
    assert.equal(t.get().error, null);
    r1({ ok: true }); r2({ ok: true });
    await Promise.all([a, b]);
    assert.equal(t.get().sending, 0);
});

test('the watching gives up after the time limit even if the queue never empties', async () => {
    const t = createPrintTracker({ pollMs: 5, maxWatchMs: 60, pollQueue: async () => 3 });
    await t.track(Promise.resolve(ok()));
    await until(() => t.get().watching === 0, 1000);
    assert.equal(t.get().watching, 0);
});

test('subscribers hear about every change and can stop listening', async () => {
    const t = createPrintTracker({ pollMs: 5 });
    let n = 0;
    const off = t.subscribe(() => { n++; });
    await t.track(Promise.resolve({ ok: true }));
    assert.ok(n >= 2);
    off();
    const before = n;
    await t.track(Promise.resolve({ ok: true }));
    assert.equal(n, before);
});

test('the queue is asked about the right printer and told which jobs were there before', async () => {
    const calls = [];
    const t = createPrintTracker({ pollMs: 5, pollQueue: async (printer, before) => { calls.push({ printer, before }); return 0; } });
    await t.track(Promise.resolve({ ok: true, printer: 'Canon', before: ['Canon-292'] }));
    await until(() => t.get().watching === 0);
    assert.deepEqual(calls[0], { printer: 'Canon', before: ['Canon-292'] });
});
