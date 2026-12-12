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
type Msg = { from: string; to?: string; data?: any };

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
export function hostPairing(secret: string, onStream: (s: MediaStream | null) => void, onState: (s: PairState) => void): Handle {
    const me = peerId();
    let pc: RTCPeerConnection | null = null;
    let phone: string | null = null; // the one phone we talk to
    let closed = false;
    let graceTimer: ReturnType<typeof setTimeout> | null = null;
    const pending: RTCIceCandidateInit[] = [];
    const clearGrace = () => { if (graceTimer) { clearTimeout(graceTimer); graceTimer = null; } };

    const { ch, send } = open(secret, me, async (ev, m) => {
        if (closed) return;
        if (ev === 'hello') {
            // Already live with another phone: ignore. If that one is gone (camera switch, reload) let the new one in.
            if (phone && phone !== m.from && pc?.connectionState === 'connected') return;
            phone = m.from;
            onState('connecting');
            send('ready', phone);
            return;
        }
        if (m.from !== phone || (m.to && m.to !== me)) return;
        if (ev === 'offer') {
            pc?.close();
            const conn = (pc = new RTCPeerConnection(ICE));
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
export function joinPairing(secret: string, getStream: () => MediaStream, onState: (s: PairState) => void): Handle {
    const me = peerId();
    let pc: RTCPeerConnection | null = null;
    let booth: string | null = null; // first booth that answers
    let closed = false;
    let retry: ReturnType<typeof setTimeout> | null = null;
    const pending: RTCIceCandidateInit[] = [];
    const clearRetry = () => { if (retry) { clearTimeout(retry); retry = null; } };

    let sendFn: ReturnType<typeof open>['send'];
    const hello = () => { sendFn('hello'); };

    const start = async () => {
        pc?.close();
        const stream = getStream();
        const conn = (pc = new RTCPeerConnection(ICE));
        stream.getTracks().forEach((t) => conn.addTrack(t, stream));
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
    const onVisible = () => { if (document.visibilityState === 'visible' && !closed && pc?.connectionState !== 'connected') hello(); };
    document.addEventListener('visibilitychange', onVisible);
    return {
        close: () => {
            closed = true; clearRetry();
            document.removeEventListener('visibilitychange', onVisible);
            send('bye', booth ?? undefined);
            pc?.close();
            supabase.removeChannel(ch);
        },
    };
}

/** Booth page hook: the connection lives with the page, so it survives the dialog closing and step changes. */
export function usePhonePairing(onStream: (s: MediaStream | null) => void) {
    const [secret, setSecret] = useState<string | null>(null);
    const [state, setState] = useState<PairState>('idle');
    const handle = useRef<Handle | null>(null);
    const cb = useRef(onStream);
    cb.current = onStream;

    const stop = useCallback(() => { handle.current?.close(); handle.current = null; setSecret(null); setState('idle'); }, []);
    const start = useCallback(() => {
        if (handle.current) return;
        const s = newPairSecret();
        setSecret(s);
        handle.current = hostPairing(s, (st) => cb.current(st), setState);
    }, []);
    useEffect(() => () => { handle.current?.close(); handle.current = null; }, []);

    const url = secret && typeof window !== 'undefined' ? `${window.location.origin}/pair#${secret}` : '';
    return { state, url, start, stop, active: !!secret };
}
