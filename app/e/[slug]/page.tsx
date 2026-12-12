'use client';

import { shotGroups, groupOfSlot } from '@/lib/template-shots';
import React, { useEffect, useState, useRef, useCallback } from 'react';
import { useParams } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { TemplateConfig, PRESET_TEMPLATES } from '@/components/templates/TemplateDesigner';
import TemplatePreview from '@/components/templates/TemplatePreview';
import PrintDesigner from '@/components/PrintDesigner';
import PrintPreview from '@/components/booth/PrintPreview';
import OperatorPanel from '@/components/booth/OperatorPanel';
import { readPrintSetup } from '@/lib/print-sheet';
import QRCode from 'react-qr-code';
import { enqueuePhoto, initUploadQueue, newPhotoId, useUploadQueue } from '@/lib/upload-queue';
import { applyCssFilterByHand, makeThumbnail } from '@/lib/image-utils';
import { drawTextElement, loadTextFonts, textElementStyle } from '@/lib/template-text';
import TemplateTextBody from '@/components/templates/TemplateTextBody';
import { useTemplateFonts } from '@/lib/fonts';
import { backgroundImageCss, drawSticker, drawTemplateBackground, overlayStyle, stickerBoxStyle, stickerImageStyle } from '@/lib/template-render';

import FisheyeView from '@/components/booth/FisheyeView';
import PhoneCameraPanel from '@/components/booth/PhoneCameraPanel';
import { usePhonePairing, type PhoneCmd, type BoothPhase } from '@/lib/phone-pair';
import { applyFisheyeToCanvas } from '@/lib/fisheye';
import {
    FlipHorizontal, Video, ZoomIn, ZoomOut,
    RotateCcw, RotateCw, Plus, X, ArrowUp, ArrowDown, Trash2, Printer, Aperture
} from 'lucide-react';

interface Event {
    id: string;
    name: string;
    slug: string;
    date: string;
    description: string;
    is_active: boolean;
    config: any;
}

type BoothStep = 'welcome' | 'select-template' | 'mirror' | 'capture' | 'review' | 'qr' | 'done';

interface BoothSettings {
    welcomeMessage: string;
    countdownSeconds: number;
    autoSnap: boolean;
    themeColor: string;
    /** preview: show the sheet with a Print button; instant: send it to the printer right away */
    printMode?: 'preview' | 'instant';
    /** Back to the welcome screen after this many seconds without a touch (0 = never) */
    idleResetSeconds?: number;
    /** Skip the review screen and go straight to the QR code */
    skipReview?: boolean;
    /** Open the print screen by itself once the photos are taken */
    autoPrint?: boolean;
    /** One tap takes every shot in a row */
    burstMode?: boolean;
    /** Copies a guest may print per session (0 = no limit) */
    maxPrintsPerSession?: number;
}

const DEFAULT_BOOTH_SETTINGS: BoothSettings = {
    welcomeMessage: '',
    countdownSeconds: 3,
    autoSnap: true,
    themeColor: '#6366f1',
};

// Helper to derive lighter/darker shades from a hex color
function hexToHSL(hex: string): { h: number; s: number; l: number } {
    const r = parseInt(hex.slice(1, 3), 16) / 255;
    const g = parseInt(hex.slice(3, 5), 16) / 255;
    const b = parseInt(hex.slice(5, 7), 16) / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let h = 0, s = 0;
    const l = (max + min) / 2;
    if (max !== min) {
        const d = max - min;
        s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
        switch (max) {
            case r: h = ((g - b) / d + (g < b ? 6 : 0)) / 6; break;
            case g: h = ((b - r) / d + 2) / 6; break;
            case b: h = ((r - g) / d + 4) / 6; break;
        }
    }
    return { h: Math.round(h * 360), s: Math.round(s * 100), l: Math.round(l * 100) };
}

/** Width / height of a template slot as it appears on the finished photo */
function slotAspect(tpl: any, index: number): number {
    const slot = tpl?.slots?.[index];
    if (!slot || !slot.width || !slot.height) return 3 / 2;
    return (slot.width / 100 * tpl.width) / (slot.height / 100 * tpl.height);
}

