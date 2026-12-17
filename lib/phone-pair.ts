// Phone-as-camera pairing. The booth shows a QR code; the phone opens it and sends its camera over
// WebRTC. Signalling uses Supabase Realtime broadcast (no table, no server code).
//
// Security: the channel name is a 128-bit random secret that only travels inside the QR code's URL
// fragment (never sent to a server, never shown as text). The booth binds to the first phone that says
// hello and ignores every other peer id; the phone binds to the first booth that answers.
import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import type { RealtimeChannel } from '@supabase/supabase-js';

const ICE: RTCConfiguration = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }] };

const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const newPairSecret = () => b64url(crypto.getRandomValues(new Uint8Array(16)));
export const isPairSecret = (s: string) => /^[A-Za-z0-9_-]{22}$/.test(s);
const peerId = () => b64url(crypto.getRandomValues(new Uint8Array(8)));

export type PairState = 'idle' | 'waiting' | 'connecting' | 'connected' | 'reconnecting' | 'failed';

interface Handle { close: () => void }

/** What the booth tells the phone, on every change */
export type BoothPhase = 'pick-template' | 'ready' | 'live' | 'countdown' | 'preview' | 'done';
export interface BoothUi { type: 'ui'; phase: BoothPhase; count: number | null; shot: number; total: number; aspect: number; zoom: number; mirrored: boolean; ready: boolean }
/** What the phone asks the booth to do. The booth stays in charge and ignores commands that do not fit its phase. */
export type PhoneCmd = 'shutter' | 'start' | 'retake' | 'keep';
const PHASES: BoothPhase[] = ['pick-template', 'ready', 'live', 'countdown', 'preview', 'done'];
const CMDS: PhoneCmd[] = ['shutter', 'start', 'retake', 'keep'];
const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);

function parseUi(raw: unknown): BoothUi | null {
    try {
        const m = typeof raw === 'string' ? JSON.parse(raw) : null;
        if (!m || m.type !== 'ui' || !PHASES.includes(m.phase)) return null;
        return { type: 'ui', phase: m.phase, count: m.count == null ? null : num(m.count, 0, 99, 0), shot: num(m.shot, 0, 99, 1), total: num(m.total, 0, 99, 1), aspect: num(m.aspect, 0.2, 5, 1.5), zoom: num(m.zoom, 1, 5, 1), mirrored: m.mirrored === true, ready: m.ready !== false };
    } catch { return null; }
}
function parseCmd(raw: unknown): PhoneCmd | null {
    try {
        const m = typeof raw === 'string' ? JSON.parse(raw) : null;
        return m && CMDS.includes(m.cmd) ? m.cmd : null;
    } catch { return null; }
}
type Msg = { from: string; to?: string; data?: any };

// The video is only the live view, so it is kept light. The photo itself is grabbed on the phone at full
// size and sent over the data channel when the booth asks for it.
const PREVIEW_SIDE = 960;
const PREVIEW_BITRATE = 1_500_000;
const CHUNK = 16 * 1024;
const MAX_STILL = 8 * 1024 * 1024;

/** A JSON data channel message of the given type, or null */
function parseMsg(raw: unknown, type: string): { id: number; size: number } | null {
    try {
        const m = typeof raw === 'string' ? JSON.parse(raw) : null;
        return m && m.type === type ? { id: num(m.id, 0, 1e9, 0), size: num(m.size, 0, MAX_STILL, 0) } : null;
    } catch { return null; }
}

/** Phone → booth: a header, then the JPEG in pieces, waiting whenever the channel is full */
async function sendStill(chan: RTCDataChannel, id: number, blob: Blob | null) {
    const bytes = blob && blob.size <= MAX_STILL ? await blob.arrayBuffer() : new ArrayBuffer(0);
    chan.send(JSON.stringify({ type: 'still-data', id, size: bytes.byteLength }));
    for (let at = 0; at < bytes.byteLength && chan.readyState === 'open'; at += CHUNK) {
        while (chan.bufferedAmount > 1024 * 1024 && chan.readyState === 'open') await new Promise((r) => setTimeout(r, 20));
        chan.send(bytes.slice(at, at + CHUNK));
    }
}

