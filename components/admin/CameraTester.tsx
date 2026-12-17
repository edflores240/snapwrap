'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, FolderOpen, Loader2 } from 'lucide-react';
import { getDesktop, type DesktopSettings, type DesktopSettingsPatch } from '@/lib/desktop';
import { useBoothPin } from '@/lib/use-booth-pin';
import Select from '@/components/ui/Select';

export type CameraSource = 'webcam' | 'folder';

/** Where the booth keeps this computer's camera choice (the booth page reads the same key) */
const CAMERA_KEY = 'cameraInfo.deviceId';

const btn = 'inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-[#ECE8DF] bg-white px-4 text-[12px] font-bold text-[#2A2724] transition-opacity disabled:opacity-50';
const bytesLabel = (n: number) => n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;

/** Try the camera here, in the event settings, instead of on the booth. */
export default function CameraTester({ source }: { source: CameraSource }) {
    return (
        <div className="rounded-xl border border-[#ECE8DF] bg-[#FAF8F5] p-4 space-y-3">
            <p className="text-[11px] font-black text-[#2A2724] uppercase tracking-[0.2em]">Camera test</p>
            {source === 'webcam' ? <WebcamTest /> : <FolderTest />}
        </div>
    );
}

function WebcamTest() {
    const videoRef = useRef<HTMLVideoElement>(null);
    const streamRef = useRef<MediaStream | null>(null);
    const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
    const [deviceId, setDeviceId] = useState(() => { try { return localStorage.getItem(CAMERA_KEY) ?? ''; } catch { return ''; } });
    const [live, setLive] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [shot, setShot] = useState<string | null>(null);

    const stop = useCallback(() => {
        streamRef.current?.getTracks().forEach(t => t.stop());
        streamRef.current = null;
        setLive(false);
    }, []);
    useEffect(() => stop, [stop]);

    const listCameras = useCallback(async () => {
        const all = await navigator.mediaDevices?.enumerateDevices().catch(() => []) ?? [];
        return all.filter(d => d.kind === 'videoinput' && d.deviceId);
    }, []);

    // Show the cameras right away, and again when one is plugged in or removed
    useEffect(() => {
        if (!navigator.mediaDevices) return;
        let live = true;
        const refresh = async () => {
            let found = await listCameras();
            // Names stay hidden until the camera has been allowed once. The desktop app allows it without asking.
            if (getDesktop() && !found.some(d => d.label)) {
                const probe = await navigator.mediaDevices.getUserMedia({ video: true, audio: false }).catch(() => null);
                probe?.getTracks().forEach(t => t.stop());
                found = await listCameras();
            }
            if (live) setDevices(found);
        };
        void refresh();
        navigator.mediaDevices.addEventListener?.('devicechange', refresh);
        return () => { live = false; navigator.mediaDevices.removeEventListener?.('devicechange', refresh); };
    }, [listCameras]);

    const connected = devices.some(d => d.deviceId === deviceId);

    function choose(id: string) {
        setDeviceId(id);
        try { if (id) localStorage.setItem(CAMERA_KEY, id); else localStorage.removeItem(CAMERA_KEY); } catch { /* private window */ }
        if (live) void start(id);
    }

    async function start(id = deviceId) {
        stop(); setError(null);
        try {
            // "ideal" so an unplugged saved camera still opens another one instead of failing
            const stream = await navigator.mediaDevices.getUserMedia({ video: id ? { deviceId: { ideal: id } } : true, audio: false });
            streamRef.current = stream;
            if (videoRef.current) { videoRef.current.srcObject = stream; await videoRef.current.play().catch(() => { }); }
            setLive(true);
            // Names only show once the camera has been allowed
            setDevices(await listCameras());
        } catch {
            setError('The camera could not be opened. Allow camera access, close other programs using it, and try again.');
        }
    }

    function takeShot() {
        const v = videoRef.current;
        if (!v || !v.videoWidth) return;
        const c = document.createElement('canvas');
        c.width = v.videoWidth; c.height = v.videoHeight;
        c.getContext('2d')?.drawImage(v, 0, 0);
        setShot(c.toDataURL('image/jpeg', 0.92));
    }

    return (
        <div className="space-y-3">
            <p className="text-[11px] text-neutral-500 leading-relaxed">Shows what the booth would see: a webcam, or a camera connected as one (for example Canon&apos;s EOS Webcam Utility or an HDMI capture card).</p>
            <div className="space-y-1.5">
                <p className="text-[12px] font-bold text-[#2A2724]">Camera for the booth on this computer</p>
                <Select value={deviceId} onChange={e => choose(e.target.value)} className="h-10 w-full rounded-lg border border-[#ECE8DF] bg-white px-3 text-[12px]" aria-label="Camera">
                    <option value="">Default camera</option>
                    {deviceId && !connected && devices.length > 0 && <option value={deviceId}>The chosen camera is not connected</option>}
                    {devices.map((d, i) => <option key={d.deviceId} value={d.deviceId}>{d.label || `Camera ${i + 1}`}</option>)}
                </Select>
                <p className="text-[11px] text-neutral-500">{devices.length === 0 ? 'Press Start camera to list the cameras.' : `${devices.length} camera${devices.length === 1 ? '' : 's'} found. The booth uses the one you pick here.`}</p>
            </div>
            <video ref={videoRef} muted playsInline className={`w-full max-h-72 rounded-lg bg-black object-contain ${live ? '' : 'hidden'}`} />
            <div className="flex flex-wrap gap-2">
                {!live ? <button onClick={() => void start()} className={btn}><Camera size={14} /> Start camera</button> : (
                    <>
                        <button onClick={takeShot} className={btn}><Camera size={14} /> Take a test photo</button>
                        <button onClick={stop} className={btn}>Stop</button>
                    </>
                )}
            </div>
            {error && <p role="alert" className="text-[12px] text-red-600">{error}</p>}
            {shot && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={shot} alt="Test photo from the camera" className="w-full max-h-72 rounded-lg object-contain bg-black" />
            )}
        </div>
    );
}

