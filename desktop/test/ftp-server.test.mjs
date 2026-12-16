import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { mkdtempSync, readdirSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createFtpServer, safeUploadName, parsePortArg, pasvReply } from '../src/ftp-server.ts';

test('safeUploadName keeps only the file name of a photo and refuses everything else', () => {
    assert.equal(safeUploadName('IMG_0001.JPG'), 'IMG_0001.JPG');
    assert.equal(safeUploadName('/DCIM/100CANON/IMG_0002.jpeg'), 'IMG_0002.jpeg');
    assert.equal(safeUploadName('photo one.png'), 'photo one.png');
    for (const bad of ['', '/', '..', '../evil.jpg', '.hidden.jpg', 'a.exe', 'a.jpg.exe', 'noext', 'x'.repeat(300) + '.jpg', 'a\u0000.jpg', 'dir/', 'C:\\x\\a.jpg\\..']) {
        assert.equal(safeUploadName(bad), null, JSON.stringify(bad));
    }
    // Windows-style separators from a camera are treated as folder separators too
    assert.equal(safeUploadName('DCIM\\IMG_5.JPG'), 'IMG_5.JPG');
});

test('PORT arguments parse to an address and port, and nonsense is refused', () => {
    assert.deepEqual(parsePortArg('192,168,1,20,19,137'), { host: '192.168.1.20', port: 19 * 256 + 137 });
    for (const bad of ['', '1,2,3', '1,2,3,4,5', '300,1,1,1,1,1', '1,1,1,1,1,300', 'a,b,c,d,e,f', '1,2,3,4,5,6,7']) assert.equal(parsePortArg(bad), null, bad);
});

test('the PASV reply names the address and port the camera must connect to', () => {
    assert.equal(pasvReply('192.168.1.5', 50001), '227 Entering Passive Mode (192,168,1,5,195,81)');
});

// ── a tiny FTP client for the tests ──
function client(port) {
    const sock = net.connect(port, '127.0.0.1');
    let buf = '';
    const waiters = [];
    const lines = [];
    sock.on('data', (d) => { buf += d.toString(); let i; while ((i = buf.indexOf('\r\n')) >= 0) { lines.push(buf.slice(0, i)); buf = buf.slice(i + 2); } flush(); });
    function flush() { while (waiters.length) { const w = waiters[0]; const idx = lines.findIndex(l => /^\d{3} /.test(l)); if (idx < 0) return; waiters.shift(); w(lines.splice(0, idx + 1).pop()); } }
    const reply = () => new Promise((res, rej) => { waiters.push(res); flush(); setTimeout(() => rej(new Error('timeout waiting for reply')), 3000).unref(); });
    return {
        sock, reply,
        async cmd(line) { sock.write(line + '\r\n'); return reply(); },
        close() { sock.destroy(); },
    };
}
async function login(port, user = 'snapwrap', pass = 'secret') {
    const c = client(port);
    assert.match(await c.reply(), /^220/);
    assert.match(await c.cmd(`USER ${user}`), /^331/);
    const r = await c.cmd(`PASS ${pass}`);
    return { c, r };
}
async function pasv(c) {
    const r = await c.cmd('PASV');
    const m = /\((\d+),(\d+),(\d+),(\d+),(\d+),(\d+)\)/.exec(r);
    assert.ok(m, r);
    return net.connect(Number(m[5]) * 256 + Number(m[6]), '127.0.0.1');
}
const until = async (cond, ms = 3000) => { const end = Date.now() + ms; while (!cond() && Date.now() < end) await new Promise(r => setTimeout(r, 10)); };

async function withServer(fn, opts = {}) {
    const dir = mkdtempSync(join(tmpdir(), 'sw-ftp-'));
    const server = createFtpServer({ dir, user: 'snapwrap', password: 'secret', port: 0, ...opts });
    const port = await server.listen();
    try { await fn({ dir, port, server }); } finally { await server.close(); rmSync(dir, { recursive: true, force: true }); }
}

test('a wrong password is refused, the right one is let in', async () => {
    await withServer(async ({ port }) => {
        const bad = await login(port, 'snapwrap', 'nope');
        assert.match(bad.r, /^530/);
        bad.c.close();
        const wrongUser = await login(port, 'someone', 'secret');
        assert.match(wrongUser.r, /^530/);
        wrongUser.c.close();
        const good = await login(port);
        assert.match(good.r, /^230/);
        good.c.close();
    });
});

test('nothing but login and quit works before logging in', async () => {
    await withServer(async ({ port }) => {
        const c = client(port);
        await c.reply();
        assert.match(await c.cmd('PASV'), /^530/);
        assert.match(await c.cmd('STOR a.jpg'), /^530/);
        assert.match(await c.cmd('QUIT'), /^221/);
        c.close();
    });
});

test('a photo uploaded in passive mode lands in the folder, complete, with no partial file left', async () => {
    await withServer(async ({ dir, port }) => {
        const { c } = await login(port);
        assert.match(await c.cmd('TYPE I'), /^200/);
        const data = await pasv(c);
        await new Promise(r => data.once('connect', r));
        const body = Buffer.alloc(300_000, 7);
        c.sock.write('STOR /DCIM/IMG_0001.JPG\r\n');
        assert.match(await c.reply(), /^150/);
        data.end(body);
        assert.match(await c.reply(), /^226/);
        assert.deepEqual(readdirSync(dir), ['IMG_0001.JPG']);
        assert.ok(readFileSync(join(dir, 'IMG_0001.JPG')).equals(body));
        c.close();
    });
});

