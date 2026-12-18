'use client';

import { shotGroups, groupOfSlot } from '@/lib/template-shots';
import React, { useEffect, useState, useRef, useCallback } from 'react';
import { useParams } from 'next/navigation';
import { TemplateConfig, PRESET_TEMPLATES } from '@/components/templates/TemplateDesigner';
import TemplatePreview from '@/components/templates/TemplatePreview';
import PrintStudio from '@/components/PrintStudio';
import PrintPreview from '@/components/booth/PrintPreview';
import PrintIndicator from '@/components/booth/PrintIndicator';
import OperatorPanel from '@/components/booth/OperatorPanel';
import { useEventPlan } from '@/components/plans/useEventPlan';
import { readPrintSetup, setEventPrinter } from '@/lib/print-sheet';
import QRCode from 'react-qr-code';
import { enqueuePhoto, initUploadQueue, newPhotoId, useUploadQueue } from '@/lib/upload-queue';
import { backupPhotoToDisk, loadBoothEvent, NotPreparedError } from '@/lib/booth-data';
import { applyCssFilterByHand, makeThumbnail } from '@/lib/image-utils';
import { drawTextElement, loadTextFonts } from '@/lib/template-text';
import TemplateArt, { slotStyle } from '@/components/booth/TemplateArt';
import CameraScreen from '@/components/booth/CameraScreen';
import BoothBackButton from '@/components/booth/BoothBackButton';
import WelcomeBackdrop, { welcomeTitleClass, welcomePulseClass, welcomeRiseClass } from '@/components/booth/WelcomeBackdrop';
import { welcomeLook } from '@/lib/welcome';
import { getDesktop } from '@/lib/desktop';
import { useTemplateFonts } from '@/lib/fonts';
import { drawSticker, drawTemplateBackground } from '@/lib/template-render';

