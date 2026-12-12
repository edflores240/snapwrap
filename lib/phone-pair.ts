// Phone-as-camera pairing. The booth shows a code; the phone opens /pair/<code> and sends its camera
// over WebRTC. Signalling uses Supabase Realtime broadcast (no table, no server code).
// Flow: both sides join channel "pair-<code>". The phone announces itself ("hello"); the booth answers
// "ready"; the phone then creates the offer, the booth answers, and ICE candidates are exchanged.
import { supabase } from '@/lib/supabase';
import type { RealtimeChannel } from '@supabase/supabase-js';

const ICE: RTCConfiguration = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }] };

// No look-alike characters (0/O, 1/I)
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function newPairCode(): string {
    const bytes = crypto.getRandomValues(new Uint8Array(6));
    return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join('');
}
export const isPairCode = (s: string) => /^[A-HJ-NP-Z2-9]{6}$/.test(s);

export type PairState = 'waiting' | 'connecting' | 'connected' | 'disconnected' | 'failed';

interface Handle { close: () => void }

function open(code: string, onSignal: (ev: string, payload: any) => void, onSubscribed: () => void) {
    const ch: RealtimeChannel = supabase.channel(`pair-${code}`, { config: { broadcast: { self: false } } });
    for (const ev of ['hello', 'ready', 'offer', 'answer', 'ice', 'bye']) {
        ch.on('broadcast', { event: ev }, ({ payload }) => onSignal(ev, payload));
    }
    ch.subscribe((status) => { if (status === 'SUBSCRIBED') onSubscribed(); });
    const send = (event: string, payload: unknown = {}) => ch.send({ type: 'broadcast', event, payload });
    return { ch, send };
}

/** Booth side: receives the phone's video. */
export function hostPairing(code: string, onStream: (s: MediaStream | null) => void, onState: (s: PairState) => void): Handle {
    let pc: RTCPeerConnection | null = null;
    let closed = false;
    const pending: RTCIceCandidateInit[] = [];

    const { ch, send } = open(code, async (ev, payload) => {
        if (closed) return;
        if (ev === 'hello') { send('ready'); onState('connecting'); }
        else if (ev === 'offer') {
            pc?.close();
            pc = new RTCPeerConnection(ICE);
            pc.ontrack = (e) => { onStream(e.streams[0] ?? new MediaStream([e.track])); onState('connected'); };
            pc.onicecandidate = (e) => { if (e.candidate) send('ice', e.candidate.toJSON()); };
            pc.onconnectionstatechange = () => {
                const s = pc?.connectionState;
                if (s === 'failed') onState('failed');
                else if (s === 'disconnected' || s === 'closed') { onState('disconnected'); onStream(null); }
            };
            await pc.setRemoteDescription(payload);
            for (const c of pending.splice(0)) await pc.addIceCandidate(c).catch(() => { });
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            send('answer', { type: answer.type, sdp: answer.sdp });
        } else if (ev === 'ice') {
            if (pc?.remoteDescription) await pc.addIceCandidate(payload).catch(() => { });
            else pending.push(payload);
        } else if (ev === 'bye') { onState('disconnected'); onStream(null); pc?.close(); pc = null; onState('waiting'); }
    }, () => { send('ready'); });

    onState('waiting');
    return { close: () => { closed = true; send('bye'); pc?.close(); supabase.removeChannel(ch); } };
}

/** Phone side: sends its camera to the booth. */
export function joinPairing(code: string, stream: MediaStream, onState: (s: PairState) => void): Handle {
    let pc: RTCPeerConnection | null = null;
    let closed = false;
    const pending: RTCIceCandidateInit[] = [];

    const start = async (send: (e: string, p?: unknown) => unknown) => {
        pc?.close();
        pc = new RTCPeerConnection(ICE);
        stream.getTracks().forEach((t) => pc!.addTrack(t, stream));
        pc.onicecandidate = (e) => { if (e.candidate) send('ice', e.candidate.toJSON()); };
        pc.onconnectionstatechange = () => {
            const s = pc?.connectionState;
            if (s === 'connected') onState('connected');
            else if (s === 'failed') onState('failed');
            else if (s === 'disconnected' || s === 'closed') onState('disconnected');
        };
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        send('offer', { type: offer.type, sdp: offer.sdp });
        onState('connecting');
    };

    const { ch, send } = open(code, async (ev, payload) => {
        if (closed) return;
        if (ev === 'ready') await start(send);
        else if (ev === 'answer') {
            await pc?.setRemoteDescription(payload);
            for (const c of pending.splice(0)) await pc?.addIceCandidate(c).catch(() => { });
        } else if (ev === 'ice') {
            if (pc?.remoteDescription) await pc.addIceCandidate(payload).catch(() => { });
            else pending.push(payload);
        } else if (ev === 'bye') onState('disconnected');
    }, () => { send('hello'); });

    onState('waiting');
    return { close: () => { closed = true; send('bye'); pc?.close(); supabase.removeChannel(ch); } };
}