function open(secret: string, me: string, onSignal: (ev: string, m: Msg) => void, onSubscribed: () => void) {
    const ch: RealtimeChannel = supabase.channel(`pair-${secret}`, { config: { broadcast: { self: false } } });
    for (const ev of ['hello', 'ready', 'offer', 'answer', 'ice', 'bye']) {
        ch.on('broadcast', { event: ev }, ({ payload }) => { if (payload && typeof payload.from === 'string' && payload.from !== me) onSignal(ev, payload as Msg); });
    }
    ch.subscribe((status) => { if (status === 'SUBSCRIBED') onSubscribed(); });
    const send = (event: string, to?: string, data?: unknown) => ch.send({ type: 'broadcast', event, payload: { from: me, to, data } });
    return { ch, send };
}

/** Booth side: receives the phone's video. */
export function hostPairing(secret: string, onStream: (s: MediaStream | null) => void, onState: (s: PairState) => void, onCommand?: (c: PhoneCmd) => void): Handle & { sendUi: (u: BoothUi) => void; requestStill: (ms?: number) => Promise<Blob | null> } {
    const me = peerId();
    let pc: RTCPeerConnection | null = null;
    let phone: string | null = null; // the one phone we talk to
    let closed = false;
    let graceTimer: ReturnType<typeof setTimeout> | null = null;
    let dc: RTCDataChannel | null = null;
    let lastUi: string | null = null;
    // The photo being received, if the booth is waiting for one
    let still: { id: number; size: number; got: number; parts: ArrayBuffer[]; done: (b: Blob | null) => void } | null = null;
    let stillId = 0;
    const onStillData = (data: unknown) => {
        if (!still) return;
        if (typeof data === 'string') {
            const head = parseMsg(data, 'still-data');
            if (head?.id !== still.id) return;
            if (!head.size) still.done(null);
            else still.size = head.size;
        } else if (data instanceof ArrayBuffer && still.size) {
            still.parts.push(data);
            still.got += data.byteLength;
            if (still.got >= still.size) still.done(new Blob(still.parts, { type: 'image/jpeg' }));
        }
    };
    const pending: RTCIceCandidateInit[] = [];
    const clearGrace = () => { if (graceTimer) { clearTimeout(graceTimer); graceTimer = null; } };

    const { ch, send } = open(secret, me, async (ev, m) => {
        if (closed) return;
        if (ev === 'hello') {
            // Already live with another phone: ignore. If that one is gone (camera switch, reload) let the new one in.
            if (phone && phone !== m.from && pc?.connectionState === 'connected') return;
            if (phone === m.from) { clearGrace(); }
            phone = m.from;
            onState('connecting');
            send('ready', phone);
            return;
        }
        if (m.from !== phone || (m.to && m.to !== me)) return;
        if (ev === 'offer') {
            pc?.close();
            const conn = (pc = new RTCPeerConnection(ICE));
            conn.ondatachannel = (e) => {
                dc = e.channel;
                dc.binaryType = 'arraybuffer';
                dc.onopen = () => { if (lastUi) dc?.send(lastUi); };
                dc.onmessage = (ev) => { const c = parseCmd(ev.data); if (c) onCommand?.(c); else onStillData(ev.data); };
            };
            conn.ontrack = (e) => { clearGrace(); onStream(e.streams[0] ?? new MediaStream([e.track])); onState('connected'); };
            conn.onicecandidate = (e) => { if (e.candidate) send('ice', phone!, e.candidate.toJSON()); };
            conn.onconnectionstatechange = () => {
                if (pc !== conn) return;
                const st = conn.connectionState;
                if (st === 'connected') { clearGrace(); onState('connected'); }
                else if (st === 'disconnected') {
                    // Often transient (Wi-Fi blip). Give it a few seconds before falling back to the webcam.
                    onState('reconnecting');
                    clearGrace();
                    graceTimer = setTimeout(() => { if (!closed && pc === conn && conn.connectionState !== 'connected') { onStream(null); onState('failed'); } }, 6000);
                } else if (st === 'failed' || st === 'closed') { clearGrace(); onStream(null); onState('failed'); }
            };
            await conn.setRemoteDescription(m.data);
            for (const c of pending.splice(0)) await conn.addIceCandidate(c).catch(() => { });
            const answer = await conn.createAnswer();
            await conn.setLocalDescription(answer);
            send('answer', phone, { type: answer.type, sdp: answer.sdp });
        } else if (ev === 'ice') {
            if (pc?.remoteDescription) await pc.addIceCandidate(m.data).catch(() => { });
            else pending.push(m.data);
        } else if (ev === 'bye') {
            clearGrace(); pc?.close(); pc = null; phone = null; onStream(null); onState('waiting');
        }
    }, () => { onState('waiting'); });

    onState('waiting');
    return {
        /** A full-size photo from the phone, or null if it does not arrive in time */
        requestStill: (ms = 10000) => new Promise<Blob | null>((resolve) => {
            if (dc?.readyState !== 'open') { resolve(null); return; }
            still?.done(null);
            const id = ++stillId;
            const timer = setTimeout(() => still?.id === id && still.done(null), ms);
            still = { id, size: 0, got: 0, parts: [], done: (b) => { clearTimeout(timer); still = null; resolve(b); } };
            dc.send(JSON.stringify({ type: 'still', id }));
        }),
        sendUi: (u: BoothUi) => {
            lastUi = JSON.stringify(u);
            if (dc?.readyState === 'open') dc.send(lastUi);
        },
        close: () => {
            closed = true; clearGrace();
            send('bye', phone ?? undefined);
            pc?.close();
            onStream(null); // always release the booth from the dead stream
            onState('idle');
            supabase.removeChannel(ch);
        },
    };
}