import PhoneCameraPanel from '@/components/booth/PhoneCameraPanel';
import { usePhonePairing, type PhoneCmd, type BoothPhase } from '@/lib/phone-pair';
import { applyFisheyeToCanvas } from '@/lib/fisheye';
import {
    RotateCcw, RotateCw, Plus, X, ArrowUp, ArrowDown, Trash2, Printer, Download, Share2, Camera, QrCode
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

type BoothStep = 'welcome' | 'select-template' | 'capture' | 'review' | 'qr' | 'done';

const ZOOM_STEPS = [1, 1.5, 2, 2.5, 3];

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
    /** Desktop app kiosk: leaving this booth for the admin area needs the operator PIN */
    requirePin?: boolean;
    /** Where photos come from: the webcam (default) or a folder the camera saves into (desktop app) */
    cameraSource?: 'webcam' | 'folder';
    /** Desktop app: this event prints on this printer instead of the computer's own choice */
    printer?: string | null;
    /** Welcome screen look (see lib/welcome.ts) */
    welcomeStyle?: string;
    welcomeTitle?: string;
    welcomeButton?: string;
    welcomeAnimate?: boolean;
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
    // Desktop app: the event came from the saved copy because the network was not reachable
    const [fromPack, setFromPack] = useState(false);
    const [loadError, setLoadError] = useState<string | null>(null);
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
    // Asked again after each upload; photos still waiting to upload count as used
    const eventPlanNow = useEventPlan(event?.id, `${uploadQueue.pending}:${step === 'welcome'}`);
    const photosLeft = eventPlanNow?.left == null ? null : Math.max(0, eventPlanNow.left - uploadQueue.pending);

    // Resume any photos left in the queue from a previous session, and warn before closing with unsynced photos
    useEffect(() => { initUploadQueue(); }, []);
    useEffect(() => {
        // Not in the desktop app: it cannot show this question, so asking would just stop the operator leaving.
        // Its waiting photos are saved on the computer and go up later.
        if (uploadQueue.pending === 0 || getDesktop()) return;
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
    // Welcome screen: preset, title, button label, and the staggered entrance (off when animation is off)
    const welcomeView = welcomeLook(boothSettings);
    const rise = (_i: number) => (welcomeView.animate ? welcomeRiseClass : '');
    const riseStyle = (i: number) => (welcomeView.animate ? ({ '--i': `${i * 0.12}s` } as React.CSSProperties) : undefined);
    const hsl = hexToHSL(tc);
    const themeGradient = `linear-gradient(135deg, ${tc}, hsl(${(hsl.h + 30) % 360}, ${hsl.s}%, ${hsl.l}%))`;
    const themeShadow = `0 10px 40px ${tc}40`;
    const themeBgSubtle = `linear-gradient(135deg, hsl(${hsl.h}, ${hsl.s}%, 8%) 0%, #030712 50%, hsl(${(hsl.h + 30) % 360}, ${Math.max(hsl.s - 20, 10)}%, 10%) 100%)`;

    // Camera Selection State
    const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
    const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
    const [isMirrored, setIsMirrored] = useState(true);
    const [zoom, setZoom] = useState(1);
    /** Front or back camera on phones and tablets; null = use the chosen device */
    const facingRef = useRef<'user' | 'environment' | null>(null);
    const [cameraError, setCameraError] = useState(false);
    // Desktop app: the camera saves its photos into a folder and the booth takes them from there
    const folderCamera = boothSettings.cameraSource === 'folder' && !!getDesktop()?.camera;
    const [folderTry, setFolderTry] = useState(0);
    const [touch, setTouch] = useState(false);
    /** A guest on their own phone: they keep the photo right there instead of scanning a code */
    const [handheld, setHandheld] = useState(false);
    useEffect(() => {
        const coarse = window.matchMedia('(pointer: coarse)');
        const small = window.matchMedia('(pointer: coarse) and (max-width: 600px), (pointer: coarse) and (max-height: 500px)');
        const update = () => { setTouch(coarse.matches); setHandheld(small.matches); };
        update();
        small.addEventListener('change', update);
        return () => small.removeEventListener('change', update);
    }, []);
    /** The guest's countdown choice; null = the event's setting */
    const [timerChoice, setTimerChoice] = useState<number | null>(null);
    const timer = timerChoice ?? (boothSettings.countdownSeconds || 3);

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
                } else if (window.matchMedia('(pointer: coarse)').matches) {
                    // The first listed camera on a phone is often the back one: ask for the selfie camera instead
                    facingRef.current = 'user';
                } else if (videoDevices.length > 0) {
                    setSelectedDeviceId(videoDevices[0].deviceId);
                }
            } catch (err) {
                console.error('Error listing devices:', err);
            }
        };
        getDevices();
    }, []);

    const switchCamera = () => {
        if (touch) {
            const now = streamRef.current?.getVideoTracks()[0]?.getSettings().facingMode ?? facingRef.current ?? 'user';
            facingRef.current = now === 'environment' ? 'user' : 'environment';
            // The back camera shows the world, not a mirror
            setIsMirrored(facingRef.current === 'user');
            void startCamera();
            return;
        }
        const at = devices.findIndex(d => d.deviceId === selectedDeviceId);
        const next = devices[(at + 1) % devices.length]?.deviceId;
        if (!next) return;
        setSelectedDeviceId(next);
        localStorage.setItem('cameraInfo.deviceId', next);
    };

    useEffect(() => {
        if (params.slug) fetchEvent();
        return () => {
            stopCamera();
            if (countdownRef.current) clearTimeout(countdownRef.current);
        };
    }, [params.slug]);

    // This event's own printer, if it has one
    useEffect(() => { setEventPrinter(boothSettings.printer, String(params.slug ?? '')); return () => setEventPrinter(null); }, [boothSettings.printer, params.slug]);

    // Desktop app: tell it whether leaving this booth needs the operator PIN (until it knows, it stays locked)
    useEffect(() => {
        if (!event) return;
        void getDesktop()?.admin?.configureBooth(!!boothSettings.requirePin).catch(() => { });
    }, [event, boothSettings.requirePin]);

    const fetchEvent = async () => {
        try {
            const { event: data, source } = await loadBoothEvent(String(params.slug));
            setFromPack(source === 'pack');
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
            if (error instanceof NotPreparedError) setLoadError(error.message);
        } finally {
            setLoading(false);
        }
    };

    // ── Camera ─────────────────────────────────────────────────────────

    const startCamera = async () => {
        stopCamera(); // Ensure previous stream stops
        setCameraError(false);
        if (folderCamera) return;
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
                    deviceId: !facingRef.current && selectedDeviceId ? { exact: selectedDeviceId } : undefined,
                    facingMode: facingRef.current ?? (selectedDeviceId ? undefined : 'user')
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
            setCameraError(true);
        }
    };

    // Restart camera when device changes
    useEffect(() => {
        if (step === 'capture' && selectedDeviceId) {
            startCamera();
        }
    }, [selectedDeviceId]);

    // Re-attach stream when step changes (because video element remounts)
    useEffect(() => {
        if (step === 'capture' && streamRef.current) {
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
            if (step === 'capture') startCamera();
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



    /** `still` is a full-size picture from a paired phone; without it the frame comes from the live video */
    const takePhoto = useCallback((still?: ImageBitmap) => {
        if (!videoRef.current || !canvasRef.current || !selectedTemplate) return;
        const video = videoRef.current;
        const canvas = canvasRef.current;
        // No live picture (camera still starting or stopped): don't store an empty photo
        const source = still ?? video;
        const sourceWidth = still ? still.width : video.videoWidth;
        const sourceHeight = still ? still.height : video.videoHeight;
        if (!sourceWidth || !sourceHeight) return;
        const activeFilter = FILTERS.find(f => f.id === selectedFilter)?.css || 'none';

        // 1. Calculate the Target Aspect Ratio (from Template Slot Grid)
        // Assuming uniform grid:
        const targetRatio = slotAspect(selectedTemplate, currentSlotIndex);

        // 2. Video Source Ratio
        const videoRatio = sourceWidth / sourceHeight;

        let sx = 0, sy = 0, sWidth = sourceWidth, sHeight = sourceHeight;

        // 3. Crop (Cover Logic)
        if (videoRatio > targetRatio) {
            // Video wider than slot
            sWidth = sourceHeight * targetRatio;
            sx = (sourceWidth - sWidth) / 2;
        } else {
            // Video tall/narrower than slot
            sHeight = sourceWidth / targetRatio;
            sy = (sourceHeight - sHeight) / 2;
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

        ctx.drawImage(source, zx, zy, zWidth, zHeight, 0, 0, canvas.width, canvas.height);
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
        setStep('capture');
        await startCamera();
    };

    const startBooth = () => {
        if (photosLeft === 0) return;
        if (templates.length === 1) void handleSelectTemplate(templates[0]);
        else setStep('select-template');
    };

    const leaveCamera = () => {
        stopCamera();
        setStep(templates.length === 1 ? 'welcome' : 'select-template');
    };

    // ── One-by-One Capture ─────────────────────────────────────────────

    /**
     * handleSnapSlot — triggered by the "Snap!" button.
     * Runs a 3-2-1 countdown then captures the current slot.
     */
    // Always the newest takePhoto, so the filter and lens chosen on screen are the ones used when the timer fires
    const takePhotoRef = useRef<(still?: ImageBitmap) => string | undefined>(() => undefined);
    useEffect(() => { takePhotoRef.current = takePhoto; });
    const subStateRef = useRef(captureSubState);
    useEffect(() => { subStateRef.current = captureSubState; });
    const snapWithCountdown = useCallback((seconds?: number) => {
        if (captureSubState !== 'live') return;
        setCaptureSubState('countdown');

        const cdSeconds = seconds ?? timer;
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
                const shot: ReturnType<typeof setTimeout> = setTimeout(async () => {
                    let still: ImageBitmap | undefined;
                    if (remoteRef.current && streamRef.current === remoteRef.current) {
                        setFlashActive(false);
                        const blob = await phonePairing.requestStill();
                        if (blob) still = await createImageBitmap(blob).catch(() => undefined);
                        // Cancelled, or snapped again, while the photo was on its way
                        if (countdownRef.current !== shot || subStateRef.current !== 'countdown') { still?.close(); return; }
                    }
                    const photo = takePhotoRef.current(still);
                    still?.close();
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
                countdownRef.current = shot;
            }
        };

        countdownRef.current = setTimeout(tick, 1000);
    }, [captureSubState, timer, takePhoto, currentSlotIndex, selectedTemplate]);

    /** A photo from the camera folder takes the place of the snap: cropped to the slot and filtered like a webcam shot */
    const acceptExternalPhoto = async (bytes: Uint8Array) => {
        if (captureSubState !== 'live' || !selectedTemplate || !canvasRef.current) return;
        let bitmap: ImageBitmap;
        try { bitmap = await createImageBitmap(new Blob([bytes as BlobPart])); } catch { return; }
        const canvas = canvasRef.current;
        const ratio = slotAspect(selectedTemplate, currentSlotIndex);
        let sx = 0, sy = 0, sw = bitmap.width, sh = bitmap.height;
        if (bitmap.width / bitmap.height > ratio) { sw = bitmap.height * ratio; sx = (bitmap.width - sw) / 2; }
        else { sh = bitmap.width / ratio; sy = (bitmap.height - sh) / 2; }
        // Camera photos are large: keep what the sheet needs, not every pixel
        const scale = Math.min(1, 2400 / Math.max(sw, sh));
        canvas.width = Math.round(sw * scale);
        canvas.height = Math.round(sh * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) { bitmap.close(); return; }
        ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
        bitmap.close();
        const activeFilter = FILTERS.find(f => f.id === selectedFilter)?.css || 'none';
        if (activeFilter !== 'none') applyCssFilterByHand(ctx, canvas.width, canvas.height, activeFilter);
        const photo = canvas.toDataURL('image/jpeg', 0.95);
        setCapturedPhotos(prev => {
            const next = [...prev];
            groupOfSlot(shotGroups(selectedTemplate.slots), currentSlotIndex).forEach(i => { next[i] = photo; });
            return next;
        });
        setCaptureSubState('preview');
    };
    const acceptExternalRef = useRef(acceptExternalPhoto);
    useEffect(() => { acceptExternalRef.current = acceptExternalPhoto; });
    useEffect(() => {
        if (!folderCamera || step !== 'capture') return;
        const cam = getDesktop()?.camera;
        if (!cam) return;
        const off = cam.onPhoto(p => { void acceptExternalRef.current(p.bytes); });
        cam.start().then(r => setCameraError(!r.ok)).catch(() => setCameraError(true));
        return () => { off(); void cam.stop().catch(() => { }); };
    }, [folderCamera, step, folderTry]);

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
        if (c === 'shutter' && step === 'capture' && captureSubState === 'live' && remoteReady) handleSnapSlot();
        else if (c === 'retake' && step === 'capture' && captureSubState === 'preview') handleRetakeSlot();
        else if (c === 'keep' && step === 'capture' && captureSubState === 'preview') handleKeepSlot();
    };
    const phonePhase: BoothPhase = step === 'capture' ? captureSubState
        : (step === 'review' || step === 'qr' || step === 'done') ? 'done'
        : 'pick-template';
    const phoneGroups = selectedTemplate ? shotGroups(selectedTemplate.slots) : [];
    const phoneShot = Math.max(1, phoneGroups.findIndex(g => g.includes(currentSlotIndex)) + 1);
    const phoneAspect = selectedTemplate ? slotAspect(selectedTemplate, currentSlotIndex) : 1.5;
    const sendPhoneUi = phonePairing.sendUi;
    // Only allow the shutter once the phone's picture has arrived. Its size does not matter: the photo is sent at full size.
    const [remoteReady, setRemoteReady] = useState(true);
    useEffect(() => {
        if (!liveStream || liveStream !== remoteRef.current) { setRemoteReady(true); return; }
        const t = setInterval(() => {
            const v = videoRef.current;
            setRemoteReady(!!v?.videoWidth);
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

    /** Redo one shot from the keep screen */
    const retakeShot = (index: number) => {
        const group = groupOfSlot(shotGroups(selectedTemplate?.slots), index);
        setCapturedPhotos(prev => prev.map((ph, i) => group.includes(i) ? '' : ph));
        setCurrentSlotIndex(group[0]);
        setDownloadUrl(null);
        setStep('capture');
        setCaptureSubState('live');
        // The camera was switched off for the review
        void startCamera();
    };

    /** Which slot the guest tapped on the keep screen, to confirm before retaking */
    const [retakeAsk, setRetakeAsk] = useState<number | null>(null);
    const pressRef = useRef({ x: 0, y: 0 });

    // On a phone the picture file is made ahead of time: the share sheet only opens straight from a tap
    const [photoFile, setPhotoFile] = useState<File | null>(null);
    useEffect(() => {
        if (step !== 'review' || !handheld) return;
        let live = true;
        const t = setTimeout(async () => {
            const url = await generateComposite({ scale: 3, quality: 0.9 });
            if (!url || !live) return;
            const blob = await (await fetch(url)).blob();
            if (live) setPhotoFile(new File([blob], `${event?.slug || 'snapwrap'}.jpg`, { type: 'image/jpeg' }));
        }, 250);
        return () => { live = false; clearTimeout(t); setPhotoFile(null); };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [step, handheld, capturedPhotos, photoTransforms]);

    /** Sends the copy to the event gallery once, however many times the guest saves or shares */
    const copyRef = useRef<Promise<string | null> | null>(null);
    useEffect(() => { copyRef.current = null; }, [capturedPhotos, photoTransforms]);
    const ensureCopy = () => {
        copyRef.current ??= queueDigitalCopy({ fallbackDownload: false }).then(url => {
            if (url) setDownloadUrl(url); else copyRef.current = null;
            return url;
        });
        return copyRef.current;
    };

    const [saved, setSaved] = useState(false);
    const saveToPhone = async () => {
        if (!photoFile) return;
        void ensureCopy();
        if (navigator.canShare?.({ files: [photoFile] })) {
            try {
                await navigator.share({ files: [photoFile] });
                setSaved(true);
                return;
            } catch (err) {
                if ((err as Error).name === 'AbortError') return;
            }
        }
        const href = URL.createObjectURL(photoFile);
        const link = document.createElement('a');
        link.href = href;
        link.download = photoFile.name;
        link.click();
        setTimeout(() => URL.revokeObjectURL(href), 10_000);
        setSaved(true);
    };

    const shareLink = async () => {
        const url = downloadUrl ?? await ensureCopy();
        if (!url) return;
        try {
            if (navigator.share) await navigator.share({ url, title: event?.name });
            else { await navigator.clipboard.writeText(url); alert('Link copied.'); }
        } catch { /* the guest closed the share sheet */ }
    };

    const newPhoto = () => {
        resetSession();
        if (templates.length === 1) void handleSelectTemplate(templates[0]);
        else setStep(templates.length > 0 ? 'select-template' : 'welcome');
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
        setRetakeAsk(null);
        setSaved(false);
        setTimerChoice(null);
        setStep('welcome');
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Idle reset: a guest who walks away doesn't leave their photos (or a half-finished session) on screen
    const idleSeconds = boothSettings.idleResetSeconds ?? 60;
    useEffect(() => {
        // Never mid-countdown, never on a guest's own phone, and the welcome screen is already the idle state
        if (handheld || !idleSeconds || step === 'welcome' || captureSubState === 'countdown' || generatingPrint) return;
        let timer = setTimeout(resetSession, idleSeconds * 1000);
        const bump = () => { clearTimeout(timer); timer = setTimeout(resetSession, idleSeconds * 1000); };
        const events = ['pointerdown', 'keydown', 'touchstart'] as const;
        events.forEach(ev => window.addEventListener(ev, bump, { passive: true }));
        return () => { clearTimeout(timer); events.forEach(ev => window.removeEventListener(ev, bump)); };
    }, [handheld, idleSeconds, step, captureSubState, generatingPrint, resetSession]);

    // Skip review / print automatically: carry on by themselves once every photo is taken
    const autoAdvancedRef = useRef(false);
    useEffect(() => {
        if (step !== 'review') { autoAdvancedRef.current = false; return; }
        // On a guest's own phone the keep screen is the destination, so only automatic printing moves on
        if (autoAdvancedRef.current || !((boothSettings.skipReview && !handheld) || boothSettings.autoPrint)) return;
        autoAdvancedRef.current = true;
        // Let the review screen mount first so the composite renders from the final photos
        const t = setTimeout(() => {
            // At the booth the QR code is shown first and printing starts from there
            if (boothSettings.autoPrint && handheld && printsLeft !== 0) void handleOpenPrintPicker();
            else void handleConfirmAndGenerateQR();
        }, 300);
        return () => clearTimeout(t);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [step, boothSettings.skipReview, boothSettings.autoPrint]);

    // Print automatically: once the QR code has been on screen for a moment, open the print screen
    const autoPrintedRef = useRef(false);
    useEffect(() => {
        if (step !== 'qr') { autoPrintedRef.current = false; return; }
        if (autoPrintedRef.current || handheld || !boothSettings.autoPrint || printsLeft === 0 || printView) return;
        autoPrintedRef.current = true;
        const t = setTimeout(() => void handleOpenPrintPicker(), 2500);
        return () => clearTimeout(t);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [step, handheld, boothSettings.autoPrint]);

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

            // Keep each shot too (small), so the guest's download page can offer a GIF and a slideshow video
            const shots = capturedPhotos.filter(Boolean).slice(0, 8);
            const frames = shots.length > 1
                ? await Promise.all(shots.map(async src => makeThumbnail(await (await fetch(src)).blob(), 900, 0.82))).catch(() => undefined)
                : undefined;

            await enqueuePhoto({ id, eventId: event.id, eventSlug: event.slug, full, thumb, frames });
            void backupPhotoToDisk(event.slug, id, full);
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
    };

    const handleWorkspaceMouseMove = (e: React.MouseEvent) => {
        if (!isDragging || dragTarget === null) return;
        
        // Positions are percentages of the picture, so measure the drag against the picture
        const box = e.currentTarget.getBoundingClientRect();
        const deltaX = ((e.clientX - dragStart.x) / box.width) * 100;
        const deltaY = ((e.clientY - dragStart.y) / box.height) * 100;
        
        // A dragged photo comes to the front. Not on a plain click: moving the node would swallow the click
        if (Math.hypot(e.clientX - dragStart.x, e.clientY - dragStart.y) < 6) return;
        updatePhotoTransform(dragTarget, {
            zIndex: Math.max(10, ...photoTransforms.filter((_, i) => i !== dragTarget).map(p => p.zIndex || 0)) + 1,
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
                    <p className="text-gray-400">{loadError ?? 'This event may have ended or the link is incorrect.'}</p>
                </div>
            </div>
        );
    }

    // ── Render ────────────────────────────────────────────────────────

    return (
        <div className="h-dvh bg-gray-950 text-white relative overflow-hidden">
            {/* Subtle gradient bg */}
            <div className="fixed inset-0 pointer-events-none" style={{ background: themeBgSubtle }} />

            {/* Flash effect */}
            {flashActive && (
                <div className="fixed inset-0 z-50 bg-white pointer-events-none" style={{ animation: 'flash 0.3s ease-out' }} />
            )}

            <canvas ref={canvasRef} className="hidden" />

            {step === 'welcome' && <BoothBackButton />}

            {/* Running without the internet: say so, and that nothing is lost */}
            {(fromPack || uploadQueue.status === 'offline') && (
                <div role="status" className="fixed top-2 left-1/2 -translate-x-1/2 z-[90] px-3 py-1 rounded-full bg-amber-500/90 text-black text-[11px] font-bold pointer-events-none">
                    Offline · photos upload when the connection returns
                </div>
            )}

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
                    <div className="relative flex-1 flex flex-col items-center px-6">
                        <WelcomeBackdrop style={welcomeView.style} color={tc} animate={welcomeView.animate} fill />
                        <div className="relative flex-1 flex flex-col items-center justify-center text-center max-w-2xl py-8 short:py-2">
                            <p className={`text-xs font-semibold text-white/50 uppercase tracking-[0.25em] mb-4 short:mb-1 ${rise(0)}`} style={riseStyle(0)}>
                                {new Date(event.date).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}
                            </p>
                            <h1 className={`text-4xl sm:text-6xl short:text-3xl font-bold leading-tight text-balance mb-4 short:mb-1 ${welcomeTitleClass(welcomeView.style)} ${rise(1)}`} style={riseStyle(1)}>{welcomeView.title || event.name}</h1>
                            {boothSettings.welcomeMessage && <p className={`text-lg sm:text-2xl text-white/80 mb-2 ${rise(2)}`} style={riseStyle(2)}>{boothSettings.welcomeMessage}</p>}
                            {event.description && <p className="text-white/50 max-w-md short:hidden">{event.description}</p>}
                            {templates.length > 0 && (
                                <div className={`mt-8 flex flex-col items-center gap-3 short:hidden ${rise(3)}`} style={riseStyle(3)} aria-hidden="true">
                                    <div className="flex items-end justify-center -space-x-4">
                                        {templates.slice(0, 4).map((tpl, i, all) => (
                                            <span
                                                key={tpl.id}
                                                className="rounded-md shadow-2xl ring-1 ring-white/10"
                                                style={{ transform: `rotate(${(i - (all.length - 1) / 2) * 6}deg) translateY(${Math.abs(i - (all.length - 1) / 2) * 6}px)` }}
                                            >
                                                <TemplatePreview template={tpl} width={Math.round(Math.min(130, 190 * tpl.width / tpl.height))} showLabels={false} />
                                            </span>
                                        ))}
                                    </div>
                                    <p className="text-sm text-white/50">
                                        {templates.length === 1 ? '1 photo style' : `${templates.length} photo styles to choose from`}
                                    </p>
                                </div>
                            )}
                        </div>
                        <div className={`relative w-full max-w-sm flex flex-col items-center gap-4 pb-4 short:pb-1 ${rise(4)}`} style={riseStyle(4)}>
                            <button
                                onClick={startBooth}
                                disabled={photosLeft === 0}
                                className={`w-full py-5 short:py-3 text-xl font-bold rounded-full text-white active:scale-95 transition-transform flex items-center justify-center gap-3 ${welcomeView.animate ? welcomePulseClass : ''}`}
                                style={{ background: themeGradient, boxShadow: themeShadow }}
                            >
                                <Camera size={24} /> {welcomeView.button}
                            </button>
                            {handheld && <a href={`/e/${event.slug}/gallery`} className="text-sm text-white/60 underline underline-offset-4 py-2">See the event gallery</a>}
                        </div>
                    </div>
                )}

                {/* ── STEP: Select Template ─────────────────────────────── */}
                {step === 'select-template' && (
                    <div className="flex-1 flex flex-col px-4 sm:px-6 py-6 sm:py-10 animate-slideUp">
                        <div className="flex items-center gap-3 w-full max-w-5xl mx-auto mb-6">
                            <button onClick={() => setStep('welcome')} aria-label="Back" className="w-11 h-11 rounded-full bg-white/10 text-xl">‹</button>
                            <h2 className="text-2xl sm:text-3xl font-bold">Pick a style</h2>
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-5 w-full max-w-5xl mx-auto">
                            {templates.map((tpl) => (
                                <button
                                    key={tpl.id}
                                    onClick={() => handleSelectTemplate(tpl)}
                                    className="flex flex-col items-center gap-3 p-3 rounded-2xl bg-white/5 border border-white/10 hover:border-white/40 active:scale-95 transition"
                                >
                                    <span className="flex h-48 items-center justify-center">
                                        <TemplatePreview template={tpl} width={Math.round(Math.min(128, 190 * tpl.width / tpl.height))} showLabels={false} />
                                    </span>
                                    <span className="text-center">
                                        <span className="block font-semibold text-sm">{tpl.name}</span>
                                        <span className="block text-xs text-white/50">{shotGroups(tpl.slots).length} photo{shotGroups(tpl.slots).length !== 1 ? 's' : ''}</span>
                                    </span>
                                </button>
                            ))}
                        </div>
                    </div>
                )}

                {/* ── STEP: Capture (One-by-One) ────────────────────────── */}
                {step === 'capture' && selectedTemplate && (
                    <CameraScreen
                        template={selectedTemplate}
                        accent={tc}
                        photos={capturedPhotos}
                        slotIndex={currentSlotIndex}
                        aspect={slotAspect(selectedTemplate, currentSlotIndex)}
                        state={captureSubState}
                        countdown={countdown}
                        autoKeep={autoKeepProgress}
                        attachVideo={setVideoRef}
                        stream={liveStream}
                        mirrored={isMirrored}
                        zoom={zoom}
                        filters={FILTERS}
                        filter={selectedFilter}
                        fisheye={fisheyeEnabled}
                        fisheyeLive={fisheyeLive}
                        timer={timer}
                        ready={remoteReady}
                        error={cameraError}
                        external={folderCamera}
                        canSwitchCamera={devices.length > 1}
                        phonePanel={handheld ? undefined : <PhoneCameraPanel pairing={phonePairing} />}
                        holdProps={{ onPointerDown: startHold, onPointerUp: endHold, onPointerLeave: endHold, onContextMenu: e => e.preventDefault() }}
                        onBack={leaveCamera}
                        onShutter={handleSnapSlot}
                        onCancel={handleRetakeSlot}
                        onRetake={handleRetakeSlot}
                        onKeep={handleKeepSlot}
                        onFilter={setSelectedFilter}
                        onZoom={() => setZoom(z => ZOOM_STEPS[(ZOOM_STEPS.indexOf(z) + 1) % ZOOM_STEPS.length])}
                        onTimer={() => { const steps = [3, 5, 10]; setTimerChoice(steps[(steps.indexOf(timer) + 1) % steps.length]); }}
                        onMirror={() => setIsMirrored(m => !m)}
                        onSwitchCamera={switchCamera}
                        onFisheye={() => setFisheyeEnabled(f => !f)}
                        onFisheyeStatus={setFisheyeLive}
                        onRetry={() => (folderCamera ? setFolderTry(n => n + 1) : void startCamera())}
                    />
                )}

                {/* ── STEP: Review ──────────────────────────────────────── */}
                {step === 'review' && selectedTemplate && (
                    <div className="flex-1 min-h-0 flex flex-col items-center gap-3 px-4 py-4 animate-slideUp landscape:flex-row landscape:justify-center landscape:items-center landscape:gap-12 landscape:px-10">
                        <div className="flex-1 min-h-0 w-full flex flex-col items-center gap-2 landscape:h-full landscape:flex-none landscape:w-[min(46vw,560px)]">
                            <h2 className="text-xl sm:text-3xl font-bold short:hidden landscape:hidden">Looking good!</h2>
                            <div className="flex-1 min-h-0 w-full grid place-items-center" style={{ containerType: 'size' }}>
                                <div
                                    onMouseMove={handleWorkspaceMouseMove}
                                    onMouseUp={handleWorkspaceMouseUp}
                                    onMouseLeave={handleWorkspaceMouseUp}
                                    style={{ width: `min(100cqw, calc(100cqh * ${selectedTemplate.width / selectedTemplate.height}), 600px)` }}
                                >
                                    <TemplateArt
                                        template={selectedTemplate}
                                        className="shadow-2xl"
                                        slotZ={i => photoTransforms[i]?.zIndex}
                                        renderSlot={(slot, i, z) => {
                                            const t = photoTransforms[i];
                                            if (!t) return null;
                                            return (
                                                <button
                                                    type="button"
                                                    aria-label={`Photo ${i + 1}. Tap to retake`}
                                                    onPointerDown={e => { pressRef.current = { x: e.clientX, y: e.clientY }; }}
                                                    onClick={e => { if (Math.hypot(e.clientX - pressRef.current.x, e.clientY - pressRef.current.y) < 6) setRetakeAsk(i); }}
                                                    onMouseDown={touch ? undefined : e => startPhotoDrag(e, i)}
                                                    onContextMenu={touch ? undefined : e => handlePhotoContextMenu(e, i)}
                                                    className={`block p-0 ${touch ? '' : 'cursor-move'} ${dragTarget === i ? 'ring-2 ring-white/50' : ''}`}
                                                    style={{
                                                        ...slotStyle(selectedTemplate, slot, z),
                                                        left: `${t.x}%`,
                                                        top: `${t.y}%`,
                                                        width: `${t.width}%`,
                                                        height: `${t.height}%`,
                                                        transform: `rotate(${t.rotation || 0}deg) scale(${t.scale || 1})`,
                                                    }}
                                                >
                                                    {capturedPhotos[i]
                                                        // eslint-disable-next-line @next/next/no-img-element
                                                        ? <img src={capturedPhotos[i]} alt="" draggable={false} className="w-full h-full object-cover pointer-events-none" />
                                                        : <span className="flex w-full h-full items-center justify-center bg-gray-800 text-gray-500 text-xs">No photo</span>}
                                                </button>
                                            );
                                        }}
                                    />
                                </div>
                            </div>
                            <p className="text-xs text-white/50 landscape:hidden">Tap a photo to retake it</p>
                        </div>

                        <div className="w-full max-w-sm flex flex-col gap-2 landscape:w-80 landscape:shrink-0 landscape:gap-3 landscape:rounded-3xl landscape:bg-white/5 landscape:border landscape:border-white/10 landscape:p-7">
                            <div className="hidden landscape:block text-center mb-2">
                                <h2 className="text-3xl font-bold">Looking good!</h2>
                                <p className="mt-2 text-sm text-white/50">Tap a photo to retake it</p>
                            </div>
                            {handheld ? (
                                <>
                                    <button onClick={saveToPhone} disabled={!photoFile} className="w-full py-4 short:py-2.5 rounded-full bg-white text-gray-900 font-bold flex items-center justify-center gap-2 disabled:opacity-60 active:scale-95 transition-transform">
                                        <Download size={18} /> {!photoFile ? 'Getting it ready…' : saved ? 'Save again' : 'Save to my phone'}
                                    </button>
                                    <div className="flex gap-2">
                                        <button onClick={shareLink} disabled={uploadingComposite} className="flex-1 py-3 short:py-2 rounded-full bg-white/10 font-semibold flex items-center justify-center gap-2 disabled:opacity-60">
                                            <Share2 size={16} /> Share
                                        </button>
                                        <button onClick={newPhoto} className="flex-1 py-3 short:py-2 rounded-full bg-white/10 font-semibold">New photo</button>
                                    </div>
                                </>
                            ) : (
                                <>
                                    <button id="confirm-qr-button" onClick={handleConfirmAndGenerateQR} disabled={uploadingComposite} className="w-full py-4 rounded-full text-white font-bold flex items-center justify-center gap-2 disabled:opacity-60 active:scale-95 transition-transform" style={{ background: themeGradient, boxShadow: themeShadow }}>
                                        {uploadingComposite ? 'Getting it ready…' : <><QrCode size={20} /> Get my photo</>}
                                    </button>
                                    <button onClick={handleRetake} className="w-full py-3 rounded-full bg-white/10 font-semibold flex items-center justify-center gap-2"><RotateCcw size={16} /> Start over</button>
                                </>
                            )}
                            {/* On a guest's own phone there is no printer, unless the event prints for them */}
                            {/* At the booth the QR code comes first; printing is offered on that screen */}
                            {handheld && (boothSettings.autoPrint || boothSettings.printMode === 'instant') && printsLeft !== 0 && (
                                <button onClick={handleOpenPrintPicker} disabled={uploadingComposite} className="w-full py-3 rounded-full border border-white/25 font-semibold flex items-center justify-center gap-2 disabled:opacity-60">
                                    <Printer size={18} /> Print
                                </button>
                            )}
                        </div>

                        {retakeAsk !== null && (
                            <div className="fixed inset-0 z-[200] flex items-end sm:items-center justify-center bg-black/60 p-4" onClick={() => setRetakeAsk(null)}>
                                <div role="dialog" aria-label="Retake photo" className="w-full max-w-sm rounded-3xl bg-neutral-900 p-5 flex flex-col gap-2" onClick={e => e.stopPropagation()}>
                                    <p className="text-center font-bold mb-1">Take this photo again?</p>
                                    <button className="py-3.5 rounded-full bg-white text-gray-900 font-bold" onClick={() => { const i = retakeAsk; setRetakeAsk(null); setSaved(false); retakeShot(i); }}>Retake it</button>
                                    <button className="py-3.5 rounded-full bg-white/10 font-semibold" onClick={() => setRetakeAsk(null)}>Keep it</button>
                                </div>
                            </div>
                        )}
                    </div>
                )}

                {/* ── UPLOAD SYNC STATUS ───────────────────────────────── */}
                {uploadQueue.pending > 0 && (
                    <div
                        className={`fixed ${step === 'capture' ? 'top-16' : 'bottom-4'} left-4 z-[250] flex items-center gap-2 px-4 py-2 rounded-full text-xs font-semibold text-white border border-white/15`}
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

                {/* The printer at work, once the print screen is closed (the guest keeps taking photos) */}
                {!printView && <PrintIndicator />}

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
                        <PrintStudio
                            key={printCompositeUrl}
                            selectedPhotos={[{ id: 'composite', url: printCompositeUrl }]}
                            allPhotos={[{ id: 'composite', url: printCompositeUrl }]}
                            setup={printSetup}
                            onClose={() => { setPrintView(null); if (downloadUrl) setStep('qr'); }}
                            themeColor={tc}
                        />
                    </div>
                )}

                {/* ── STEP: QR Code ─────────────────────────────────────── */}
                {step === 'qr' && downloadUrl && (
                    <div className="flex-1 flex items-center justify-center px-6 py-6 animate-slideUp">
                        <div className="text-center max-w-md">
                            <h2 className="text-3xl sm:text-4xl font-bold mb-2">Scan to get your photo</h2>
                            <p className="text-white/60 mb-6">Point your phone’s camera at the code.</p>
                            <div className="inline-block p-5 bg-white rounded-3xl animate-qrGlow">
                                <QRCode value={downloadUrl} size={220} level="H" bgColor="#ffffff" fgColor="#111111" />
                            </div>
                            <a href={downloadUrl} target="_blank" rel="noopener noreferrer" className="block mt-4 text-sm text-white/50 underline underline-offset-4 break-all">{downloadUrl}</a>
                            <div className="flex gap-3 justify-center mt-6">
                                {printsLeft !== 0 && (
                                    <button onClick={handleOpenPrintPicker} className="px-7 py-3.5 rounded-full border border-white/25 font-semibold flex items-center gap-2"><Printer size={18} /> Print</button>
                                )}
                                <button onClick={newPhoto} className="px-7 py-3.5 rounded-full text-white font-bold" style={{ background: themeGradient, boxShadow: themeShadow }}>New photo</button>
                            </div>
                        </div>
                    </div>
                )}

                {/* ── STEP: Done (Fallback) ──────────────────────────────── */}
                {step === 'done' && (
                    <div className="flex-1 flex flex-col items-center justify-center text-center px-6 animate-slideUp">
                        <h2 className="text-3xl font-bold mb-2">Saved!</h2>
                        <p className="text-white/60 mb-8">Your photo was downloaded to this device.</p>
                        <button onClick={newPhoto} className="px-8 py-3.5 rounded-full text-white font-bold" style={{ background: themeGradient, boxShadow: themeShadow }}>New photo</button>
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
                        eventSlug={event.slug}
                        eventData={event}
                        offlineCopy={fromPack}
                        onClose={() => setOperatorOpen(false)}
                    />
                )}

                {/* Branding */}
                {step === 'welcome' && photosLeft !== null && !eventPlanNow?.paid && (
                    <p role="status" className={`text-center text-xs font-semibold ${photosLeft === 0 ? 'text-red-400' : 'text-gray-500'}`}>
                        {photosLeft === 0 ? 'This booth has reached its free photo limit. Ask the host.' : `${photosLeft} photos left`}
                    </p>
                )}
                {step !== 'capture' && <div
                    className="text-center py-3 short:py-1 text-xs text-gray-600 select-none"
                    onPointerDown={startHold}
                    onPointerUp={endHold}
                    onPointerLeave={endHold}
                    onContextMenu={e => e.preventDefault()}
                >
                    {/* Paid events show no branding; the spot stays, because holding it opens the operator panel */}
                    <span className={eventPlanNow?.paid ? 'invisible' : ''}>Powered by <span className="font-semibold text-gray-400">SnapWrap</span></span>
                </div>}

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
                                onClick={() => { setContextMenu(null); retakeShot(contextMenu.index); }}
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
