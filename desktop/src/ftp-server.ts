/**
 * A small FTP receiver for cameras that send photos over Wi-Fi. It only takes uploads of JPEG/PNG files into one folder:
 * nothing can be read, listed, renamed or deleted. A file is written under a hidden name and renamed when complete, so
 * the photo watcher never sees half a photo. Plain FTP (cameras do not use TLS), so it is meant for a private network.
 */
import net from 'node:net';
import { createWriteStream, rename, rm, type WriteStream } from 'node:fs';
import { join } from 'node:path';
import { randomBytes, timingSafeEqual } from 'node:crypto';

export interface FtpOptions {
    dir: string;
    user: string;
    password: string;
    /** 0 picks a free port (tests) */
    port: number;
    maxBytes?: number;
    maxConnections?: number;
    failDelayMs?: number;
}
export interface FtpServer { listen(): Promise<number>; close(): Promise<void> }

const MAX_NAME = 150;
const IDLE_MS = 5 * 60_000;
const DATA_WAIT_MS = 15_000;
const MAX_FAILS = 5;

/** The file name to save an upload as, or null when it is not an acceptable photo name. Any folders in it are dropped. */
export function safeUploadName(arg: string): string | null {
    const parts = arg.split(/[/\\]/);
    // A path that climbs out is refused outright, not just flattened
    if (parts.includes('..')) return null;
    const name = parts.pop() ?? '';
    if (!name || name.length > MAX_NAME || name.startsWith('.') || /[\u0000-\u001f<>:"|?*]/.test(name)) return null;
    return /\.(jpe?g|png)$/i.test(name) ? name : null;
}

/** The argument of the PORT command: h1,h2,h3,h4,p1,p2 */
export function parsePortArg(arg: string): { host: string; port: number } | null {
    const n = arg.split(',').map((x) => (/^\d{1,3}$/.test(x.trim()) ? Number(x) : NaN));
    if (n.length !== 6 || n.some((v) => !(v >= 0 && v <= 255))) return null;
    return { host: n.slice(0, 4).join('.'), port: n[4] * 256 + n[5] };
}

export function pasvReply(host: string, port: number): string {
    return `227 Entering Passive Mode (${host.split('.').join(',')},${port >> 8},${port & 255})`;
}

const plain = (address: string | undefined) => (address ?? '').replace(/^::ffff:/, '');
const same = (a: string, b: string) => {
    const x = Buffer.from(a), y = Buffer.from(b);
    return x.length === y.length && timingSafeEqual(x, y);
};

export function createFtpServer(opts: FtpOptions): FtpServer {
    const maxBytes = opts.maxBytes ?? 40 * 1024 * 1024;
    const maxConnections = opts.maxConnections ?? 5;
    const failDelayMs = opts.failDelayMs ?? 1000;
    const sockets = new Set<net.Socket>();
    let clients = 0;

    function session(ctrl: net.Socket) {
        const peer = plain(ctrl.remoteAddress);
        let userOk = false;
        let authed = false;
        let fails = 0;
        let passive: net.Server | null = null;
        let pending: Promise<net.Socket> | null = null;
        let active: { host: string; port: number } | null = null;
        let busy = false;
        let buffer = '';

        const send = (line: string) => { if (!ctrl.destroyed) ctrl.write(line + '\r\n'); };
        const track = (s: net.Socket) => { sockets.add(s); s.on('close', () => sockets.delete(s)); s.on('error', () => { }); };
        const dropPassive = () => { passive?.close(); passive = null; pending = null; };

        /** The data connection the camera announced with PASV/EPSV or PORT */
        const openData = (): Promise<net.Socket> => {
            if (pending) return pending;
            if (!active) return Promise.reject(new Error('no data connection'));
            const to = active;
            return new Promise((resolve, reject) => {
                const s = net.connect(to.port, to.host);
                track(s);
                const timer = setTimeout(() => { s.destroy(); reject(new Error('timeout')); }, DATA_WAIT_MS);
                s.once('connect', () => { clearTimeout(timer); resolve(s); });
                s.once('error', (e) => { clearTimeout(timer); reject(e); });
            });
        };

        const listenPassive = () => new Promise<number>((resolve, reject) => {
            dropPassive();
            active = null;
            const server = net.createServer();
            passive = server;
            pending = new Promise<net.Socket>((got, fail) => {
                const timer = setTimeout(() => fail(new Error('timeout')), DATA_WAIT_MS);
                server.on('connection', (s) => {
                    // Only the camera that is logged in may send the file
                    if (plain(s.remoteAddress) !== peer) { s.destroy(); return; }
                    clearTimeout(timer);
                    track(s);
                    server.close();
                    got(s);
                });
                server.once('close', () => clearTimeout(timer));
            });
            pending.catch(() => { });
            server.once('error', reject);
            server.listen(0, () => resolve((server.address() as net.AddressInfo).port));
        });

        async function store(name: string) {
            busy = true;
            const part = join(opts.dir, `.${randomBytes(6).toString('hex')}.part`);
            let file: WriteStream | null = null;
            try {
                const data = await openData().catch(() => null);
                if (!data) { send('425 Could not open the data connection'); return; }
                file = createWriteStream(part, { flags: 'wx' });
                send('150 Ready to receive');
                const outcome = await new Promise<'ok' | 'big' | 'error'>((resolve) => {
                    let size = 0;
                    data.on('data', (chunk: Buffer) => {
                        size += chunk.length;
                        if (size > maxBytes) { data.destroy(); resolve('big'); return; }
                        if (!file!.write(chunk)) { data.pause(); file!.once('drain', () => data.resume()); }
                    });
                    data.once('end', () => resolve('ok'));
                    data.once('error', () => resolve('error'));
                    data.once('close', (hadError) => resolve(hadError ? 'error' : 'ok'));
                    file!.once('error', () => resolve('error'));
                });
                await new Promise<void>((r) => file!.end(() => r()));
                if (outcome !== 'ok') {
                    await new Promise<void>((r) => rm(part, { force: true }, () => r()));
                    send(outcome === 'big' ? '552 That file is too large' : '426 The transfer failed');
                    return;
                }
                const saved = await new Promise<boolean>((r) => rename(part, join(opts.dir, name), (e) => r(!e)));
                if (!saved) rm(part, { force: true }, () => { });
                send(saved ? '226 Photo received' : '451 Could not save the photo');
            } catch {
                rm(part, { force: true }, () => { });
                send('451 Could not save the photo');
            } finally {
                busy = false;
                dropPassive();
                active = null;
            }
        }

        async function command(line: string) {
            const space = line.indexOf(' ');
            const verb = (space < 0 ? line : line.slice(0, space)).toUpperCase();
            const arg = space < 0 ? '' : line.slice(space + 1);

            if (verb === 'QUIT') { send('221 Bye'); ctrl.end(); return; }
            if (verb === 'USER') { userOk = same(arg, opts.user); authed = false; send('331 Password please'); return; }
            if (verb === 'PASS') {
                if (userOk && same(arg, opts.password)) { authed = true; send('230 Logged in'); return; }
                fails++;
                await new Promise((r) => setTimeout(r, failDelayMs));
                send('530 Wrong user name or password');
                if (fails >= MAX_FAILS) ctrl.end();
                return;
            }
            if (!authed) { send('530 Log in first'); return; }

            switch (verb) {
                case 'SYST': send('215 UNIX Type: L8'); return;
                case 'FEAT': send('211-Features:\r\n PASV\r\n EPSV\r\n UTF8\r\n211 End'); return;
                case 'OPTS': case 'NOOP': case 'TYPE': case 'MODE': case 'STRU': case 'ALLO': send('200 OK'); return;
                case 'PWD': case 'XPWD': send('257 "/" is the current directory'); return;
                // Cameras create and enter folders; every photo goes into the one folder anyway
                case 'CWD': case 'CDUP': send('250 OK'); return;
                case 'MKD': case 'XMKD': send(`257 "${arg.replace(/"/g, '""')}" created`); return;
                case 'PASV': {
                    const port = await listenPassive();
                    const host = plain(ctrl.localAddress);
                    send(pasvReply(net.isIPv4(host) ? host : '127.0.0.1', port));
                    return;
                }
                case 'EPSV': send(`229 Entering Extended Passive Mode (|||${await listenPassive()}|)`); return;
                case 'PORT': {
                    const to = parsePortArg(arg);
                    // Only ever connect back to the camera itself
                    if (!to || to.host !== peer || to.port < 1024) { send('501 Bad PORT'); return; }
                    dropPassive();
                    active = to;
                    send('200 OK');
                    return;
                }
                case 'STOR': {
                    const name = safeUploadName(arg);
                    if (!name) { send('553 Only JPEG or PNG photos are accepted'); return; }
                    if (busy) { send('425 A transfer is already running'); return; }
                    await store(name);
                    return;
                }
                case 'LIST': case 'NLST': case 'MLSD': {
                    const data = await openData().catch(() => null);
                    if (!data) { send('425 Could not open the data connection'); return; }
                    send('150 Listing');
                    data.end(() => { send('226 Done'); });
                    dropPassive();
                    active = null;
                    return;
                }
                default: send('502 Not supported');
            }
        }

        // One command at a time, in order
        let chain = Promise.resolve();
        ctrl.on('data', (chunk) => {
            buffer += chunk.toString('utf8');
            if (buffer.length > 4096) { ctrl.destroy(); return; }
            let i: number;
            while ((i = buffer.indexOf('\n')) >= 0) {
                const line = buffer.slice(0, i).replace(/\r$/, '');
                buffer = buffer.slice(i + 1);
                if (line) chain = chain.then(() => command(line)).catch(() => send('451 Failed'));
            }
        });
        ctrl.setTimeout(IDLE_MS, () => ctrl.destroy());
        ctrl.on('close', dropPassive);
        send('220 SnapWrap photo receiver');
    }

    const server = net.createServer((ctrl) => {
        sockets.add(ctrl);
        ctrl.on('error', () => { });
        if (clients >= maxConnections) { ctrl.end('421 Too many connections\r\n'); ctrl.on('close', () => sockets.delete(ctrl)); return; }
        clients++;
        ctrl.on('close', () => { clients--; sockets.delete(ctrl); });
        session(ctrl);
    });

    return {
        listen: () => new Promise<number>((resolve, reject) => {
            server.once('error', reject);
            server.listen(opts.port, () => { server.off('error', reject); resolve((server.address() as net.AddressInfo).port); });
        }),
        close: () => new Promise<void>((resolve) => {
            for (const s of sockets) s.destroy();
            sockets.clear();
            if (!server.listening) { resolve(); return; }
            server.close(() => resolve());
        }),
    };
}
