'use client';

import { useState } from 'react';
import QRCode from 'react-qr-code';
import { Smartphone, X } from 'lucide-react';
import type { PairState } from '@/lib/phone-pair';

const TEXT: Record<PairState, string> = {
    idle: '',
    waiting: 'Waiting for your phone…',
    connecting: 'Connecting…',
    connected: 'Phone connected. The booth uses your phone camera.',
    reconnecting: 'Connection dropped. Reconnecting…',
    failed: 'Lost the phone. Using the booth camera. Scan again to reconnect.',
};

interface Props { pairing: { state: PairState; url: string; active: boolean; start: () => void; stop: () => void } }

/** Button + dialog. The connection itself lives in the booth page (usePhonePairing), so closing the dialog keeps the phone paired. */
export default function PhoneCameraPanel({ pairing }: Props) {
    const [open, setOpen] = useState(false);
    const show = () => { pairing.start(); setOpen(true); };
    const connected = pairing.state === 'connected';

    return (
        <>
            <button onClick={show} title="Use phone as camera" aria-label="Use phone as camera"
                className={`backdrop-blur-md border rounded-full p-3 text-white transition-all flex items-center justify-center ${connected ? 'bg-[#D4FF3A]/30 border-[#D4FF3A]' : 'bg-black/50 border-white/20 hover:bg-black/70'}`}>
                <Smartphone size={18} />
            </button>
            {open && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={() => setOpen(false)}>
                    <div role="dialog" aria-label="Pair phone camera" className="w-full max-w-sm rounded-3xl bg-neutral-900 p-6 text-center text-white" onClick={(e) => e.stopPropagation()}>
                        <div className="mb-4 flex items-center justify-between">
                            <h2 className="text-lg font-semibold">Use your phone as the camera</h2>
                            <button onClick={() => setOpen(false)} aria-label="Close" className="rounded-lg p-1.5 hover:bg-white/10"><X size={18} /></button>
                        </div>
                        {pairing.url && !connected && <div data-pair-url={pairing.url} className="mx-auto inline-block rounded-2xl bg-white p-4"><QRCode value={pairing.url} size={200} /></div>}
                        {!connected && <p className="mt-4 text-sm text-white/70">Scan with your phone camera and allow camera access. Keep the booth page open.</p>}
                        <p role="status" className={`mt-3 text-sm ${connected ? 'text-[#D4FF3A]' : pairing.state === 'failed' ? 'text-red-400' : 'text-white/60'}`}>{TEXT[pairing.state]}</p>
                        <div className="mt-5 flex gap-2">
                            <button onClick={() => setOpen(false)} className="flex-1 rounded-xl bg-white/10 py-2.5 text-sm font-medium hover:bg-white/15">{connected ? 'Done' : 'Close'}</button>
                            <button onClick={() => { pairing.stop(); setOpen(false); }} className="flex-1 rounded-xl border border-white/20 py-2.5 text-sm font-medium hover:bg-white/10">Disconnect</button>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
}
