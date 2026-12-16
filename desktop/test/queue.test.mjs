import test from 'node:test';
import assert from 'node:assert/strict';
import { parseLpstatJobIds, parseWindowsJobIds, parseLpstatDefault, parseWindowsDefault, countNewJobs, queueCommand, defaultPrinterCommand } from '../src/queue.ts';

test('lpstat -o: the id of each job that is not finished', () => {
    const out = 'Canon_G3070_series-41   jay   1048576   Wed 16 Dec 2026 04:10:00 PM PST\nCanon_G3070_series-42   jay   2048   Wed 16 Dec 2026 04:11:00 PM PST\n';
    assert.deepEqual(parseLpstatJobIds(out), ['Canon_G3070_series-41', 'Canon_G3070_series-42']);
    assert.deepEqual(parseLpstatJobIds(''), []);
    assert.deepEqual(parseLpstatJobIds('\n\n'), []);
});

test('Windows: job ids, one per line; anything else is no answer', () => {
    assert.deepEqual(parseWindowsJobIds('3\r\n7\r\n'), ['3', '7']);
    assert.deepEqual(parseWindowsJobIds(''), []);
    assert.equal(parseWindowsJobIds('Get-PrintJob : cannot find printer'), null);
});

test('the default printer, from lpstat -d and from PowerShell', () => {
    assert.equal(parseLpstatDefault('system default destination: Canon_G3070_series\n'), 'Canon_G3070_series');
    assert.equal(parseLpstatDefault('no system default destination\n'), null);
    assert.equal(parseWindowsDefault('DNP DS620\r\n'), 'DNP DS620');
    assert.equal(parseWindowsDefault('\r\n'), null);
});

test('only jobs that were not already in the queue count (an old stuck job must not look like ours)', () => {
    assert.equal(countNewJobs(['P-292', 'P-300'], ['P-292']), 1);
    assert.equal(countNewJobs(['P-292'], ['P-292']), 0);
    assert.equal(countNewJobs([], ['P-292']), 0);
    assert.equal(countNewJobs(['P-1', 'P-2'], []), 2);
});

test('the commands never put a printer name in a script', () => {
    assert.deepEqual(queueCommand('darwin', 'EPSON L3150 Series'), { file: 'lpstat', args: ['-o', 'EPSON L3150 Series'], env: {} });
    assert.deepEqual(queueCommand('linux', null), { file: 'lpstat', args: ['-o'], env: {} });
    const win = queueCommand('win32', 'My "Printer"; calc');
    assert.equal(win?.file, 'powershell.exe');
    assert.equal(win?.env.SW_PRINTER, 'My "Printer"; calc');
    assert.ok(!win?.args.join(' ').includes('calc'));
    assert.equal(queueCommand('win32', null), null);
    assert.deepEqual(defaultPrinterCommand('darwin'), { file: 'lpstat', args: ['-d'], env: {} });
    assert.equal(defaultPrinterCommand('win32')?.file, 'powershell.exe');
});
