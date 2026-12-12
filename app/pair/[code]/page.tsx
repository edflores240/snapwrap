'use client';

import { use, useEffect, useRef, useState } from 'react';
import { Camera, CameraOff, Loader2, RefreshCw, Smartphone } from 'lucide-react';
import { isPairCode, joinPairing, type PairState } from '@/lib/phone-pair';

const LABEL: Record<PairState, string> = {
    waiting: 'Waiting for the booth…',
    connecting: 'Connecting…',
    connected: 'Live on the booth screen',
    disconnected: 'Disconnected',
    failed: 'Connection failed. Check that both devices are online.',
};

export default function PairPhonePage({ params }: { params: Promise<{ code: string }> }) {
    const { code: raw } = use(params);
    const code = raw.toUpperCase();
    const valid = isPairCode(code);
    const videoRef = useRef<HTMLVideoElement>(null);
    const streamRef = useRef<MediaStream | null>(null);
    const handleRef = useRef<{ close: () => void } | null>(null);
    const [facing, setFacing] = useState<'environment' | 'user'>('environment');
    const [state, setState] = useState<PairState | 'starting' | 'denied'>('starting');

    useEffect(() => {
        if (!valid) return;
        let cancelled = false;
        let wake: WakeLockSentinel | null = null;
        (async () => {
            try {
                const stream = await navigator.mediaDevices.getUserMedia({
                    video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false,
                });
                if (cancelled) { stream.getTracks().forEach((t) => t.stop()); return; }
                streamRef.current = stream;
                if (videoRef.current) { videoRef.current.srcObject = stream; videoRef.current.play().catch(() => { }); }
                handleRef.current = joinPairing(code, stream, (s) => !cancelled && setState(s));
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
    }, [code, valid, facing]);

    if (!valid) {
        return <div className="flex min-h-dvh items-center justify-center bg-black p-6 text-center text-white"><p>This pairing link is not valid. Scan the QR code on the booth again.</p></div>;
    }

    return (
        <div className="relative flex min-h-dvh flex-col bg-black text-white">
            <video ref={videoRef} playsInline muted className="absolute inset-0 h-full w-full object-cover" />
            <div className="relative z-10 flex items-center justify-between bg-gradient-to-b from-black/70 to-transparent p-4">
                <span className="flex items-center gap-2 text-sm font-medium"><Smartphone className="h-4 w-4" /> Phone camera · {code}</span>
                <button onClick={() => setFacing((f) => (f === 'environment' ? 'user' : 'environment'))} aria-label="Switch camera"
                    className="flex h-11 w-11 items-center justify-center rounded-full bg-white/15 backdrop-blur active:scale-95"><RefreshCw className="h-5 w-5" /></button>
            </div>
            <div className="relative z-10 mt-auto bg-gradient-to-t from-black/80 to-transparent p-6 text-center">
                {state === 'denied' ? (
                    <p className="flex items-center justify-center gap-2 text-sm"><CameraOff className="h-4 w-4" /> Camera permission is needed. Allow it in your browser settings and reload.</p>
                ) : state === 'starting' ? (
                    <p className="flex items-center justify-center gap-2 text-sm"><Loader2 className="h-4 w-4 animate-spin" /> Starting camera…</p>
                ) : (
                    <p className="flex items-center justify-center gap-2 text-sm">
                        {state === 'connected' ? <Camera className="h-4 w-4 text-[#D4FF3A]" /> : <Loader2 className="h-4 w-4 animate-spin" />} {LABEL[state]}
                    </p>
                )}
                <p className="mt-1 text-xs text-white/50">Keep this page open. The screen stays awake while connected.</p>
            </div>
        </div>
    );
}
