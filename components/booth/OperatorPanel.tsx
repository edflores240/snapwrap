'use client';

import React, { useEffect, useState } from 'react';
import { ArrowLeft, Camera, CloudUpload, Monitor, Printer, RefreshCw, RotateCcw, Wifi, WifiOff, X } from 'lucide-react';
import { lastUploadError, retryUploadsNow, type QueueStatus } from '@/lib/upload-queue';
import { PAPER_LABELS, type PrintSetup } from '@/lib/print-sheet';
import { getDesktop, type DesktopOfflineStatus, type DesktopPrinter, type DesktopSettings, type DesktopSettingsPatch } from '@/lib/desktop';
import { buildPrintHtml, htmlAttr } from '@/lib/print-ready';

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
    /** Desktop app: the event being run, so it can be prepared for offline use */
    eventSlug?: string;
    eventData?: unknown;
    /** True when this booth opened from its saved copy because the network was down */
    offlineCopy?: boolean;
    onClose: () => void;
}

/**
 * Hidden status screen for whoever runs the booth: are photos uploading, is the camera live, what will
 * print. Opened by pressing and holding the booth's footer.
 */
export default function OperatorPanel({ queue, stream, cameraLabel, printSetup, printMode, printsUsed, printLimit, onResetBooth, eventSlug, eventData, offlineCopy, onClose }: OperatorPanelProps) {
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

                <DesktopSection printSetup={printSetup} row={row} label={label} eventSlug={eventSlug} eventData={eventData} offlineCopy={offlineCopy} />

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

type Note = { kind: 'ok' | 'error'; text: string };

/** Settings that only exist in the desktop app: which printer, kiosk mode and the PIN that exits it. */
function DesktopSection({ printSetup, row, label, eventSlug, eventData, offlineCopy }: { printSetup: PrintSetup | null; row: string; label: string; eventSlug?: string; eventData?: unknown; offlineCopy?: boolean }) {
    const desktop = getDesktop();
    const [printers, setPrinters] = useState<DesktopPrinter[]>([]);
    const [settings, setSettings] = useState<DesktopSettings | null>(null);
    const [note, setNote] = useState<Note | null>(null);
    const [pin, setPin] = useState('');
    // Once an exit PIN is set, guests could still open this panel: every change needs the PIN
    const [unlock, setUnlock] = useState('');
    const [offline, setOffline] = useState<DesktopOfflineStatus | null>(null);
    const [preparing, setPreparing] = useState(false);

    useEffect(() => {
        if (!desktop) return;
        let cancelled = false;
        if (eventSlug) desktop.offline.status(eventSlug).then(s => { if (!cancelled) setOffline(s); }).catch(() => { });
        Promise.all([desktop.printers.list(), desktop.settings.get()])
            .then(([list, s]) => { if (!cancelled) { setPrinters(list); setSettings(s); } })
            .catch(() => { if (!cancelled) setNote({ kind: 'error', text: 'Could not read the printers from this computer.' }); });
        return () => { cancelled = true; };
    }, [desktop, eventSlug]);

    if (!desktop) return null;

    // A rejected change leaves the controls as they were
    async function apply(patch: DesktopSettingsPatch): Promise<boolean> {
        try {
            setSettings(await desktop!.settings.set(settings?.hasExitPin ? { ...patch, currentPin: unlock } : patch));
            return true;
        } catch {
            setNote({ kind: 'error', text: settings?.hasExitPin ? 'Could not save. Check the operator PIN, then try again.' : 'Could not save that setting. Try again.' });
            return false;
        }
    }

    async function testPrint() {
        const paper = printSetup?.paper ?? { width: 101.6, height: 152.4 };
        const chosen = settings?.printer ? printers.find(p => p.name === settings.printer)?.displayName ?? settings.printer : 'System default printer';
        const body = `<div class="page" style="display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;font:600 5mm sans-serif;gap:3mm"><div>SnapWrap test print</div><div style="font-weight:400;font-size:3.5mm">${htmlAttr(chosen)}</div><div style="font-weight:400;font-size:3.5mm">${htmlAttr(new Date().toLocaleString())}</div></div>`;
        setNote(null);
        const r = await desktop!.print({ html: buildPrintHtml(body, paper.width, paper.height, { autoPrint: false }), widthMm: paper.width, heightMm: paper.height })
            .catch(() => ({ ok: false as const, message: 'The test print could not be sent.' }));
        setNote(r.ok ? { kind: 'ok', text: 'Test print sent.' } : { kind: 'error', text: r.message });
    }

    async function prepare() {
        if (!eventSlug || !eventData || preparing) return;
        setPreparing(true);
        setNote(null);
        try {
            const r = await desktop!.offline.prepareEvent(eventSlug, eventData);
            setOffline({ prepared: true, ready: r.ready, preparedAt: Date.now(), bytes: r.bytes, failed: r.failed });
        } catch {
            setNote({ kind: 'error', text: 'Could not prepare this event. Check the internet connection and try again.' });
        } finally {
            setPreparing(false);
        }
    }

    async function savePin() {
        if (!/^\d{4}$/.test(pin)) { setNote({ kind: 'error', text: 'The PIN is 4 digits.' }); return; }
        if (await apply({ exitPin: pin })) { setPin(''); setUnlock(pin); setNote({ kind: 'ok', text: 'Operator PIN saved.' }); }
    }

    const locked = !!settings?.hasExitPin && unlock.length !== 4;
    const saved = settings?.printer ?? '';
    const known = printers.some(p => p.name === saved);
    const field = 'h-11 rounded-xl bg-white/10 border border-white/15 px-3 text-sm font-bold text-white outline-none';

    return (
        <div className={row}>
            <Monitor size={18} className="mt-0.5 text-white/70" />
            <div className="flex-1 min-w-0 space-y-4">
                <div>
                    <p className={label}>This computer</p>
                    <p className="text-xs text-white/50 mt-1">SnapWrap Booth {desktop.app.version}</p>
                </div>

                {settings?.hasExitPin && (
                    <div>
                        <label htmlFor="op-unlock" className="text-xs font-bold text-white/70">Operator PIN (to change these settings)</label>
                        <input id="op-unlock" type="password" inputMode="numeric" autoComplete="off" maxLength={4} value={unlock} onChange={e => setUnlock(e.target.value.replace(/\D/g, ''))} placeholder="••••" className={`${field} w-28 mt-1 tracking-[0.3em] block`} />
                    </div>
                )}

                <div>
                    <label htmlFor="op-printer" className="text-xs font-bold text-white/70">Printer</label>
                    <select id="op-printer" value={saved} disabled={locked} onChange={e => void apply({ printer: e.target.value || null })} className={`${field} w-full mt-1`}>
                        <option value="">Use system default</option>
                        {saved && !known && <option value={saved}>{saved} (not found)</option>}
                        {printers.map(p => <option key={p.name} value={p.name}>{p.displayName}</option>)}
                    </select>
                    <button onClick={() => void testPrint()} className="mt-3 px-4 py-2 rounded-full bg-white text-black text-xs font-black flex items-center gap-2">
                        <Printer size={13} /> Test print
                    </button>
                </div>

                <button
                    disabled={locked && !!settings?.kioskActive}
                    onClick={async () => {
                        // A kiosk keeps guests on the booth: the desktop app only lets the operator out with the PIN
                        if (settings?.kioskActive && desktop.admin) {
                            const r = await desktop.admin.unlock(unlock || undefined).catch(() => ({ ok: false }));
                            if (!r.ok) { setNote({ kind: 'error', text: 'Wrong PIN.' }); return; }
                        }
                        const nav = (window as unknown as { navigation?: { canGoBack: boolean } }).navigation;
                        if (nav?.canGoBack) window.history.back();
                        else window.location.href = '/admin/dashboard';
                    }}
                    className="px-4 py-2 rounded-full bg-white/10 border border-white/20 text-white text-xs font-black flex items-center gap-2 disabled:opacity-40"
                >
                    <ArrowLeft size={13} /> Back to admin
                </button>

                {eventSlug && !!eventData && (
                    <div>
                        <p className="text-xs font-bold text-white/70">Offline</p>
                        <p className="text-sm font-bold mt-1">
                            {offline?.prepared
                                ? offline.ready
                                    ? `Ready for offline · ${(offline.bytes / (1024 * 1024)).toFixed(1)} MB · ${offline.preparedAt ? new Date(offline.preparedAt).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''}`
                                    : 'Not ready for offline'
                                : 'Not prepared yet'}
                        </p>
                        {offline?.prepared && !offline.ready && offline.failed.length > 0 && (
                            <ul className="mt-1 text-xs text-red-300 break-all space-y-0.5">
                                {offline.failed.map(f => <li key={f}>{f}</li>)}
                            </ul>
                        )}
                        <button onClick={() => void prepare()} disabled={preparing || !!offlineCopy} className="mt-2 px-4 py-2 rounded-full bg-white text-black text-xs font-black flex items-center gap-2 disabled:opacity-40">
                            <RefreshCw size={13} className={preparing ? 'animate-spin' : ''} /> {preparing ? 'Preparing…' : 'Prepare for offline'}
                        </button>
                        <p className="text-xs text-white/50 mt-1">{offlineCopy ? 'This booth is running from its saved copy. Connect to the internet to prepare again.' : 'Do this with the internet on, before the event: it saves the templates, fonts and images.'}</p>
                    </div>
                )}

                <label className="flex items-center gap-3 text-sm font-bold">
                    <input type="checkbox" className="w-5 h-5" checked={settings?.kiosk ?? true} disabled={locked} onChange={e => void apply({ kiosk: e.target.checked })} />
                    <span>Run fullscreen kiosk<span className="block text-xs font-normal text-white/50">Applies the next time the app starts.</span></span>
                </label>

                <div>
                    <label htmlFor="op-pin" className="text-xs font-bold text-white/70">Operator PIN (4 digits)</label>
                    <div className="flex gap-2 mt-1">
                        <input id="op-pin" type="password" disabled={locked} inputMode="numeric" autoComplete="off" maxLength={4} value={pin} onChange={e => setPin(e.target.value.replace(/\D/g, ''))} placeholder="••••" className={`${field} w-28 tracking-[0.3em]`} />
                        <button onClick={() => void savePin()} disabled={locked} className="px-4 h-11 rounded-xl bg-white/10 border border-white/15 text-xs font-black">Save PIN</button>
                    </div>
                    <p className="text-xs text-white/50 mt-1">{settings?.hasExitPin ? 'PIN is set. It is needed to go back to admin, quit the booth and change these settings.' : 'No PIN yet: anyone at the booth can go back to admin or quit. Set one to lock the booth.'}</p>
                </div>

                {note && <p role="status" className={`text-xs font-bold break-words ${note.kind === 'ok' ? 'text-emerald-300' : 'text-red-300'}`}>{note.text}</p>}
            </div>
        </div>
    );
}
