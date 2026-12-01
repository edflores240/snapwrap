'use client';

import React, { useEffect, useState } from 'react';
import { Camera, CloudUpload, Printer, RefreshCw, RotateCcw, Wifi, WifiOff, X } from 'lucide-react';
import { lastUploadError, retryUploadsNow, type QueueStatus } from '@/lib/upload-queue';
import { PAPER_LABELS, type PrintSetup } from '@/lib/print-sheet';

interface OperatorPanelProps {
    queue: { pending: number; status: QueueStatus };
    /** The camera stream the booth is using right now, if any */
    stream: MediaStream | null;
    cameraLabel: string | null;
    printSetup: PrintSetup | null;
    printMode: 'preview' | 'instant';
    printsUsed: number;
    printLimit: number;
    onResetBooth: () => void;
    onClose: () => void;
}

/**
 * Hidden status screen for whoever runs the booth: are photos uploading, is the camera live, what will
 * print. Opened by pressing and holding the booth's footer.
 */
export default function OperatorPanel({ queue, stream, cameraLabel, printSetup, printMode, printsUsed, printLimit, onResetBooth, onClose }: OperatorPanelProps) {
    const [online, setOnline] = useState(() => typeof navigator === 'undefined' || navigator.onLine);
    const [, setTick] = useState(0);

    useEffect(() => {
        const update = () => setOnline(navigator.onLine);
        window.addEventListener('online', update);
        window.addEventListener('offline', update);
        // Refresh the readings (camera state, last error) every couple of seconds
        const t = setInterval(() => setTick(n => n + 1), 2000);
        return () => { window.removeEventListener('online', update); window.removeEventListener('offline', update); clearInterval(t); };
    }, []);

    const track = stream?.getVideoTracks()[0];
    const live = track?.readyState === 'live';
    const settings = track?.getSettings();
    const error = lastUploadError();

    const row = 'flex items-start gap-3 p-4 rounded-2xl bg-white/5 border border-white/10';
    const label = 'text-[10px] font-black uppercase tracking-widest text-white/40';

    return (
        <div className="fixed inset-0 z-[400] flex items-center justify-center p-4 text-white" style={{ background: 'rgba(0,0,0,0.85)', backdropFilter: 'blur(12px)' }}>
            <div className="w-full max-w-lg max-h-full overflow-y-auto rounded-3xl bg-neutral-950 border border-white/10 p-6 space-y-4">
                <div className="flex items-center justify-between">
                    <h2 className="text-lg font-black">Operator</h2>
                    <button onClick={onClose} className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center" aria-label="Close">
                        <X size={18} />
                    </button>
                </div>

                <div className={row}>
                    {online ? <Wifi size={18} className="text-emerald-400 mt-0.5" /> : <WifiOff size={18} className="text-amber-400 mt-0.5" />}
                    <div>
                        <p className={label}>Connection</p>
                        <p className="text-sm font-bold">{online ? 'Online' : 'Offline — photos are kept on this device and upload when the connection is back'}</p>
                    </div>
                </div>

                <div className={row}>
                    <CloudUpload size={18} className={`mt-0.5 ${queue.pending ? 'text-amber-400' : 'text-emerald-400'}`} />
                    <div className="flex-1 min-w-0">
                        <p className={label}>Uploads</p>
                        <p className="text-sm font-bold">
                            {queue.pending === 0 ? 'All photos uploaded' : `${queue.pending} waiting (${queue.status})`}
                        </p>
                        {error && (
                            <p className="text-xs text-red-300 mt-1 break-words">
                                Last error {new Date(error.at).toLocaleTimeString()}: {error.message}
                            </p>
                        )}
                        {queue.pending > 0 && (
                            <button onClick={retryUploadsNow} className="mt-3 px-4 py-2 rounded-full bg-white text-black text-xs font-black flex items-center gap-2">
                                <RefreshCw size={13} /> Retry now
                            </button>
                        )}
                    </div>
                </div>

                <div className={row}>
                    <Camera size={18} className={`mt-0.5 ${live ? 'text-emerald-400' : 'text-white/40'}`} />
                    <div>
                        <p className={label}>Camera</p>
                        <p className="text-sm font-bold">{live ? 'Live' : 'Off (it turns on when a guest picks a layout)'}</p>
                        <p className="text-xs text-white/50 mt-1">
                            {cameraLabel || 'Default camera'}
                            {live && settings?.width ? ` · ${settings.width}×${settings.height}` : ''}
                        </p>
                    </div>
                </div>

                <div className={row}>
                    <Printer size={18} className="mt-0.5 text-white/70" />
                    <div>
                        <p className={label}>Printing</p>
                        <p className="text-sm font-bold">
                            {printMode === 'instant' ? 'Prints instantly' : 'Preview, then print'}
                            {printSetup ? ` · ${PAPER_LABELS[printSetup.paper.name] ?? `${printSetup.paper.width}×${printSetup.paper.height} mm`}` : ''}
                            {printSetup && printSetup.perSheet > 1 ? ` · ${printSetup.perSheet} per sheet` : ''}
                        </p>
                        <p className="text-xs text-white/50 mt-1">
                            This guest: {printsUsed} printed{printLimit > 0 ? ` of ${printLimit} allowed` : ''}
                        </p>
                    </div>
                </div>

                <button
                    onClick={() => { onResetBooth(); onClose(); }}
                    className="w-full h-12 rounded-2xl bg-red-500/15 border border-red-500/30 text-red-200 text-sm font-black flex items-center justify-center gap-2"
                >
                    <RotateCcw size={16} /> Reset booth to the welcome screen
                </button>
            </div>
        </div>
    );
}
