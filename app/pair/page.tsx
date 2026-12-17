'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { CameraOff, Check, Loader2, RefreshCw, Smartphone } from 'lucide-react';
import { activeLens, lensesFor, type Lens, type ZoomRange } from '@/lib/phone-lenses';
import { isPairSecret, joinPairing, type BoothUi, type PairState, type PhoneCmd } from '@/lib/phone-pair';

type Joined = ReturnType<typeof joinPairing>;

const PILL: Record<PairState, string> = {
    idle: '', waiting: 'Waiting for the booth', connecting: 'Connecting', connected: 'Connected', reconnecting: 'Reconnecting', failed: 'Connection failed',
};

export default function PairPhonePage() {
    const videoRef = useRef<HTMLVideoElement>(null);
    const streamRef = useRef<MediaStream | null>(null);
    const handleRef = useRef<Joined | null>(null);
    const facingRef = useRef<'environment' | 'user'>('environment');
    const [secret, setSecret] = useState<string | null | undefined>(undefined);
    const [state, setState] = useState<PairState | 'starting' | 'denied'>('starting');
    const [ui, setUi] = useState<BoothUi | null>(null);
    const [flipping, setFlipping] = useState(false);
    const [upright, setUpright] = useState(true);
    useEffect(() => {
        const f = () => setUpright(window.innerHeight > window.innerWidth);
        f();
        window.addEventListener('resize', f);
        return () => window.removeEventListener('resize', f);
    }, []);

    // The secret is in the URL fragment, which is never sent to any server
    useEffect(() => {
        const h = window.location.hash.replace(/^#/, '');
        setSecret(isPairSecret(h) ? h : null);
    }, []);

    const getCamera = (facing: 'environment' | 'user') =>
        navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });

    const [lenses, setLenses] = useState<Lens[]>([]);
    const [lens, setLens] = useState<string>();
    // Camera names are only readable once the camera is allowed, so this runs after it starts
    const findLenses = useCallback(async () => {
        const track = streamRef.current?.getVideoTracks()[0];
        if (!track || facingRef.current !== 'environment') { setLenses([]); return; }
        const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
        const zoom = (track.getCapabilities?.() as { zoom?: ZoomRange } | undefined)?.zoom;
        const found = lensesFor(devices, zoom);
        setLenses(found);
        setLens(activeLens(found, track.getSettings() as { deviceId?: string; zoom?: number }));
    }, []);

    // The booth asks for the photo itself: the full camera picture, not the lighter live view
    const grabStill = useCallback(() => new Promise<Blob | null>((resolve) => {
        const v = videoRef.current;
        if (!v?.videoWidth) { resolve(null); return; }
        const c = document.createElement('canvas');
        c.width = v.videoWidth;
        c.height = v.videoHeight;
        c.getContext('2d')?.drawImage(v, 0, 0);
        c.toBlob(resolve, 'image/jpeg', 0.9);
    }), []);

    useEffect(() => {
        if (!secret) return;
        let cancelled = false;
        let wake: WakeLockSentinel | null = null;
        (async () => {
            try {
                const stream = await getCamera(facingRef.current);
                if (cancelled) { stream.getTracks().forEach((t) => t.stop()); return; }
                streamRef.current = stream;
                if (videoRef.current) { videoRef.current.srcObject = stream; videoRef.current.play().catch(() => { }); }
                void findLenses();
                handleRef.current = joinPairing(secret, () => streamRef.current!, (s) => !cancelled && setState(s), (u) => !cancelled && setUi(u), grabStill);
                try { wake = await navigator.wakeLock?.request('screen'); } catch { /* not supported */ }
            } catch {
                if (!cancelled) setState('denied');
            }
        })();
        return () => {
            cancelled = true;
            handleRef.current?.close();
            handleRef.current = null;
            streamRef.current?.getTracks().forEach((t) => t.stop());
            streamRef.current = null;
            wake?.release().catch(() => { });
        };
    }, [secret, grabStill, findLenses]);

    /** Swaps the track, so the connection is not renegotiated */
    const show = useCallback(async (stream: MediaStream) => {
        const old = streamRef.current;
        await handleRef.current?.replaceVideoTrack(stream.getVideoTracks()[0]);
        streamRef.current = stream;
        if (videoRef.current) { videoRef.current.srcObject = stream; videoRef.current.play().catch(() => { }); }
        old?.getTracks().forEach((t) => t.stop());
    }, []);

    const flip = useCallback(async () => {
        if (flipping) return;
        setFlipping(true);
        try {
            const next = facingRef.current === 'environment' ? 'user' : 'environment';
            const stream = await getCamera(next);
            facingRef.current = next;
            await show(stream);
            await findLenses();
        } catch { /* keep the current camera */ }
        setFlipping(false);
    }, [flipping, show, findLenses]);

    const pickLens = useCallback(async (l: Lens) => {
        if (flipping) return;
        setFlipping(true);
        try {
            if (l.deviceId) {
                await show(await navigator.mediaDevices.getUserMedia({ video: { deviceId: { exact: l.deviceId }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false }));
            } else {
                await streamRef.current?.getVideoTracks()[0].applyConstraints({ advanced: [{ zoom: l.zoom } as MediaTrackConstraintSet] });
            }
            setLens(l.key);
        } catch { /* keep the current lens */ }
        setFlipping(false);
    }, [flipping, show]);

    const cmd = (c: PhoneCmd) => { navigator.vibrate?.(c === 'shutter' ? 40 : 15); handleRef.current?.sendCmd(c); };

    if (secret === undefined) return <div className="min-h-dvh bg-black" />;
    if (secret === null) {
        return <div className="flex min-h-dvh items-center justify-center bg-black p-6 text-center text-white"><p>This pairing link is not valid. Scan the QR code on the booth again.</p></div>;
    }

    const phase = ui?.phase ?? 'pick-template';
    const aspect = ui?.aspect ?? 3 / 4;
    const front = facingRef.current === 'user';
    const mirrored = ui ? ui.mirrored : front;
    const wideOnUpright = aspect > 1.15 && upright;
    const live = phase === 'live';
    const linked = state === 'connected';
    const warming = linked && ui?.ready === false;

    return (
        <div className="fixed inset-0 flex flex-col bg-black text-white select-none" style={{ touchAction: 'manipulation' }}>
            {/* Top bar */}
            <div className="flex shrink-0 items-center justify-between px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2">
                <span className="flex items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-xs font-medium">
                    <Smartphone className="h-3.5 w-3.5" />
                    {state === 'starting' || state === 'denied' ? 'Phone camera' : PILL[state]}
                    <span className={`h-2 w-2 rounded-full ${state === 'connected' ? 'bg-[#D4FF3A]' : 'bg-white/40'}`} />
                </span>
                {ui && phase !== 'pick-template' && phase !== 'done' && <span className="text-xs text-white/60">Shot {ui.shot} of {ui.total}</span>}
                <button onClick={flip} disabled={flipping} aria-label="Switch camera"
                    className="flex h-11 w-11 items-center justify-center rounded-full bg-white/15 backdrop-blur active:scale-95 disabled:opacity-50"><RefreshCw className={`h-5 w-5 ${flipping ? 'animate-spin' : ''}`} /></button>
            </div>

            {/* Viewfinder: same shape as the template slot, cropped like the saved photo */}
            <div className="relative min-h-0 flex-1 [container-type:size] flex items-center justify-center px-3">
                <div className="relative overflow-hidden rounded-2xl bg-neutral-900"
                    style={{ aspectRatio: aspect, width: `min(100cqw, calc(100cqh * ${aspect}))`, height: 'auto' }}>
                    <video ref={videoRef} playsInline muted autoPlay className="absolute inset-0 h-full w-full object-cover"
                        style={{ transform: `${mirrored ? 'scaleX(-1) ' : ''}scale(${ui?.zoom ?? 1})` }} />
                    {phase === 'countdown' && ui?.count != null && (
                        <div className="absolute inset-0 flex items-center justify-center bg-black/30"><span className="text-8xl font-black tabular-nums drop-shadow-lg">{ui.count}</span></div>
                    )}
                    {(phase === 'pick-template' || phase === 'done' || state === 'denied' || (!linked && ui !== null && state !== 'starting')) && (
                        <div className="absolute inset-0 flex items-center justify-center bg-black/60 p-6 text-center text-sm">
                            {state === 'denied'
                                ? <span className="flex items-center gap-2"><CameraOff className="h-4 w-4" /> Allow camera access in your browser settings, then reload.</span>
                                : phase === 'done' ? <span className="flex items-center gap-2"><Check className="h-4 w-4 text-[#D4FF3A]" /> Done. See your photos on the booth.</span>
                                : !linked && ui !== null ? <span className="flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" /> {PILL[state as PairState]}… hold on</span>
                                : state === 'connected' ? 'Pick a template on the booth screen.' : <span className="flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" /> {state === 'starting' ? 'Starting camera…' : PILL[state as PairState]}…</span>}
                        </div>
                    )}
                </div>
                {wideOnUpright && live && <p className="absolute bottom-1 left-0 right-0 text-center text-xs text-white/60">Turn your phone sideways for a wide shot</p>}
            </div>

            {/* Controls, in the thumb zone */}
            <div className="shrink-0 px-6 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
                {lenses.length > 0 && phase !== 'preview' && phase !== 'done' && (
                    <div className="mb-3 flex justify-center gap-2" role="group" aria-label="Camera lens">
                        {lenses.map((l) => (
                            <button key={l.key} onClick={() => pickLens(l)} disabled={flipping || phase === 'countdown'} aria-pressed={lens === l.key}
                                className={`h-11 min-w-11 rounded-full px-3 text-sm font-semibold tabular-nums active:scale-95 disabled:opacity-50 ${lens === l.key ? 'bg-[#D4FF3A] text-black' : 'bg-white/10 text-white'}`}>
                                {l.label}
                            </button>
                        ))}
                    </div>
                )}
                <div className="flex min-h-[88px] items-center justify-center">
                    {phase === 'ready' && (
                        <button onClick={() => cmd('start')} className="h-14 min-w-48 rounded-full bg-white px-8 text-base font-semibold text-black active:scale-95">Start</button>
                    )}
                    {(phase === 'live' || phase === 'countdown') && (
                        <button onClick={() => cmd('shutter')} disabled={phase !== 'live' || !linked || warming} aria-label="Take photo"
                            className="flex h-[78px] w-[78px] items-center justify-center rounded-full border-4 border-white p-1 transition-transform active:scale-90 disabled:opacity-40">
                            <span className="h-full w-full rounded-full bg-white" />
                        </button>
                    )}
                    {phase === 'preview' && (
                        <div className="flex w-full max-w-sm gap-3">
                            <button onClick={() => cmd('retake')} className="h-14 flex-1 rounded-full border border-white/30 text-base font-semibold active:scale-95">Retake</button>
                            <button onClick={() => cmd('keep')} className="h-14 flex-1 rounded-full bg-white text-base font-semibold text-black active:scale-95">Use photo</button>
                        </div>
                    )}
                    {warming && live && <p className="absolute -mt-24 text-xs text-white/60">Starting the picture…</p>}
                    {phase === 'pick-template' && <p className="text-sm text-white/50">Waiting for the booth…</p>}
                </div>
                {phase === 'preview' && <p className="mt-1 text-center text-xs text-white/50">Check the photo on the booth screen.</p>}
            </div>
        </div>
    );
}
