'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { X, SwitchCamera, Zap, ZapOff, ImagePlus, Shuffle, Check, RotateCcw } from 'lucide-react';
import {
    GUEST_FILTERS, basicCss, filterById, renderShot, shotFromFile,
    type CapturedShot, type GuestConfig,
} from '@/lib/guest-camera';
import { FilmRenderer, drawFrame, drawStamp } from '@/lib/film-filters';
import { contrastOn } from '@/lib/event-theme';

interface Props {
    config: GuestConfig;
    accent: string;
    shotsLeft: number;
    onClose: () => void;
    /** Resolves once the shot is safely queued for upload */
    onKeep: (shot: CapturedShot, caption: string, prompt: string | null) => Promise<void>;
}

const SIZE = { width: { ideal: 1920 }, height: { ideal: 1440 } };
const FRONT_LABEL = /front|user|selfie|facing front/i;
const BACK_LABEL = /back|rear|environment|facing back/i;

/**
 * Opens the front or back camera. Android browsers often ignore an "ideal" facing mode, so ask for it exactly
 * first, then loosely, then pick the camera by its label.
 */
async function openCamera(facing: 'user' | 'environment'): Promise<MediaStream> {
    const attempts: MediaTrackConstraints[] = [
        { facingMode: { exact: facing }, ...SIZE },
        { facingMode: { exact: facing } },
        { facingMode: { ideal: facing }, ...SIZE },
    ];
    let lastError: unknown = null;
    for (const video of attempts) {
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ video, audio: false });
            const actual = stream.getVideoTracks()[0]?.getSettings().facingMode;
            // Got the wrong camera back (seen on Android with "ideal"): try the device list instead
            if (actual && actual !== facing) { stream.getTracks().forEach(t => t.stop()); continue; }
            return stream;
        } catch (err) {
            lastError = err;
            if ((err as DOMException).name === 'NotAllowedError') throw err;
        }
    }
    // Labels are only filled in once the camera has been allowed, which the attempts above have done
    const cameras = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput');
    const wanted = facing === 'user' ? FRONT_LABEL : BACK_LABEL;
    const match = cameras.find(d => wanted.test(d.label)) ?? (facing === 'user' ? cameras[0] : cameras[cameras.length - 1]);
    if (match) return navigator.mediaDevices.getUserMedia({ video: { deviceId: { exact: match.deviceId }, ...SIZE }, audio: false });
    throw lastError ?? new Error('No camera');
}