/** Phone side: sends its camera to the booth. */
export function joinPairing(secret: string, getStream: () => MediaStream, onState: (s: PairState) => void, onUi?: (u: BoothUi) => void, getStill?: () => Promise<Blob | null>): Handle & { sendCmd: (c: PhoneCmd) => void; replaceVideoTrack: (t: MediaStreamTrack) => Promise<void> } {
    // Same id after a reload, so the booth recognises this phone instead of treating it as a second one
    let me: string;
    try { const k = `sw-pair-peer-${secret}`; me = sessionStorage.getItem(k) || peerId(); sessionStorage.setItem(k, me); } catch { me = peerId(); }
    let pc: RTCPeerConnection | null = null;
    let booth: string | null = null; // first booth that answers
    let closed = false;
    let dc: RTCDataChannel | null = null;
    let retry: ReturnType<typeof setTimeout> | null = null;
    const pending: RTCIceCandidateInit[] = [];
    const clearRetry = () => { if (retry) { clearTimeout(retry); retry = null; } };

    let sendFn: ReturnType<typeof open>['send'];
    const hello = () => { sendFn('hello'); };

    const start = async () => {
        pc?.close();
        const stream = getStream();
        const conn = (pc = new RTCPeerConnection(ICE));
        stream.getTracks().forEach((t) => {
            const sender = conn.addTrack(t, stream);
            if (t.kind === 'video') {
                // Live view only: smooth matters more than sharp, and a weak network must not stall it
                const { width = 0, height = 0 } = t.getSettings();
                const p = sender.getParameters();
                p.encodings = p.encodings?.length ? p.encodings : [{}];
                p.encodings[0].maxBitrate = PREVIEW_BITRATE;
                p.encodings[0].scaleResolutionDownBy = Math.max(1, Math.max(width, height) / PREVIEW_SIDE);
                (p as any).degradationPreference = 'maintain-framerate';
                sender.setParameters(p).catch(() => { });
            }
        });
        // Control channel: created before the offer so the booth receives it with the connection
        const chan = (dc = conn.createDataChannel('ctl'));
        chan.onmessage = (ev) => {
            const want = parseMsg(ev.data, 'still');
            if (want) {
                void (getStill?.() ?? Promise.resolve(null)).catch(() => null).then((b) => sendStill(chan, want.id, b)).catch(() => { });
                return;
            }
            const u = parseUi(ev.data);
            if (u) onUi?.(u);
        };
        conn.onicecandidate = (e) => { if (e.candidate) sendFn('ice', booth!, e.candidate.toJSON()); };
        conn.onconnectionstatechange = () => {
            if (pc !== conn || closed) return;
            const st = conn.connectionState;
            if (st === 'connected') { clearRetry(); onState('connected'); }
            else if (st === 'disconnected' || st === 'failed') {
                onState('reconnecting');
                clearRetry();
                // Ask the booth to renegotiate (new offer) if it does not recover by itself
                retry = setTimeout(() => { if (!closed && conn.connectionState !== 'connected') hello(); }, st === 'failed' ? 500 : 3000);
            }
        };
        const offer = await conn.createOffer();
        await conn.setLocalDescription(offer);
        sendFn('offer', booth!, { type: offer.type, sdp: offer.sdp });
        onState('connecting');
    };

    const { ch, send } = open(secret, me, async (ev, m) => {
        if (closed) return;
        if (ev === 'ready') {
            if (booth && booth !== m.from) return;
            if (m.to && m.to !== me) return;
            booth = m.from;
            await start();
        } else if (m.from === booth) {
            if (ev === 'answer') {
                await pc?.setRemoteDescription(m.data);
                for (const c of pending.splice(0)) await pc?.addIceCandidate(c).catch(() => { });
            } else if (ev === 'ice') {
                if (pc?.remoteDescription) await pc.addIceCandidate(m.data).catch(() => { });
                else pending.push(m.data);
            } else if (ev === 'bye') { onState('waiting'); }
        }
    }, () => { hello(); });
    sendFn = send;

    onState('waiting');
    // Phones background tabs and lock screens: when we come back, say hello again
    // A reload or a lost message must not leave the phone stuck: keep saying hello until the booth answers
    const helloTimer = setInterval(() => { if (!closed && pc?.connectionState !== 'connected' && pc?.connectionState !== 'connecting') hello(); }, 2500);
    const onHide = () => { send('bye', booth ?? undefined); };
    window.addEventListener('pagehide', onHide);
    const onVisible = () => { if (document.visibilityState === 'visible' && !closed && pc?.connectionState !== 'connected') hello(); };
    document.addEventListener('visibilitychange', onVisible);
    return {
        sendCmd: (c: PhoneCmd) => { if (dc?.readyState === 'open') dc.send(JSON.stringify({ cmd: c })); },
        // Switch camera without renegotiating
        replaceVideoTrack: async (t: MediaStreamTrack) => {
            const sender = pc?.getSenders().find((x) => x.track?.kind === 'video');
            await sender?.replaceTrack(t);
        },
        close: () => {
            closed = true; clearRetry();
            document.removeEventListener('visibilitychange', onVisible);
            window.removeEventListener('pagehide', onHide);
            clearInterval(helloTimer);
            send('bye', booth ?? undefined);
            pc?.close();
            supabase.removeChannel(ch);
        },
    };
}