function FolderTest() {
    const desktop = getDesktop();
    const pinState = useBoothPin();
    const [settings, setSettings] = useState<DesktopSettings | null>(null);
    const [pin, setPin] = useState('');
    const [waiting, setWaiting] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [photo, setPhoto] = useState<{ url: string; name: string; size: number } | null>(null);

    useEffect(() => {
        if (!desktop) return;
        let live = true;
        desktop.settings.get().then(s => { if (live) setSettings(s); }).catch(() => { });
        return () => { live = false; };
    }, [desktop]);

    // Listen while waiting; leaving the page or stopping ends it
    useEffect(() => {
        if (!desktop?.camera || !waiting) return;
        const off = desktop.camera.onPhoto(p => {
            const url = URL.createObjectURL(new Blob([p.bytes as BlobPart], { type: /\.png$/i.test(p.name) ? 'image/png' : 'image/jpeg' }));
            setPhoto(prev => { if (prev) URL.revokeObjectURL(prev.url); return { url, name: p.name, size: p.bytes.length }; });
        });
        return () => { off(); void desktop.camera?.stop(); };
    }, [desktop, waiting]);

    if (!desktop?.camera) {
        return <p className="text-[12px] text-neutral-600 leading-relaxed">Folder mode belongs to the booth computer. Open this page in the SnapWrap desktop app on that computer (update it if this message stays).</p>;
    }
    const camera = desktop.camera;

    async function choose() {
        setError(null);
        try {
            const r = await camera.chooseFolder(settings?.hasExitPin ? pin : undefined);
            setSettings(s => s ? { ...s, cameraFolder: r.folder } : s);
        } catch {
            setError(settings?.hasExitPin ? 'Could not change the folder. Check the PIN (Settings, Booth PIN).' : 'Could not change the folder.');
        }
    }

    async function begin() {
        setError(null); setPhoto(null);
        const r = await camera.start().catch(() => null);
        if (!r) { setError('Could not start watching the folder.'); return; }
        if (!r.ok) { setError(r.error === 'no_folder' ? 'Choose the camera folder first.' : 'That folder cannot be read. Choose another one.'); return; }
        setWaiting(true);
    }

    const folder = settings?.cameraFolder ?? null;
    return (
        <div className="space-y-3">
            <p className="text-[11px] text-neutral-500 leading-relaxed">The camera, or the software that controls it (for example Canon EOS Utility), saves each photo as a JPEG into one folder. SnapWrap picks up every new photo from there. Set the camera to JPEG (or RAW+JPEG).</p>
            <div className="flex flex-wrap items-center gap-2">
                <span className="min-w-0 flex-1 truncate rounded-lg border border-[#ECE8DF] bg-white px-3 py-2.5 text-[12px] text-[#2A2724]" title={folder ?? undefined}>{folder ?? 'No folder chosen yet'}</span>
                <button onClick={() => void choose()} disabled={!!settings?.hasExitPin && pin.length !== 4} className={btn}><FolderOpen size={14} /> Choose folder</button>
            </div>
            {pinState.hasPin && (
                <input type="password" inputMode="numeric" maxLength={4} value={pin} onChange={e => setPin(e.target.value.replace(/\D/g, ''))} placeholder="PIN" aria-label="PIN to change the folder" className="h-10 w-28 rounded-lg border border-[#ECE8DF] bg-white px-3 text-[12px] tracking-[0.3em]" />
            )}
            {settings?.ftp && <FtpReceiver settings={settings} pin={pin} onChange={setSettings} onError={setError} />}
            <div className="flex flex-wrap gap-2">
                {!waiting
                    ? <button onClick={() => void begin()} disabled={!folder} className={btn}><Camera size={14} /> Wait for a photo</button>
                    : <button onClick={() => setWaiting(false)} className={btn}>Stop</button>}
            </div>
            {waiting && !photo && <p role="status" className="flex items-center gap-2 text-[12px] text-neutral-600"><Loader2 size={14} className="animate-spin" /> Waiting for a photo. Take one with the camera.</p>}
            {error && <p role="alert" className="text-[12px] text-red-600">{error}</p>}
            {photo && (
                <div className="space-y-1.5">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={photo.url} alt="Latest photo from the camera" className="w-full max-h-72 rounded-lg object-contain bg-black" />
                    <p className="text-[11px] text-neutral-500">{photo.name} · {bytesLabel(photo.size)}</p>
                </div>
            )}
        </div>
    );
}

