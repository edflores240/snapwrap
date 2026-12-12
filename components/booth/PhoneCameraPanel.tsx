'use client';

import { useEffect, useState } from 'react';
import QRCode from 'react-qr-code';
import { Smartphone, X } from 'lucide-react';
import { hostPairing, newPairCode, type PairState } from '@/lib/phone-pair';

const TEXT: Record<PairState, string> = {
    waiting: 'Waiting for your phone…',
    connecting: 'Connecting…',
    connected: 'Phone connected. The booth now uses your phone camera.',
    disconnected: 'Phone disconnected. Using the booth camera.',
    failed: 'Could not connect. Make sure both devices are online, then try again.',
};

/** Pair a phone and use its camera (with live viewfinder) in place of the booth camera. */
export default function PhoneCameraPanel({ onStream }: { onStream: (s: MediaStream | null) => void }) {
    const [open, setOpen] = useState(false);
    const [code, setCode] = useState('');
    const [state, setState] = useState<PairState>('waiting');

    useEffect(() => {
        if (!open) return;
        const c = newPairCode();
        setCode(c);
        const h = hostPairing(c, onStream, setState);
        return () => { h.close(); };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]);

    const url = typeof window !== 'undefined' && code ? `${window.location.origin}/pair/${code}` : '';

    return (
        <>
            <button onClick={() => setOpen(true)} title="Use phone as camera" aria-label="Use phone as camera"
                className="bg-black/50 backdrop-blur-md border border-white/20 rounded-full p-3 text-white hover:bg-black/70 transition-all flex items-center justify-center">
                <Smartphone size={18} />
            </button>
            {open && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={() => setOpen(false)}>
                    <div role="dialog" aria-label="Pair phone camera" className="w-full max-w-sm rounded-3xl bg-neutral-900 p-6 text-center text-white" onClick={(e) => e.stopPropagation()}>
                        <div className="mb-4 flex items-center justify-between">
                            <h2 className="text-lg font-semibold">Use your phone as the camera</h2>
                            <button onClick={() => setOpen(false)} aria-label="Close" className="rounded-lg p-1.5 hover:bg-white/10"><X size={18} /></button>
                        </div>
                        {url && <div className="mx-auto inline-block rounded-2xl bg-white p-4"><QRCode value={url} size={200} /></div>}
                        <p className="mt-4 text-sm text-white/70">Scan with your phone camera, allow camera access, then walk around while the booth shows what you see.</p>
                        <p className="mt-2 font-mono text-xl tracking-[0.3em]">{code}</p>
                        <p role="status" className={`mt-3 text-sm ${state === 'connected' ? 'text-[#D4FF3A]' : state === 'failed' ? 'text-red-400' : 'text-white/60'}`}>{TEXT[state]}</p>
                    </div>
                </div>
            )}
        </>
    );
}