/** Booth page hook: the connection lives with the page, so it survives the dialog closing and step changes. */
export function usePhonePairing(onStream: (s: MediaStream | null) => void, onCommand?: (c: PhoneCmd) => void) {
    const [secret, setSecret] = useState<string | null>(null);
    const [state, setState] = useState<PairState>('idle');
    const handle = useRef<ReturnType<typeof hostPairing> | null>(null);
    const cb = useRef(onStream);
    cb.current = onStream;
    const cmd = useRef(onCommand);
    cmd.current = onCommand;
    const lastUi = useRef<BoothUi | null>(null);

    const stop = useCallback(() => { handle.current?.close(); handle.current = null; setSecret(null); setState('idle'); }, []);
    const start = useCallback(() => {
        if (handle.current) return;
        const s = newPairSecret();
        setSecret(s);
        handle.current = hostPairing(s, (st) => cb.current(st), setState, (c) => cmd.current?.(c));
        if (lastUi.current) handle.current.sendUi(lastUi.current);
    }, []);
    useEffect(() => () => { handle.current?.close(); handle.current = null; }, []);

    const url = secret && typeof window !== 'undefined' ? `${window.location.origin}/pair#${secret}` : '';
    const sendUi = useCallback((u: BoothUi) => { lastUi.current = u; handle.current?.sendUi(u); }, []);
    const requestStill = useCallback(() => handle.current?.requestStill() ?? Promise.resolve(null), []);
    return { state, url, start, stop, sendUi, requestStill, active: !!secret };
}