/** Cameras with Wi-Fi can send each photo straight to this computer by FTP; it lands in the camera folder */
function FtpReceiver({ settings, pin, onChange, onError }: { settings: DesktopSettings; pin: string; onChange: (s: DesktopSettings) => void; onError: (e: string | null) => void }) {
    const desktop = getDesktop()!;
    const ftp = settings.ftp!;
    const locked = settings.hasExitPin && pin.length !== 4;
    const [port, setPort] = useState(String(ftp.port));
    const [busy, setBusy] = useState(false);

    async function apply(patch: DesktopSettingsPatch) {
        setBusy(true); onError(null);
        try {
            onChange(await desktop.settings.set(settings.hasExitPin ? { ...patch, currentPin: pin } : patch));
        } catch {
            onError(settings.hasExitPin ? 'Could not change the receiver. Check the PIN (Settings, Booth PIN).' : 'Could not change the receiver.');
        } finally { setBusy(false); }
    }

    const rows: [string, string][] = [
        ['Server address', ftp.addresses.join(' or ') || 'No network found'],
        ['Port', String(ftp.port)],
        ['User name', ftp.user],
        ['Password', ftp.password ?? ''],
    ];
    const validPort = /^\d+$/.test(port) && (Number(port) === 21 || (Number(port) >= 1024 && Number(port) <= 65535));

    return (
        <div className="rounded-lg border border-[#ECE8DF] bg-white p-3 space-y-3">
            <button type="button" role="switch" aria-checked={ftp.enabled} disabled={locked || busy} onClick={() => void apply({ ftpEnabled: !ftp.enabled })} className="flex w-full items-start gap-3 text-left disabled:opacity-50">
                <span className="mt-0.5 h-4 w-4 shrink-0 rounded border-2" style={{ borderColor: ftp.enabled ? 'var(--sw-ink)' : 'var(--sw-line2)', background: ftp.enabled ? 'var(--sw-ink)' : 'transparent' }} />
                <span>
                    <span className="block text-[12px] font-bold text-[#2A2724]">Receive photos from a Wi-Fi camera (FTP)</span>
                    <span className="block text-[11px] text-neutral-500 leading-snug">For cameras that can send photos to an FTP server. Each photo arrives in the folder above.</span>
                </span>
            </button>
            {ftp.enabled && (
                <>
                    <p role="status" className={`flex items-center gap-2 text-[12px] font-medium ${ftp.running ? 'text-emerald-700' : 'text-red-600'}`}>
                        {busy ? <><Loader2 size={14} className="animate-spin" /> Starting…</> : ftp.running ? 'Listening for the camera' : ftp.error ?? 'Not running'}
                    </p>
                    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[12px]">
                        {rows.map(([k, v]) => (
                            <React.Fragment key={k}>
                                <dt className="text-neutral-500">{k}</dt>
                                <dd className="select-all font-mono text-[#2A2724] break-all">{v}</dd>
                            </React.Fragment>
                        ))}
                    </dl>
                    <div className="flex flex-wrap items-center gap-2">
                        <input inputMode="numeric" value={port} onChange={e => setPort(e.target.value.replace(/\D/g, '').slice(0, 5))} aria-label="Port" className="h-10 w-24 rounded-lg border border-[#ECE8DF] bg-white px-3 text-[12px]" />
                        <button onClick={() => void apply({ ftpPort: Number(port) })} disabled={locked || busy || !validPort || Number(port) === ftp.port} className={btn}>Change port</button>
                        <button onClick={() => void apply({ ftpNewPassword: true })} disabled={locked || busy} className={btn}>New password</button>
                    </div>
                    <p className="text-[11px] text-neutral-500 leading-relaxed">On the camera: set up FTP transfer with these four values, turn on passive mode and send JPEG. Camera and computer must be on the same Wi-Fi. FTP is not encrypted, so use a private network. If the computer asks whether to allow incoming connections, allow it.</p>
                </>
            )}
        </div>
    );
}