export default function PublicBoothPage() {
    const params = useParams();
    const [event, setEvent] = useState<Event | null>(null);
    const [loading, setLoading] = useState(true);
    const [templates, setTemplates] = useState<TemplateConfig[]>([]);
    const [boothSettings, setBoothSettings] = useState<BoothSettings>(DEFAULT_BOOTH_SETTINGS);

    // Booth flow state
    const [step, setStep] = useState<BoothStep>('welcome');
    const [selectedTemplate, setSelectedTemplate] = useState<TemplateConfig | null>(null);
    useTemplateFonts(selectedTemplate?.textElements);
    const [capturedPhotos, setCapturedPhotos] = useState<string[]>([]);
    const [currentSlotIndex, setCurrentSlotIndex] = useState(0);
    // Sub-state within the 'capture' step: live camera | counting down | previewing just-taken photo
    const [captureSubState, setCaptureSubState] = useState<'live' | 'countdown' | 'preview'>('live');
    const [countdown, setCountdown] = useState<number | null>(null);
    const [flashActive, setFlashActive] = useState(false);

    // Auto-keep: after a snap, photo auto-advances after AUTO_KEEP_MS unless retaken
    const [autoKeepProgress, setAutoKeepProgress] = useState(0);
    const autoKeepTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

    // QR / Upload state
    const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
    const [uploadingComposite, setUploadingComposite] = useState(false);
    const uploadQueue = useUploadQueue();

    // Resume any photos left in the queue from a previous session, and warn before closing with unsynced photos
    useEffect(() => { initUploadQueue(); }, []);
    useEffect(() => {
        if (uploadQueue.pending === 0) return;
        const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
        window.addEventListener('beforeunload', warn);
        return () => window.removeEventListener('beforeunload', warn);
    }, [uploadQueue.pending]);

    // Camera
    const videoRef = useRef<HTMLVideoElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const streamRef = useRef<MediaStream | null>(null);
    const [liveStream, setLiveStream] = useState<MediaStream | null>(null);
    const countdownRef = useRef<NodeJS.Timeout | null>(null);
    /** Bumped on every camera start so a slower, older start can't leave its stream running */
    const cameraGenRef = useRef(0);


    // Derived theme values
    const tc = boothSettings.themeColor || '#6366f1';
    const hsl = hexToHSL(tc);
    const themeGradient = `linear-gradient(135deg, ${tc}, hsl(${(hsl.h + 30) % 360}, ${hsl.s}%, ${hsl.l}%))`;
    const themeShadow = `0 10px 40px ${tc}40`;
    const themeBgSubtle = `linear-gradient(135deg, hsl(${hsl.h}, ${hsl.s}%, 8%) 0%, #030712 50%, hsl(${(hsl.h + 30) % 360}, ${Math.max(hsl.s - 20, 10)}%, 10%) 100%)`;

    // Camera Selection State
    const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
    const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
    const [isMirrored, setIsMirrored] = useState(true);
    const [zoom, setZoom] = useState(1);

    // Movable Photos State (for Review step)
    const [photoTransforms, setPhotoTransforms] = useState<any[]>([]);
    const [isDragging, setIsDragging] = useState(false);
    const [dragTarget, setDragTarget] = useState<number | null>(null);
    const [dragStart, setDragStart] = useState({ x: 0, y: 0, photoX: 0, photoY: 0 });
    const [contextMenu, setContextMenu] = useState<{ x: number, y: number, index: number } | null>(null);

    // Print designer state
    const [printView, setPrintView] = useState<'preview' | 'studio' | null>(null);
    const [printCompositeUrl, setPrintCompositeUrl] = useState<string | null>(null);
    const printSetup = React.useMemo(() => readPrintSetup(selectedTemplate?.print), [selectedTemplate]);
    const [generatingPrint, setGeneratingPrint] = useState(false);

    // Fisheye lens
    const [fisheyeEnabled, setFisheyeEnabled] = useState(false);
    // The lens view reports once it is really drawing; until then (or if it can't run) the plain camera stays visible
    const [fisheyeLive, setFisheyeLive] = useState(false);
    useEffect(() => { if (!fisheyeEnabled) setFisheyeLive(false); }, [fisheyeEnabled]);

    // Photo filters
    const [selectedFilter, setSelectedFilter] = useState('none');
    const FILTERS = [
        { id: 'none',   label: 'Original', css: 'none' },
        { id: 'glow',   label: 'Glow',     css: 'brightness(1.12) contrast(0.95) saturate(1.15)' },
        { id: 'golden', label: 'Golden',   css: 'sepia(0.25) saturate(1.5) brightness(1.08) contrast(1.05)' },
        { id: 'film',   label: 'Film',     css: 'sepia(0.2) contrast(1.15) saturate(0.85) brightness(1.02)' },
        { id: 'matte',  label: 'Matte',    css: 'contrast(0.82) saturate(0.8) brightness(1.12)' },
        { id: 'pop',    label: 'Pop',      css: 'saturate(1.9) contrast(1.15) brightness(1.03)' },
        { id: 'chrome', label: 'Chrome',   css: 'saturate(0.6) contrast(1.3) brightness(1.05)' },
        { id: 'sunset', label: 'Sunset',   css: 'sepia(0.45) saturate(1.8) contrast(1.05)' },
        { id: 'mono',   label: 'Mono',     css: 'grayscale(1) contrast(1.15) brightness(1.05)' },
        { id: 'noir',   label: 'Noir',     css: 'grayscale(1) contrast(1.5) brightness(0.8)' },
    ];

    // Load Devices
    useEffect(() => {
        const getDevices = async () => {
            try {
                // Ask for permission (device names stay hidden until then), then let the camera go again
                const probe = await navigator.mediaDevices.getUserMedia({ video: true });
                probe.getTracks().forEach(t => t.stop());
                const allDevices = await navigator.mediaDevices.enumerateDevices();
                const videoDevices = allDevices.filter(device => device.kind === 'videoinput');
                setDevices(videoDevices);

                // Load saved or default
                const savedId = localStorage.getItem('cameraInfo.deviceId');
                if (savedId && videoDevices.find(d => d.deviceId === savedId)) {
                    setSelectedDeviceId(savedId);
                } else if (videoDevices.length > 0) {
                    setSelectedDeviceId(videoDevices[0].deviceId);
                }
            } catch (err) {
                console.error('Error listing devices:', err);
            }
        };
        getDevices();
    }, []);

    const handleDeviceChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
        const newId = e.target.value;
        setSelectedDeviceId(newId);
        localStorage.setItem('cameraInfo.deviceId', newId);
    };

    useEffect(() => {
        if (params.slug) fetchEvent();
        return () => {
            stopCamera();
            if (countdownRef.current) clearTimeout(countdownRef.current);
        };
    }, [params.slug]);

    const fetchEvent = async () => {
        try {
            const { data, error } = await supabase
                .from('events')
                .select('*')
                .eq('slug', params.slug)
                .eq('is_active', true)
                .single();
            if (error) throw error;
            setEvent(data);

            // Load booth settings from config
            if (data.config?.boothSettings) {
                setBoothSettings(prev => ({ ...prev, ...data.config.boothSettings }));
            }

            // Load templates: event config → localStorage → preset fallback
            if (data.config?.templates && data.config.templates.length > 0) {
                setTemplates(data.config.templates);
            } else {
                const stored = localStorage.getItem(`templates_${data.id}`);
                if (stored) {
                    try {
                        const parsed = JSON.parse(stored);
                        if (parsed.length > 0) { setTemplates(parsed); return; }
                    } catch { }
                }
                // Fallback: use the 12 creative preset templates
                setTemplates(PRESET_TEMPLATES.map(p => ({ ...p, id: `preset_${p.name.replace(/\s+/g, '_').toLowerCase()}` })));
            }
        } catch (error) {
            console.error('Error:', error);
        } finally {
            setLoading(false);
        }
    };

    // ── Camera ─────────────────────────────────────────────────────────

    const startCamera = async () => {
        stopCamera(); // Ensure previous stream stops
        const gen = ++cameraGenRef.current;
        // A paired phone is the camera until it disconnects
        if (remoteRef.current) {
            streamRef.current = remoteRef.current;
            setLiveStream(remoteRef.current);
            if (videoRef.current) { videoRef.current.srcObject = remoteRef.current; videoRef.current.play().catch(() => { }); }
            return;
        }
        try {

            const constraints: MediaStreamConstraints = {
                video: {
                    width: { ideal: 1280 },
                    height: { ideal: 720 },
                    deviceId: selectedDeviceId ? { exact: selectedDeviceId } : undefined,
                    facingMode: selectedDeviceId ? undefined : 'user'
                },
                audio: false,
            };

            const stream = await navigator.mediaDevices.getUserMedia(constraints);
            if (gen !== cameraGenRef.current) {
                // A newer start (or a stop) happened while this one waited
                stream.getTracks().forEach(t => t.stop());
                return;
            }
            streamRef.current = stream;
            setLiveStream(stream);
            if (videoRef.current) {
                videoRef.current.srcObject = stream;
            }

        } catch (err) {
            if (gen !== cameraGenRef.current) return;
            console.error('Camera error:', err);
            alert('Could not access camera. Please allow camera permissions.');
        }
    };

    // Restart camera when device changes
    useEffect(() => {
        if ((step === 'mirror' || step === 'capture') && selectedDeviceId) {
            startCamera();
        }
    }, [selectedDeviceId]);

    // Re-attach stream when step changes (because video element remounts)
    useEffect(() => {
        if ((step === 'mirror' || step === 'capture') && streamRef.current) {
            if (videoRef.current) videoRef.current.srcObject = streamRef.current;
        }
    }, [step]);



    const stopCamera = () => {
        cameraGenRef.current++;
        // The phone's stream belongs to the pairing: stopping its tracks here would kill it for good
        if (streamRef.current && streamRef.current !== remoteRef.current) streamRef.current.getTracks().forEach(t => t.stop());
        streamRef.current = null;
        setLiveStream(null);
    };

    // A paired phone supplies the camera (null = it left: go back to the booth camera)
    const remoteRef = useRef<MediaStream | null>(null);
    const adoptRemoteStream = (remote: MediaStream | null) => {
        if (!remote) {
            remoteRef.current = null;
            if (step === 'mirror' || step === 'capture') startCamera();
            return;
        }
        cameraGenRef.current++;
        if (streamRef.current && streamRef.current !== remoteRef.current) streamRef.current.getTracks().forEach(t => t.stop());
        remoteRef.current = remote;
        streamRef.current = remote;
        setLiveStream(remote);
        setIsMirrored(false);
        if (videoRef.current) { videoRef.current.srcObject = remote; videoRef.current.play().catch(() => { }); }
    };
    const phoneCmdRef = useRef<(c: PhoneCmd) => void>(() => { });
    const phonePairing = usePhonePairing(adoptRemoteStream, (c) => phoneCmdRef.current(c));

    // Several slots can share one shot number and each shows the live camera: give every one of them the stream
    useEffect(() => {
        document.querySelectorAll<HTMLVideoElement>('video[data-booth-cam]').forEach(v => {
            if (liveStream && v.srcObject !== liveStream) { v.srcObject = liveStream; v.play().catch(() => { }); }
        });
    });

    // Callback ref to ensure video stream is attached instantly on mount/remount
    const setVideoRef = useCallback((node: HTMLVideoElement | null) => {
        videoRef.current = node;
        if (node && streamRef.current) {
            node.srcObject = streamRef.current;
            node.play().catch(() => { });
        }
    }, []);



    const takePhoto = useCallback(() => {
        if (!videoRef.current || !canvasRef.current || !selectedTemplate) return;
        const video = videoRef.current;
        const canvas = canvasRef.current;
        // No live picture (camera still starting or stopped): don't store an empty photo
        if (!video.videoWidth || !video.videoHeight) return;
        const activeFilter = FILTERS.find(f => f.id === selectedFilter)?.css || 'none';

        // 1. Calculate the Target Aspect Ratio (from Template Slot Grid)
        // Assuming uniform grid:
        const targetRatio = slotAspect(selectedTemplate, currentSlotIndex);

        // 2. Video Source Ratio
        const videoRatio = video.videoWidth / video.videoHeight;

        let sx = 0, sy = 0, sWidth = video.videoWidth, sHeight = video.videoHeight;

        // 3. Crop (Cover Logic)
        if (videoRatio > targetRatio) {
            // Video wider than slot
            sWidth = video.videoHeight * targetRatio;
            sx = (video.videoWidth - sWidth) / 2;
        } else {
            // Video tall/narrower than slot
            sHeight = video.videoWidth / targetRatio;
            sy = (video.videoHeight - sHeight) / 2;
        }

        canvas.width = sWidth;
        canvas.height = sHeight;

        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        if (isMirrored) {
            ctx.translate(canvas.width, 0);
            ctx.scale(-1, 1);
        }

        // Apply Zoom to source crop
        const zWidth = sWidth / zoom;
        const zHeight = sHeight / zoom;
        const zx = sx + (sWidth - zWidth) / 2;
        const zy = sy + (sHeight - zHeight) / 2;

        ctx.drawImage(video, zx, zy, zWidth, zHeight, 0, 0, canvas.width, canvas.height);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        // Filters are applied by hand: canvas `ctx.filter` is missing or ignored on Safari/iPad, which left saved photos unfiltered
        if (activeFilter !== 'none') applyCssFilterByHand(ctx, canvas.width, canvas.height, activeFilter);
        // Only when the live preview is really showing the lens, so the photo always matches what the guest saw
        if (fisheyeEnabled && fisheyeLive) applyFisheyeToCanvas(canvas);
        return canvas.toDataURL('image/jpeg', 0.95);
    }, [selectedTemplate, currentSlotIndex, isMirrored, zoom, selectedFilter, fisheyeEnabled, fisheyeLive]);

    // ── Step Handlers ──────────────────────────────────────────────────

    const handleSelectTemplate = async (tpl: TemplateConfig) => {
        setSelectedTemplate(tpl);
        setCapturedPhotos(new Array(tpl.slots.length).fill(null));
        setPhotoTransforms(tpl.slots.map((slot, i) => ({
            id: i,
            x: slot.x,
            y: slot.y,
            width: slot.width,
            height: slot.height,
            rotation: slot.rotation || 0,
            scale: 1,
            // Same layer as in the template; Bring to Front / Send to Back move it from there
            zIndex: slot.zIndex ?? 0
        })));
        setCurrentSlotIndex(shotGroups(tpl.slots)[0]?.[0] ?? 0);
        setCaptureSubState('live');
        setStep('mirror');
        await startCamera();
    };

    const handleMirrorReady = () => {
        setStep('capture');
        setCaptureSubState('live');
    };

    // ── One-by-One Capture ─────────────────────────────────────────────

    /**
     * handleSnapSlot — triggered by the "Snap!" button.
     * Runs a 3-2-1 countdown then captures the current slot.
     */
    // Always the newest takePhoto, so the filter and lens chosen on screen are the ones used when the timer fires
    const takePhotoRef = useRef<() => string | undefined>(() => undefined);
    useEffect(() => { takePhotoRef.current = takePhoto; });
    const snapWithCountdown = useCallback((seconds?: number) => {
        if (captureSubState !== 'live') return;
        setCaptureSubState('countdown');

        const cdSeconds = seconds ?? (boothSettings.countdownSeconds || 3);
        setCountdown(cdSeconds);

        let remaining = cdSeconds - 1;
        const tick = () => {
            if (remaining > 0) {
                setCountdown(remaining);
                remaining--;
                countdownRef.current = setTimeout(tick, 1000);
            } else {
                // Fire!
                setCountdown(null);
                setFlashActive(true);
                // Tracked like the countdown so Cancel during the flash still stops the capture
                countdownRef.current = setTimeout(() => {
                    const photo = takePhotoRef.current();
                    setFlashActive(false);
                    if (photo) {
                        setCapturedPhotos(prev => {
                            const next = [...prev];
                            groupOfSlot(shotGroups(selectedTemplate?.slots), currentSlotIndex).forEach(i => { next[i] = photo; });
                            return next;
                        });
                    }
                    // No picture came back (camera not ready): stay live so the guest can snap again
                    setCaptureSubState(photo ? 'preview' : 'live');
                }, 150);
            }
        };

        countdownRef.current = setTimeout(tick, 1000);
    }, [captureSubState, boothSettings.countdownSeconds, takePhoto, currentSlotIndex, selectedTemplate]);

    /** The Snap button. In burst mode the first tap also starts the run through every remaining shot. */
    const burstRef = useRef(false);
    const handleSnapSlot = useCallback(() => {
        if (boothSettings.burstMode) burstRef.current = true;
        snapWithCountdown();
    }, [boothSettings.burstMode, snapWithCountdown]);

    /**
     * handleKeepSlot — user happy with the current photo.
     * Advances to the next empty slot, or transitions to review.
     */
    const handleKeepSlot = useCallback(() => {
        if (!selectedTemplate) return;
        const groups = shotGroups(selectedTemplate.slots);
        const at = groups.findIndex(g => g.includes(currentSlotIndex));
        // The shot just kept counts as filled even if its state update hasn't landed yet
        const empty = (g: number[]) => !g.includes(currentSlotIndex) && g.some(i => !capturedPhotos[i]);
        const next = groups.slice(at + 1).find(empty) ?? groups.slice(0, Math.max(0, at)).find(empty);
        const nextIndex = next?.[0] ?? -1;
        if (nextIndex < 0) {
            // All done → review. Leaving 'preview' also stops the auto-keep timer.
            setCaptureSubState('live');
            setStep('review');
            stopCamera();
        } else {
            setCurrentSlotIndex(nextIndex);
            setCaptureSubState('live');
        }
    }, [selectedTemplate, currentSlotIndex, capturedPhotos]);

    /**
     * handleRetakeSlot — user wants to redo the current slot.
     * Clears just that slot and goes back to live camera.
     */
    const handleRetakeSlot = useCallback(() => {
        burstRef.current = false;
        if (countdownRef.current) clearTimeout(countdownRef.current);
        // Cancel any in-progress auto-keep timer
        if (autoKeepTimerRef.current) {
            clearInterval(autoKeepTimerRef.current);
            autoKeepTimerRef.current = null;
        }
        setAutoKeepProgress(0);
        setCapturedPhotos(prev => {
            const next = [...prev];
            groupOfSlot(shotGroups(selectedTemplate?.slots), currentSlotIndex).forEach(i => { next[i] = ''; });
            return next;
        });
        setCountdown(null);
        setCaptureSubState('live');
    }, [currentSlotIndex, selectedTemplate]);

    /** Auto-keep: once a photo is in preview, auto-advance after 2.5s */
    const AUTO_KEEP_MS = 10000;
    useEffect(() => {
        if (captureSubState !== 'preview' || step !== 'capture') {
            if (autoKeepTimerRef.current) {
                clearInterval(autoKeepTimerRef.current);
                autoKeepTimerRef.current = null;
            }
            setAutoKeepProgress(0);
            return;
        }
        let elapsed = 0;
        const TICK = 50;
        // In a burst the photo only flashes up briefly before the next shot
        const keepAfter = burstRef.current ? 1200 : AUTO_KEEP_MS;
        autoKeepTimerRef.current = setInterval(() => {
            elapsed += TICK;
            const pct = Math.min(100, (elapsed / keepAfter) * 100);
            setAutoKeepProgress(pct);
            if (elapsed >= keepAfter) {
                clearInterval(autoKeepTimerRef.current!);
                autoKeepTimerRef.current = null;
                setAutoKeepProgress(0);
                handleKeepSlot();
            }
        }, TICK);
        return () => {
            if (autoKeepTimerRef.current) clearInterval(autoKeepTimerRef.current);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [captureSubState, currentSlotIndex, step]);

    // Burst: each new shot counts down by itself (2 seconds) until every photo is taken
    useEffect(() => {
        if (!burstRef.current || step !== 'capture' || captureSubState !== 'live') return;
        const t = setTimeout(() => snapWithCountdown(2), 400);
        return () => clearTimeout(t);
    }, [step, captureSubState, currentSlotIndex, snapWithCountdown]);
    useEffect(() => { if (step !== 'capture') burstRef.current = false; }, [step]);

    // ── Paired phone as remote: it sees what the booth is doing and can press the buttons ──
    // The booth stays in charge: a command only counts in the phase it belongs to, so double taps do nothing.
    phoneCmdRef.current = (c) => {
        if (c === 'start' && step === 'mirror') handleMirrorReady();
        else if (c === 'shutter' && step === 'capture' && captureSubState === 'live' && remoteReady) handleSnapSlot();
        else if (c === 'retake' && step === 'capture' && captureSubState === 'preview') handleRetakeSlot();
        else if (c === 'keep' && step === 'capture' && captureSubState === 'preview') handleKeepSlot();
    };
    const phonePhase: BoothPhase = step === 'mirror' ? 'ready'
        : step === 'capture' ? captureSubState
        : (step === 'review' || step === 'qr' || step === 'done') ? 'done'
        : 'pick-template';
    const phoneGroups = selectedTemplate ? shotGroups(selectedTemplate.slots) : [];
    const phoneShot = Math.max(1, phoneGroups.findIndex(g => g.includes(currentSlotIndex)) + 1);
    const phoneAspect = selectedTemplate ? slotAspect(selectedTemplate, currentSlotIndex) : 1.5;
    const sendPhoneUi = phonePairing.sendUi;
    // A phone stream starts small and sharpens over the first seconds: only allow the shutter once it is big enough
    const [remoteReady, setRemoteReady] = useState(true);
    useEffect(() => {
        if (!liveStream || liveStream !== remoteRef.current) { setRemoteReady(true); return; }
        const since = Date.now();
        const t = setInterval(() => {
            const v = videoRef.current;
            // Sharp enough, or give up waiting after 8s (weak network or small camera): a lower-quality photo beats no photo
            setRemoteReady(!!v && (Math.min(v.videoWidth, v.videoHeight) >= 480 || Date.now() - since > 8000));
        }, 500);
        return () => clearInterval(t);
    }, [liveStream]);
    useEffect(() => {
        sendPhoneUi({ type: 'ui', phase: phonePhase, count: countdown, shot: phoneShot, total: phoneGroups.length || 1, aspect: phoneAspect, zoom, mirrored: isMirrored, ready: remoteReady });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [phonePhase, countdown, phoneShot, phoneGroups.length, phoneAspect, zoom, isMirrored, remoteReady, sendPhoneUi]);

    /** Full retake from the review screen — goes back to slot 0. */
    const handleRetake = async () => {
        setCapturedPhotos([]);
        setCurrentSlotIndex(shotGroups(selectedTemplate?.slots)[0]?.[0] ?? 0);
        setCaptureSubState('live');
        setDownloadUrl(null);
        setStep('capture');
        await startCamera();
    };

    // ── Generate Composite + Upload + QR ───────────────────────────────

    const handleConfirmAndGenerateQR = async () => {
        const url = downloadUrl ?? await queueDigitalCopy();
        if (url) {
            setDownloadUrl(url);
            setStep('qr');
        }
    };

    /** A printed souvenir always comes with a digital copy, so the guest still gets the QR */
    const handleOpenPrintPicker = async () => {
        // Clear the last guest's photo first, or the print screen opens with it while the new one renders
        setPrintCompositeUrl(null);
        setGeneratingPrint(true);
        setPrintView('preview');
        const [digitalUrl, compositeDataUrl] = await Promise.all([
            downloadUrl ?? queueDigitalCopy({ fallbackDownload: false }),
            generateComposite(),
        ]);
        if (digitalUrl) setDownloadUrl(digitalUrl);
        setPrintCompositeUrl(compositeDataUrl);
        setGeneratingPrint(false);
    };

    // ── Session lifecycle ─────────────────────────────────────────────

    /** Copies this guest has printed; the event can cap it */
    const [printsUsed, setPrintsUsed] = useState(0);
    const printLimit = boothSettings.maxPrintsPerSession ?? 0;
    const printsLeft = printLimit > 0 ? Math.max(0, printLimit - printsUsed) : undefined;

    /** Back to the start for the next guest: stops the camera and every timer, clears the last guest's photos */
    const resetSession = useCallback(() => {
        burstRef.current = false;
        if (countdownRef.current) clearTimeout(countdownRef.current);
        if (autoKeepTimerRef.current) { clearInterval(autoKeepTimerRef.current); autoKeepTimerRef.current = null; }
        stopCamera();
        setCountdown(null);
        setFlashActive(false);
        setAutoKeepProgress(0);
        setCaptureSubState('live');
        setCapturedPhotos([]);
        setCurrentSlotIndex(0);
        setSelectedTemplate(null);
        setDownloadUrl(null);
        setPrintView(null);
        setPrintCompositeUrl(null);
        setContextMenu(null);
        setPrintsUsed(0);
        setStep('welcome');
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Idle reset: a guest who walks away doesn't leave their photos (or a half-finished session) on screen
    const idleSeconds = boothSettings.idleResetSeconds ?? 60;
    useEffect(() => {
        // Never mid-countdown, and the welcome screen is already the idle state
        if (!idleSeconds || step === 'welcome' || captureSubState === 'countdown' || generatingPrint) return;
        let timer = setTimeout(resetSession, idleSeconds * 1000);
        const bump = () => { clearTimeout(timer); timer = setTimeout(resetSession, idleSeconds * 1000); };
        const events = ['pointerdown', 'keydown', 'touchstart'] as const;
        events.forEach(ev => window.addEventListener(ev, bump, { passive: true }));
        return () => { clearTimeout(timer); events.forEach(ev => window.removeEventListener(ev, bump)); };
    }, [idleSeconds, step, captureSubState, generatingPrint, resetSession]);

    // Skip review / print automatically: carry on by themselves once every photo is taken
    const autoAdvancedRef = useRef(false);
    useEffect(() => {
        if (step !== 'review') { autoAdvancedRef.current = false; return; }
        if (autoAdvancedRef.current || !(boothSettings.skipReview || boothSettings.autoPrint)) return;
        autoAdvancedRef.current = true;
        // Let the review screen mount first so the composite renders from the final photos
        const t = setTimeout(() => {
            if (boothSettings.autoPrint && printsLeft !== 0) void handleOpenPrintPicker();
            else void handleConfirmAndGenerateQR();
        }, 300);
        return () => clearTimeout(t);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [step, boothSettings.skipReview, boothSettings.autoPrint]);

    // Operator panel (press and hold the footer)
    const [operatorOpen, setOperatorOpen] = useState(false);
    const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const startHold = () => { holdTimer.current = setTimeout(() => setOperatorOpen(true), 2000); };
    const endHold = () => { if (holdTimer.current) clearTimeout(holdTimer.current); };



    /**
     * Renders the digital copy and hands it to the background upload queue.
     * The photo id is generated here, so the QR link is valid immediately —
     * /download/[id] shows a "preparing" state until the queue finishes syncing.
     */
    const queueDigitalCopy = async ({ fallbackDownload = true }: { fallbackDownload?: boolean } = {}) => {
        if (!selectedTemplate || !event) return null;
        setUploadingComposite(true);

        let compositeDataUrl: string | null = null;
        try {
            // Digital copies don't need print resolution: 3x @ 0.85 is ~4x smaller than 4x @ 0.95
            compositeDataUrl = await generateComposite({ scale: 3, quality: 0.85 });
            if (!compositeDataUrl) throw new Error('Failed to generate composite');

            const full = await (await fetch(compositeDataUrl)).blob();
            const thumb = await makeThumbnail(full).catch(() => null);
            const id = newPhotoId();

            await enqueuePhoto({ id, eventId: event.id, eventSlug: event.slug, full, thumb });
            return `${window.location.origin}/download/${id}`;
        } catch (err) {
            console.error('Error queueing digital copy:', err);
            if (compositeDataUrl && fallbackDownload) handleFallbackDownload(compositeDataUrl);
            return null;
        } finally {
            setUploadingComposite(false);
        }
    };

const handleFallbackDownload = (dataUrl: string) => {
        const link = document.createElement('a');
        link.download = `snapwrap-${Date.now()}.jpg`;
        link.href = dataUrl;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setStep('done');
    };

    /** Layers of everything on the template, so a photo can go above or below the artwork too */
    const allLayerZ = () => [
        ...photoTransforms.map(p => p.zIndex ?? 0),
        ...(selectedTemplate?.stickers || []).map(x => x.zIndex ?? 0),
        ...(selectedTemplate?.textElements || []).map(x => x.zIndex ?? 0),
        ...((selectedTemplate?.shapes || []) as { zIndex?: number }[]).map(x => x.zIndex ?? 0),
    ];

    const generateComposite = async (opts: { scale?: number; quality?: number } = {}): Promise<string | null> => {
        if (!selectedTemplate) { return null; }

        // Canvas can't draw a web font that hasn't loaded yet; wait for the template's fonts first
        await loadTextFonts(selectedTemplate.textElements || []);

        const compositeCanvas = document.createElement('canvas');
        // High resolution output (print default), but never past ~16 MP: iPad/iPhone canvases fail above that
        const SCALE = Math.min(opts.scale ?? 4, Math.sqrt(16_000_000 / Math.max(1, selectedTemplate.width * selectedTemplate.height)));
        const W = Math.round(selectedTemplate.width * SCALE);
        const H = Math.round(selectedTemplate.height * SCALE);

        compositeCanvas.width = W;
        compositeCanvas.height = H;
        const ctx = compositeCanvas.getContext('2d');
        if (!ctx) { return null; }

        // Helper to load an image
        const loadImage = (src: string): Promise<HTMLImageElement> => {
            return new Promise((res, rej) => {
                const img = new window.Image();
                img.crossOrigin = 'anonymous';
                img.onload = () => res(img);
                img.onerror = rej;
                img.src = src;
            });
        };

        try {
            // ── 1. Background ────────────────────────────────────────────
            let bgImage: HTMLImageElement | null = null;
            if (selectedTemplate.backgroundImage) {
                try { bgImage = await loadImage(selectedTemplate.backgroundImage); } catch { /* fall back to the colour */ }
            }
            drawTemplateBackground(ctx, selectedTemplate, W, H, bgImage);

            // ── 2. Unified Z-Index Sorted Rendering ──────────────────────
            // Uses direct zIndex values from the template (same as TemplateVisualizer/TemplateDesigner)

            interface RenderItem {
                type: 'slot' | 'sticker' | 'text' | 'shape';
                zIndex: number;
                data: any;
                slotIndex?: number;
            }

            const renderList: RenderItem[] = [];

            // Add photo slots
            selectedTemplate.slots.forEach((slot, i) => {
                renderList.push({ type: 'slot', zIndex: photoTransforms[i]?.zIndex ?? slot.zIndex ?? 0, data: slot, slotIndex: i });
            });

            // Add stickers
            (selectedTemplate.stickers || []).forEach(sticker => {
                renderList.push({ type: 'sticker', zIndex: sticker.zIndex ?? 0, data: sticker });
            });

            // Add text elements
            (selectedTemplate.textElements || []).forEach(txt => {
                renderList.push({ type: 'text', zIndex: txt.zIndex ?? 0, data: txt });
            });

            // Add shapes
            (selectedTemplate.shapes || []).forEach((shp: any) => {
                renderList.push({ type: 'shape', zIndex: shp.zIndex ?? 0, data: shp });
            });

            // Sort by z-index (lowest first = painted first = behind)
            renderList.sort((a, b) => a.zIndex - b.zIndex);

            // Draw each element in z-order
            for (const item of renderList) {
                if (item.type === 'slot') {
                    const i = item.slotIndex!;
                    const transform = photoTransforms[i];
                    if (!transform) continue;
                    const slot = item.data;
                    const photoSrc = capturedPhotos[i];

                    // Scaling grows the photo around its centre, as on the review screen
                    const baseW = (transform.width / 100) * W;
                    const baseH = (transform.height / 100) * H;
                    const sw = baseW * (transform.scale || 1);
                    const sh = baseH * (transform.scale || 1);
                    const cx = (transform.x / 100) * W + baseW / 2;
                    const cy = (transform.y / 100) * H + baseH / 2;
                    const angle = ((transform.rotation || 0) * Math.PI) / 180;
                    const isCircleSlot = slot.clipShape === 'circle';
                    // Corners and border in template pixels, like the designer (a slot may override the corners)
                    const radius = isCircleSlot ? 0 : (slot.borderRadius ?? selectedTemplate.borderRadius ?? 0) * SCALE;
                    const slotPath = () => {
                        ctx.beginPath();
                        if (isCircleSlot) ctx.ellipse(0, 0, sw / 2, sh / 2, 0, 0, Math.PI * 2);
                        else ctx.roundRect(-sw / 2, -sh / 2, sw, sh, radius);
                    };

                    ctx.save();
                    ctx.translate(cx, cy);
                    ctx.rotate(angle);

                    // Draw slot background (black placeholder)
                    slotPath();
                    ctx.fillStyle = '#000000';
                    ctx.fill();

                    // Draw captured photo if available
                    if (photoSrc) {
                        slotPath();
                        ctx.clip();

                        const img = await loadImage(photoSrc);
                        const imgAspect = img.width / img.height;
                        const slotAspect = sw / sh;
                        let drawSW = img.width, drawSH = img.height;
                        let drawSX = 0, drawSY = 0;

                        if (imgAspect > slotAspect) {
                            drawSW = img.height * slotAspect;
                            drawSX = (img.width - drawSW) / 2;
                        } else {
                            drawSH = img.width / slotAspect;
                            drawSY = (img.height - drawSH) / 2;
                        }

                        ctx.drawImage(img, drawSX, drawSY, drawSW, drawSH, -sw / 2, -sh / 2, sw, sh);
                    }

                    ctx.restore();

                    // Draw slot border (outside clip)
                    if (selectedTemplate.borderWidth > 0) {
                        ctx.save();
                        ctx.translate(cx, cy);
                        ctx.rotate(angle);
                        ctx.strokeStyle = selectedTemplate.borderColor;
                        ctx.lineWidth = selectedTemplate.borderWidth * SCALE;
                        slotPath();
                        ctx.stroke();
                        ctx.restore();
                    }

                } else if (item.type === 'sticker') {
                    const stk = item.data;
                    try {
                        const img = await loadImage(stk.src);
                        drawSticker(ctx, img, stk, (stk.x / 100) * W, (stk.y / 100) * H, SCALE);
                    } catch (e) {
                        console.warn('Failed to load sticker:', stk.src, e);
                    }

                } else if (item.type === 'shape') {
                    const shp = item.data;
                    const sx = (shp.x / 100) * W;
                    const sy = (shp.y / 100) * H;
                    const sw = (shp.width / 100) * W;
                    const sh = (shp.height / 100) * H;
                    ctx.save();
                    ctx.translate(sx + sw / 2, sy + sh / 2);
                    ctx.rotate(((shp.rotation || 0) * Math.PI) / 180);
                    ctx.globalAlpha = shp.opacity ?? 1;
                    if (shp.shapeType === 'rect') {
                        ctx.beginPath();
                        ctx.roundRect(-sw / 2, -sh / 2, sw, sh, (shp.borderRadius || 0) * SCALE);
                        ctx.fillStyle = shp.fillColor;
                        ctx.fill();
                        if (shp.strokeWidth) { ctx.strokeStyle = shp.strokeColor; ctx.lineWidth = shp.strokeWidth * SCALE; ctx.stroke(); }
                    } else if (shp.shapeType === 'circle') {
                        ctx.beginPath();
                        ctx.ellipse(0, 0, sw / 2, sh / 2, 0, 0, Math.PI * 2);
                        ctx.fillStyle = shp.fillColor;
                        ctx.fill();
                        if (shp.strokeWidth) { ctx.strokeStyle = shp.strokeColor; ctx.lineWidth = shp.strokeWidth * SCALE; ctx.stroke(); }
                    } else if (shp.shapeType === 'triangle') {
                        ctx.beginPath();
                        ctx.moveTo(0, -sh / 2);
                        ctx.lineTo(sw / 2, sh / 2);
                        ctx.lineTo(-sw / 2, sh / 2);
                        ctx.closePath();
                        ctx.fillStyle = shp.fillColor;
                        ctx.fill();
                        if (shp.strokeWidth) { ctx.strokeStyle = shp.strokeColor; ctx.lineWidth = shp.strokeWidth * SCALE; ctx.stroke(); }
                    } else if (shp.shapeType === 'star') {
                        const outerR = Math.max(sw, sh) / 2;
                        const innerR = outerR * 0.4;
                        ctx.beginPath();
                        for (let pi = 0; pi < 10; pi++) {
                            const angle = (pi * Math.PI) / 5 - Math.PI / 2;
                            const r = pi % 2 === 0 ? outerR : innerR;
                            pi === 0 ? ctx.moveTo(Math.cos(angle) * r, Math.sin(angle) * r) : ctx.lineTo(Math.cos(angle) * r, Math.sin(angle) * r);
                        }
                        ctx.closePath();
                        ctx.fillStyle = shp.fillColor;
                        ctx.fill();
                        if (shp.strokeWidth) { ctx.strokeStyle = shp.strokeColor; ctx.lineWidth = shp.strokeWidth * SCALE; ctx.stroke(); }
                    } else if (shp.shapeType === 'line') {
                        ctx.beginPath();
                        ctx.moveTo(-sw / 2, 0);
                        ctx.lineTo(sw / 2, 0);
                        ctx.strokeStyle = shp.strokeColor || shp.fillColor;
                        ctx.lineWidth = Math.max(2, shp.strokeWidth || 2) * SCALE;
                        ctx.lineCap = 'round';
                        ctx.stroke();
                    }
                    ctx.restore();

                } else if (item.type === 'text') {
                    const txt = item.data;
                    drawTextElement(ctx, txt, (txt.x / 100) * W, (txt.y / 100) * H, SCALE);
                }
            }

            // ── 3. Global Overlays ──────────────────────────────────────
            // Template outer border
            if (selectedTemplate.borderWidth > 0) {
                ctx.strokeStyle = selectedTemplate.borderColor;
                ctx.lineWidth = selectedTemplate.borderWidth * SCALE * 2;
                const outerRadius = (selectedTemplate.borderRadius) * SCALE;
                ctx.beginPath();
                ctx.roundRect(0, 0, W, H, outerRadius);
                ctx.stroke();
            }

            // Watermark
            if (selectedTemplate.watermarkText) {
                const wmFontSize = 10 * SCALE;
                ctx.font = `bold ${wmFontSize}px sans-serif`;
                ctx.fillStyle = 'rgba(0,0,0,0.3)';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'bottom';
                ctx.fillText(selectedTemplate.watermarkText.toUpperCase(), W / 2, H - (10 * SCALE));
            }

            return compositeCanvas.toDataURL('image/jpeg', opts.quality ?? 0.95);
        } catch (err) {
            console.error('Error in generateComposite:', err);
            return null;
        }
    };

    // ── Review Drag Logic ───────────────────────────────────────────
    const startPhotoDrag = (e: React.MouseEvent, index: number) => {
        if (step !== 'review') return;
        e.preventDefault();
        setIsDragging(true);
        setDragTarget(index);
        const transform = photoTransforms[index];
        setDragStart({
            x: e.clientX,
            y: e.clientY,
            photoX: transform.x,
            photoY: transform.y
        });
        
        // Bring to front on click
        const maxZ = Math.max(...photoTransforms.map(p => p.zIndex || 0), 10);
        updatePhotoTransform(index, { zIndex: maxZ + 1 });
    };

    const handleWorkspaceMouseMove = (e: React.MouseEvent) => {
        if (!isDragging || dragTarget === null) return;
        
        const deltaX = ((e.clientX - dragStart.x) / window.innerWidth) * 100;
        const deltaY = ((e.clientY - dragStart.y) / window.innerHeight) * 100;
        
        updatePhotoTransform(dragTarget, {
            x: dragStart.photoX + deltaX,
            y: dragStart.photoY + deltaY
        });
    };

    const handleWorkspaceMouseUp = () => {
        setIsDragging(false);
        setDragTarget(null);
    };

    const updatePhotoTransform = (index: number, updates: any) => {
        setPhotoTransforms(prev => prev.map((p, i) => i === index ? { ...p, ...updates } : p));
    };

    const handlePhotoContextMenu = (e: React.MouseEvent, index: number) => {
        e.preventDefault();
        setContextMenu({ x: e.clientX, y: e.clientY, index });
    };

    // ── Loading / Error ──────────────────────────────────────────────

    if (loading) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-gray-950 text-white">
                <div className="text-center">
                    <div className="w-12 h-12 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
                    <p className="text-gray-400">Loading event...</p>
                </div>
            </div>
        );
    }

    if (!event) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-gray-950 text-white">
                <div className="text-center max-w-md px-6">
                    <div className="w-16 h-1 bg-white/10 mx-auto mb-8 rounded-full" />
                    <h1 className="text-2xl font-black uppercase tracking-widest mb-2">Access Denied</h1>
                    <p className="text-gray-400">This event may have ended or the link is incorrect.</p>
                </div>
            </div>
        );
    }

    // ── Render ────────────────────────────────────────────────────────

    return (
        <div className="h-screen bg-gray-950 text-white relative overflow-hidden">
            {/* Subtle gradient bg */}
            <div className="fixed inset-0 pointer-events-none" style={{ background: themeBgSubtle }} />

            {/* Flash effect */}
            {flashActive && (
                <div className="fixed inset-0 z-50 bg-white pointer-events-none" style={{ animation: 'flash 0.3s ease-out' }} />
            )}

            <canvas ref={canvasRef} className="hidden" />

            <style jsx>{`
                @keyframes flash {
                    0% { opacity: 1; }
                    100% { opacity: 0; }
                }
                @keyframes slideUp {
                    from { opacity: 0; transform: translateY(30px); }
                    to { opacity: 1; transform: translateY(0); }
                }
                @keyframes countPulse {
                    0% { transform: scale(0.5); opacity: 0; }
                    50% { transform: scale(3); opacity: 1; }
                    100% { transform: scale(1); opacity: 1; }
                }
                @keyframes qrGlow {
                    0%, 100% { box-shadow: 0 0 20px ${tc}50; }
                    50% { box-shadow: 0 0 40px ${tc}90; }
                }
                .animate-slideUp { animation: slideUp 0.6s ease-out; }
                .animate-countPulse { animation: countPulse 0.8s ease-out; }
                .animate-qrGlow { animation: qrGlow 2s ease-in-out infinite; }
            `}</style>

            <div className="relative z-10 h-full flex flex-col overflow-y-auto">
                {/* ── STEP: Welcome ─────────────────────────────────────── */}
                {step === 'welcome' && (
                    <div className="flex-1 flex items-center justify-center px-6 animate-slideUp">
                        <div className="text-center max-w-2xl">
                            <div className="mb-8 flex justify-center">
                                <div className="w-16 h-1 w-24 bg-white/10 rounded-full" />
                            </div>
                            <h1
                                className="text-5xl md:text-6xl font-bold mb-4 bg-clip-text text-transparent"
                                style={{ backgroundImage: themeGradient }}
                            >
                                {event.name}
                            </h1>
                            {boothSettings.welcomeMessage && (
                                <p className="text-2xl text-gray-300 mb-4 font-medium">
                                    {boothSettings.welcomeMessage}
                                </p>
                            )}
                            <p className="text-xl text-gray-400 mb-2">
                                {new Date(event.date).toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
                            </p>
                            {event.description && (
                                <p className="text-gray-500 mb-8 max-w-md mx-auto">{event.description}</p>
                            )}

                            <button
                                onClick={() => setStep(templates.length > 0 ? 'select-template' : 'capture')}
                                className="px-12 py-5 text-xl font-bold rounded-2xl text-white shadow-xl transition-all hover:scale-105 active:scale-95"
                                style={{ background: themeGradient, boxShadow: themeShadow }}
                            >
                                Start Photo Booth →
                            </button>

                            <div className="mt-20 grid grid-cols-3 gap-12 text-center max-w-xl mx-auto">
                                <div className="space-y-3">
                                    <p className="text-[10px] font-black text-white uppercase tracking-[0.3em]">01. Protocol</p>
                                    <p className="text-[10px] font-bold text-neutral-500 uppercase tracking-widest">Select Layout</p>
                                </div>
                                <div className="space-y-3">
                                    <p className="text-[10px] font-black text-white uppercase tracking-[0.3em]">02. Execute</p>
                                    <p className="text-[10px] font-bold text-neutral-500 uppercase tracking-widest">Capture Phase</p>
                                </div>
                                <div className="space-y-3">
                                    <p className="text-[10px] font-black text-white uppercase tracking-[0.3em]">03. Distribute</p>
                                    <p className="text-[10px] font-bold text-neutral-500 uppercase tracking-widest">Digital Transfer</p>
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                {/* ── STEP: Select Template ─────────────────────────────── */}
                {step === 'select-template' && (
                    <div className="flex-1 flex flex-col px-6 py-12 animate-slideUp">
                        <div className="text-center mb-10">
                            <h2 className="text-3xl font-bold mb-2">Choose Your Layout</h2>
                            <p className="text-gray-400">Pick a template for your photos</p>
                        </div>

                        <div className="flex-1 flex items-center justify-center">
                            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6 max-w-5xl">
                                {templates.map((tpl) => (
                                    <button
                                        key={tpl.id}
                                        onClick={() => handleSelectTemplate(tpl)}
                                        className="group p-4 rounded-2xl border-2 border-white/10 bg-white/5 hover:bg-white/10 transition-all hover:scale-105 active:scale-95"
                                        style={{ '--hover-border': `${tc}80` } as any}
                                        onMouseEnter={(e) => (e.currentTarget.style.borderColor = `${tc}80`)}
                                        onMouseLeave={(e) => (e.currentTarget.style.borderColor = 'rgba(255,255,255,0.1)')}
                                    >
                                        <div className="flex justify-center mb-3">
                                            <TemplatePreview template={tpl} width={140} />
                                        </div>
                                        <p className="font-semibold text-sm text-white">{tpl.name}</p>
                                        <p className="text-xs text-gray-500">
                                            {tpl.slots.length} photo{tpl.slots.length !== 1 ? 's' : ''}
                                        </p>
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div className="text-center mt-8">
                            <button onClick={() => setStep('welcome')} className="text-gray-500 hover:text-white transition-colors text-sm">
                                ← Back
                            </button>
                        </div>
                    </div>
                )}

                {/* ── STEP: Mirror (Preparation) ────────────────────────── */}
                {step === 'mirror' && (
                    <div className="flex-1 flex flex-col items-center justify-center px-6 py-8 short:px-3 short:py-2 animate-slideUp">
                        <div className="w-full max-w-2xl text-center mb-8 short:hidden">
                            <h2 className="text-4xl font-black text-white uppercase tracking-tight mb-3">Calibration Phase</h2>
                            <p className="text-[11px] font-black text-neutral-500 uppercase tracking-[0.3em]">Adjust your position and verify optical feed</p>
                        </div>

                        <div className="relative w-full max-w-2xl aspect-video short:w-auto short:h-[62dvh] short:max-w-full rounded-2xl overflow-hidden bg-black border-2 border-white/10 shadow-2xl">
                            <video
                                ref={videoRef}
                                autoPlay
                                playsInline
                                muted
                                className="w-full h-full object-cover"
                                style={{ transform: `${isMirrored ? 'scaleX(-1)' : ''} scale(${zoom})` }}
                            />

                            {/* Camera Switcher */}
                            {devices.length > 0 && (
                                <div className="absolute top-4 right-4 z-20">
                                    <select
                                        className="bg-black/50 backdrop-blur-md border border-white/20 rounded-full px-4 py-2 text-sm text-white focus:outline-none hover:bg-black/70 cursor-pointer appearance-none text-center"
                                        value={selectedDeviceId}
                                        onChange={handleDeviceChange}
                                        title="Switch Camera"
                                    >
                                        {devices.map((d, i) => (
                                            <option key={d.deviceId} value={d.deviceId} className="bg-gray-900">
                                                {d.label || `Camera ${i + 1}`}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            )}

                            {/* Mirror Toggle Button */}
                            <div className="absolute top-4 left-4 z-20 flex gap-2">
                                <button
                                    onClick={() => setIsMirrored(!isMirrored)}
                                    className="bg-black/50 backdrop-blur-md border border-white/20 rounded-full p-3 text-white hover:bg-black/70 transition-all flex items-center justify-center group"
                                    title={isMirrored ? "Disable Mirror" : "Enable Mirror"}
                                >
                                    {isMirrored ? (
                                        <FlipHorizontal size={18} className="group-hover:scale-110 transition-transform" />
                                    ) : (
                                        <Video size={18} className="group-hover:scale-110 transition-transform" />
                                    )}
                                </button>
                                <PhoneCameraPanel pairing={phonePairing} />
                            </div>
                        </div>

                        <div className="mt-8 short:mt-2 flex gap-4">
                            <button
                                onClick={() => { setStep('select-template'); stopCamera(); }}
                                className="px-6 py-3 rounded-xl border border-white/20 text-gray-400 hover:text-white hover:bg-white/10 transition-all text-sm"
                            >
                                ← Back
                            </button>

                            <button
                                onClick={handleMirrorReady}
                                className="px-16 py-6 rounded-full text-white font-black text-sm uppercase tracking-[0.4em] shadow-2xl transition-all hover:scale-105 active:scale-95 flex items-center gap-4"
                                style={{ background: themeGradient, boxShadow: themeShadow }}
                            >
                                Initiate Sequence
                            </button>
                        </div>
                    </div>
                )}

                {/* ── STEP: Capture (One-by-One) ────────────────────────── */}
                {step === 'capture' && selectedTemplate && (() => {
                    const W = selectedTemplate.width;
                    const H = selectedTemplate.height;

                    return (
                        <div className="flex-1 flex flex-col items-center justify-center px-6 py-8 short:grid short:grid-cols-[auto_minmax(12rem,1fr)] short:auto-rows-min short:content-start short:justify-center short:gap-x-3 short:gap-y-2 short:p-2 short:h-dvh short:overflow-y-auto short:[&>*]:col-start-2">
                            {/* Header + progress bar */}
                            <div className="w-full max-w-2xl mb-4 short:hidden">
                                <div className="flex items-center justify-between mb-2">
                                    <h2 className="text-[11px] font-black text-white uppercase tracking-[0.3em]">
                                        Sequence <span style={{ color: tc }}>{shotGroups(selectedTemplate.slots).findIndex(g => g.includes(currentSlotIndex)) + 1}</span> / {shotGroups(selectedTemplate.slots).length}
                                    </h2>
                                    <span className="text-[9px] font-black text-neutral-500 uppercase tracking-widest">
                                        {captureSubState === 'countdown' ? 'Arming System...' : captureSubState === 'preview' ? 'Verify Capture' : 'Ready for Input'}
                                    </span>
                                </div>
                                <div className="flex gap-2">
                                    {shotGroups(selectedTemplate.slots).map((g, n) => { const i = g[0]; return (
                                        <div
                                            key={n}
                                            className="h-2 flex-1 rounded-full transition-all duration-500"
                                            style={{
                                                background: capturedPhotos[i]
                                                    ? themeGradient
                                                    : i === currentSlotIndex
                                                        ? `${tc}50`
                                                        : 'rgba(255,255,255,0.1)',
                                            }}
                                        />
                                    ); })}
                                </div>
                            </div>

                            {/* Camera / Template viewport — capped at 70vh so action bar is always visible */}
                            <div
                                className="relative overflow-hidden bg-black shadow-2xl mx-auto [--cap-h:min(70vh,800px)] short:[--cap-h:calc(100dvh-16px)] short:col-start-1! short:row-start-1 short:row-span-[20] short:self-start short:w-[calc(var(--cap-h)*var(--cap-r))]! short:max-w-[56vw]"
                                style={{
                                    borderColor: captureSubState === 'preview' ? tc : (selectedTemplate.borderColor || 'rgba(255,255,255,0.1)'),
                                    boxShadow: captureSubState === 'preview' ? `0 0 40px ${tc}40` : undefined,
                                    aspectRatio: `${W} / ${H}`,
                                    // Width is the limit, height follows from the ratio: clamping one without the other would stretch the template
                                    ['--cap-r' as string]: W / H,
                                    width: 'min(100%, calc(var(--cap-h) * var(--cap-r)))',
                                    height: 'auto',
                                    borderRadius: `${selectedTemplate.borderRadius}px`,
                                    borderWidth: `${selectedTemplate.borderWidth || 0}px`,
                                    borderStyle: 'solid',
                                    containerType: 'inline-size',
                                }}
                            >
                                {/* Background */}
                                <div
                                    className="absolute inset-0 w-full h-full"
                                    style={{
                                        background: selectedTemplate.background,
                                        backgroundImage: selectedTemplate.backgroundImage ? `url(${selectedTemplate.backgroundImage})` : undefined,
                                        ...backgroundImageCss(selectedTemplate, selectedTemplate.width, selectedTemplate.height),
                                    }}
                                />
                                {overlayStyle(selectedTemplate) && <div style={overlayStyle(selectedTemplate)!} />}

                                {/* Unified sorted render: slots, stickers, text, shapes in z-order */}
                                {[
                                    ...selectedTemplate.slots.map((slot: any, i: number) => ({ type: 'slot' as const, zIndex: slot.zIndex ?? 0, data: slot, slotIndex: i })),
                                    ...(selectedTemplate.stickers || []).map((stk: any) => ({ type: 'sticker' as const, zIndex: stk.zIndex ?? 0, data: stk })),
                                    ...selectedTemplate.textElements.map((el: any) => ({ type: 'text' as const, zIndex: el.zIndex ?? 0, data: el })),
                                    ...(selectedTemplate.shapes || []).map((shp: any) => ({ type: 'shape' as const, zIndex: shp.zIndex ?? 0, data: shp })),
                                ].sort((a, b) => a.zIndex - b.zIndex).map((item) => {
                                    if (item.type === 'slot') {
                                        const slot = item.data;
                                        const i = item.slotIndex!;
                                        const isCurrent = groupOfSlot(shotGroups(selectedTemplate.slots), currentSlotIndex).includes(i);
                                        const showCamera = isCurrent && (captureSubState === 'live' || captureSubState === 'countdown') && !capturedPhotos[i];
                                        return (
                                            <div
                                                key={slot.id}
                                                className="absolute overflow-hidden bg-black/10 transition-all duration-300"
                                                style={{
                                                    left: `${slot.x}%`,
                                                    top: `${slot.y}%`,
                                                    width: `${slot.width}%`,
                                                    height: `${slot.height}%`,
                                                    transform: `rotate(${slot.rotation || 0}deg)`,
                                                    zIndex: item.zIndex,
                                                    // Same corners and border as the saved photo, scaled with the preview (template pixels -> container width)
                                                    borderRadius: slot.clipShape === 'circle' ? '50%' : `calc(${slot.borderRadius ?? selectedTemplate.borderRadius ?? 0} / ${W} * 100cqw)`,
                                                    border: selectedTemplate.borderWidth > 0 ? `calc(${selectedTemplate.borderWidth} / ${W} * 100cqw) solid ${selectedTemplate.borderColor}` : 'none',
                                                    outline: isCurrent && captureSubState === 'preview'
                                                        ? `3px solid ${tc}`
                                                        : isCurrent ? `2px solid ${tc}80` : 'none',
                                                    outlineOffset: '2px',
                                                }}
                                            >
                                                {capturedPhotos[i] && (
                                                    <img src={capturedPhotos[i]} alt={`Photo ${i + 1}`} className="absolute inset-0 w-full h-full object-cover" />
                                                )}
                                                {showCamera && (
                                                    <div className="absolute inset-0 w-full h-full">
                                                        <video
                                                            ref={setVideoRef}
                                                            data-booth-cam=""
                                                            autoPlay playsInline muted
                                                            className="absolute inset-0 w-full h-full object-cover"
                                                            style={{
                                                                transform: `${isMirrored ? 'scaleX(-1)' : ''} scale(${zoom})`,
                                                                filter: FILTERS.find(f => f.id === selectedFilter)?.css || 'none',
                                                                visibility: fisheyeEnabled && fisheyeLive ? 'hidden' : 'visible',
                                                            }}
                                                        />
                                                        {fisheyeEnabled && (
                                                            <FisheyeView
                                                                stream={liveStream}
                                                                aspect={slotAspect(selectedTemplate, i)}
                                                                zoom={zoom}
                                                                mirrored={isMirrored}
                                                                onStatus={st => setFisheyeLive(st === 'ok')}
                                                                filter={FILTERS.find(f => f.id === selectedFilter)?.css || 'none'}
                                                                className="absolute inset-0 w-full h-full object-cover"
                                                            />
                                                        )}
                                                    </div>
                                                )}
                                                {!capturedPhotos[i] && !showCamera && (
                                                    <div className="absolute inset-0 flex items-center justify-center bg-gray-900/60">
                                                        <span className="text-gray-600 text-[10px] font-black uppercase tracking-widest">P{i + 1}</span>
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    }
                                    if (item.type === 'sticker') {
                                        const stk = item.data;
                                        return (
                                            <div key={stk.id} style={stickerBoxStyle(stk, n => `calc(${n} / ${selectedTemplate.width} * 100cqw)`, item.zIndex)}>
                                                <img src={stk.src} alt="" style={stickerImageStyle(stk)} draggable={false} />
                                            </div>
                                        );
                                    }
                                    if (item.type === 'shape') {
                                        const shp = item.data;
                                        const isCircle = shp.shapeType === 'circle';
                                        const isLine = shp.shapeType === 'line';
                                        const svgEl = shp.shapeType === 'triangle'
                                            ? <svg viewBox="0 0 100 87" preserveAspectRatio="none" width="100%" height="100%" style={{display:'block'}}><polygon points="50,0 100,87 0,87" fill={shp.fillColor} stroke={shp.strokeColor} strokeWidth={shp.strokeWidth||0}/></svg>
                                            : shp.shapeType === 'star'
                                            ? <svg viewBox="0 0 100 95" preserveAspectRatio="none" width="100%" height="100%" style={{display:'block'}}><polygon points="50,0 61,35 98,35 68,57 79,91 50,70 21,91 32,57 2,35 39,35" fill={shp.fillColor} stroke={shp.strokeColor} strokeWidth={shp.strokeWidth||0}/></svg>
                                            : null;
                                        return (
                                            <div key={shp.id} style={{
                                                position: 'absolute',
                                                left: `${shp.x}%`,
                                                top: `${shp.y}%`,
                                                width: `${shp.width}%`,
                                                height: isLine ? 'auto' : `${shp.height}%`,
                                                transform: `rotate(${shp.rotation||0}deg)`,
                                                zIndex: item.zIndex,
                                                opacity: shp.opacity ?? 1,
                                                pointerEvents: 'none',
                                                ...(svgEl === null && !isLine ? {
                                                    background: shp.fillColor,
                                                    borderRadius: isCircle ? '50%' : shp.borderRadius,
                                                    border: shp.strokeWidth ? `${shp.strokeWidth}px solid ${shp.strokeColor}` : 'none',
                                                } : {}),
                                            }}>
                                                {svgEl}
                                                {isLine && <div style={{width:'100%', height: Math.max(2, shp.strokeWidth||2), background: shp.strokeColor||shp.fillColor, borderRadius:9999}}/>}
                                            </div>
                                        );
                                    }
                                    if (item.type !== 'text') return null;
                                    const el = item.data;
                                    return (
                                        <div
                                            key={el.id}
                                            style={{
                                                ...textElementStyle(el, n => `calc(${n} / ${selectedTemplate.width} * 100cqw)`, item.zIndex),
                                                pointerEvents: 'none',
                                            }}
                                        >
                                            <TemplateTextBody el={el} len={n => `calc(${n} / ${selectedTemplate.width} * 100cqw)`} />
                                        </div>
                                    );
                                })}

                            {/* Countdown is rendered as a fixed fullscreen overlay — see below */}



                            {/* ── Fullscreen Countdown Overlay (The "Ultimate Zoom") ── */}
                            {countdown !== null && (
                                <div className="fixed inset-0 z-[100] bg-black flex flex-col items-center justify-center animate-fadeIn">
                                    {/* Blurred Background Feed */}
                                    <video
                                        ref={(el) => {
                                            if (el && streamRef.current) {
                                                el.srcObject = streamRef.current;
                                            }
                                        }}
                                        autoPlay playsInline muted
                                        className="absolute inset-0 w-full h-full object-cover opacity-40 blur-xl"
                                        style={{ transform: `${isMirrored ? 'scaleX(-1)' : ''} scale(${zoom})` }}
                                    />
                                    
                                    {/* Main Focus Frame */}
                                    <div className="relative z-10 border-8 border-white/20 rounded-[40px] overflow-hidden shadow-[0_0_100px_rgba(0,0,0,0.8)]"
                                        style={{ 
                                            aspectRatio: slotAspect(selectedTemplate, currentSlotIndex),
                                            width: `min(85vw, calc(min(70vh, 800px) * ${slotAspect(selectedTemplate, currentSlotIndex)}))`,
                                            height: 'auto',
                                            flexShrink: 0, // a flex column must not squash the frame's height
                                        }}>
                                        <video
                                            ref={(el) => {
                                                if (el && streamRef.current) {
                                                    el.srcObject = streamRef.current;
                                                }
                                            }}
                                            autoPlay playsInline muted
                                            className="w-full h-full object-cover"
                                            style={{
                                                display: fisheyeEnabled && fisheyeLive ? 'none' : undefined,
                                                transform: `${isMirrored ? 'scaleX(-1)' : ''} scale(${zoom})`,
                                                filter: FILTERS.find(f => f.id === selectedFilter)?.css || 'none',
                                            }}
                                        />
                                        {fisheyeEnabled && (
                                            <FisheyeView
                                                stream={liveStream}
                                                aspect={slotAspect(selectedTemplate, currentSlotIndex)}
                                                zoom={zoom}
                                                mirrored={isMirrored}
                                                onStatus={st => setFisheyeLive(st === 'ok')}
                                                filter={FILTERS.find(f => f.id === selectedFilter)?.css || 'none'}
                                                className="w-full h-full object-cover"
                                            />
                                        )}
                                        {/* Vignette & Corner Accents */}
                                        <div className="absolute inset-0 shadow-[inset_0_0_150px_rgba(0,0,0,0.6)]" />
                                        <div className="absolute top-8 left-8 w-12 h-12 border-t-4 border-l-4 border-white/40 rounded-tl-2xl" />
                                        <div className="absolute top-8 right-8 w-12 h-12 border-t-4 border-r-4 border-white/40 rounded-tr-2xl" />
                                        <div className="absolute bottom-8 left-8 w-12 h-12 border-b-4 border-l-4 border-white/40 rounded-bl-2xl" />
                                        <div className="absolute bottom-8 right-8 w-12 h-12 border-b-4 border-r-4 border-white/40 rounded-br-2xl" />
                                    </div>

                                    {/* Massive Countdown Number */}
                                    <div className="relative z-20 -mt-20">
                                        <span
                                            className="font-black text-white animate-countPulse block"
                                            key={countdown}
                                            style={{ 
                                                fontSize: 'clamp(10rem, 25vw, 22rem)', 
                                                textShadow: `0 0 80px ${tc}, 0 0 160px ${tc}80, 0 20px 40px rgba(0,0,0,0.5)` 
                                            }}
                                        >
                                            {countdown}
                                        </span>
                                    </div>
                                    
                                    {/* Action Hint */}
                                    <div className="absolute bottom-12 flex flex-col items-center gap-4 animate-bounce">
                                        <div className="px-8 py-3 rounded-full bg-white/10 backdrop-blur-md border border-white/20 text-white font-bold tracking-[0.2em] uppercase text-lg">
                                            Smile!
                                        </div>
                                    </div>

                                    {/* Flash Effect on Last Second (optional visual polish) */}
                                    {countdown === 1 && <div className="absolute inset-0 z-[110] bg-white animate-flash opacity-0 pointer-events-none" />}
                                </div>
                            )}
                        </div>

                        {/* ── Action Bar ──────────────────────────────────────────── */}
                        <div className="mt-4 w-full max-w-3xl flex flex-col items-center gap-3 short:mt-0 short:max-h-[calc(100dvh-16px)] short:overflow-y-auto">

                            {/* Live: ← Template | Snap button | gesture hint | camera switcher */}
                            {captureSubState === 'live' && (
                                <div className="w-full flex flex-wrap items-center gap-3">
                                    <button
                                        onClick={() => { setStep('select-template'); stopCamera(); }}
                                        className="px-4 py-2.5 rounded-xl border border-white/15 text-gray-500 hover:text-white hover:bg-white/10 transition-all text-sm shrink-0"
                                    >← Template</button>

                                    {/* Snap button — always visible */}
                                    <button
                                        id="snap-button"
                                        onClick={handleSnapSlot}
                                        className="relative flex-1 short:min-w-[9rem] flex items-center justify-center gap-2.5 py-3 rounded-2xl font-semibold text-white transition-all hover:scale-[1.02] active:scale-95 overflow-hidden"
                                        style={{ background: themeGradient, boxShadow: themeShadow }}
                                    >
                                        <span className="relative text-[10px] font-black uppercase tracking-widest">
                                            Trigger Capture
                                        </span>
                                    </button>

                                    {devices.length > 1 && (
                                        <select
                                            className="bg-black/50 border border-white/15 rounded-xl px-3 py-2.5 text-sm text-white/70 focus:outline-none hover:bg-white/10 cursor-pointer appearance-none shrink-0"
                                            value={selectedDeviceId} onChange={handleDeviceChange} title="Switch Camera"
                                        >
                                            {devices.map((d, i) => (
                                                <option key={d.deviceId} value={d.deviceId} className="bg-gray-900">{d.label || `Camera ${i + 1}`}</option>
                                            ))}
                                        </select>
                                    )}

                                    {/* Mirror Toggle Button */}
                                    <button
                                        onClick={() => setIsMirrored(!isMirrored)}
                                        className="bg-black/50 border border-white/15 rounded-xl p-3 text-white hover:bg-white/10 transition-all flex items-center justify-center group shrink-0"
                                        title={isMirrored ? "Disable Mirror" : "Enable Mirror"}
                                    >
                                        {isMirrored ? (
                                            <FlipHorizontal size={18} className="group-hover:scale-110 transition-transform" />
                                        ) : (
                                            <Video size={18} className="group-hover:scale-110 transition-transform" />
                                        )}
                                    </button>

                                    {/* Fisheye Toggle */}
                                    <button
                                        onClick={() => setFisheyeEnabled(f => !f)}
                                        className="border rounded-xl p-3 transition-all flex items-center justify-center group shrink-0"
                                        title="Fisheye Lens"
                                        style={{
                                            background: fisheyeEnabled ? `${tc}30` : 'rgba(0,0,0,0.5)',
                                            borderColor: fisheyeEnabled ? tc : 'rgba(255,255,255,0.15)',
                                            color: fisheyeEnabled ? tc : 'white',
                                        }}
                                    >
                                        <Aperture size={18} className="group-hover:scale-110 transition-transform" />
                                    </button>
                                </div>
                            )}

                            {/* Filter Picker Strip */}
                            {captureSubState === 'live' && (
                                <div className="w-full max-w-2xl mt-1 overflow-x-auto" style={{ scrollbarWidth: 'none' }}>
                                    <div className="flex gap-2.5 pb-1 px-1">
                                        {FILTERS.map((filter) => {
                                            const on = selectedFilter === filter.id;
                                            return (
                                                <button
                                                    key={filter.id}
                                                    onClick={() => setSelectedFilter(filter.id)}
                                                    className="shrink-0 flex flex-col items-center gap-1.5 transition-transform active:scale-95"
                                                    aria-pressed={on}
                                                >
                                                    <div
                                                        className="w-14 h-14 rounded-full overflow-hidden transition-all"
                                                        style={{
                                                            boxShadow: on ? `0 0 0 2px #000, 0 0 0 4px ${tc}` : '0 0 0 1px rgba(255,255,255,0.18)',
                                                            transform: on ? 'scale(1.06)' : 'scale(1)',
                                                        }}
                                                    >
                                                        <div
                                                            className="w-full h-full"
                                                            style={{
                                                                background: 'radial-gradient(circle at 32% 28%, #ffe3c9 0%, #f4a98a 22%, transparent 23%), linear-gradient(135deg, #ff7eb3 0%, #ffd27a 45%, #5ec8ff 100%)',
                                                                filter: filter.css,
                                                            }}
                                                        />
                                                    </div>
                                                    <span className="text-[10px] font-semibold tracking-wide" style={{ color: on ? '#fff' : 'rgba(255,255,255,0.5)' }}>
                                                        {filter.label}
                                                    </span>
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>
                            )}

                            {/* Zoom Slider at the Bottom */}
                            {captureSubState === 'live' && (
                                <div className="w-full max-w-md mt-2 flex items-center gap-4 bg-black/40 backdrop-blur-xl border border-white/10 px-6 py-3 rounded-2xl shadow-2xl">
                                    <ZoomOut size={16} className="text-white/40" />
                                    <input 
                                        type="range" 
                                        min={1} 
                                        max={3} 
                                        step={0.1} 
                                        value={zoom} 
                                        onChange={(e) => setZoom(parseFloat(e.target.value))}
                                        className="flex-1 accent-white"
                                    />
                                    <ZoomIn size={16} className="text-white/40" />
                                    <span className="text-[10px] font-black text-white/60 uppercase tracking-widest min-w-[3rem] text-right">
                                        {zoom.toFixed(1)}x
                                    </span>
                                </div>
                            )}

                            {/* Countdown: cancel only */}
                            {captureSubState === 'countdown' && (
                                <div className="flex justify-center">
                                    <button
                                        onClick={handleRetakeSlot}
                                        className="px-6 py-2.5 rounded-xl border border-white/15 text-gray-400 hover:text-white hover:bg-white/10 transition-all text-sm"
                                    >✕ Cancel</button>
                                </div>
                            )}

                            {/* Preview: Retake + Keep buttons (always) + gesture overlays if enabled */}
                            {captureSubState === 'preview' && (
                                <div className="w-full flex items-center gap-3">
                                    {/* Retake button */}
                                    <div className="relative overflow-hidden rounded-2xl shrink-0">
                                        <button
                                            id="retake-slot-button"
                                            onClick={handleRetakeSlot}
                                            className="relative flex items-center gap-2 px-5 py-3 text-sm font-semibold text-white/80 hover:text-white transition-colors border border-white/10 rounded-2xl"
                                            style={{
                                                background: 'rgba(255,255,255,0.06)',
                                                transition: 'all 0.2s',
                                            }}
                                        >
                                            <span className="text-[10px] font-black uppercase tracking-widest">Retake Sequence</span>
                                        </button>
                                    </div>

                                    {/* Keep / auto-keep bar */}
                                    <div className="relative flex-1 h-12 rounded-2xl overflow-hidden"
                                        style={{ background: 'rgba(255,255,255,0.04)', border: `1px solid ${tc}30` }}>
                                        {/* Auto-keep fill (10s) */}
                                        <div
                                            className="absolute inset-y-0 left-0 rounded-2xl"
                                            style={{
                                                width: `${autoKeepProgress}%`,
                                                background: `linear-gradient(90deg, ${tc}25, ${tc}50)`,
                                                transition: 'width 0.05s linear',
                                            }}
                                        />
                                        <div className="absolute inset-0 flex items-center justify-center gap-2">
                                            <span className="text-[10px] font-black uppercase tracking-widest text-white/40">
                                                READY
                                            </span>
                                            <span className="text-[10px] font-black uppercase tracking-widest text-white/80">
                                                {shotGroups(selectedTemplate.slots).at(-1)?.includes(currentSlotIndex)
                                                    ? 'Finalize Sequence'
                                                    : 'Continue Protocol'}
                                            </span>
                                        </div>
                                        {/* Tap anywhere = immediate keep */}
                                        <button
                                            id="keep-slot-button"
                                            onClick={handleKeepSlot}
                                            className="absolute inset-0 w-full h-full opacity-0"
                                            aria-label="Keep photo"
                                        />
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* Thumbnail strip — active slot auto-scrolls into view */}
                        <div className="flex gap-3 mt-5 overflow-x-auto pb-1 max-w-full" style={{ scrollbarWidth: 'none' }}>
                            {shotGroups(selectedTemplate.slots).map((g, n) => { const i = g[0]; return (
                                <div
                                    key={n}
                                    ref={(el) => {
                                        if (el && i === currentSlotIndex) {
                                            el.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
                                        }
                                    }}
                                    className={`shrink-0 w-14 h-14 rounded-xl overflow-hidden border-2 transition-all duration-300 ${i === currentSlotIndex && captureSubState === 'preview'
                                            ? 'scale-110'
                                            : capturedPhotos[i]
                                                ? 'shadow-lg'
                                                : i === currentSlotIndex
                                                    ? 'border-white/60 animate-pulse'
                                                    : 'border-white/10'
                                        }`}
                                    style={{
                                        borderColor: i === currentSlotIndex && captureSubState === 'preview'
                                            ? tc
                                            : capturedPhotos[i] ? tc : undefined,
                                        boxShadow: i === currentSlotIndex && captureSubState === 'preview'
                                            ? `0 0 16px ${tc}80`
                                            : capturedPhotos[i] ? `0 4px 12px ${tc}40` : undefined,
                                    }}
                                >
                                    {capturedPhotos[i] ? (
                                        <img src={capturedPhotos[i]} alt={`Photo ${i + 1}`} className="w-full h-full object-cover" />
                                    ) : (
                                        <div className="w-full h-full bg-gray-800 flex items-center justify-center text-gray-600 text-xs font-bold">{n + 1}</div>
                                    )}
                                </div>
                            ); })}
                        </div>
                    </div>
                    );
                })()}

                {/* ── STEP: Review ──────────────────────────────────────── */}
                {step === 'review' && selectedTemplate && (
                    <div className="flex-1 flex flex-col items-center justify-center px-6 py-8 animate-slideUp">
                        <h2 className="text-4xl font-black text-white uppercase tracking-tighter mb-10">Verification Protocol</h2>

                        {/* Composite preview - Unified Layout Engine */}
                        <div
                            className="relative shadow-2xl mx-auto overflow-hidden"
                            style={{
                                width: 'min(90vw, 600px)',
                                aspectRatio: `${selectedTemplate.width} / ${selectedTemplate.height}`,
                                containerType: 'inline-size', 
                                borderRadius: `${selectedTemplate.borderRadius}px`,
                                borderWidth: `${selectedTemplate.borderWidth || 0}px`,
                                borderColor: selectedTemplate.borderColor || 'transparent',
                                borderStyle: 'solid'
                            }}
                        >
                            {/* Background */}
                            <div
                                className="absolute inset-0 w-full h-full"
                                style={{
                                    background: selectedTemplate.background,
                                    backgroundImage: selectedTemplate.backgroundImage ? `url(${selectedTemplate.backgroundImage})` : undefined,
                                    ...backgroundImageCss(selectedTemplate, selectedTemplate.width, selectedTemplate.height),
                                }}
                            />
                                {overlayStyle(selectedTemplate) && <div style={overlayStyle(selectedTemplate)!} />}

                            {/* Unified sorted render: slots (draggable), stickers, text, shapes in z-order */}
                            <div className="absolute inset-0 w-full h-full"
                                 onMouseMove={handleWorkspaceMouseMove}
                                 onMouseUp={handleWorkspaceMouseUp}
                                 onMouseLeave={handleWorkspaceMouseUp}>
                                {[
                                    ...selectedTemplate.slots.map((slot, i) => ({ type: 'slot' as const, zIndex: photoTransforms[i]?.zIndex ?? slot.zIndex ?? 0, data: slot, slotIndex: i })),
                                    ...(selectedTemplate.stickers || []).map((stk) => ({ type: 'sticker' as const, zIndex: stk.zIndex ?? 0, data: stk })),
                                    ...selectedTemplate.textElements.map((el) => ({ type: 'text' as const, zIndex: el.zIndex ?? 0, data: el })),
                                    ...(selectedTemplate.shapes || []).map((shp: any) => ({ type: 'shape' as const, zIndex: shp.zIndex ?? 0, data: shp })),
                                ].sort((a, b) => a.zIndex - b.zIndex).map((item) => {
                                    if (item.type === 'slot') {
                                        const i = item.slotIndex!;
                                        const transform = photoTransforms[i];
                                        if (!transform) return null;
                                        return (
                                            <div
                                                key={item.data.id}
                                                onMouseDown={(e) => startPhotoDrag(e, i)}
                                                onContextMenu={(e) => handlePhotoContextMenu(e, i)}
                                                className={`absolute overflow-hidden transition-shadow duration-300 cursor-move ${dragTarget === i ? 'ring-2 ring-white/50 shadow-2xl' : ''}`}
                                                style={{
                                                    left: `${transform.x}%`,
                                                    top: `${transform.y}%`,
                                                    width: `${transform.width}%`,
                                                    height: `${transform.height}%`,
                                                    transform: `rotate(${transform.rotation || 0}deg) scale(${transform.scale || 1})`,
                                                    zIndex: item.zIndex,
                                                    borderRadius: item.data.clipShape === 'circle' ? '50%' : `calc(${item.data.borderRadius ?? selectedTemplate.borderRadius ?? 0} / ${selectedTemplate.width} * 100cqw)`,
                                                    border: selectedTemplate.borderWidth > 0 ? `calc(${selectedTemplate.borderWidth} / ${selectedTemplate.width} * 100cqw) solid ${selectedTemplate.borderColor}` : 'none',
                                                }}
                                            >
                                                {capturedPhotos[i] ? (
                                                    <img src={capturedPhotos[i]} alt={`Photo ${i + 1}`} className="w-full h-full object-cover pointer-events-none" />
                                                ) : (
                                                    <div className="w-full h-full bg-gray-800 flex items-center justify-center text-gray-500">No photo</div>
                                                )}
                                            </div>
                                        );
                                    }
                                    if (item.type === 'sticker') {
                                        const stk = item.data;
                                        return (
                                            <div key={stk.id} style={stickerBoxStyle(stk, n => `calc(${n} / ${selectedTemplate.width} * 100cqw)`, item.zIndex)}>
                                                <img src={stk.src} alt="" style={stickerImageStyle(stk)} draggable={false} />
                                            </div>
                                        );
                                    }
                                    if (item.type === 'shape') {
                                        const shp = item.data;
                                        const isCircle = shp.shapeType === 'circle';
                                        const isLine = shp.shapeType === 'line';
                                        const svgEl = shp.shapeType === 'triangle'
                                            ? <svg viewBox="0 0 100 87" preserveAspectRatio="none" width="100%" height="100%" style={{display:'block'}}><polygon points="50,0 100,87 0,87" fill={shp.fillColor} stroke={shp.strokeColor} strokeWidth={shp.strokeWidth||0}/></svg>
                                            : shp.shapeType === 'star'
                                            ? <svg viewBox="0 0 100 95" preserveAspectRatio="none" width="100%" height="100%" style={{display:'block'}}><polygon points="50,0 61,35 98,35 68,57 79,91 50,70 21,91 32,57 2,35 39,35" fill={shp.fillColor} stroke={shp.strokeColor} strokeWidth={shp.strokeWidth||0}/></svg>
                                            : null;
                                        return (
                                            <div key={shp.id} style={{
                                                position: 'absolute',
                                                left: `${shp.x}%`,
                                                top: `${shp.y}%`,
                                                width: `${shp.width}%`,
                                                height: isLine ? 'auto' : `${shp.height}%`,
                                                transform: `rotate(${shp.rotation||0}deg)`,
                                                zIndex: item.zIndex,
                                                opacity: shp.opacity ?? 1,
                                                pointerEvents: 'none',
                                                ...(svgEl === null && !isLine ? {
                                                    background: shp.fillColor,
                                                    borderRadius: isCircle ? '50%' : shp.borderRadius,
                                                    border: shp.strokeWidth ? `${shp.strokeWidth}px solid ${shp.strokeColor}` : 'none',
                                                } : {}),
                                            }}>
                                                {svgEl}
                                                {isLine && <div style={{width:'100%', height: Math.max(2, shp.strokeWidth||2), background: shp.strokeColor||shp.fillColor, borderRadius:9999}}/>}
                                            </div>
                                        );
                                    }
                                    if (item.type !== 'text') return null;
                                    const el = item.data;
                                    return (
                                        <div
                                            key={el.id}
                                            style={{
                                                ...textElementStyle(el, n => `calc(${n} / ${selectedTemplate.width} * 100cqw)`, item.zIndex),
                                                pointerEvents: 'none',
                                            }}
                                        >
                                            <TemplateTextBody el={el} len={n => `calc(${n} / ${selectedTemplate.width} * 100cqw)`} />
                                        </div>
                                    );
                                })}
                            </div>

                            {/* Watermark */}
                            {selectedTemplate.watermarkText && (
                                <div className="absolute bottom-2 left-0 right-0 text-center" style={{ fontSize: '2cqw', opacity: 0.3, letterSpacing: 2, textTransform: 'uppercase', color: 'rgba(0,0,0,0.4)', pointerEvents: 'none' }}>
                                    {selectedTemplate.watermarkText}
                                </div>
                            )}
                        </div>

                        {/* Actions + Gesture for confirm */}
                        <div className="flex flex-col items-center gap-3 mt-8">
                            <div className="flex flex-wrap justify-center gap-3 sm:gap-4">
                                <button
                                    onClick={handleRetake}
                                    className="px-6 py-3 rounded-xl border-2 border-white/20 text-white hover:bg-white/10 transition-all font-semibold flex items-center gap-2"
                                >
                                    Reset All
                                </button>
                                <button
                                    id="confirm-qr-button"
                                    onClick={handleConfirmAndGenerateQR}
                                    disabled={uploadingComposite}
                                    className="px-8 py-3 rounded-xl text-white font-bold shadow-xl hover:shadow-2xl transition-all hover:scale-105 disabled:opacity-50 disabled:cursor-not-allowed border border-white/20"
                                    style={{ background: 'rgba(255,255,255,0.05)', backdropFilter: 'blur(10px)' }}
                                >
                                    {uploadingComposite ? '...' : 'Digital Copy'}
                                </button>
                                <button
                                    onClick={handleOpenPrintPicker}
                                    disabled={uploadingComposite || printsLeft === 0}
                                    className="px-10 py-3 rounded-xl text-white font-black shadow-2xl hover:shadow-indigo-500/40 transition-all hover:scale-105 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-3"
                                    style={{ background: themeGradient, boxShadow: themeShadow }}
                                >
                                    <Printer size={18} />
                                    <span>Print Souvenir</span>
                                </button>
                            </div>


                        </div>
                    </div>
                )}

                {/* ── UPLOAD SYNC STATUS ───────────────────────────────── */}
                {uploadQueue.pending > 0 && (
                    <div
                        className="fixed bottom-4 left-4 z-[250] flex items-center gap-2 px-4 py-2 rounded-full text-xs font-semibold text-white border border-white/15"
                        style={{ background: 'rgba(0,0,0,0.65)', backdropFilter: 'blur(10px)' }}
                    >
                        <span className={`w-2 h-2 rounded-full ${uploadQueue.status === 'syncing' ? 'bg-sky-400 animate-pulse' : 'bg-amber-400'}`} />
                        {uploadQueue.status === 'syncing'
                            ? `Syncing ${uploadQueue.pending} photo${uploadQueue.pending === 1 ? '' : 's'}…`
                            : `${uploadQueue.pending} photo${uploadQueue.pending === 1 ? '' : 's'} waiting to sync${uploadQueue.status === 'offline' ? ' (offline)' : ''}`}
                    </div>
                )}

                {/* ── GENERATING PRINT COMPOSITE LOADING OVERLAY ───────── */}
                {generatingPrint && (
                    <div className="fixed inset-0 z-[300] flex items-center justify-center" style={{ background: 'rgba(0,0,0,0.85)', backdropFilter: 'blur(16px)' }}>
                        <div className="flex flex-col items-center gap-4">
                            <div className="w-10 h-10 border-2 border-white/10 border-t-white rounded-full animate-spin" />
                            <span className="text-[11px] font-black text-neutral-500 uppercase tracking-widest">Preparing your print…</span>
                        </div>
                    </div>
                )}

                {/* ── FULL PRINT DESIGNER ───────────────────────────────── */}
                {printView === 'preview' && printCompositeUrl && (
                    <PrintPreview
                        photoUrl={printCompositeUrl}
                        setup={printSetup}
                        themeColor={tc}
                        instant={boothSettings.printMode === 'instant'}
                        copiesLeft={printsLeft}
                        onPrinted={n => setPrintsUsed(u => u + n)}
                        onCustomize={printLimit > 0 ? undefined : () => setPrintView('studio')}
                        onClose={() => { setPrintView(null); if (downloadUrl) setStep('qr'); }}
                    />
                )}
                {printView === 'studio' && printCompositeUrl && (
                    <div className="fixed inset-0 z-[300]">
                        <PrintDesigner
                            key={printCompositeUrl}
                            selectedPhotos={[{ id: 'composite', url: printCompositeUrl }]}
                            allPhotos={[{ id: 'composite', url: printCompositeUrl }]}
                            templates={[]}
                            onClose={() => { setPrintView(null); if (downloadUrl) setStep('qr'); }}
                            themeColor={tc}
                        />
                    </div>
                )}

                {/* ── STEP: QR Code ─────────────────────────────────────── */}
                {step === 'qr' && downloadUrl && (
                    <div className="flex-1 flex items-center justify-center px-6 animate-slideUp">
                        <div className="text-center max-w-lg">
                            <div className="mb-8 flex justify-center">
                                <div className="w-16 h-1 w-24 bg-white/10 rounded-full" />
                            </div>
                            <h2
                                className="text-4xl font-bold mb-2 bg-clip-text text-transparent"
                                style={{ backgroundImage: themeGradient }}
                            >
                                Scan to Download
                            </h2>
                            <p className="text-gray-400 text-lg mb-8">
                                Point your phone&apos;s camera at the QR code to save your photo
                            </p>

                            {/* QR Code */}
                            <div className="inline-block p-6 bg-white rounded-3xl shadow-2xl animate-qrGlow">
                                <QRCode
                                    value={downloadUrl}
                                    size={240}
                                    level="H"
                                    bgColor="#ffffff"
                                    fgColor="#1e1b4b"
                                />
                            </div>

                            <div className="mt-6 text-center">
                                <p className="text-sm text-gray-500 mb-2">Or visit this link:</p>
                                <a
                                    href={downloadUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-indigo-400 hover:text-indigo-300 underline break-all font-monotext-sm block px-4 py-2 bg-white/5 rounded-lg border border-white/10 transition-colors"
                                >
                                    {downloadUrl}
                                </a>
                            </div>

                            {/* Actions */}
                            <div className="flex gap-4 justify-center mt-8">
                                {printsLeft !== 0 && <button
                                    onClick={handleOpenPrintPicker}
                                    className="px-8 py-3 rounded-xl text-white font-bold border border-white/20 hover:bg-white/10 transition-all flex items-center gap-2"
                                >
                                    <Printer size={18} />
                                    Print Souvenir
                                </button>}
                                <button
                                    onClick={() => {
                                        resetSession();
                                        setStep(templates.length > 0 ? 'select-template' : 'welcome');
                                    }}
                                    className="px-8 py-3 rounded-xl text-white font-bold shadow-xl hover:shadow-2xl transition-all hover:scale-105"
                                    style={{ background: themeGradient, boxShadow: themeShadow }}
                                >
                                    New Session
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                {/* ── STEP: Done (Fallback) ──────────────────────────────── */}
                {step === 'done' && (
                    <div className="flex-1 flex items-center justify-center px-6 animate-slideUp">
                        <div className="text-center">
                            <div className="mb-10 flex justify-center">
                                <div className="w-16 h-1 bg-white/10 rounded-full" />
                            </div>
                            <h2 className="text-4xl font-black text-white uppercase tracking-tighter mb-3">Session Complete</h2>
                            <p className="text-[11px] font-black text-neutral-500 uppercase tracking-[0.3em] mb-10">Data successfully transferred to your device</p>
                            <button
                                onClick={() => {
                                    resetSession();
                                    setStep(templates.length > 0 ? 'select-template' : 'welcome');
                                }}
                                className="px-8 py-3 rounded-xl text-white font-bold shadow-xl hover:shadow-2xl transition-all hover:scale-105"
                                style={{ background: themeGradient, boxShadow: themeShadow }}
                            >
                                    Initiate New Session
                            </button>
                        </div>
                    </div>
                )}

                {operatorOpen && (
                    <OperatorPanel
                        queue={uploadQueue}
                        stream={streamRef.current}
                        cameraLabel={devices.find(d => d.deviceId === selectedDeviceId)?.label ?? null}
                        printSetup={selectedTemplate ? printSetup : null}
                        printMode={boothSettings.printMode ?? 'preview'}
                        printsUsed={printsUsed}
                        printLimit={printLimit}
                        onResetBooth={resetSession}
                        onClose={() => setOperatorOpen(false)}
                    />
                )}

                {/* Branding */}
                <div
                    className="text-center py-4 text-xs text-gray-600 select-none"
                    onPointerDown={startHold}
                    onPointerUp={endHold}
                    onPointerLeave={endHold}
                    onContextMenu={e => e.preventDefault()}
                >
                    Powered by <span className="font-semibold text-gray-400">SnapWrap</span>
                </div>

                {/* ── Context Menu ── */}
                {contextMenu && (
                    <>
                        <div className="fixed inset-0 z-[190]" onClick={() => setContextMenu(null)} onContextMenu={(e) => { e.preventDefault(); setContextMenu(null); }} />
                        <div 
                            className="fixed z-[200] bg-gray-900/95 backdrop-blur-xl border border-white/10 rounded-2xl shadow-2xl py-2 min-w-[180px] animate-in fade-in zoom-in duration-200"
                            style={{ left: contextMenu.x, top: contextMenu.y }}
                        >
                            <div className="px-4 py-2 border-b border-white/5 mb-1">
                                <p className="text-[10px] font-black text-white/40 uppercase tracking-widest">Edit Photo {contextMenu.index + 1}</p>
                            </div>
                            <button 
                                onClick={() => {
                                    if (!selectedTemplate) return;
                                    const slot = selectedTemplate.slots[contextMenu.index];
                                    updatePhotoTransform(contextMenu.index, { 
                                        x: slot.x, y: slot.y, rotation: slot.rotation || 0, scale: 1 
                                    });
                                    setContextMenu(null);
                                }}
                                className="w-full px-4 py-2 text-left hover:bg-white/5 text-sm flex items-center gap-3 transition-colors"
                            >
                                <RotateCcw size={14} className="text-indigo-400" />
                                <span>Reset Position</span>
                            </button>
                            <button 
                                onClick={() => {
                                    const transform = photoTransforms[contextMenu.index];
                                    updatePhotoTransform(contextMenu.index, { rotation: (transform.rotation || 0) + 90 });
                                    setContextMenu(null);
                                }}
                                className="w-full px-4 py-2 text-left hover:bg-white/5 text-sm flex items-center gap-3 transition-colors"
                            >
                                <RotateCw size={14} className="text-indigo-400" />
                                <span>Rotate 90°</span>
                            </button>
                            <button 
                                onClick={() => {
                                    const transform = photoTransforms[contextMenu.index];
                                    updatePhotoTransform(contextMenu.index, { scale: (transform.scale || 1) + 0.1 });
                                    setContextMenu(null);
                                }}
                                className="w-full px-4 py-2 text-left hover:bg-white/5 text-sm flex items-center gap-3 transition-colors"
                            >
                                <Plus size={14} className="text-indigo-400" />
                                <span>Scale Up</span>
                            </button>
                            <button 
                                onClick={() => {
                                    const transform = photoTransforms[contextMenu.index];
                                    updatePhotoTransform(contextMenu.index, { scale: Math.max(0.1, (transform.scale || 1) - 0.1) });
                                    setContextMenu(null);
                                }}
                                className="w-full px-4 py-2 text-left hover:bg-white/5 text-sm flex items-center gap-3 transition-colors"
                            >
                                <X size={14} className="text-indigo-400" />
                                <span>Scale Down</span>
                            </button>
                            <div className="h-px bg-white/5 my-1" />
                            <button 
                                onClick={() => {
                                    const maxZ = Math.max(...allLayerZ());
                                    updatePhotoTransform(contextMenu.index, { zIndex: maxZ + 1 });
                                    setContextMenu(null);
                                }}
                                className="w-full px-4 py-2 text-left hover:bg-white/5 text-sm flex items-center gap-3 transition-colors"
                            >
                                <ArrowUp size={14} className="text-green-400" />
                                <span>Bring to Front</span>
                            </button>
                            <button 
                                onClick={() => {
                                    const minZ = Math.min(...allLayerZ());
                                    updatePhotoTransform(contextMenu.index, { zIndex: minZ - 1 });
                                    setContextMenu(null);
                                }}
                                className="w-full px-4 py-2 text-left hover:bg-white/5 text-sm flex items-center gap-3 transition-colors"
                            >
                                <ArrowDown size={14} className="text-green-400" />
                                <span>Send to Back</span>
                            </button>
                            <div className="h-px bg-white/5 my-1" />
                            <button 
                                onClick={() => {
                                    const newPhotos = [...capturedPhotos];
                                    const group = groupOfSlot(shotGroups(selectedTemplate?.slots), contextMenu.index);
                                    group.forEach(i => { newPhotos[i] = null as any; });
                                    setCapturedPhotos(newPhotos);
                                    setCurrentSlotIndex(group[0]);
                                    setDownloadUrl(null);
                                    setStep('capture');
                                    setCaptureSubState('live');
                                    setContextMenu(null);
                                    // The camera was switched off for the review
                                    startCamera();
                                }}
                                className="w-full px-4 py-2 text-left hover:bg-red-500/10 text-sm flex items-center gap-3 transition-colors text-red-400"
                            >
                                <Trash2 size={14} />
                                <span>Retake Photo</span>
                            </button>
                        </div>
                    </>
                )}
            </div>
        </div>
    );
}