export default function GuestCamera({ config, accent, shotsLeft, onClose, onKeep }: Props) {
    const videoRef = useRef<HTMLVideoElement>(null);
    const frameRef = useRef<HTMLDivElement>(null);
    const fileRef = useRef<HTMLInputElement>(null);
    const streamRef = useRef<MediaStream | null>(null);
    const glCanvasRef = useRef<HTMLCanvasElement>(null);
    const stampRef = useRef<HTMLCanvasElement>(null);
    const rendererRef = useRef<FilmRenderer | null>(null);
    // null until we know whether WebGL works; false falls back to a plain CSS-filtered video
    const [glOk, setGlOk] = useState<boolean | null>(null);

    const [facing, setFacing] = useState<'user' | 'environment'>('environment');
    const [ready, setReady] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [torchSupported, setTorchSupported] = useState(false);
    const [torchOn, setTorchOn] = useState(false);
    const [filterId, setFilterId] = useState('natural');
    const [flash, setFlash] = useState(false);
    const [shot, setShot] = useState<CapturedShot | null>(null);
    const [caption, setCaption] = useState('');
    const [saving, setSaving] = useState(false);
    const [justSaved, setJustSaved] = useState(false);
    const [portrait, setPortrait] = useState(true);
    const [promptIndex, setPromptIndex] = useState<number | null>(config.prompts.length ? Math.floor(Math.random() * config.prompts.length) : null);

    const prompt = promptIndex !== null ? config.prompts[promptIndex] ?? null : null;
    const look = filterById(filterId);
    const onAccent = contrastOn(accent);

    useEffect(() => {
        const update = () => setPortrait(window.innerHeight >= window.innerWidth);
        update();
        window.addEventListener('resize', update);
        return () => window.removeEventListener('resize', update);
    }, []);

    // (Re)start the camera when the facing mode changes
    useEffect(() => {
        let cancelled = false;
        setReady(false);
        setTorchOn(false);

        (async () => {
            if (!navigator.mediaDevices?.getUserMedia) {
                setError('This browser can\'t open the camera. Try Safari or Chrome, or add a photo from your library.');
                return;
            }
            // Most Android phones can only open one camera at a time: release the current one before asking for the other
            streamRef.current?.getTracks().forEach(t => t.stop());
            streamRef.current = null;
            if (videoRef.current) videoRef.current.srcObject = null;
            try {
                const stream = await openCamera(facing);
                if (cancelled) { stream.getTracks().forEach(t => t.stop()); return; }
                streamRef.current = stream;
                const video = videoRef.current;
                if (video) {
                    video.srcObject = stream;
                    await video.play().catch(() => undefined);
                }
                const caps = (stream.getVideoTracks()[0]?.getCapabilities?.() ?? {}) as MediaTrackCapabilities & { torch?: boolean };
                setTorchSupported(!!caps.torch);
                setError(null);
                setReady(true);
            } catch (err) {
                const name = (err as DOMException).name;
                setError(name === 'NotAllowedError'
                    ? 'Camera access was blocked. Allow the camera for this page in your browser settings and try again.'
                    : 'We couldn\'t start your camera.');
            }
        })();

        return () => { cancelled = true; };
    }, [facing]);

    useEffect(() => () => {
        streamRef.current?.getTracks().forEach(t => t.stop());
        streamRef.current = null;
    }, []);

    // Free the preview image when it's replaced or the camera closes
    useEffect(() => () => { if (shot) URL.revokeObjectURL(shot.previewUrl); }, [shot]);

    // Film filters: draw the camera through the look on a WebGL canvas, so guests see the real result
    useEffect(() => {
        const canvas = glCanvasRef.current;
        if (!canvas) return;
        const renderer = FilmRenderer.create(canvas);
        rendererRef.current = renderer;
        setGlOk(!!renderer);
        return () => { renderer?.destroy(); rendererRef.current = null; };
    }, []);

    useEffect(() => {
        const renderer = rendererRef.current;
        const video = videoRef.current;
        const canvas = glCanvasRef.current;
        const stamp = stampRef.current;
        if (!glOk || !renderer || !video || !canvas || !ready || shot) return;

        let raf = 0;
        let frame = 0;
        let lastStamp = 0;
        const draw = (t: number) => {
            raf = requestAnimationFrame(draw);
            if (video.readyState < 2 || video.videoWidth === 0) return;
            const dpr = Math.min(window.devicePixelRatio || 1, 2);
            let w = canvas.clientWidth * dpr, h = canvas.clientHeight * dpr;
            const k = Math.min(1, 1100 / Math.max(w, h));
            w = Math.round(w * k); h = Math.round(h * k);
            if (w < 2 || h < 2) return;
            renderer.resize(w, h);
            renderer.draw(video, video.videoWidth, video.videoHeight, look, { mirror: facing === 'user', seed: (frame++ % 997) * 1.37 });
            // The date stamp / REC badge sits in a 2D layer; refresh it about twice a second
            if (stamp && t - lastStamp > 500) {
                lastStamp = t;
                if (stamp.width !== w || stamp.height !== h) { stamp.width = w; stamp.height = h; }
                const ctx = stamp.getContext('2d')!;
                ctx.clearRect(0, 0, w, h);
                drawStamp(ctx, w, h, look);
                drawFrame(ctx, w, h, look);
            }
        };
        raf = requestAnimationFrame(draw);
        return () => cancelAnimationFrame(raf);
    }, [glOk, ready, shot, look, facing]);

    const toggleTorch = async () => {
        const track = streamRef.current?.getVideoTracks()[0];
        if (!track) return;
        const next = !torchOn;
        try {
            await track.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] });
            setTorchOn(next);
        } catch { setTorchSupported(false); }
    };

    /** A one-off problem: show it briefly, then give the viewfinder back (camera problems stay until fixed) */
    const flashError = (message: string) => {
        setError(message);
        setTimeout(() => setError(cur => (cur === message ? null : cur)), 3500);
    };

    const snap = useCallback(async () => {
        const video = videoRef.current;
        const frame = frameRef.current;
        if (!video || !frame || !ready || shotsLeft <= 0 || video.videoWidth === 0) return;
        setFlash(true);
        setTimeout(() => setFlash(false), 140);
        try {
            const next = await renderShot(video, video.videoWidth, video.videoHeight, frame.clientWidth / frame.clientHeight, { filter: look, mirror: facing === 'user' });
            setShot(next);
            setCaption('');
        } catch {
            flashError('That photo didn\'t work. Try again.');
        }
    }, [ready, shotsLeft, look, facing]);

    const onPickFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file || shotsLeft <= 0) return;
        try {
            setShot(await shotFromFile(file, look));
            setCaption('');
            setError(null);
        } catch {
            flashError('We couldn\'t read that photo.');
        }
    };

    const keep = async () => {
        if (!shot || saving) return;
        setSaving(true);
        try {
            await onKeep(shot, caption, prompt);
            setShot(null);
            setJustSaved(true);
            setTimeout(() => setJustSaved(false), 1600);
            if (shotsLeft - 1 <= 0) onClose();
            else if (config.prompts.length > 1) setPromptIndex(i => {
                // Move on to a different prompt for the next shot
                let n = Math.floor(Math.random() * config.prompts.length);
                if (n === i) n = (n + 1) % config.prompts.length;
                return n;
            });
        } finally {
            setSaving(false);
        }
    };

    const shufflePrompt = () => {
        if (config.prompts.length < 2) return;
        setPromptIndex(i => {
            let n = Math.floor(Math.random() * config.prompts.length);
            if (n === i) n = (n + 1) % config.prompts.length;
            return n;
        });
    };

    const ratio = portrait ? 3 / 4 : 4 / 3;

    return (
        <div className={`fixed inset-0 z-[100] bg-black text-white flex select-none ${portrait ? 'flex-col' : 'flex-row'}`}>
          <div className="flex-1 min-w-0 min-h-0 flex flex-col">
            {/* Top bar */}
            <div className="flex items-center justify-between px-4 pt-[max(12px,env(safe-area-inset-top))] pb-3">
                <button onClick={onClose} className="w-10 h-10 rounded-full bg-white/10 flex items-center justify-center" aria-label="Close camera">
                    <X size={18} />
                </button>
                <div className="px-4 py-1.5 rounded-full bg-white/10 text-[11px] font-bold tracking-widest uppercase">
                    {shotsLeft} {shotsLeft === 1 ? 'shot' : 'shots'} left
                </div>
                <div className="flex gap-2">
                    {torchSupported && facing === 'environment' && (
                        <button onClick={toggleTorch} className="w-10 h-10 rounded-full bg-white/10 flex items-center justify-center" aria-label="Flash">
                            {torchOn ? <Zap size={18} style={{ color: '#facc15' }} /> : <ZapOff size={18} />}
                        </button>
                    )}
                    <button onClick={() => setFacing(f => (f === 'user' ? 'environment' : 'user'))} className="w-10 h-10 rounded-full bg-white/10 flex items-center justify-center" aria-label="Flip camera">
                        <SwitchCamera size={18} />
                    </button>
                </div>
            </div>

            {/* Prompt */}
            {prompt && !shot && (
                <div className="px-4 pb-2 flex justify-center">
                    <div className="flex items-center gap-2 pl-4 pr-2 py-1.5 rounded-full text-[12px] font-semibold" style={{ background: `${accent}dd`, color: onAccent }}>
                        <span>{prompt}</span>
                        {config.prompts.length > 1 && (
                            <button onClick={shufflePrompt} className="w-6 h-6 rounded-full bg-black/20 flex items-center justify-center" aria-label="Another idea">
                                <Shuffle size={12} />
                            </button>
                        )}
                        <button onClick={() => setPromptIndex(null)} className="w-6 h-6 rounded-full bg-black/20 flex items-center justify-center" aria-label="Skip the idea">
                            <X size={12} />
                        </button>
                    </div>
                </div>
            )}

            {/* Viewfinder / review */}
            <div className="flex-1 min-h-0 flex items-center justify-center px-2 pb-4 [container-type:size]">
                <div
                    ref={frameRef}
                    className="relative overflow-hidden rounded-2xl bg-neutral-900"
                    style={{ aspectRatio: ratio, width: `min(100cqw, calc(100cqh * ${ratio}))`, height: 'auto' }}
                >
                    {/* With WebGL the video only feeds the canvas; without it the video itself is shown */}
                    <video
                        ref={videoRef}
                        autoPlay playsInline muted
                        className={glOk ? 'absolute left-0 top-0 w-px h-px opacity-0 pointer-events-none' : 'absolute inset-0 w-full h-full object-cover'}
                        style={glOk ? undefined : { transform: facing === 'user' ? 'scaleX(-1)' : undefined, filter: basicCss(look), visibility: shot ? 'hidden' : 'visible' }}
                    />
                    <canvas ref={glCanvasRef} className="absolute inset-0 w-full h-full" style={{ display: glOk && !shot ? 'block' : 'none' }} />
                    <canvas ref={stampRef} className="absolute inset-0 w-full h-full pointer-events-none" style={{ display: glOk && !shot ? 'block' : 'none' }} />
                    {glOk === false && !shot && look.vignette > 0 && (
                        <div className="absolute inset-0 pointer-events-none" style={{ background: `radial-gradient(ellipse at center, transparent 55%, rgba(0,0,0,${look.vignette}) 100%)` }} />
                    )}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {shot && <img src={shot.previewUrl} alt="Your shot" className="absolute inset-0 w-full h-full object-contain bg-black" />}
                    {flash && <div className="absolute inset-0 bg-white" />}
                    {justSaved && (
                        <div className="absolute inset-x-0 top-4 flex justify-center">
                            <div className="px-4 py-2 rounded-full bg-white text-black text-xs font-bold flex items-center gap-2"><Check size={14} /> Saved</div>
                        </div>
                    )}
                    {error && (
                        <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-8 gap-4 bg-black/80">
                            <p className="text-sm text-white/80">{error}</p>
                            {config.allowLibrary && (
                                <button onClick={() => fileRef.current?.click()} className="px-5 py-2.5 rounded-full text-sm font-bold" style={{ background: accent, color: onAccent }}>
                                    Choose from library
                                </button>
                            )}
                        </div>
                    )}
                </div>
            </div>

          </div>

            {/* Controls: under the picture on a portrait phone, in a column beside it when the phone is sideways */}
            <div className={portrait
                ? 'px-4 pt-2 pb-[max(20px,env(safe-area-inset-bottom))] space-y-2'
                : 'w-[300px] shrink-0 overflow-y-auto flex flex-col justify-center gap-3 pl-2 pr-[max(16px,env(safe-area-inset-right))] py-[max(12px,env(safe-area-inset-top))]'}>
                {shot ? (
                    <>
                        {config.captionsEnabled && (
                            <input
                                value={caption}
                                onChange={e => setCaption(e.target.value)}
                                maxLength={120}
                                placeholder="Add a caption (optional)"
                                className="w-full bg-white/10 rounded-full px-5 py-3 text-sm placeholder-white/40 outline-none focus:bg-white/15"
                            />
                        )}
                        <div className="flex gap-3">
                            <button
                                onClick={() => setShot(null)}
                                disabled={saving}
                                className="flex-1 py-3.5 rounded-full bg-white/10 font-bold text-sm flex items-center justify-center gap-2"
                            >
                                <RotateCcw size={16} /> Retake
                            </button>
                            <button
                                onClick={keep}
                                disabled={saving}
                                className="flex-[1.4] py-3.5 rounded-full font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-60"
                                style={{ background: accent, color: onAccent }}
                            >
                                <Check size={16} /> {saving ? 'Saving…' : 'Keep it'}
                            </button>
                        </div>
                    </>
                ) : (
                    <>
                        {config.filtersEnabled && (
                            <div className={portrait ? 'flex gap-3 overflow-x-auto px-3 pt-3 pb-2' : 'flex flex-wrap justify-center gap-x-2 gap-y-2 px-1 pt-1'} style={{ scrollbarWidth: 'none' }}>
                                {GUEST_FILTERS.map(fl => (
                                    <button key={fl.id} onClick={() => setFilterId(fl.id)} className="shrink-0 flex flex-col items-center gap-1.5 w-[58px]">
                                        <span
                                            className="w-[46px] h-[46px] rounded-full transition-all"
                                            style={{
                                                background: `linear-gradient(145deg, ${fl.swatch[0]}, ${fl.swatch[1]} 55%, ${fl.swatch[2]})`,
                                                boxShadow: filterId === fl.id ? `0 0 0 2px #000, 0 0 0 4px ${accent}` : '0 0 0 1px rgba(255,255,255,0.15)',
                                                transform: filterId === fl.id ? 'scale(1.08)' : undefined,
                                            }}
                                        />
                                        <span className={`text-[10px] font-bold tracking-wide whitespace-nowrap ${filterId === fl.id ? 'text-white' : 'text-white/50'}`}>{fl.label}</span>
                                    </button>
                                ))}
                            </div>
                        )}
                        <div className="flex items-center justify-between px-4">
                            <div className="w-12">
                                {config.allowLibrary && (
                                    <button onClick={() => fileRef.current?.click()} className="w-12 h-12 rounded-full bg-white/10 flex items-center justify-center" aria-label="Choose from library">
                                        <ImagePlus size={20} />
                                    </button>
                                )}
                            </div>
                            <button
                                onClick={snap}
                                disabled={!ready || shotsLeft <= 0}
                                className="w-[76px] h-[76px] rounded-full border-4 border-white p-1.5 disabled:opacity-40 active:scale-95 transition-transform"
                                aria-label="Take photo"
                            >
                                <div className="w-full h-full rounded-full bg-white" />
                            </button>
                            <div className="w-12" />
                        </div>
                    </>
                )}
            </div>

            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onPickFile} />
        </div>
    );
}