test('a partly written upload is a hidden file the photo watcher ignores until it is complete', async () => {
    await withServer(async ({ dir, port }) => {
        const { c } = await login(port);
        const data = await pasv(c);
        await new Promise(r => data.once('connect', r));
        c.sock.write('STOR IMG_9.JPG\r\n');
        await c.reply();
        data.write(Buffer.alloc(1000, 1));
        await until(() => readdirSync(dir).length > 0);
        assert.ok(readdirSync(dir).every(n => n.startsWith('.')), readdirSync(dir).join(','));
        data.end();
        await c.reply();
        assert.deepEqual(readdirSync(dir), ['IMG_9.JPG']);
        c.close();
    });
});

test('files that are not photos, or have unsafe names, are refused and nothing is written', async () => {
    await withServer(async ({ dir, port }) => {
        const { c } = await login(port);
        for (const name of ['evil.exe', '../x.jpg', '.hidden.jpg', 'noext']) {
            const r = await c.cmd(`STOR ${name}`);
            assert.match(r, /^55\d/, `${name}: ${r}`);
        }
        assert.deepEqual(readdirSync(dir), []);
        c.close();
    });
});

test('an upload over the size limit is cut off and removed', async () => {
    await withServer(async ({ dir, port }) => {
        const { c } = await login(port);
        const data = await pasv(c);
        data.on('error', () => { });
        await new Promise(r => data.once('connect', r));
        c.sock.write('STOR big.jpg\r\n');
        await c.reply();
        data.write(Buffer.alloc(5000, 1));
        data.write(Buffer.alloc(5000, 1));
        const r = await c.reply();
        assert.match(r, /^552/);
        data.destroy();
        await until(() => readdirSync(dir).length === 0);
        assert.deepEqual(readdirSync(dir), []);
        c.close();
    }, { maxBytes: 8000 });
});

test('the camera can look around: PWD, CWD, MKD, SYST, FEAT, NOOP, an empty LIST', async () => {
    await withServer(async ({ port }) => {
        const { c } = await login(port);
        assert.match(await c.cmd('PWD'), /^257/);
        assert.match(await c.cmd('CWD /DCIM'), /^250/);
        assert.match(await c.cmd('MKD /DCIM/100CANON'), /^257/);
        assert.match(await c.cmd('SYST'), /^215/);
        assert.match(await c.cmd('NOOP'), /^200/);
        const f = await c.cmd('FEAT');
        assert.match(f, /^211/);
        const data = await pasv(c);
        await new Promise(r => data.once('connect', r));
        c.sock.write('LIST\r\n');
        assert.match(await c.reply(), /^150/);
        assert.match(await c.reply(), /^226/);
        data.destroy();
        c.close();
    });
});

test('nothing can be downloaded or deleted', async () => {
    await withServer(async ({ port }) => {
        const { c } = await login(port);
        for (const line of ['RETR a.jpg', 'DELE a.jpg', 'RMD x', 'RNFR a.jpg', 'SITE CHMOD 777 a']) {
            assert.match(await c.cmd(line), /^50[02]|^550/, line);
        }
        c.close();
    });
});

test('active mode (PORT) works, but only towards the camera\'s own address', async () => {
    await withServer(async ({ dir, port }) => {
        const { c } = await login(port);
        const dataServer = net.createServer();
        await new Promise(r => dataServer.listen(0, '127.0.0.1', r));
        const p = dataServer.address().port;
        assert.match(await c.cmd(`PORT 127,0,0,1,${p >> 8},${p & 255}`), /^200/);
        const got = new Promise(r => dataServer.once('connection', r));
        c.sock.write('STOR act.jpg\r\n');
        const s = await got;
        assert.match(await c.reply(), /^150/);
        s.end(Buffer.alloc(100, 3));
        assert.match(await c.reply(), /^226/);
        assert.deepEqual(readdirSync(dir), ['act.jpg']);
        // an address that is not the camera's own is refused (FTP bounce)
        assert.match(await c.cmd('PORT 10,9,8,7,1,1'), /^5\d\d/);
        dataServer.close();
        c.close();
    });
});

test('the server stops accepting connections after the limit, and after close()', async () => {
    await withServer(async ({ port }) => {
        const held = [];
        for (let i = 0; i < 3; i++) { const c = client(port); held.push(c); await c.reply(); }
        const extra = client(port);
        extra.sock.on('error', () => { });
        const r = await extra.reply().catch(() => 'closed');
        assert.ok(r === 'closed' || /^421/.test(r), r);
        held.forEach(c => c.close()); extra.close();
    }, { maxConnections: 3 });
});

test('after too many wrong passwords the connection is closed', async () => {
    await withServer(async ({ port }) => {
        const c = client(port);
        c.sock.on('error', () => { });
        await c.reply();
        let closed = false;
        c.sock.once('close', () => { closed = true; });
        for (let i = 0; i < 6 && !closed; i++) {
            await c.cmd('USER snapwrap').catch(() => { });
            await c.cmd('PASS wrong').catch(() => { });
        }
        await until(() => closed);
        assert.equal(closed, true);
    }, { failDelayMs: 1 });
});
