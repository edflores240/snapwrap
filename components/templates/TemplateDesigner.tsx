'use client';

import React, { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import {
    Save, Palette, Layout, Type, Star, Image as ImageIcon,
    ChevronRight, Plus, Trash2,
    RotateCw, Hash, Copy, Layers, AlignCenter, Printer,
    FlipHorizontal, ArrowUp, ArrowDown, RotateCcw, RefreshCcw,
    ZoomIn, ZoomOut, Lock, Unlock, ArrowLeft, Undo2, Redo2, Sparkles,
    AlignStartHorizontal, AlignCenterHorizontal, AlignEndHorizontal,
    AlignStartVertical, AlignCenterVertical, AlignEndVertical,
    Square, Circle, Triangle, Star as StarIcon, Minus, Eraser, Loader2,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import Image from 'next/image';
import TemplateVisualizer, { TemplateVisualizerHandle } from './TemplateVisualizer';
import { textElementStyle } from '@/lib/template-text';
import TemplateTextBody from './TemplateTextBody';
import FontPicker from './FontPicker';
import SelectionOverlay from './SelectionOverlay';
import TemplatePreview from './TemplatePreview';
import ui from './designer.module.css';
import { resizeFrame, scaleFromCorner, snapAngle, snapBounds, type Frame, type Guide, type Handle } from '@/lib/template-geometry';
import { PRESET_TEMPLATES } from '@/lib/template-presets';
import { useTemplateFonts } from '@/lib/fonts';
import { shotGroups } from '@/lib/template-shots';
import { backgroundImageCss } from '@/lib/template-render';
import { normalizeTemplate } from '@/lib/template-normalize';
import { PAPER_LABELS, PAPER_SIZES, PER_SHEET_OPTIONS, planSheet, readPrintSetup, type PaperSize, type PrintSetup } from '@/lib/print-sheet';
import { printFrame } from '@/lib/print-frame';
import NumberField from '@/components/ui/NumberField';
import { removeBackground, type BackgroundRemovalProgress } from '@/lib/background-removal';
import Select from '@/components/ui/Select';
import { START_ZONE, WELCOME_DESIGN_PRESETS, type WelcomeDesignPreset } from '@/lib/welcome-design';
import type { ColorScheme } from '@/lib/event-theme';

// ─── Types ───────────────────────────────────────────────────────────────────

interface Sticker {
    id: string;
    src: string;
    x: number;      // percent 0-100
    y: number;      // percent 0-100
    width: number;  // px (relative to base 420 width)
    height: number; // px (0 = auto aspect ratio)
    rotation: number;
    cropX: number;  // image pan offset X percent (-50 to 50)
    cropY: number;  // image pan offset Y percent (-50 to 50)
    flipX: boolean;
    flipY: boolean;
    opacity: number;
    zIndex?: number;
    locked?: boolean;
}

interface TextElement {
    id: string;
    text: string;
    x: number; // percent 0-100
    y: number; // percent 0-100
    fontSize: number;
    fontFamily: string;
    color: string;
    fontWeight: string;
    fontStyle: string;
    textAlign: string;
    letterSpacing: number;
    textShadow: string;
    opacity: number;
    rotation: number;
    zIndex?: number;
    locked?: boolean;
    textStroke?: string;
    textStrokeWidth?: number;
    curve?: number; // -100..100: + arches up, - dips down
}

interface PhotoSlot {
    id: string;
    x: number;      // percentage 0-100
    y: number;      // percentage 0-100
    width: number;  // percentage
    height: number; // percentage
    rotation: number;
    zIndex?: number;
    locked?: boolean;
    opacity?: number;
    borderRadius?: number; // px override; falls back to global template.borderRadius
    clipShape?: 'circle';  // if set, renders as ellipse
    /** Which booth shot fills this slot (1-based). Defaults to the slot's position; two slots with the same number show the same photo. */
    photo?: number;
}

export interface ShapeElement {
    id: string;
    shapeType: 'rect' | 'circle' | 'triangle' | 'star' | 'line';
    x: number;   // percent 0-100 (top-left corner, same as slots)
    y: number;   // percent 0-100
    width: number;  // percent
    height: number; // percent
    rotation: number;
    fillColor: string;
    strokeColor: string;
    strokeWidth: number;  // px
    borderRadius: number; // px (rect only)
    opacity: number;
    zIndex?: number;
    locked?: boolean;
}

export interface TemplateConfig {
    id: string;
    name: string;
    width: number;  // px (base unit for scaling)
    height: number; // px
    layout: { rows: number; cols: number };
    slots: PhotoSlot[];
    background: string;
    backgroundImage?: string | null;
    backgroundOverlay?: string | null;       // tint color over background image
    backgroundOverlayOpacity?: number;       // 0-1
    backgroundFit?: 'cover' | 'contain' | 'stretch' | 'tile';
    backgroundZoom?: number;                 // percent, 100 = fit size
    backgroundX?: number;                    // 0-100, 50 = centred
    backgroundY?: number;
    backgroundAspect?: number;               // width / height of the uploaded image
    borderColor: string;
    borderWidth: number;
    borderRadius: number;
    gap: number;
    padding: number;
    textElements: TextElement[];
    stickers?: Sticker[];
    shapes?: ShapeElement[];
    watermarkText: string;
    backgroundSnapshot?: string; // Data URL or URL for flattened background
    /** Paper and layout used when the booth prints this template */
    print?: Partial<PrintSetup>;
    foregroundSnapshot?: string; // Data URL or URL for flattened foreground (stickers, text, borders)
}

// ─── Pre-made Templates ─────────────────────────────────────────────────────

function generateId() {
    return `tpl_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function createDefaultTextElement(overrides?: Partial<TextElement>): TextElement {
    return {
        id: `txt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        text: 'New Text',
        x: 50,
        y: 10,
        fontSize: 24,
        fontFamily: 'sans-serif',
        color: '#1e293b',
        fontWeight: '700',
        fontStyle: 'normal',
        textAlign: 'center',
        letterSpacing: 0,
        textShadow: 'none',
        opacity: 1,
        rotation: 0,
        ...overrides,
    };
}

export { PRESET_TEMPLATES };

function createBlankTemplate(rows: number, cols: number): Omit<TemplateConfig, 'id'> {
    const slots: PhotoSlot[] = [];
    const pad = 10;
    const gap = 4;
    const slotW = (100 - pad * 2 - gap * (cols - 1)) / cols;
    const slotH = (100 - pad * 2 - gap * (rows - 1)) / rows;

    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
            slots.push({
                id: `s_${r}_${c}`,
                x: pad + c * (slotW + gap),
                y: pad + r * (slotH + gap),
                width: slotW,
                height: slotH,
                rotation: 0
            });
        }
    }
    return {
        name: `Custom ${rows}×${cols}`,
        width: 420,
        height: 630,
        layout: { rows, cols },
        slots,
        background: '#ffffff',
        borderColor: '#e2e8f0',
        borderWidth: 2,
        borderRadius: 16,
        gap: 8,
        padding: 24,
        textElements: [
            createDefaultTextElement({ text: 'Your Event', x: 50, y: 5 }),
        ],
        watermarkText: 'SnapWrap',
    };
}

// ─── Design Tab Panels ──────────────────────────────────────────────────────

type DesignTab = 'presets' | 'layout' | 'style' | 'text' | 'stickers' | 'shapes' | 'layers';

interface TemplateDesignerProps {
    initialTemplate?: TemplateConfig | null;
    onSave: (config: TemplateConfig) => void | Promise<void>;
    onClose: () => void;
    /** 'strip' (default) designs a print layout. 'screen' designs the booth's welcome screen: no photo slots, no print settings, fixed canvas. */
    mode?: 'strip' | 'screen';
    /** Screen mode: the event's colours, which the starting designs are made from */
    scheme?: ColorScheme;
}

type ElementKind = 'slot' | 'text' | 'sticker' | 'shape';

/** Element ids carry their kind as a prefix; anything else is a photo slot */
function kindOf(id: string): ElementKind {
    return id.startsWith('stk_') ? 'sticker' : id.startsWith('txt_') ? 'text' : id.startsWith('shp_') ? 'shape' : 'slot';
}

/**
 * How far an element reaches from its (x, y) in percent of the canvas: left/right/up/down.
 * Slots and shapes are anchored top-left; stickers and text are centred on (x, y). Text width is estimated.
 */
function extentOf(t: TemplateConfig, id: string): { l: number; r: number; u: number; d: number } {
    const kind = kindOf(id);
    if (kind === 'sticker') {
        const st = (t.stickers || []).find(x => x.id === id);
        if (st) {
            const w = (st.width / t.width) * 100;
            const h = st.height > 0 ? (st.height / t.height) * 100 : w * (t.width / t.height);
            return { l: w / 2, r: w / 2, u: h / 2, d: h / 2 };
        }
    } else if (kind === 'text') {
        const tx = t.textElements.find(x => x.id === id);
        if (tx) {
            const w = Math.min(100, ((tx.text.length || 1) * tx.fontSize * 0.55 / t.width) * 100);
            const h = (tx.fontSize * 1.3 / t.height) * 100;
            return { l: w / 2, r: w / 2, u: h / 2, d: h / 2 };
        }
    } else {
        const el = (kind === 'shape' ? (t.shapes || []) : t.slots).find(x => x.id === id);
        if (el) return { l: 0, r: el.width, u: 0, d: el.height };
    }
    return { l: 0, r: 0, u: 0, d: 0 };
}

const TAB_FOR_KIND: Record<ElementKind, DesignTab> = { slot: 'layout', text: 'text', sticker: 'stickers', shape: 'shapes' };

// ─── Component ──────────────────────────────────────────────────────────────

const CLIPBOARD_KEY = 'snapwrap.templateClipboard';

/** Follow one pointer until it lifts, or the browser takes it away (scroll, call, alt-tab) */
function trackPointer(e: React.PointerEvent, onMove: (ev: PointerEvent) => void, onEnd: () => void) {
    const id = e.pointerId;
    const move = (ev: PointerEvent) => { if (ev.pointerId === id) onMove(ev); };
    const end = (ev?: Event) => {
        if (ev && 'pointerId' in ev && ev.pointerId !== id) return;
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', end);
        window.removeEventListener('pointercancel', end);
        window.removeEventListener('blur', end);
        onEnd();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    window.addEventListener('blur', end);
}

const DEFAULT_SCHEME: ColorScheme = { preset: 'modern', primary: '#6366f1', secondary: '#ffffff' };

export default function TemplateDesigner({ initialTemplate, onSave, onClose, mode = 'strip', scheme = DEFAULT_SCHEME }: TemplateDesignerProps) {
    const screen = mode === 'screen';
    // What a new design starts as: a blank screen, or the first print layout
    const freshTemplate = (): TemplateConfig => (screen ? { ...WELCOME_DESIGN_PRESETS[0].make(scheme), id: generateId() } : normalizeTemplate({ id: generateId(), ...PRESET_TEMPLATES[0] }) as TemplateConfig);
    const [template, setTemplate] = useState<TemplateConfig>(() => {
        if (initialTemplate) return normalizeTemplate({ ...initialTemplate }) as TemplateConfig;
        return freshTemplate();
    });
    const [activeTab, setActiveTab] = useState<DesignTab>('presets');
    // One selection list for every element kind. The per-kind ids below are only set for a
    // single selection, which is what the properties panels edit.
    const [selectedIds, setSelectedIds] = useState<string[]>([]);
    const selectedIdsRef = useRef(selectedIds);
    selectedIdsRef.current = selectedIds;
    const soleId = selectedIds.length === 1 ? selectedIds[0] : null;
    const selectedTextId = soleId && kindOf(soleId) === 'text' ? soleId : null;
    const selectedStickerId = soleId && kindOf(soleId) === 'sticker' ? soleId : null;
    const selectedSlotId = soleId && kindOf(soleId) === 'slot' ? soleId : null;
    const selectedShapeId = soleId && kindOf(soleId) === 'shape' ? soleId : null;
    // Selecting an id replaces the selection; null only drops that kind
    const setSelectedTextId = useCallback((id: string | null) => setSelectedIds(prev => (id ? [id] : prev.filter(i => kindOf(i) !== 'text'))), []);
    const setSelectedStickerId = useCallback((id: string | null) => setSelectedIds(prev => (id ? [id] : prev.filter(i => kindOf(i) !== 'sticker'))), []);
    const setSelectedSlotId = useCallback((id: string | null) => setSelectedIds(prev => (id ? [id] : prev.filter(i => kindOf(i) !== 'slot'))), []);
    const setSelectedShapeId = useCallback((id: string | null) => setSelectedIds(prev => (id ? [id] : prev.filter(i => kindOf(i) !== 'shape'))), []);
    const [marquee, setMarquee] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
    // The background image lives only in the template (one source of truth, so undo/save/preview agree)
    const backgroundImage = template.backgroundImage || null;
    const [userStickers, setUserStickers] = useState<{ id: string; image_url: string; storage_path?: string }[]>([]);
    // Background removal: runs in the browser; the first run downloads the model
    const [autoRemoveBg, setAutoRemoveBg] = useState(false);
    const [bgRemoval, setBgRemoval] = useState<{ busy: boolean; message: string; error: string | null }>({ busy: false, message: '', error: null });
    const [loadingStickers, setLoadingStickers] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const [dragLayerId, setDragLayerId] = useState<string | null>(null);
    const [dragOverLayerId, setDragOverLayerId] = useState<string | null>(null);
    const visualizerRef = useRef<TemplateVisualizerHandle>(null);
    // Always tracks the latest template value — used by drag/resize end callbacks
    useTemplateFonts(template.textElements);
    const templateRef = useRef(template);
    // Templates saved before the background could be moved don't know their image's shape: measure it once
    useEffect(() => {
        const src = backgroundImage || template.backgroundImage;
        if (!src || template.backgroundAspect) return;
        let live = true;
        const img = new window.Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => { if (live && img.naturalHeight) setTemplate(prev => prev.backgroundAspect ? prev : { ...prev, backgroundAspect: img.naturalWidth / img.naturalHeight }); };
        img.src = src;
        return () => { live = false; };
    }, [backgroundImage, template.backgroundImage, template.backgroundAspect]);
    templateRef.current = template;

    // ── Context Menu State ──
    const [contextMenu, setContextMenu] = useState<{
        x: number;
        y: number;
        elementId: string;
        elementType: 'slot' | 'text' | 'sticker' | 'shape';
    } | null>(null);

    // ── History Management ──
    // Stored in a ref to avoid stale-closure bugs: pushToHistory/undo/redo never
    // read stale state because they always go through the ref directly.
    const historyRef = useRef<{ list: TemplateConfig[]; index: number }>({
        list: [JSON.parse(JSON.stringify(
            normalizeTemplate(initialTemplate ?? freshTemplate())
        ))],
        index: 0,
    });
    // Bumped on every history change to trigger re-renders for canUndo/canRedo.
    const [, setHistoryVersion] = useState(0);
    const canUndo = historyRef.current.index > 0;
    const canRedo = historyRef.current.index < historyRef.current.list.length - 1;

    const pushToHistory = useCallback((newTemplate: TemplateConfig) => {
        const h = historyRef.current;
        if (JSON.stringify(newTemplate) === JSON.stringify(h.list[h.index])) return;
        const next = h.list.slice(0, h.index + 1);
        if (next.length >= 50) next.shift();
        next.push(JSON.parse(JSON.stringify(newTemplate)));
        historyRef.current = { list: next, index: next.length - 1 };
        setHistoryVersion(v => v + 1);
    }, []);

    /** Records whatever the template is once pending updates have been applied */
    const commit = useCallback(() => setTemplate(prev => { pushToHistory(prev); return prev; }), [pushToHistory]);

    const undo = useCallback(() => {
        const h = historyRef.current;
        if (h.index > 0) {
            const newIndex = h.index - 1;
            historyRef.current = { ...h, index: newIndex };
            setTemplate(JSON.parse(JSON.stringify(h.list[newIndex])));
            setHistoryVersion(v => v + 1);
        }
    }, []);

    const redo = useCallback(() => {
        const h = historyRef.current;
        if (h.index < h.list.length - 1) {
            const newIndex = h.index + 1;
            historyRef.current = { ...h, index: newIndex };
            setTemplate(JSON.parse(JSON.stringify(h.list[newIndex])));
            setHistoryVersion(v => v + 1);
        }
    }, []);

    const previewRef = useRef<HTMLDivElement>(null);

    // Leaving with edits that were never saved: ask first
    const requestClose = useCallback(() => {
        if (historyRef.current.index > 0 && !window.confirm('Discard your unsaved changes?')) return;
        onClose();
    }, [onClose]);
    useEffect(() => {
        const warn = (e: BeforeUnloadEvent) => { if (historyRef.current.index > 0) { e.preventDefault(); e.returnValue = ''; } };
        window.addEventListener('beforeunload', warn);
        return () => window.removeEventListener('beforeunload', warn);
    }, []);

    // Undo/redo can remove elements that are still selected; drop those ids so panels never look up a missing element
    useEffect(() => {
        const alive = new Set([...template.slots, ...(template.stickers || []), ...template.textElements, ...(template.shapes || [])].map(el => el.id));
        setSelectedIds(prev => (prev.every(id => alive.has(id)) ? prev : prev.filter(id => alive.has(id))));
    }, [template]);
    const [workspaceZoom, setWorkspaceZoom] = useState(1);
    // Where the canvas sits on the workspace (screen px from the centre), for dragging it around
    const [workspacePan, setWorkspacePan] = useState({ x: 0, y: 0 });
    const [panning, setPanning] = useState(false);
    const mainRef = useRef<HTMLElement>(null);
    const zoomRef = useRef(1);
    // Scale the canvas so the whole template is visible in the work area (never above 100%)
    const fitToScreen = useCallback(() => {
        const box = mainRef.current?.getBoundingClientRect();
        if (!box) return;
        const t = templateRef.current;
        const pad = window.innerWidth < 1024 ? 24 : 140;
        const z = Math.min(1, (box.width - pad) / t.width, (box.height - pad) / t.height);
        setWorkspaceZoom(Math.max(0.2, Math.round(z * 100) / 100));
        setWorkspacePan({ x: 0, y: 0 });
    }, []);
    // Fit when the editor opens, and whenever the canvas or the work area changes size
    useEffect(() => {
        const el = mainRef.current;
        let id = requestAnimationFrame(fitToScreen);
        const watch = new ResizeObserver(() => { cancelAnimationFrame(id); id = requestAnimationFrame(fitToScreen); });
        if (el) watch.observe(el);
        return () => { cancelAnimationFrame(id); watch.disconnect(); };
    }, [fitToScreen, template.width, template.height]);
    zoomRef.current = workspaceZoom;
    const panRef = useRef({ x: 0, y: 0 });
    panRef.current = workspacePan;

    // Cmd/Ctrl + scroll (or a trackpad pinch) zooms towards the pointer
    useEffect(() => {
        const el = mainRef.current;
        if (!el) return;
        const onWheel = (e: WheelEvent) => {
            if (!(e.ctrlKey || e.metaKey)) return;
            e.preventDefault();
            const z = zoomRef.current;
            const next = Math.min(3, Math.max(0.2, z * Math.exp(-e.deltaY * (e.ctrlKey && !e.metaKey ? 0.01 : 0.0025))));
            const rect = previewRef.current?.getBoundingClientRect();
            if (rect) {
                const dx = e.clientX - (rect.left + rect.width / 2), dy = e.clientY - (rect.top + rect.height / 2);
                const f = 1 - next / z;
                setWorkspacePan(p => ({ x: p.x + dx * f, y: p.y + dy * f }));
            }
            setWorkspaceZoom(next);
        };
        el.addEventListener('wheel', onWheel, { passive: false });
        return () => el.removeEventListener('wheel', onWheel);
    }, []);

    // Drag the empty area around the canvas to move the canvas
    const beginPan = (e: React.PointerEvent) => {
        if (!e.isPrimary || (e.button !== 0 && e.button !== 1)) return;
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        setSelectedIds([]);
        const sx = e.clientX, sy = e.clientY;
        const base = panRef.current;
        setPanning(true);
        trackPointer(e, ev => setWorkspacePan({ x: base.x + ev.clientX - sx, y: base.y + ev.clientY - sy }), () => setPanning(false));
    };

    // ── Custom Presets Management ──
    const [userPresets, setUserPresets] = useState<{name: string, width: number, height: number}[]>([]);

    useEffect(() => {
        const saved = localStorage.getItem('snapwrap_user_presets');
        if (saved) {
            try {
                setUserPresets(JSON.parse(saved));
            } catch (e) {
                console.error("Failed to load user presets", e);
            }
        }
    }, []);

    const saveCustomPreset = () => {
        const name = prompt("Enter a name for this custom size:", `${template.width}x${template.height} Custom`);
        if (!name) return;
        
        const newPreset = { name, width: template.width, height: template.height };
        const updated = [...userPresets, newPreset];
        setUserPresets(updated);
        localStorage.setItem('snapwrap_user_presets', JSON.stringify(updated));
    };

    const deleteCustomPreset = (index: number) => {
        if (!confirm("Are you sure you want to delete this custom size?")) return;
        const updated = userPresets.filter((_, i) => i !== index);
        setUserPresets(updated);
        localStorage.setItem('snapwrap_user_presets', JSON.stringify(updated));
    };

    /** The paper name without its sideways variant ('A4 landscape' is A4 turned) */
    const paperBaseName = (name: string) => name === '152mm x 102mm' ? '102mm x 152mm' : name === 'A4 landscape' ? 'A4' : name;

    /**
     * Picks the paper and gives the canvas the same shape, so what is designed is what prints: no trimming,
     * no white borders. With several copies on a sheet (two strips on a 4x6) the canvas is one copy, so it stays.
     */
    const applyPaper = (paperIn: PaperSize, landscape: boolean) => {
        const cur = templateRef.current;
        const setup = readPrintSetup(cur.print);
        const paper: PaperSize = { ...paperIn, name: paperBaseName(paperIn.name), landscape: landscape || undefined };
        let next: TemplateConfig = { ...cur, print: { ...setup, paper } };
        if (setup.perSheet === 1) {
            const ratio = Math.max(paper.width, paper.height) / Math.min(paper.width, paper.height);
            next = landscape ? { ...next, width: Math.round(420 * ratio), height: 420 } : { ...next, width: 420, height: Math.round(420 * ratio) };
        }
        setTemplate(next);
        pushToHistory(next);
    };

    const rotateCanvas = () => {
        const setup = readPrintSetup(template.print);
        if (setup.perSheet === 1) { applyPaper(setup.paper, !(template.width > template.height)); return; }
        const next = { ...template, width: template.height, height: template.width };
        setTemplate(next);
        pushToHistory(next);
    };

    // ── Keyboard Shortcuts (Undo/Redo/Zoom) ──
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            const isCtrl = e.ctrlKey || e.metaKey;
            
            // Zoom: Ctrl + / Ctrl -
            if (isCtrl && (e.key === '=' || e.key === '+')) {
                e.preventDefault();
                setWorkspaceZoom(prev => Math.min(3, prev + 0.1));
            }
            if (isCtrl && e.key === '-') {
                e.preventDefault();
                setWorkspaceZoom(prev => Math.max(0.2, prev - 0.1));
            }
            if (isCtrl && e.key === '0') {
                e.preventDefault();
                fitToScreen();
            }
            // Undo/redo live in the shortcut handler below (handling them here too undid two steps)
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, []);

    // ── Fetch User Stickers ──
    useEffect(() => {
        const fetchUserStickers = async () => {
            setLoadingStickers(true);
            const { data: { user } } = await supabase.auth.getUser();
            if (!user) {
                setLoadingStickers(false);
                return;
            }

            const { data, error } = await supabase
                .from('user_stickers')
                .select('id, image_url, storage_path')
                .eq('user_id', user.id)
                .order('created_at', { ascending: false });

            if (!error && data) {
                setUserStickers(data);
            }
            setLoadingStickers(false);
        };

        fetchUserStickers();
    }, []);
    const update = useCallback((patch: Partial<TemplateConfig>) => {
        setTemplate((prev) => ({ ...prev, ...patch }));
    }, []);

    const getNextZIndex = useCallback(() => {
        const all = [
            ...template.slots.map(s => s.zIndex ?? 0),
            ...(template.stickers || []).map(s => s.zIndex ?? 0),
            ...template.textElements.map(t => t.zIndex ?? 0),
            ...(template.shapes || []).map(s => s.zIndex ?? 0),
        ];
        return all.length > 0 ? Math.max(...all) + 1 : 1;
    }, [template]);

    const applyPreset = useCallback((preset: Omit<TemplateConfig, 'id'>) => {
        // Keep identity (id + the name the user chose) and print setup, so saving replaces this template
        const cur = templateRef.current;
        const next = normalizeTemplate({
            stickers: [], shapes: [], ...preset,
            // The paper follows the design (an A4 design brings A4), so the print is never a different shape from the canvas.
            // Strips keep the sheet setup, since several of them share one sheet.
            id: cur.id, print: preset.print ?? (preset.width < 300 ? cur.print : undefined),
            // A design's own name is replaced by the next one; a name the user typed stays
            name: !cur.name || PRESET_TEMPLATES.some(p => p.name === cur.name) ? preset.name : cur.name,
        }) as TemplateConfig;
        setTemplate(next);
        pushToHistory(next);
        setSelectedTextId(null);
        setSelectedStickerId(null);
        setSelectedSlotId(null);
        setSelectedShapeId(null);
    }, [pushToHistory]);

    // Screen mode: swap in a starting design, keeping this design's id and the name the user gave it
    const applyWelcomePreset = (preset: WelcomeDesignPreset) => {
        const cur = templateRef.current;
        const next = { ...preset.make(scheme), id: cur.id, name: cur.name && !WELCOME_DESIGN_PRESETS.some(x => x.name === cur.name) ? cur.name : preset.name } as TemplateConfig;
        setTemplate(next);
        pushToHistory(next);
        setSelectedIds([]);
    };

    const setLayout = useCallback((rows: number, cols: number) => {
        const blank = createBlankTemplate(rows, cols);
        const next = { ...template, layout: blank.layout, slots: blank.slots };
        setTemplate(next);
        pushToHistory(next);
    }, [template, pushToHistory]);

    const updateSlot = useCallback((id: string, patch: Partial<PhotoSlot>) => {
        setTemplate(prev => ({
            ...prev,
            slots: prev.slots.map(s => s.id === id ? { ...s, ...patch } : s),
        }));
    }, []);

    const deleteSlot = useCallback((id: string) => {
        setTemplate(prev => {
            const next = {
                ...prev,
                slots: prev.slots.filter(s => s.id !== id),
            };
            pushToHistory(next);
            return next;
        });
        setSelectedSlotId(null);
    }, [pushToHistory]);

    // Text operations
    const updateText = useCallback((id: string, patch: Partial<TextElement>) => {
        setTemplate(prev => ({
            ...prev,
            textElements: prev.textElements.map(t => t.id === id ? { ...t, ...patch } : t),
        }));
    }, []);

    const addTextElement = useCallback(() => {
        const el = createDefaultTextElement();
        el.zIndex = getNextZIndex();
        setTemplate(prev => {
            const next = { ...prev, textElements: [...prev.textElements, el] };
            pushToHistory(next);
            return next;
        });
        setSelectedTextId(el.id);
    }, [pushToHistory, getNextZIndex]);

    const deleteTextElement = useCallback((id: string) => {
        setTemplate(prev => {
            const next = {
                ...prev,
                textElements: prev.textElements.filter(t => t.id !== id),
            };
            pushToHistory(next);
            return next;
        });
        setSelectedTextId(null);
    }, [pushToHistory]);

    // Sticker operations
    const createDefaultSticker = (src: string): Sticker => ({
        id: `stk_${Date.now()}`,
        src,
        x: 50,
        y: 50,
        width: 100,
        height: 0,
        rotation: 0,
        cropX: 0,
        cropY: 0,
        flipX: false,
        flipY: false,
        opacity: 1,
    });

    const addSticker = useCallback((src: string) => {
        const stk = createDefaultSticker(src);
        stk.zIndex = getNextZIndex();
        setTemplate(prev => {
            const next = { ...prev, stickers: [...(prev.stickers || []), stk] };
            pushToHistory(next);
            return next;
        });
        setSelectedStickerId(stk.id);
    }, [pushToHistory, getNextZIndex]);

    const updateSticker = useCallback((id: string, patch: Partial<Sticker>) => {
        setTemplate(prev => ({
            ...prev,
            stickers: (prev.stickers || []).map(s => s.id === id ? { ...s, ...patch } : s),
        }));
    }, []);

    const deleteSticker = useCallback((id: string) => {
        setTemplate(prev => {
            const next = {
                ...prev,
                stickers: (prev.stickers || []).filter(s => s.id !== id),
            };
            pushToHistory(next);
            return next;
        });
        setSelectedStickerId(null);
    }, [pushToHistory]);

    // Shape operations
    const addShape = useCallback((shapeType: ShapeElement['shapeType']) => {
        const sh: ShapeElement = {
            id: `shp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            shapeType,
            x: 30,
            y: 30,
            width: 40,
            height: 25,
            rotation: 0,
            fillColor: '#6366f1',
            strokeColor: '#ffffff',
            strokeWidth: 0,
            borderRadius: 0,
            opacity: 1,
            zIndex: getNextZIndex(),
        };
        setTemplate(prev => {
            const next = { ...prev, shapes: [...(prev.shapes || []), sh] };
            pushToHistory(next);
            return next;
        });
        setSelectedShapeId(sh.id);
        setSelectedTextId(null);
        setSelectedStickerId(null);
        setSelectedSlotId(null);
        setActiveTab('shapes');
    }, [pushToHistory, getNextZIndex]);

    const updateShape = useCallback((id: string, patch: Partial<ShapeElement>) => {
        setTemplate(prev => ({
            ...prev,
            shapes: (prev.shapes || []).map(s => s.id === id ? { ...s, ...patch } : s),
        }));
    }, []);

    const deleteShape = useCallback((id: string) => {
        setTemplate(prev => {
            const next = { ...prev, shapes: (prev.shapes || []).filter(s => s.id !== id) };
            pushToHistory(next);
            return next;
        });
        setSelectedShapeId(null);
    }, [pushToHistory]);

    // ── Selection, group move, rotate, marquee ──
    const elementList = useCallback((t: TemplateConfig) => [
        ...t.slots, ...(t.stickers || []), ...t.textElements, ...(t.shapes || []),
    ] as { id: string; x: number; y: number; rotation: number; locked?: boolean }[], []);

    const findElement = useCallback((id: string) => elementList(templateRef.current).find(el => el.id === id), [elementList]);

    const setRotation = useCallback((id: string, rotation: number) => {
        const kind = kindOf(id);
        if (kind === 'slot') updateSlot(id, { rotation });
        else if (kind === 'text') updateText(id, { rotation });
        else if (kind === 'sticker') updateSticker(id, { rotation });
        else updateShape(id, { rotation });
    }, [updateSlot, updateText, updateSticker, updateShape]);

    const [gesture, setGesture] = useState<{ badge: string | null; guides: Guide[] } | null>(null);
    const [sheetOpen, setSheetOpen] = useState(true);

    /** Lines the dragged item can stick to: the canvas sides and middle, and those of everything else (screen px) */
    const snapTargets = useCallback((skip: Set<string>) => {
        const canvas = previewRef.current!;
        const xs: number[] = [], ys: number[] = [];
        const add = (r: DOMRect) => { xs.push(r.left, r.left + r.width / 2, r.right); ys.push(r.top, r.top + r.height / 2, r.bottom); };
        add(canvas.getBoundingClientRect());
        canvas.querySelectorAll('[data-el-id]').forEach(n => { if (!skip.has(n.getAttribute('data-el-id')!)) add(n.getBoundingClientRect()); });
        return { xs, ys };
    }, []);

    const toAreaGuides = useCallback((guides: Guide[]) => {
        const o = mainRef.current!.getBoundingClientRect();
        return guides.map(g => ({ axis: g.axis, at: g.at - (g.axis === 'x' ? o.left : o.top) }));
    }, []);

    /** Press on an element: selects it (shift/ctrl/cmd adds to the selection) and drags the whole selection */
    const beginElementPress = useCallback((e: React.PointerEvent, id: string) => {
        e.stopPropagation();
        // A second finger must not start a second drag
        if (!e.isPrimary) return;
        const additive = e.shiftKey || e.metaKey || e.ctrlKey;
        let ids = selectedIdsRef.current;
        if (additive) {
            const adding = !ids.includes(id);
            ids = adding ? [...ids, id] : ids.filter(i => i !== id);
            setSelectedIds(ids);
            if (!adding) return;
        } else if (!ids.includes(id)) {
            ids = [id];
            setSelectedIds(ids);
        }
        if (ids.length === 1) setActiveTab(TAB_FOR_KIND[kindOf(id)]);
        if (e.button !== 0) return;

        const movable = ids.map(i => findElement(i)).filter((el): el is NonNullable<typeof el> => !!el && !el.locked);
        const canvas = previewRef.current;
        if (movable.length === 0 || !canvas) return;
        e.preventDefault();

        const origin = new Map(movable.map(el => [el.id, { x: el.x, y: el.y }]));
        const rects = movable.map(el => canvas.querySelector(`[data-el-id="${el.id}"]`)!.getBoundingClientRect());
        const group = { l: Math.min(...rects.map(r => r.left)), t: Math.min(...rects.map(r => r.top)), r: Math.max(...rects.map(r => r.right)), b: Math.max(...rects.map(r => r.bottom)) };
        const board = canvas.getBoundingClientRect();
        const { xs, ys } = snapTargets(new Set(movable.map(el => el.id)));
        const perX = canvas.clientWidth * zoomRef.current, perY = canvas.clientHeight * zoomRef.current;
        const mid = { x: (group.l + group.r) / 2, y: (group.t + group.b) / 2 };
        const startX = e.clientX, startY = e.clientY;
        let moved = false;

        trackPointer(e, ev => {
            let dx = ev.clientX - startX, dy = ev.clientY - startY;
            // A small wobble is a tap, not a move
            if (!moved && Math.hypot(dx, dy) < (ev.pointerType === 'touch' ? 8 : 3)) return;
            moved = true;
            if (ev.shiftKey && !additive) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
            let guides: Guide[] = [];
            if (!ev.altKey) {
                const snap = snapBounds({ l: group.l + dx, r: group.r + dx, t: group.t + dy, b: group.b + dy }, xs, ys);
                dx += snap.dx;
                dy += snap.dy;
                guides = snap.guides;
            }
            // The middle of the selection stays on the canvas, so nothing can get lost outside it
            dx = Math.max(board.left - mid.x, Math.min(board.right - mid.x, dx));
            dy = Math.max(board.top - mid.y, Math.min(board.bottom - mid.y, dy));
            const shift = <T extends { id: string; x: number; y: number }>(el: T): T => {
                const o = origin.get(el.id);
                return o ? { ...el, x: o.x + dx / perX * 100, y: o.y + dy / perY * 100 } : el;
            };
            setGesture({ badge: null, guides: toAreaGuides(guides) });
            setTemplate(prev => ({
                ...prev,
                slots: prev.slots.map(shift),
                stickers: (prev.stickers || []).map(shift),
                textElements: prev.textElements.map(shift),
                shapes: (prev.shapes || []).map(shift),
            }));
        }, () => {
            setGesture(null);
            if (moved) commit();
            else if (!additive && ids.length > 1) setSelectedIds([id]);
        });
    }, [findElement, snapTargets, toAreaGuides, commit]);

    /** The round handle turns the element about its middle; Shift steps by 15° */
    const beginRotate = useCallback((e: React.PointerEvent) => {
        e.stopPropagation();
        e.preventDefault();
        const id = selectedIdsRef.current[0];
        const node = previewRef.current?.querySelector(`[data-el-id="${id}"]`);
        const el = findElement(id);
        if (!node || !el || el.locked) return;
        const box = node.getBoundingClientRect();
        const cx = box.left + box.width / 2;
        const cy = box.top + box.height / 2;
        const angleOf = (x: number, y: number) => (Math.atan2(y - cy, x - cx) * 180) / Math.PI;
        const startAngle = angleOf(e.clientX, e.clientY);
        const startRotation = el.rotation || 0;
        setGesture({ badge: `${Math.round(startRotation)}°`, guides: [] });

        trackPointer(e, ev => {
            const deg = snapAngle(startRotation + angleOf(ev.clientX, ev.clientY) - startAngle, ev.shiftKey);
            setRotation(id, deg);
            setGesture({ badge: `${deg}°`, guides: [] });
        }, () => { setGesture(null); commit(); });
    }, [findElement, setRotation, commit]);

    /** Resize by a handle: the opposite side or corner stays where it is */
    const startResize = useCallback((e: React.PointerEvent, handle: Handle, frame: Frame) => {
        e.stopPropagation();
        e.preventDefault();
        const id = selectedIdsRef.current[0];
        const t = templateRef.current;
        const canvas = previewRef.current, area = mainRef.current;
        if (!canvas || !area) return;
        const zoom = zoomRef.current;
        const origin = area.getBoundingClientRect();
        const board = canvas.getBoundingClientRect();
        const perX = canvas.clientWidth * zoom, perY = canvas.clientHeight * zoom;
        const pctX = (x: number) => (x - board.left - canvas.clientLeft * zoom) / perX * 100;
        const pctY = (y: number) => (y - board.top - canvas.clientTop * zoom) / perY * 100;
        const f = { ...frame, cx: frame.cx + origin.left, cy: frame.cy + origin.top };
        const start = { x: e.clientX, y: e.clientY };
        const kind = kindOf(id);
        let onMove: (ev: PointerEvent) => void;

        if (kind === 'text') {
            const el = t.textElements.find(x => x.id === id);
            if (!el) return;
            onMove = ev => {
                const r = scaleFromCorner(f, handle, start, { x: ev.clientX, y: ev.clientY }, 6 / el.fontSize, 400 / el.fontSize);
                const fontSize = Math.round(el.fontSize * r.scale * 10) / 10;
                updateText(id, { fontSize, x: pctX(r.cx), y: pctY(r.cy) });
                setGesture({ badge: `${Math.round(fontSize)} px`, guides: [] });
            };
        } else if (kind === 'sticker') {
            const el = (t.stickers || []).find(x => x.id === id);
            if (!el) return;
            onMove = ev => {
                const r = scaleFromCorner(f, handle, start, { x: ev.clientX, y: ev.clientY }, 16 / el.width, 2000 / el.width);
                const width = Math.round(el.width * r.scale);
                updateSticker(id, { width, height: el.height > 0 ? Math.round(el.height * r.scale) : el.height, x: pctX(r.cx), y: pctY(r.cy) });
                setGesture({ badge: `${width} px wide`, guides: [] });
            };
        } else {
            const { xs, ys } = snapTargets(new Set([id]));
            const upright = !f.rotation;
            onMove = ev => {
                let dx = ev.clientX - start.x, dy = ev.clientY - start.y;
                let next = resizeFrame(f, handle, dx, dy, ev.shiftKey);
                let guides: Guide[] = [];
                // Upright boxes also stick their moving sides to the lines around them
                if (upright && !ev.shiftKey && !ev.altKey) {
                    const hx = handle.includes('e') ? 1 : handle.includes('w') ? -1 : 0;
                    const hy = handle.includes('s') ? 1 : handle.includes('n') ? -1 : 0;
                    const ex = next.cx + hx * next.w / 2, ey = next.cy + hy * next.h / 2;
                    const snap = snapBounds({ l: ex, r: ex, t: ey, b: ey }, hx ? xs : [], hy ? ys : []);
                    dx += snap.dx;
                    dy += snap.dy;
                    next = resizeFrame(f, handle, dx, dy);
                    guides = snap.guides;
                }
                const patch = { x: pctX(next.cx - next.w / 2), y: pctY(next.cy - next.h / 2), width: next.w / perX * 100, height: next.h / perY * 100 };
                if (kind === 'shape') {
                    const line = (t.shapes || []).find(x => x.id === id)?.shapeType === 'line';
                    updateShape(id, line ? { x: patch.x, width: patch.width } : patch);
                } else {
                    updateSlot(id, patch);
                }
                setGesture({ badge: `${Math.round(next.w / zoom)} × ${Math.round(next.h / zoom)}`, guides: toAreaGuides(guides) });
            };
        }

        setGesture({ badge: null, guides: [] });
        trackPointer(e, onMove, () => { setGesture(null); commit(); });
    }, [updateText, updateSticker, updateShape, updateSlot, snapTargets, toAreaGuides, commit]);

    /** Drag on empty canvas to box-select every element the rectangle touches */
    const beginMarquee = useCallback((e: React.PointerEvent) => {
        if (!e.isPrimary || e.button !== 0 || e.target !== e.currentTarget || !previewRef.current) return;
        e.preventDefault();
        const additive = e.shiftKey || e.metaKey || e.ctrlKey;
        const base = additive ? selectedIdsRef.current : [];
        const startX = e.clientX;
        const startY = e.clientY;
        let dragging = false;

        const toLocal = (clientX: number, clientY: number) => {
            const rect = previewRef.current!.getBoundingClientRect();
            const k = previewRef.current!.offsetWidth / rect.width;
            return { x: (clientX - rect.left) * k, y: (clientY - rect.top) * k };
        };
        const hits = (ev: MouseEvent) => {
            const l = Math.min(startX, ev.clientX), r = Math.max(startX, ev.clientX);
            const t = Math.min(startY, ev.clientY), b = Math.max(startY, ev.clientY);
            const found: string[] = [];
            previewRef.current?.querySelectorAll('[data-el-id]').forEach(node => {
                const n = node.getBoundingClientRect();
                if (n.left < r && n.right > l && n.top < b && n.bottom > t) found.push(node.getAttribute('data-el-id')!);
            });
            return found;
        };
        const onMove = (ev: MouseEvent) => {
            if (!dragging && Math.hypot(ev.clientX - startX, ev.clientY - startY) < 3) return;
            dragging = true;
            const a = toLocal(startX, startY);
            const b = toLocal(ev.clientX, ev.clientY);
            setMarquee({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) });
            setSelectedIds(Array.from(new Set([...base, ...hits(ev)])));
        };
        trackPointer(e, onMove, () => {
            setMarquee(null);
            if (!dragging) {
                if (!additive) setSelectedIds([]);
                return;
            }
            const ids = selectedIdsRef.current;
            if (ids.length === 1) setActiveTab(TAB_FOR_KIND[kindOf(ids[0])]);
        });
    }, []);

    const deleteSelected = useCallback(() => {
        const doomed = new Set(selectedIdsRef.current.filter(id => !findElement(id)?.locked));
        if (doomed.size === 0) return;
        setTemplate(prev => {
            const next = {
                ...prev,
                slots: prev.slots.filter(el => !doomed.has(el.id)),
                stickers: (prev.stickers || []).filter(el => !doomed.has(el.id)),
                textElements: prev.textElements.filter(el => !doomed.has(el.id)),
                shapes: (prev.shapes || []).filter(el => !doomed.has(el.id)),
            };
            pushToHistory(next);
            return next;
        });
        setSelectedIds([]);
    }, [findElement, pushToHistory]);

    const duplicateSelected = useCallback(() => {
        const ids = new Set(selectedIdsRef.current);
        if (ids.size === 0) return;
        const stamp = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        const copies: string[] = [];
        const offset = <T extends { x: number; y: number }>(el: T) => ({ ...el, x: Math.min(el.x + 4, 96), y: Math.min(el.y + 4, 96) });
        setTemplate(prev => {
            let slotNo = prev.slots.reduce((m, s) => Math.max(m, parseInt(s.id.replace(/\D/g, ''), 10) || 0), 0);
            const next = {
                ...prev,
                slots: [...prev.slots, ...prev.slots.filter(el => ids.has(el.id)).map(el => {
                    const id = `s${++slotNo}`;
                    copies.push(id);
                    return { ...offset(el), id, photo: undefined };
                })],
                stickers: [...(prev.stickers || []), ...(prev.stickers || []).filter(el => ids.has(el.id)).map((el, i) => {
                    const id = `stk_${stamp}_${i}`;
                    copies.push(id);
                    return { ...offset(el), id };
                })],
                textElements: [...prev.textElements, ...prev.textElements.filter(el => ids.has(el.id)).map((el, i) => {
                    const id = `txt_${stamp}_${i}`;
                    copies.push(id);
                    return { ...offset(el), id };
                })],
                shapes: [...(prev.shapes || []), ...(prev.shapes || []).filter(el => ids.has(el.id)).map((el, i) => {
                    const id = `shp_${stamp}_${i}`;
                    copies.push(id);
                    return { ...offset(el), id };
                })],
            };
            pushToHistory(next);
            return next;
        });
        setSelectedIds(copies);
    }, [pushToHistory]);

    // ── Copy / paste (also between templates: the clipboard lives in localStorage) ──
    const pasteCountRef = useRef(0);
    const copySelected = useCallback(() => {
        const ids = new Set(selectedIdsRef.current);
        if (ids.size === 0) return false;
        const t = templateRef.current;
        const payload = {
            // Slots and shapes are sized in percent, so keep the template size to paste them at the same pixel size
            from: { width: t.width, height: t.height },
            slots: t.slots.filter(el => ids.has(el.id)),
            stickers: (t.stickers || []).filter(el => ids.has(el.id)),
            textElements: t.textElements.filter(el => ids.has(el.id)),
            shapes: (t.shapes || []).filter(el => ids.has(el.id)),
        };
        try { localStorage.setItem(CLIPBOARD_KEY, JSON.stringify(payload)); } catch { /* storage blocked */ }
        pasteCountRef.current = 0;
        return true;
    }, []);

    const pasteClipboard = useCallback(() => {
        let payload: { from?: { width: number; height: number }; slots?: PhotoSlot[]; stickers?: Sticker[]; textElements?: TextElement[]; shapes?: ShapeElement[] } | null = null;
        try { payload = JSON.parse(localStorage.getItem(CLIPBOARD_KEY) || 'null'); } catch { /* ignore */ }
        if (!payload) return;
        const stamp = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        const shift = 4 * ++pasteCountRef.current;
        const copies: string[] = [];
        const place = <T extends { x: number; y: number }>(el: T) => ({ ...el, x: Math.min(el.x + shift, 96), y: Math.min(el.y + shift, 96), locked: false });
        const sx = payload.from ? payload.from.width / templateRef.current.width : 1;
        const sy = payload.from ? payload.from.height / templateRef.current.height : 1;
        const sized = <T extends { width: number; height: number }>(el: T) => ({ ...el, width: Math.min(el.width * sx, 100), height: Math.min(el.height * sy, 100) });
        setTemplate(prev => {
            let slotNo = prev.slots.reduce((m, el) => Math.max(m, parseInt(el.id.replace(/\D/g, ''), 10) || 0), 0);
            const next = {
                ...prev,
                slots: [...prev.slots, ...(payload!.slots || []).map(el => {
                    const id = `s${++slotNo}`;
                    copies.push(id);
                    // A pasted slot is a new shot, not another copy of the one it came from
                    return { ...sized(place(el)), id, photo: undefined };
                })],
                stickers: [...(prev.stickers || []), ...(payload!.stickers || []).map((el, i) => {
                    const id = `stk_${stamp}_${i}`;
                    copies.push(id);
                    return { ...place(el), id };
                })],
                textElements: [...prev.textElements, ...(payload!.textElements || []).map((el, i) => {
                    const id = `txt_${stamp}_${i}`;
                    copies.push(id);
                    return { ...place(el), id };
                })],
                shapes: [...(prev.shapes || []), ...(payload!.shapes || []).map((el, i) => {
                    const id = `shp_${stamp}_${i}`;
                    copies.push(id);
                    return { ...sized(place(el)), id };
                })],
            };
            pushToHistory(next);
            return next;
        });
        setSelectedIds(copies);
    }, [pushToHistory]);

    const shotNumber = (slot: { photo?: number }, index: number) => (slot.photo && slot.photo > 0 ? slot.photo : index + 1);

    /** Swap the photo numbers of two neighbouring groups of slots */
    const swapShots = (a: number[], b: number[]) => {
        const t = templateRef.current;
        const noA = shotNumber(t.slots[a[0]], a[0]);
        const noB = shotNumber(t.slots[b[0]], b[0]);
        const next = {
            ...t,
            slots: t.slots.map((s, i) => a.includes(i) ? { ...s, photo: noB } : b.includes(i) ? { ...s, photo: noA } : s),
        };
        setTemplate(next);
        pushToHistory(next);
    };

    const toggleLockSelected = useCallback(() => {
        const ids = new Set(selectedIdsRef.current);
        setTemplate(prev => {
            const lock = ![...prev.slots, ...(prev.stickers || []), ...prev.textElements, ...(prev.shapes || [])].filter(el => ids.has(el.id)).every(el => el.locked);
            const flip = <T extends { id: string; locked?: boolean }>(el: T): T => (ids.has(el.id) ? { ...el, locked: lock } : el);
            const next = {
                ...prev,
                slots: prev.slots.map(flip),
                stickers: (prev.stickers || []).map(flip),
                textElements: prev.textElements.map(flip),
                shapes: (prev.shapes || []).map(flip),
            };
            pushToHistory(next);
            return next;
        });
    }, [pushToHistory]);

    // ── Context Menu Handlers ──
    const openContextMenu = useCallback((e: React.MouseEvent, elementId: string, elementType: 'slot' | 'text' | 'sticker' | 'shape') => {
        e.preventDefault();
        e.stopPropagation();
        setContextMenu({ x: e.clientX, y: e.clientY, elementId, elementType });
        // Auto-select the element
        if (!selectedIdsRef.current.includes(elementId)) setSelectedIds([elementId]);
    }, []);

    const duplicateElement = useCallback((id: string, type: 'slot' | 'text' | 'sticker' | 'shape') => {
        if (type === 'slot') {
            const src = template.slots.find(s => s.id === id);
            if (!src) return;
            // Next free id (counting would reuse an id after a delete) and its own shot
            const newId = `s${template.slots.reduce((m, sl) => Math.max(m, parseInt(sl.id.replace(/\D/g, ''), 10) || 0), 0) + 1}`;
            const dup = { ...src, id: newId, photo: undefined, x: Math.min(src.x + 5, 90), y: Math.min(src.y + 5, 90), zIndex: getNextZIndex() };
            setTemplate(prev => { const next = { ...prev, slots: [...prev.slots, dup] }; pushToHistory(next); return next; });
            setSelectedSlotId(newId);
        } else if (type === 'text') {
            const src = template.textElements.find(t => t.id === id);
            if (!src) return;
            const dup = { ...src, id: `txt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, x: Math.min(src.x + 5, 95), y: Math.min(src.y + 5, 95), zIndex: getNextZIndex() };
            setTemplate(prev => { const next = { ...prev, textElements: [...prev.textElements, dup] }; pushToHistory(next); return next; });
            setSelectedTextId(dup.id);
        } else if (type === 'sticker') {
            const src = (template.stickers || []).find(s => s.id === id);
            if (!src) return;
            const dup = { ...src, id: `stk_${Date.now()}`, x: Math.min(src.x + 5, 95), y: Math.min(src.y + 5, 95), zIndex: getNextZIndex() };
            setTemplate(prev => { const next = { ...prev, stickers: [...(prev.stickers || []), dup] }; pushToHistory(next); return next; });
            setSelectedStickerId(dup.id);
        } else if (type === 'shape') {
            const src = (template.shapes || []).find(s => s.id === id);
            if (!src) return;
            const dup = { ...src, id: `shp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, x: Math.min(src.x + 5, 95), y: Math.min(src.y + 5, 95), zIndex: getNextZIndex() };
            setTemplate(prev => { const next = { ...prev, shapes: [...(prev.shapes || []), dup] }; pushToHistory(next); return next; });
            setSelectedShapeId(dup.id);
        }
        setContextMenu(null);
    }, [template, pushToHistory, getNextZIndex]);

    const resetElementPosition = useCallback((id: string, type: 'slot' | 'text' | 'sticker' | 'shape') => {
        setTemplate(prev => {
            let next = { ...prev };
            if (type === 'slot') next = { ...next, slots: next.slots.map(s => s.id === id ? { ...s, x: 10, y: 10, rotation: 0 } : s) };
            else if (type === 'text') next = { ...next, textElements: next.textElements.map(t => t.id === id ? { ...t, x: 50, y: 50, rotation: 0 } : t) };
            else if (type === 'sticker') next = { ...next, stickers: (next.stickers || []).map(s => s.id === id ? { ...s, x: 50, y: 50, rotation: 0 } : s) };
            else next = { ...next, shapes: (next.shapes || []).map(s => s.id === id ? { ...s, x: 30, y: 30, rotation: 0 } : s) };
            pushToHistory(next);
            return next;
        });
        setContextMenu(null);
    }, [pushToHistory]);

    const resetElementRotation = useCallback((id: string, type: 'slot' | 'text' | 'sticker' | 'shape') => {
        setTemplate(prev => {
            let next = { ...prev };
            if (type === 'slot') next = { ...next, slots: next.slots.map(s => s.id === id ? { ...s, rotation: 0 } : s) };
            else if (type === 'text') next = { ...next, textElements: next.textElements.map(t => t.id === id ? { ...t, rotation: 0 } : t) };
            else if (type === 'sticker') next = { ...next, stickers: (next.stickers || []).map(s => s.id === id ? { ...s, rotation: 0 } : s) };
            else next = { ...next, shapes: (next.shapes || []).map(s => s.id === id ? { ...s, rotation: 0 } : s) };
            pushToHistory(next);
            return next;
        });
        setContextMenu(null);
    }, [pushToHistory]);

    const bringToFront = useCallback((id: string, type: 'slot' | 'text' | 'sticker' | 'shape') => {
        const maxZ = Math.max(
            ...template.slots.map(s => s.zIndex ?? 0),
            ...(template.stickers || []).map(s => s.zIndex ?? 0),
            ...template.textElements.map(t => t.zIndex ?? 0),
            ...(template.shapes || []).map(s => s.zIndex ?? 0),
        );
        setTemplate(prev => {
            let next = { ...prev };
            if (type === 'slot') next = { ...next, slots: next.slots.map(s => s.id === id ? { ...s, zIndex: maxZ + 1 } : s) };
            else if (type === 'sticker') next = { ...next, stickers: (next.stickers || []).map(s => s.id === id ? { ...s, zIndex: maxZ + 1 } : s) };
            else if (type === 'shape') next = { ...next, shapes: (next.shapes || []).map(s => s.id === id ? { ...s, zIndex: maxZ + 1 } : s) };
            else next = { ...next, textElements: next.textElements.map(t => t.id === id ? { ...t, zIndex: maxZ + 1 } : t) };
            pushToHistory(next);
            return next;
        });
        setContextMenu(null);
    }, [template, pushToHistory]);

    const sendToBack = useCallback((id: string, type: 'slot' | 'text' | 'sticker' | 'shape') => {
        const minZ = Math.min(
            ...template.slots.map(s => s.zIndex ?? 0),
            ...(template.stickers || []).map(s => s.zIndex ?? 0),
            ...template.textElements.map(t => t.zIndex ?? 0),
            ...(template.shapes || []).map(s => s.zIndex ?? 0),
        );
        setTemplate(prev => {
            let next = { ...prev };
            if (type === 'slot') next = { ...next, slots: next.slots.map(s => s.id === id ? { ...s, zIndex: minZ - 1 } : s) };
            else if (type === 'sticker') next = { ...next, stickers: (next.stickers || []).map(s => s.id === id ? { ...s, zIndex: minZ - 1 } : s) };
            else if (type === 'shape') next = { ...next, shapes: (next.shapes || []).map(s => s.id === id ? { ...s, zIndex: minZ - 1 } : s) };
            else next = { ...next, textElements: next.textElements.map(t => t.id === id ? { ...t, zIndex: minZ - 1 } : t) };
            pushToHistory(next);
            return next;
        });
        setContextMenu(null);
    }, [template, pushToHistory]);

    const moveLayerUp = useCallback((id: string, _type: 'slot' | 'text' | 'sticker' | 'shape') => {
        setTemplate(prev => {
            const els = [
                ...prev.slots.map(s => ({ id: s.id, type: 'slot' as const, zIndex: s.zIndex ?? 0 })),
                ...(prev.stickers || []).map(s => ({ id: s.id, type: 'sticker' as const, zIndex: s.zIndex ?? 0 })),
                ...prev.textElements.map(t => ({ id: t.id, type: 'text' as const, zIndex: t.zIndex ?? 0 })),
                ...(prev.shapes || []).map(s => ({ id: s.id, type: 'shape' as const, zIndex: s.zIndex ?? 0 })),
            ].sort((a, b) => a.zIndex - b.zIndex).map((el, i) => ({ ...el, zIndex: i }));
            const idx = els.findIndex(e => e.id === id);
            if (idx < 0 || idx >= els.length - 1) return prev;
            [els[idx].zIndex, els[idx + 1].zIndex] = [els[idx + 1].zIndex, els[idx].zIndex];
            let next = { ...prev };
            els.forEach(el => {
                if (el.type === 'slot') next = { ...next, slots: next.slots.map(s => s.id === el.id ? { ...s, zIndex: el.zIndex } : s) };
                else if (el.type === 'sticker') next = { ...next, stickers: (next.stickers || []).map(s => s.id === el.id ? { ...s, zIndex: el.zIndex } : s) };
                else if (el.type === 'shape') next = { ...next, shapes: (next.shapes || []).map(s => s.id === el.id ? { ...s, zIndex: el.zIndex } : s) };
                else next = { ...next, textElements: next.textElements.map(t => t.id === el.id ? { ...t, zIndex: el.zIndex } : t) };
            });
            pushToHistory(next);
            return next;
        });
    }, [pushToHistory]);

    const moveLayerDown = useCallback((id: string, _type: 'slot' | 'text' | 'sticker' | 'shape') => {
        setTemplate(prev => {
            const els = [
                ...prev.slots.map(s => ({ id: s.id, type: 'slot' as const, zIndex: s.zIndex ?? 0 })),
                ...(prev.stickers || []).map(s => ({ id: s.id, type: 'sticker' as const, zIndex: s.zIndex ?? 0 })),
                ...prev.textElements.map(t => ({ id: t.id, type: 'text' as const, zIndex: t.zIndex ?? 0 })),
                ...(prev.shapes || []).map(s => ({ id: s.id, type: 'shape' as const, zIndex: s.zIndex ?? 0 })),
            ].sort((a, b) => a.zIndex - b.zIndex).map((el, i) => ({ ...el, zIndex: i }));
            const idx = els.findIndex(e => e.id === id);
            if (idx <= 0) return prev;
            [els[idx].zIndex, els[idx - 1].zIndex] = [els[idx - 1].zIndex, els[idx].zIndex];
            let next = { ...prev };
            els.forEach(el => {
                if (el.type === 'slot') next = { ...next, slots: next.slots.map(s => s.id === el.id ? { ...s, zIndex: el.zIndex } : s) };
                else if (el.type === 'sticker') next = { ...next, stickers: (next.stickers || []).map(s => s.id === el.id ? { ...s, zIndex: el.zIndex } : s) };
                else if (el.type === 'shape') next = { ...next, shapes: (next.shapes || []).map(s => s.id === el.id ? { ...s, zIndex: el.zIndex } : s) };
                else next = { ...next, textElements: next.textElements.map(t => t.id === el.id ? { ...t, zIndex: el.zIndex } : t) };
            });
            pushToHistory(next);
            return next;
        });
    }, [pushToHistory]);

    const reorderLayers = useCallback((sourceId: string, targetId: string) => {
        if (sourceId === targetId) return;
        const sorted = [
            ...template.slots.map(s => ({ id: s.id, type: 'slot' as const, zIndex: s.zIndex ?? 0 })),
            ...(template.stickers || []).map(s => ({ id: s.id, type: 'sticker' as const, zIndex: s.zIndex ?? 0 })),
            ...template.textElements.map(t => ({ id: t.id, type: 'text' as const, zIndex: t.zIndex ?? 0 })),
            ...(template.shapes || []).map(s => ({ id: s.id, type: 'shape' as const, zIndex: s.zIndex ?? 0 })),
        ].sort((a, b) => b.zIndex - a.zIndex); // desc = front-first panel order

        const sourceIdx = sorted.findIndex(e => e.id === sourceId);
        const targetIdx = sorted.findIndex(e => e.id === targetId);
        if (sourceIdx === -1 || targetIdx === -1) return;

        const newOrder = [...sorted];
        const [moved] = newOrder.splice(sourceIdx, 1);
        newOrder.splice(targetIdx, 0, moved);

        const n = newOrder.length;
        setTemplate(prev => {
            let next = { ...prev };
            newOrder.forEach((el, i) => {
                const z = n - 1 - i; // first in panel (front) = highest z
                if (el.type === 'slot') next = { ...next, slots: next.slots.map(s => s.id === el.id ? { ...s, zIndex: z } : s) };
                else if (el.type === 'sticker') next = { ...next, stickers: (next.stickers || []).map(s => s.id === el.id ? { ...s, zIndex: z } : s) };
                else if (el.type === 'shape') next = { ...next, shapes: (next.shapes || []).map(s => s.id === el.id ? { ...s, zIndex: z } : s) };
                else next = { ...next, textElements: next.textElements.map(t => t.id === el.id ? { ...t, zIndex: z } : t) };
            });
            pushToHistory(next);
            return next;
        });
    }, [template, pushToHistory]);

    type AlignOp = 'centerH' | 'centerV' | 'left' | 'right' | 'top' | 'bottom';
    const alignElement = useCallback((id: string, type: 'slot' | 'text' | 'sticker' | 'shape', op: AlignOp) => {
        setTemplate(prev => {
            let next = { ...prev };
            if (type === 'slot') {
                next = { ...next, slots: next.slots.map(s => {
                    if (s.id !== id) return s;
                    const updates: Partial<PhotoSlot> = {};
                    if (op === 'centerH') updates.x = 50 - s.width / 2;
                    else if (op === 'centerV') updates.y = 50 - s.height / 2;
                    else if (op === 'left') updates.x = 0;
                    else if (op === 'right') updates.x = 100 - s.width;
                    else if (op === 'top') updates.y = 0;
                    else if (op === 'bottom') updates.y = 100 - s.height;
                    return { ...s, ...updates };
                })};
            } else if (type === 'text' || type === 'sticker') {
                const e = extentOf(prev, id);
                const move = <T extends { id: string; x: number; y: number }>(el: T): T => {
                    if (el.id !== id) return el;
                    if (op === 'centerH') return { ...el, x: 50 };
                    if (op === 'centerV') return { ...el, y: 50 };
                    if (op === 'left') return { ...el, x: e.l };
                    if (op === 'right') return { ...el, x: 100 - e.r };
                    if (op === 'top') return { ...el, y: e.u };
                    if (op === 'bottom') return { ...el, y: 100 - e.d };
                    return el;
                };
                next = type === 'text' ? { ...next, textElements: next.textElements.map(move) } : { ...next, stickers: (next.stickers || []).map(move) };
            } else {
                next = { ...next, shapes: (next.shapes || []).map(s => {
                    if (s.id !== id) return s;
                    const updates: Partial<ShapeElement> = {};
                    if (op === 'centerH') updates.x = 50 - s.width / 2;
                    else if (op === 'centerV') updates.y = 50 - s.height / 2;
                    else if (op === 'left') updates.x = 0;
                    else if (op === 'right') updates.x = 100 - s.width;
                    else if (op === 'top') updates.y = 0;
                    else if (op === 'bottom') updates.y = 100 - s.height;
                    return { ...s, ...updates };
                })};
            }
            pushToHistory(next);
            return next;
        });
    }, [pushToHistory]);

    const toggleLock = useCallback((id: string, type: 'slot' | 'text' | 'sticker' | 'shape') => {
        setTemplate(prev => {
            let next = { ...prev };
            if (type === 'slot') next = { ...next, slots: next.slots.map(s => s.id === id ? { ...s, locked: !s.locked } : s) };
            else if (type === 'text') next = { ...next, textElements: next.textElements.map(t => t.id === id ? { ...t, locked: !t.locked } : t) };
            else if (type === 'sticker') next = { ...next, stickers: (next.stickers || []).map(s => s.id === id ? { ...s, locked: !s.locked } : s) };
            else next = { ...next, shapes: (next.shapes || []).map(s => s.id === id ? { ...s, locked: !s.locked } : s) };
            pushToHistory(next);
            return next;
        });
    }, [pushToHistory]);

    const deleteFromContextMenu = useCallback((id: string, type: 'slot' | 'text' | 'sticker' | 'shape') => {
        if (type === 'slot') deleteSlot(id);
        else if (type === 'text') deleteTextElement(id);
        else if (type === 'sticker') deleteSticker(id);
        else if (type === 'shape') deleteShape(id);
        setContextMenu(null);
    }, [deleteSlot, deleteTextElement, deleteSticker, deleteShape]);

    // Close context menu on any click
    useEffect(() => {
        const handleClick = () => setContextMenu(null);
        if (contextMenu) window.addEventListener('click', handleClick);
        return () => window.removeEventListener('click', handleClick);
    }, [contextMenu]);

    // ── Keyboard Shortcuts ──
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            // While typing in a field, Cmd/Ctrl+Z undoes the typing, not the template
            const active = document.activeElement as HTMLElement | null;
            const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(active?.tagName || '') || !!active?.isContentEditable;
            if (typing) return;
            const mod = e.ctrlKey || e.metaKey;

            // Undo/Redo
            if (mod && e.key.toLowerCase() === 'z') {
                e.preventDefault();
                if (e.shiftKey) redo();
                else undo();
                return;
            }
            if (mod && e.key.toLowerCase() === 'y') {
                e.preventDefault();
                redo();
                return;
            }

            if (e.key === 'Delete' || e.key === 'Backspace') {
                e.preventDefault();
                deleteSelected();
            } else if (mod && e.key.toLowerCase() === 'a') {
                e.preventDefault();
                setSelectedIds(elementList(templateRef.current).map(el => el.id));
            } else if (mod && e.key.toLowerCase() === 'd') {
                e.preventDefault();
                duplicateSelected();
            } else if (mod && e.key.toLowerCase() === 'c') {
                if (copySelected()) e.preventDefault();
            } else if (mod && e.key.toLowerCase() === 'x') {
                if (copySelected()) { e.preventDefault(); deleteSelected(); }
            } else if (mod && e.key.toLowerCase() === 'v') {
                e.preventDefault();
                pasteClipboard();
            } else if (e.key === 'Escape') {
                setSelectedIds([]);
            } else if (e.key.startsWith('Arrow') && selectedIdsRef.current.length > 0) {
                // Nudge the selection; Shift moves further
                e.preventDefault();
                const step = e.shiftKey ? 2 : 0.4;
                const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
                const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
                const ids = new Set(selectedIdsRef.current.filter(id => !findElement(id)?.locked));
                setTemplate(prev => {
                    const move = <T extends { id: string; x: number; y: number }>(el: T): T => {
                        if (!ids.has(el.id)) return el;
                        const e = extentOf(prev, el.id);
                        return { ...el, x: Math.max(e.l, Math.min(100 - e.r, el.x + dx)), y: Math.max(e.u, Math.min(100 - e.d, el.y + dy)) };
                    };
                    const next = {
                        ...prev,
                        slots: prev.slots.map(move),
                        stickers: (prev.stickers || []).map(move),
                        textElements: prev.textElements.map(move),
                        shapes: (prev.shapes || []).map(move),
                    };
                    pushToHistory(next);
                    return next;
                });
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [undo, redo, deleteSelected, duplicateSelected, copySelected, pasteClipboard, elementList, findElement, pushToHistory]);

    const describeProgress = (p: BackgroundRemovalProgress) =>
        p.stage === 'download'
            ? `Downloading AI model… ${Math.round(p.value * 100)}% (first time only)`
            : 'Removing background…';

    /** Runs background removal on an image blob, reporting progress into the panel. */
    const cutOut = async (blob: Blob): Promise<Blob> => {
        setBgRemoval({ busy: true, message: 'Starting…', error: null });
        try {
            return await removeBackground(blob, p => setBgRemoval({ busy: true, message: describeProgress(p), error: null }));
        } catch (err) {
            setBgRemoval({ busy: false, message: '', error: err instanceof Error ? err.message : 'Background removal failed' });
            throw err;
        } finally {
            setBgRemoval(prev => ({ ...prev, busy: false, message: '' }));
        }
    };

    /**
     * Shrinks an uploaded sticker without a visible change: caps the longest side at 1600px (a sticker is never
     * printed larger) and re-encodes as high-quality WebP (keeps transparency). Keeps the original if that is not smaller.
     */
    const compressSticker = async (file: Blob): Promise<Blob> => {
        if (!file.type.startsWith('image/') || file.type === 'image/gif' || file.type === 'image/svg+xml') return file;
        try {
            const bmp = await createImageBitmap(file);
            const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
            const w = Math.max(1, Math.round(bmp.width * scale)), h = Math.max(1, Math.round(bmp.height * scale));
            const c = document.createElement('canvas');
            c.width = w; c.height = h;
            const ctx = c.getContext('2d');
            if (!ctx) return file;
            ctx.drawImage(bmp, 0, 0, w, h);
            bmp.close?.();
            const out = await new Promise<Blob | null>(res => c.toBlob(res, 'image/webp', 0.92));
            return out && out.type === 'image/webp' && out.size < file.size ? out : file;
        } catch {
            return file;
        }
    };

    const deleteLibrarySticker = async (stk: { id: string; storage_path?: string }) => {
        setUserStickers(prev => prev.filter(s => s.id !== stk.id));
        const { error } = await supabase.from('user_stickers').delete().eq('id', stk.id);
        if (error) { console.error('Could not delete sticker:', error); return; }
        if (stk.storage_path) await supabase.storage.from('booth-photos').remove([stk.storage_path]).catch(() => {});
    };

    /** Stores an image in the user's sticker library and returns its public URL (or null when not signed in). */
    const saveToLibrary = async (blobIn: Blob, fileNameIn: string): Promise<string | null> => {
        try {
            const blob = await compressSticker(blobIn);
            const fileName = blob.type === 'image/webp' ? fileNameIn.replace(/\.[^.]+$/, '') + '.webp' : fileNameIn;
            const { data: { user } } = await supabase.auth.getUser();
            if (!user) return null;
            const path = `stickers/${user.id}/${Date.now()}_${fileName}`;
            const { error: uploadError } = await supabase.storage.from('booth-photos').upload(path, blob, { contentType: blob.type || 'image/png', upsert: false });
            if (uploadError) throw uploadError;
            const publicUrl = supabase.storage.from('booth-photos').getPublicUrl(path).data.publicUrl;
            const { data: row, error: insertError } = await supabase
                .from('user_stickers')
                .insert({ user_id: user.id, storage_path: path, image_url: publicUrl })
                .select('id, image_url, storage_path')
                .single();
            if (!insertError && row) setUserStickers(prev => [row, ...prev]);
            return publicUrl;
        } catch (err) {
            console.error('Error saving sticker:', err);
            return null;
        }
    };

    const blobToDataUrl = (blob: Blob) => new Promise<string>((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(r.result as string);
        r.onerror = () => reject(r.error);
        r.readAsDataURL(blob);
    });

    /** Replaces the selected sticker's picture with a transparent cut-out of itself. */
    const removeStickerBackground = async (stickerId: string) => {
        const sticker = (templateRef.current.stickers || []).find(s => s.id === stickerId);
        if (!sticker || bgRemoval.busy) return;
        try {
            const source = await (await fetch(sticker.src)).blob();
            const cut = await cutOut(source);
            const src = (await saveToLibrary(cut, 'cutout.png')) ?? (await blobToDataUrl(cut));
            setTemplate(prev => {
                const next = { ...prev, stickers: (prev.stickers || []).map(s => s.id === stickerId ? { ...s, src } : s) };
                pushToHistory(next);
                return next;
            });
        } catch {
            // cutOut already put the message in the panel
        }
    };

    const handleStickerUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        if (autoRemoveBg) {
            e.target.value = '';
            try {
                const cut = await cutOut(file);
                const base = file.name.replace(/\.[^.]+$/, '');
                addSticker((await saveToLibrary(cut, `${base}.png`)) ?? (await blobToDataUrl(cut)));
            } catch {
                // cutOut already put the message in the panel
            }
            return;
        }

        e.target.value = '';
        const small = await compressSticker(file);
        const base = file.name.replace(/\.[^.]+$/, '');
        const ext = small.type === 'image/webp' ? 'webp' : (file.name.split('.').pop() || 'png');
        const saved = await saveToLibrary(small, `${base}.${ext}`);
        addSticker(saved ?? (await blobToDataUrl(small)));
    };

    const handleBgUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (ev) => {
            const dataUrl = ev.target?.result as string;
            // A new image starts centred and filling the canvas; remember its shape so the preview can place it
            const img = new window.Image();
            img.onload = () => {
                setTemplate(prev => {
                    const next = { ...prev, backgroundImage: dataUrl, backgroundAspect: img.naturalWidth / img.naturalHeight, backgroundFit: undefined, backgroundZoom: undefined, backgroundX: undefined, backgroundY: undefined };
                    pushToHistory(next);
                    return next;
                });
            };
            img.src = dataUrl;
        };
        reader.readAsDataURL(file);
    };

    // ── Designs made in another editor (Canva and similar) ─────────────

    /** Size to export at: 4x the canvas, so a 420-wide canvas becomes 1680 px wide */
    const EXPORT_SCALE = 4;

    /** A PNG showing where the photos go, at the exact size to design at, to use as a guide in Canva or similar */
    const downloadGuide = () => {
        const t = templateRef.current;
        const W = t.width * EXPORT_SCALE, H = t.height * EXPORT_SCALE;
        const canvas = document.createElement('canvas');
        canvas.width = W; canvas.height = H;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H);
        ctx.strokeStyle = '#e5e5e5'; ctx.lineWidth = 2;
        for (let x = 0; x <= W; x += W / 10) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
        for (let y = 0; y <= H; y += H / 10) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
        t.slots.forEach((slot, i) => {
            const w = slot.width / 100 * W, h = slot.height / 100 * H;
            const cx = slot.x / 100 * W + w / 2, cy = slot.y / 100 * H + h / 2;
            ctx.save();
            ctx.translate(cx, cy); ctx.rotate((slot.rotation || 0) * Math.PI / 180);
            ctx.beginPath();
            if (slot.clipShape === 'circle') ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2);
            else { const r = Math.min((slot.borderRadius || 0) * EXPORT_SCALE, w / 2, h / 2); ctx.roundRect(-w / 2, -h / 2, w, h, r); }
            ctx.fillStyle = 'rgba(14,165,233,0.28)'; ctx.fill();
            ctx.setLineDash([28, 18]); ctx.lineWidth = 6; ctx.strokeStyle = '#0284c7'; ctx.stroke();
            ctx.setLineDash([]);
            ctx.fillStyle = '#0369a1'; ctx.font = `700 ${Math.min(w, h) * 0.22}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillText(String(slot.photo && slot.photo > 0 ? slot.photo : i + 1), 0, -Math.min(w, h) * 0.06);
            ctx.font = `600 ${Math.min(w, h) * 0.07}px sans-serif`;
            ctx.fillText(`${Math.round(w)} × ${Math.round(h)} px`, 0, Math.min(w, h) * 0.12);
            ctx.restore();
        });
        ctx.fillStyle = '#737373'; ctx.font = `600 ${W * 0.026}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
        ctx.fillText(`Design size ${W} × ${H} px. Photos appear in the blue areas.`, W / 2, H * 0.006);
        canvas.toBlob(b => {
            if (!b) return;
            const a = document.createElement('a');
            a.href = URL.createObjectURL(b);
            a.download = `snapwrap-guide-${W}x${H}.png`;
            a.click();
            setTimeout(() => URL.revokeObjectURL(a.href), 5000);
        }, 'image/png');
    };

    /** Makes the canvas the same shape as an image, so a design made elsewhere fits without stretching */
    const matchCanvasToAspect = (aspect: number) => {
        if (!aspect || !isFinite(aspect)) return;
        const cur = templateRef.current;
        const next = { ...cur, height: Math.round(cur.width / aspect) };
        setTemplate(next);
        pushToHistory(next);
    };

    /** A finished design with see-through windows: lies over the photos, so the photos show through the windows */
    const handleFrameUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        const src = (await saveToLibrary(file, file.name)) ?? (await blobToDataUrl(file));
        const img = new window.Image();
        img.onload = () => {
            const aspect = img.naturalWidth / img.naturalHeight;
            setTemplate(prev => {
                const height = Math.abs(aspect - prev.width / prev.height) > 0.01 ? Math.round(prev.width / aspect) : prev.height;
                const z = Math.max(0, ...prev.slots.map(sl => sl.zIndex ?? 0), ...prev.textElements.map(tx => tx.zIndex ?? 0), ...(prev.stickers || []).map(st => st.zIndex ?? 0), ...(prev.shapes || []).map(sh => sh.zIndex ?? 0)) + 1;
                const stk: Sticker = { ...createDefaultSticker(src), id: `frame_${Date.now()}`, width: prev.width, height, zIndex: z };
                const next = { ...prev, height, stickers: [...(prev.stickers || []).filter(st => !st.id.startsWith('frame_')), stk] };
                pushToHistory(next);
                return next;
            });
        };
        img.src = src;
    };

    const handleSaveClick = async () => {
        if (isSaving) return;
        setIsSaving(true);
        try {
            const finalTemplate = { ...template };

            // Generate snapshots if visualizer is ready (the template still saves without them)
            if (!screen && visualizerRef.current) {
                try {
                    const snapshots = await visualizerRef.current.getSnapshot();
                    finalTemplate.backgroundSnapshot = snapshots.background;
                    finalTemplate.foregroundSnapshot = snapshots.foreground;
                } catch (error) {
                    console.error('Error generating snapshots:', error);
                }
            }

            // Wait for the save itself, so the button shows "saving" until it's done
            await onSave(finalTemplate);
        } finally {
            setIsSaving(false);
        }
    };

    const selectedText = template.textElements.find(t => t.id === selectedTextId);
    const selectedSticker = (template.stickers || []).find(s => s.id === selectedStickerId);

    const overlayItems = useMemo(() => selectedIds.map(id => ({ id, rotation: findElement(id)?.rotation || 0 })),
        // findElement reads the latest template, so re-run when it changes
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [selectedIds, template, findElement]);
    const overlayVersion = useMemo(() => ({ template, workspacePan }), [template, workspacePan]);
    const soleElement = soleId ? findElement(soleId) : null;
    const soleKind = soleId ? kindOf(soleId) : null;
    const isLine = soleKind === 'shape' && (template.shapes || []).find(x => x.id === soleId)?.shapeType === 'line';
    const handles: Handle[] = !soleElement || soleElement.locked ? []
        : soleKind === 'text' || soleKind === 'sticker' ? ['nw', 'ne', 'se', 'sw']
        : isLine ? ['e', 'w'] : ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
    // While one item is selected its tab shows only that item's settings
    const editing = !!soleKind && (activeTab === TAB_FOR_KIND[soleKind] || (activeTab === 'shapes' && soleKind === 'sticker') || (activeTab === 'stickers' && soleKind === 'shape'));

    const editWords = () => {
        setActiveTab('text');
        setSheetOpen(true);
        requestAnimationFrame(() => (document.getElementById('tpl-words') as HTMLTextAreaElement | null)?.focus());
    };

    const toolbar = selectedIds.length === 0 ? null : (
        <>
            {selectedIds.length > 1 && <span>{selectedIds.length} selected</span>}
            {soleKind === 'text' && <button type="button" onClick={editWords}>Edit</button>}
            <button type="button" onClick={duplicateSelected} aria-label="Duplicate" title="Duplicate (Ctrl+D)"><Copy size={15} /></button>
            {soleId && soleKind && (
                <>
                    <button type="button" onClick={() => moveLayerUp(soleId, soleKind)} aria-label="Bring forward" title="Bring forward"><ArrowUp size={15} /></button>
                    <button type="button" onClick={() => moveLayerDown(soleId, soleKind)} aria-label="Send backward" title="Send backward"><ArrowDown size={15} /></button>
                    <button type="button" onClick={() => alignElement(soleId, soleKind, 'centerH')} aria-label="Center across" title="Center across"><AlignCenterVertical size={15} /></button>
                    <button type="button" onClick={() => alignElement(soleId, soleKind, 'centerV')} aria-label="Center down" title="Center down"><AlignCenterHorizontal size={15} /></button>
                </>
            )}
            <button type="button" onClick={toggleLockSelected} aria-pressed={!!soleElement?.locked} aria-label="Lock" title="Lock / unlock">
                {soleElement?.locked ? <Lock size={15} /> : <Unlock size={15} />}
            </button>
            <button type="button" onClick={deleteSelected} disabled={!!soleElement?.locked} aria-label="Delete" title="Delete"><Trash2 size={15} /></button>
        </>
    );

    // ── Tabs ─────────────────────────────────────────────────────────────
    const tabs: { key: DesignTab; label: string; icon: React.ElementType; also?: DesignTab }[] = [
        { key: 'presets', label: 'Start', icon: Sparkles },
        ...(screen ? [] : [{ key: 'layout' as DesignTab, label: 'Layout', icon: Layout }]),
        { key: 'style', label: 'Background', icon: Palette },
        { key: 'text', label: 'Text', icon: Type },
        { key: 'stickers', label: 'Decorate', icon: Star, also: 'shapes' },
        { key: 'layers', label: 'Layers', icon: Layers },
    ];

    return (
        <div className={ui.shell}>
            {/* Hidden Visualizer for Snapshotting */}
            <div className="fixed -top-[5000px] -left-[5000px] pointer-events-none opacity-0">
                <TemplateVisualizer ref={visualizerRef} template={template} />
            </div>

            <header className={ui.top}>
                <button type="button" className={ui.square} onClick={requestClose} aria-label="Close editor"><ArrowLeft size={16} /></button>
                <input
                    type="text"
                    value={template.name}
                    onChange={(e) => update({ name: e.target.value })}
                    onBlur={commit}
                    className={ui.name}
                    aria-label="Template name"
                    placeholder="Name this template"
                />
                <span className={ui.spacer} />
                <button type="button" className={ui.square} onClick={undo} disabled={!canUndo} aria-label="Undo" title="Undo (Ctrl+Z)"><Undo2 size={16} /></button>
                <button type="button" className={ui.square} onClick={redo} disabled={!canRedo} aria-label="Redo" title="Redo (Ctrl+Shift+Z)"><Redo2 size={16} /></button>
                <button type="button" className={ui.save} onClick={handleSaveClick} disabled={isSaving}>
                    {isSaving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                    {isSaving ? 'Saving' : 'Save'}
                </button>
            </header>

            <nav className={ui.rail} role="tablist" aria-label="Tools">
                {tabs.map((t) => (
                    <button key={t.key} type="button" role="tab" aria-selected={activeTab === t.key || activeTab === t.also}
                        onClick={() => { setSelectedIds([]); setActiveTab(t.key); setSheetOpen(true); }}>
                        <t.icon size={18} />
                        {t.label}
                    </button>
                ))}
            </nav>

            <aside className={ui.panel} data-shut={!sheetOpen}>
                <button type="button" className={ui.grab} onClick={() => setSheetOpen(o => !o)} aria-label={sheetOpen ? 'Hide tools' : 'Show tools'} aria-expanded={sheetOpen} />
                <div className={`${ui.body} space-y-8`} data-editing={editing || undefined} onPointerUp={commit} onClick={commit} onBlur={commit}>
                    {editing && (
                        <button type="button" onClick={() => setSelectedIds([])} className="flex items-center gap-1 text-sm font-semibold text-neutral-600 hover:text-neutral-900">
                            <ArrowLeft size={14} /> Done
                        </button>
                    )}
                            {/* ── Presets ── */}
                            {activeTab === 'presets' && screen && (
                                <section className="space-y-4">
                                    <div>
                                        <h3 className="text-lg font-bold text-neutral-900">Start from a design</h3>
                                        <p className="text-xs text-neutral-500">Made from your event colours. Tap one, then make it yours.</p>
                                    </div>
                                    <div className="grid grid-cols-2 gap-3">
                                        {WELCOME_DESIGN_PRESETS.map((preset) => (
                                            <button key={preset.id} type="button" onClick={() => applyWelcomePreset(preset)}
                                                className="flex flex-col items-center gap-2 rounded-2xl border border-neutral-200 bg-neutral-50 p-2 transition hover:border-neutral-400">
                                                <span className="flex w-full items-center justify-center">
                                                    <TemplatePreview template={preset.make(scheme)} width={140} showLabels={false} className="rounded-md ring-1 ring-black/10" />
                                                </span>
                                                <span className="text-xs font-semibold text-neutral-800">{preset.name}</span>
                                            </button>
                                        ))}
                                    </div>
                                    <p className="text-xs text-neutral-500">The dashed box on the canvas is where the Start button goes. Keep words out of it.</p>
                                </section>
                            )}
                            {activeTab === 'presets' && !screen && (
                                <section className="space-y-4">
                                    <div>
                                        <h3 className="text-lg font-bold text-neutral-900">Start from a design</h3>
                                        <p className="text-xs text-neutral-500">Tap one, then make it yours.</p>
                                    </div>
                                    <div className="grid grid-cols-2 gap-3">
                                        {PRESET_TEMPLATES.map((preset) => (
                                            <button
                                                key={preset.name}
                                                type="button"
                                                onClick={() => applyPreset(preset)}
                                                aria-pressed={template.background === preset.background && template.slots.length === preset.slots.length && template.textElements[0]?.fontFamily === preset.textElements[0]?.fontFamily}
                                                className="flex flex-col items-center gap-2 rounded-2xl border border-neutral-200 bg-neutral-50 p-2 transition hover:border-neutral-400 active:scale-[0.98] aria-pressed:border-neutral-900 aria-pressed:ring-1 aria-pressed:ring-neutral-900"
                                            >
                                                <span className="flex h-44 w-full items-center justify-center">
                                                    <TemplatePreview template={{ ...preset, id: preset.name }} width={preset.width < 300 ? 56 : preset.width > preset.height ? 150 : 112} showLabels={false} className="shadow-md" />
                                                </span>
                                                <span className="text-xs font-semibold text-neutral-800">{preset.name}</span>
                                            </button>
                                        ))}
                                    </div>
                                    {userPresets.length > 0 && (
                                        <div className="pt-6 border-t border-neutral-200 space-y-4">
                                            <h3 className="text-xs font-semibold text-neutral-500">Your saved templates</h3>
                                            <div className="grid grid-cols-2 gap-3">
                                                {userPresets.map((preset: {name: string, width: number, height: number}, i: number) => (
                                                    <div key={i} className="group relative">
                                                        <button
                                                            onClick={() => {
                                                                const next = { ...template, width: preset.width, height: preset.height };
                                                                setTemplate(next);
                                                                pushToHistory(next);
                                                            }}
                                                            className={`w-full relative rounded-xl overflow-hidden border transition-all ${
                                                                template.width === preset.width && template.height === preset.height
                                                                ? 'border-blue-500 shadow-md' 
                                                                : 'border-neutral-200 hover:border-neutral-400 bg-neutral-100'
                                                            }`}
                                                            style={{ aspectRatio: `${preset.width} / ${preset.height}` }}
                                                        >
                                                            <div className="absolute inset-0 flex flex-col items-center justify-center bg-neutral-50 group-hover:bg-neutral-900/20 transition-all p-3">
                                                                <p className="text-xs font-semibold text-neutral-900 truncate text-center">{preset.name}</p>
                                                                <p className="text-xs font-semibold text-neutral-500 mt-1">{preset.width}x{preset.height}</p>
                                                            </div>
                                                        </button>
                                                        <button 
                                                            onClick={(e) => { e.stopPropagation(); deleteCustomPreset(i); }}
                                                            className="absolute -top-1 -right-1 w-5 h-5 bg-red-500 text-neutral-900 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all shadow-lg hover:scale-110 z-10"
                                                        >
                                                            <Trash2 size={10} />
                                                        </button>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )}
                                </section>
                            )}

                            {/* ── Layout ── */}
                            {activeTab === 'layout' && (
                                <section className="space-y-6">
                                    <div data-list className="space-y-4">
                                        <div className="flex items-center justify-between">
                                            <h3 className="text-xs font-semibold text-neutral-500">Size &amp; orientation</h3>
                                            <button 
                                                onClick={rotateCanvas}
                                                className="p-2 rounded-lg bg-neutral-100 border border-neutral-200 text-neutral-500 hover:text-blue-700 hover:bg-blue-500/10 transition-all flex items-center gap-2 text-xs font-semibold"
                                                title="Swap Width & Height"
                                            >
                                                <RefreshCcw size={12} /> Rotate 90°
                                            </button>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            {[
                                                { label: 'Portrait', icon: <div className="w-2.5 h-3.5 border-2 border-current rounded-[1px]" />, w: 420, h: 630 },
                                                { label: 'Landscape', icon: <div className="w-3.5 h-2.5 border-2 border-current rounded-[1px]" />, w: 630, h: 420 },
                                            ].map((opt) => (
                                                <button
                                                    key={opt.label}
                                                    onClick={() => {
                                                        const setup = readPrintSetup(template.print);
                                                        if (setup.perSheet === 1) { applyPaper(setup.paper, opt.w > opt.h); return; }
                                                        const next = { ...template, width: opt.w, height: opt.h };
                                                        setTemplate(next);
                                                        pushToHistory(next);
                                                    }}
                                                    className={`flex-1 flex items-center justify-center gap-2 py-3 rounded-xl border text-xs font-semibold transition-all ${
                                                        (opt.w > opt.h ? template.width > template.height : template.height > template.width)
                                                        ? 'bg-neutral-900 border-neutral-900 text-white shadow-lg shadow-blue-500/20'
                                                        : 'bg-white border-neutral-200 text-neutral-500 hover:border-neutral-400'
                                                    }`}
                                                >
                                                    {opt.icon}
                                                    {opt.label}
                                                </button>
                                            ))}
                                        </div>

                                        {(() => {
                                            const setup = readPrintSetup(template.print);
                                            const plan = planSheet(template.width, template.height, setup);
                                            const setPrint = (patch: Partial<PrintSetup>) => {
                                                const next = { ...template, print: { ...setup, ...patch } };
                                                setTemplate(next);
                                                pushToHistory(next);
                                            };
                                            const box = 96 / Math.max(plan.width, plan.height);
                                            const landscape = template.width > template.height;
                                            const paperRatio = Math.max(setup.paper.width, setup.paper.height) / Math.min(setup.paper.width, setup.paper.height);
                                            const canvasMatches = Math.abs((landscape ? template.width / template.height : template.height / template.width) - paperRatio) < 0.02;
                                            const numberInput = 'w-full bg-white border border-neutral-200 rounded-lg px-2 py-2 text-xs font-bold text-neutral-900 outline-none focus:border-blue-500';
                                            return (
                                                <div className="rounded-2xl border border-neutral-200 bg-neutral-50 p-4 space-y-4">
                                                    <div>
                                                        <span className="text-xs font-semibold text-neutral-500 flex items-center gap-1.5"><Printer size={11} /> Paper size</span>
                                                        <p className="text-xs text-neutral-500 mt-1 leading-snug">Pick the paper you print on. The canvas takes the same shape, so what you design is what prints, with nothing trimmed.</p>
                                                    </div>
                                                    <div className="flex gap-4 items-center">
                                                        <div className="shrink-0 bg-white rounded-sm shadow relative" style={{ width: plan.width * box, height: plan.height * box }}>
                                                            {plan.cells.map((c, i) => (
                                                                <div key={i} className="absolute bg-blue-500/70 rounded-[1px] flex items-center justify-center" style={{ left: c.x * box, top: c.y * box, width: c.w * box, height: c.h * box }}>
                                                                    {plan.rotate && <RotateCw size={10} className="text-neutral-900" />}
                                                                </div>
                                                            ))}
                                                        </div>
                                                        <div className="flex-1 space-y-2 min-w-0">
                                                            <Select
                                                                value={paperBaseName(setup.paper.name)}
                                                                onChange={(e) => {
                                                                    const found = PAPER_SIZES.find(sz => sz.name === e.target.value);
                                                                    if (found) applyPaper(found.name === 'Custom' ? { ...setup.paper, name: 'Custom' } : found, landscape);
                                                                }}
                                                                className="w-full bg-white border border-neutral-200 rounded-lg px-2 py-2 text-xs font-bold text-neutral-900 outline-none focus:border-blue-500"
                                                            >
                                                                {PAPER_SIZES.filter(sz => !sz.landscape).map(sz => <option key={sz.name} value={sz.name}>{PAPER_LABELS[sz.name] ?? sz.name}</option>)}
                                                            </Select>
                                                            {setup.paper.name === 'Custom' && (
                                                                <div className="grid grid-cols-2 gap-2">
                                                                    <NumberField value={setup.paper.width} min={20} max={1000} unit="mm" aria-label="paper width" onChange={w => applyPaper({ ...setup.paper, name: 'Custom', width: w }, w > setup.paper.height)} />
                                                                    <NumberField value={setup.paper.height} min={20} max={1000} unit="mm" aria-label="paper height" onChange={h => applyPaper({ ...setup.paper, name: 'Custom', height: h }, setup.paper.width > h)} />
                                                                </div>
                                                            )}
                                                            <p className="text-xs text-neutral-500">
                                                                {plan.cells.length > 1 ? `${plan.cells.length} copies per sheet` : '1 copy per sheet'}{plan.rotate ? ' · turned sideways' : ''}
                                                            </p>
                                                        </div>
                                                    </div>
                                                    <div className="grid grid-cols-2 gap-2">
                                                        {([['fill', 'Fill sheet', 'Edge to edge, may trim'], ['fit', 'Fit whole', 'White border, no trim']] as const).map(([v, t, hint]) => (
                                                            <button key={v} onClick={() => setPrint({ fit: v })} className={`rounded-xl border px-3 py-2 text-left transition-all ${setup.fit === v ? 'bg-neutral-900 border-neutral-900 text-white' : 'bg-white border-neutral-200 text-neutral-500 hover:border-neutral-400'}`}>
                                                                <span className="block text-xs font-semibold">{t}</span>
                                                                <span className="block text-xs opacity-70 mt-0.5">{hint}</span>
                                                            </button>
                                                        ))}
                                                    </div>
                                                    <div className="space-y-3">
                                                        <label className="flex items-center gap-2 text-xs font-bold text-neutral-500">
                                                            Per sheet
                                                            <Select value={setup.perSheet} onChange={e => setPrint({ perSheet: +e.target.value })} className={`${numberInput} w-14`}>
                                                                {PER_SHEET_OPTIONS.map(n => <option key={n} value={n}>{n}</option>)}
                                                            </Select>
                                                        </label>
                                                        <div className="flex items-center gap-2 text-xs font-bold text-neutral-500">
                                                            Margin
                                                            <NumberField value={setup.margin} min={0} max={20} unit="mm" aria-label="margin" onChange={margin => setPrint({ margin })} className="w-36" />
                                                        </div>
                                                    </div>
                                                    {!canvasMatches && setup.perSheet === 1 && (
                                                        <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 space-y-2">
                                                            <p className="text-xs text-amber-900 leading-snug">The canvas is a different shape from the paper, so the print would be trimmed or get white borders.</p>
                                                            <button
                                                                onClick={() => applyPaper(setup.paper, landscape)}
                                                                className="w-full min-h-10 rounded-lg bg-neutral-900 text-white text-xs font-semibold"
                                                            >
                                                                Make the canvas match the paper
                                                            </button>
                                                        </div>
                                                    )}
                                                </div>
                                            );
                                        })()}

                                        <div className="space-y-2">
                                            <label className="text-xs font-semibold text-neutral-500">Quick shapes</label>
                                            <div className="relative group">
                                                <Select 
                                                    onChange={(e) => {
                                                        const val = e.target.value;
                                                        const cur = readPrintSetup(template.print);
                                                        const withPaper = (w: number, h: number, paper: PaperSize, perSheet: number): TemplateConfig => ({ ...template, width: w, height: h, print: { ...cur, paper, perSheet } });
                                                        const next = val === 'Square' ? withPaper(600, 600, { name: 'Custom', width: 150, height: 150 }, 1)
                                                            : val === 'Strip' ? withPaper(210, 630, PAPER_SIZES[0], 2)
                                                            : withPaper(420, 630, PAPER_SIZES[0], 1);
                                                        setTemplate(next);
                                                        pushToHistory(next);
                                                    }}
                                                    value={template.width === 210 ? 'Strip' : template.width === template.height ? 'Square' : ''}
                                                    className="w-full bg-white border border-neutral-200 rounded-xl px-4 py-3 text-xs font-semibold text-neutral-900 outline-none appearance-none focus:border-blue-500 transition-all cursor-pointer"
                                                >
                                                    <option value="" disabled>Pick a quick shape…</option>
                                                    <option value="4x6">Standard 4×6 print</option>
                                                    <option value="Square">Square (1:1)</option>
                                                    <option value="Strip">Photo Strip (2x6)</option>
                                                </Select>
                                                <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-neutral-500">
                                                    <ChevronRight size={14} className="rotate-90" />
                                                </div>
                                            </div>
                                        </div>

                                        <div className="grid grid-cols-2 gap-3 pt-4 border-t border-neutral-200">
                                            <div className="space-y-2">
                                                <label className="text-xs font-semibold text-neutral-500">Custom Width (px)</label>
                                                <NumberField value={template.width} min={100} max={4000} step={10} unit="px" aria-label="canvas width" onChange={v => {
                                                    const next = { ...templateRef.current, width: Math.round(v) };
                                                    setTemplate(next);
                                                    pushToHistory(next);
                                                    localStorage.setItem('snapwrap_last_custom_w', String(next.width));
                                                }} />
                                            </div>
                                            <div className="space-y-2">
                                                <label className="text-xs font-semibold text-neutral-500">Custom Height (px)</label>
                                                <NumberField value={template.height} min={100} max={4000} step={10} unit="px" aria-label="canvas height" onChange={v => {
                                                    const next = { ...templateRef.current, height: Math.round(v) };
                                                    setTemplate(next);
                                                    pushToHistory(next);
                                                    localStorage.setItem('snapwrap_last_custom_h', String(next.height));
                                                }} />
                                            </div>
                                        </div>
                                        {localStorage.getItem('snapwrap_last_custom_w') && (
                                            <div className="pt-2">
                                                <button 
                                                    onClick={() => {
                                                        const w = parseInt(localStorage.getItem('snapwrap_last_custom_w') || '420');
                                                        const h = parseInt(localStorage.getItem('snapwrap_last_custom_h') || '630');
                                                        update({ width: w, height: h });
                                                        pushToHistory({ ...template, width: w, height: h });
                                                    }}
                                                    className="w-full py-2 rounded-lg bg-neutral-100 border border-neutral-200 text-xs font-semibold text-neutral-500 hover:text-neutral-900 hover:bg-neutral-100 transition-all"
                                                >
                                                    Recall Last Custom: {localStorage.getItem('snapwrap_last_custom_w')}x{localStorage.getItem('snapwrap_last_custom_h')}
                                                </button>
                                            </div>
                                        )}
                                        <div className="pt-4">
                                            <button 
                                                onClick={saveCustomPreset}
                                                className="w-full py-3 rounded-xl bg-blue-600/10 border border-blue-500/30 text-blue-700 text-xs font-semibold hover:bg-blue-600 hover:text-neutral-900 transition-all flex items-center justify-center gap-2"
                                            >
                                                <Save size={14} /> Bookmark Current Dimensions
                                            </button>
                                        </div>
                                    </div>

                                    <div className="pt-6 border-t border-neutral-200 space-y-6">
                                        <div data-list className="flex items-center justify-between">
                                            <h3 className="text-xs font-semibold text-neutral-500">Photos on the page</h3>
                                            <button 
                                                onClick={() => {
                                                    // Next free id (counting would reuse an id after a delete)
                                                    const cur = templateRef.current;
                                                    const no = cur.slots.reduce((m, sl) => Math.max(m, parseInt(sl.id.replace(/\D/g, ''), 10) || 0), 0) + 1;
                                                    const id = `s${no}`;
                                                    const next = { ...cur, slots: [...cur.slots, { id, x: 25, y: 25, width: 50, height: 40, rotation: 0 }] };
                                                    setTemplate(next);
                                                    pushToHistory(next);
                                                    setSelectedSlotId(id);
                                                }}
                                                className="flex items-center gap-2 px-3 py-1.5 bg-neutral-900 hover:bg-neutral-700 text-white rounded-lg transition-all"
                                            >
                                                <Plus size={12} />
                                                <span className="text-xs font-semibold">Add Slot</span>
                                            </button>
                                        </div>

                                        {template.slots.length > 1 && (
                                            <div data-list className="bg-neutral-50 border border-neutral-200 rounded-2xl p-4 space-y-3">
                                                <div>
                                                    <span className="text-xs font-semibold text-neutral-500">Photo order</span>
                                                    <p className="text-xs text-neutral-500 mt-1 leading-snug">The order guests take their photos. Slots that share a number show the same photo.</p>
                                                </div>
                                                <div className="space-y-1.5">
                                                    {shotGroups(template.slots).map((group, n, all) => (
                                                        <div key={n} className="flex items-center gap-2 bg-white border border-neutral-200 rounded-xl px-2 py-1.5">
                                                            <span className="w-5 h-5 rounded-md bg-neutral-900 text-white text-xs font-semibold flex items-center justify-center shrink-0">{n + 1}</span>
                                                            <button
                                                                onClick={() => setSelectedIds(group.map(i => template.slots[i].id))}
                                                                className="flex-1 min-w-0 text-left text-xs font-bold text-neutral-700 truncate hover:text-neutral-900"
                                                            >
                                                                {group.length > 1 ? `Used in ${group.length} places` : 'Used once'}
                                                            </button>
                                                            <button disabled={n === 0} onClick={() => swapShots(all[n - 1], group)} className="text-neutral-500 hover:text-neutral-900 disabled:opacity-20" aria-label="Move earlier"><ArrowUp size={12} /></button>
                                                            <button disabled={n === all.length - 1} onClick={() => swapShots(group, all[n + 1])} className="text-neutral-500 hover:text-neutral-900 disabled:opacity-20" aria-label="Move later"><ArrowDown size={12} /></button>
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>
                                        )}

                                        {selectedSlotId && (
                                            <div className="bg-neutral-50 border border-neutral-200 rounded-2xl p-4 space-y-6">
                                                <div className="flex items-center justify-between">
                                                    <span className="text-xs font-semibold text-blue-700">Photo {shotNumber(template.slots.find(s => s.id === selectedSlotId) || {}, template.slots.findIndex(s => s.id === selectedSlotId))} settings</span>
                                                    <button onClick={() => deleteSlot(selectedSlotId)} className="text-red-500 hover:text-red-600">
                                                        <Trash2 size={14} />
                                                    </button>
                                                </div>

                                                <div className="space-y-4">
                                                    <div className="space-y-2">
                                                        <label className="text-xs font-semibold text-neutral-500">Shows photo #</label>
                                                        <Select
                                                            value={shotNumber(template.slots.find(s => s.id === selectedSlotId) || {}, Math.max(0, template.slots.findIndex(s => s.id === selectedSlotId)))}
                                                            onChange={(e) => {
                                                                const photo = +e.target.value;
                                                                const cur = templateRef.current;
                                                                const next = { ...cur, slots: cur.slots.map(sl => sl.id === selectedSlotId ? { ...sl, photo } : sl) };
                                                                setTemplate(next);
                                                                pushToHistory(next);
                                                            }}
                                                            className="w-full h-9 rounded-xl bg-white border border-neutral-200 text-neutral-900 text-xs font-bold px-3"
                                                        >
                                                            {Array.from({ length: template.slots.length }, (_, k) => k + 1).map(n => (
                                                                <option key={n} value={n}>Photo {n}{template.slots.filter((s, i) => shotNumber(s, i) === n).length > 0 ? '' : ' (unused)'}</option>
                                                            ))}
                                                        </Select>
                                                        <p className="text-xs text-neutral-500 leading-snug">Pick the same number on two slots to print one photo twice, like a strip you cut in half.</p>
                                                    </div>
                                                    <div className="space-y-2">
                                                        <label className="text-xs font-semibold text-neutral-500">Exact position (px from the top left)</label>
                                                        <div className="grid grid-cols-2 gap-2">
                                                            {([['x', 'X', template.width], ['y', 'Y', template.height]] as const).map(([key, label, full]) => {
                                                                const slot = template.slots.find(s => s.id === selectedSlotId);
                                                                return (
                                                                    <label key={key} className="flex items-center gap-2 h-9 rounded-xl bg-white border border-neutral-200 px-3 focus-within:border-blue-500">
                                                                        <span className="text-xs font-semibold text-neutral-500">{label}</span>
                                                                        <input
                                                                            type="number"
                                                                            value={slot ? Math.round(slot[key] / 100 * full) : 0}
                                                                            onChange={(e) => { const px = +e.target.value; if (isFinite(px)) updateSlot(selectedSlotId, { [key]: px / full * 100 }); }}
                                                                            onBlur={() => pushToHistory(templateRef.current)}
                                                                            className="w-full bg-transparent text-neutral-900 text-xs font-bold outline-none tabular-nums"
                                                                        />
                                                                    </label>
                                                                );
                                                            })}
                                                        </div>
                                                    </div>
                                                    <div className="space-y-2">
                                                        <label className="text-xs font-semibold text-neutral-500">Exact size (px)</label>
                                                        <div className="grid grid-cols-2 gap-2">
                                                            {([['width', 'W', template.width], ['height', 'H', template.height]] as const).map(([key, label, full]) => {
                                                                const slot = template.slots.find(s => s.id === selectedSlotId);
                                                                return (
                                                                    <label key={key} className="flex items-center gap-2 h-9 rounded-xl bg-white border border-neutral-200 px-3 focus-within:border-blue-500/60">
                                                                        <span className="text-xs font-semibold text-neutral-500">{label}</span>
                                                                        <input
                                                                            type="number"
                                                                            min={1}
                                                                            max={full}
                                                                            value={slot ? Math.round(slot[key] / 100 * full) : 0}
                                                                            onChange={(e) => { const px = +e.target.value; if (px > 0) updateSlot(selectedSlotId, { [key]: Math.min(100, px / full * 100) }); }}
                                                                            onBlur={() => pushToHistory(templateRef.current)}
                                                                            className="w-full bg-transparent text-neutral-900 text-xs font-bold outline-none tabular-nums"
                                                                        />
                                                                    </label>
                                                                );
                                                            })}
                                                        </div>
                                                    </div>
                                                    <div className="space-y-3">
                                                        <div className="flex items-center justify-between">
                                                            <label className="text-xs font-semibold text-neutral-500">Width (%)</label>
                                                            <span className="text-xs font-semibold text-neutral-900">{Math.round(template.slots.find(s => s.id === selectedSlotId)?.width || 0)}%</span>
                                                        </div>
                                                        <input type="range" min={5} max={100} value={template.slots.find(s => s.id === selectedSlotId)?.width || 0} onChange={(e) => updateSlot(selectedSlotId, { width: +e.target.value })} onMouseUp={() => pushToHistory(template)} className="w-full accent-blue-500" />
                                                    </div>

                                                    <div className="space-y-3">
                                                        <div className="flex items-center justify-between">
                                                            <label className="text-xs font-semibold text-neutral-500">Height (%)</label>
                                                            <span className="text-xs font-semibold text-neutral-900">{Math.round(template.slots.find(s => s.id === selectedSlotId)?.height || 0)}%</span>
                                                        </div>
                                                        <input type="range" min={5} max={100} value={template.slots.find(s => s.id === selectedSlotId)?.height || 0} onChange={(e) => updateSlot(selectedSlotId, { height: +e.target.value })} onMouseUp={() => pushToHistory(template)} className="w-full accent-blue-500" />
                                                    </div>

                                                    <div className="space-y-3">
                                                        <div className="flex items-center justify-between">
                                                            <label className="text-xs font-semibold text-neutral-500">Rotation</label>
                                                            <span className="text-xs font-semibold text-neutral-900">{template.slots.find(s => s.id === selectedSlotId)?.rotation || 0}°</span>
                                                        </div>
                                                        <input type="range" min={-180} max={180} value={template.slots.find(s => s.id === selectedSlotId)?.rotation || 0} onChange={(e) => updateSlot(selectedSlotId, { rotation: +e.target.value })} onMouseUp={() => pushToHistory(templateRef.current)} className="w-full accent-blue-500" />
                                                    </div>

                                                    <div className="space-y-3">
                                                        <div className="flex items-center justify-between">
                                                            <label className="text-xs font-semibold text-neutral-500">Opacity</label>
                                                            <span className="text-xs font-semibold text-neutral-900">{Math.round((template.slots.find(s => s.id === selectedSlotId)?.opacity ?? 1) * 100)}%</span>
                                                        </div>
                                                        <input type="range" min={10} max={100} value={Math.round((template.slots.find(s => s.id === selectedSlotId)?.opacity ?? 1) * 100)} onChange={(e) => updateSlot(selectedSlotId, { opacity: +e.target.value / 100 })} onMouseUp={() => pushToHistory(templateRef.current)} className="w-full accent-blue-500" />
                                                    </div>
                                                    <div className="space-y-1.5">
                                                        <div className="flex justify-between">
                                                            <label className="text-xs font-semibold text-neutral-500">Corner Radius</label>
                                                            <span className="text-xs font-semibold text-neutral-900">{template.slots.find(s => s.id === selectedSlotId)?.borderRadius ?? template.borderRadius}px</span>
                                                        </div>
                                                        <input type="range" min={0} max={120} value={template.slots.find(s => s.id === selectedSlotId)?.borderRadius ?? template.borderRadius} onChange={(e) => updateSlot(selectedSlotId, { borderRadius: +e.target.value })} onMouseUp={() => pushToHistory(templateRef.current)} className="w-full accent-blue-500" disabled={template.slots.find(s => s.id === selectedSlotId)?.clipShape === 'circle'} />
                                                    </div>
                                                    <div className="space-y-1.5">
                                                        <label className="text-xs font-semibold text-neutral-500">Frame Shape</label>
                                                        <div className="flex gap-2">
                                                            {(['rect', 'circle'] as const).map((shape) => {
                                                                const active = shape === 'circle'
                                                                    ? template.slots.find(s => s.id === selectedSlotId)?.clipShape === 'circle'
                                                                    : !template.slots.find(s => s.id === selectedSlotId)?.clipShape;
                                                                return (
                                                                    <button key={shape}
                                                                        onClick={() => updateSlot(selectedSlotId, { clipShape: shape === 'circle' ? 'circle' : undefined })}
                                                                        className={`flex-1 py-2 rounded-xl text-xs font-semibold transition-all border ${active ? 'bg-blue-500/20 border-blue-500 text-blue-700' : 'bg-neutral-100 border-neutral-200 text-neutral-500 hover:border-neutral-400'}`}
                                                                    >
                                                                        {shape === 'rect' ? '▭ Rect' : '◯ Circle'}
                                                                    </button>
                                                                );
                                                            })}
                                                        </div>
                                                    </div>
                                                </div>

                                                <div className="space-y-3 pt-4 border-t border-neutral-200">
                                                    <label className="text-xs font-semibold text-neutral-500">Alignment</label>
                                                    <div className="grid grid-cols-3 gap-1.5">
                                                        {([
                                                            { op: 'left' as const, icon: AlignStartVertical, label: 'Left' },
                                                            { op: 'centerH' as const, icon: AlignCenterVertical, label: 'H Mid' },
                                                            { op: 'right' as const, icon: AlignEndVertical, label: 'Right' },
                                                            { op: 'top' as const, icon: AlignStartHorizontal, label: 'Top' },
                                                            { op: 'centerV' as const, icon: AlignCenterHorizontal, label: 'V Mid' },
                                                            { op: 'bottom' as const, icon: AlignEndHorizontal, label: 'Bottom' },
                                                        ]).map(({ op, icon: Icon, label }) => (
                                                            <button key={op} onClick={() => alignElement(selectedSlotId, 'slot', op)}
                                                                className="flex flex-col items-center justify-center gap-1 h-10 rounded-xl bg-white border border-neutral-200 text-neutral-500 hover:border-blue-500/50 hover:text-neutral-900 transition-all"
                                                                title={label}
                                                            >
                                                                <Icon size={12} />
                                                                <span className="text-xs font-semibold">{label}</span>
                                                            </button>
                                                        ))}
                                                    </div>
                                                </div>

                                                <div className="space-y-3 pt-4 border-t border-neutral-200">
                                                    <label className="text-xs font-semibold text-neutral-500">Layer Order</label>
                                                    <div className="grid grid-cols-2 gap-1.5">
                                                        <button onClick={() => moveLayerDown(selectedSlotId, 'slot')} className="flex items-center justify-center gap-1 h-9 rounded-xl bg-white border border-neutral-200 text-neutral-900 hover:border-blue-500/50 transition-all text-xs font-semibold">
                                                            <ArrowDown size={12} /> Back
                                                        </button>
                                                        <button onClick={() => moveLayerUp(selectedSlotId, 'slot')} className="flex items-center justify-center gap-1 h-9 rounded-xl bg-white border border-neutral-200 text-neutral-900 hover:border-blue-500/50 transition-all text-xs font-semibold">
                                                            <ArrowUp size={12} /> Front
                                                        </button>
                                                    </div>
                                                </div>
                                            </div>
                                        )}
                                    </div>

                                    <div data-list className="pt-6 border-t border-neutral-200 space-y-4">
                                    <h3 data-list className="text-xs font-semibold text-neutral-500">Photo grid</h3>
                                    <div data-list className="grid grid-cols-3 gap-3">
                                        {[
                                            [1, 1], [1, 2], [1, 3],
                                            [2, 1], [2, 2], [2, 3],
                                            [3, 1], [3, 2], [4, 1],
                                        ].map(([r, c]) => (
                                            <button
                                                key={`${r}x${c}`}
                                                onClick={() => setLayout(r, c)}
                                                className={`flex flex-col items-center gap-2 p-3 rounded-xl border transition-all group ${
                                                    template.layout.rows === r && template.layout.cols === c
                                                    ? 'bg-blue-50 border-blue-400 shadow-xl'
                                                    : 'bg-white border-neutral-200 hover:border-neutral-400'
                                                }`}
                                            >
                                                <div className="w-full aspect-[3/4] grid gap-1 p-1 bg-neutral-100 rounded"
                                                    style={{ gridTemplateRows: `repeat(${r}, 1fr)`, gridTemplateColumns: `repeat(${c}, 1fr)` }}
                                                >
                                                    {Array.from({ length: r * c }).map((_, i) => (
                                                        <div key={i} className={`rounded-sm ${template.layout.rows === r && template.layout.cols === c ? 'bg-neutral-500' : 'bg-neutral-100'}`} />
                                                    ))}
                                                </div>
                                                <span className={`text-xs font-semibold ${template.layout.rows === r && template.layout.cols === c ? 'text-neutral-900' : 'text-neutral-500'}`}>{r}×{c}</span>
                                            </button>
                                        ))}
                                    </div>
                                    </div>
                                </section>
                            )}

                            {/* ── Style ── */}
                            {activeTab === 'style' && (
                                <section className="space-y-8">
                                    <h3 className="text-xs font-semibold text-neutral-500">Visual Configuration</h3>
                                    
                                    <div className="space-y-4">
                                        <div className="flex flex-col gap-2">
                                            <label className="text-xs font-semibold text-neutral-500">Base Color</label>
                                            <div className="flex items-center gap-3 bg-white border border-neutral-200 rounded-xl p-2">
                                                <input type="color" value={template.background.startsWith('#') ? template.background : '#ffffff'} onChange={(e) => update({ background: e.target.value })} className="w-8 h-8 rounded-lg cursor-pointer border-0 bg-transparent" />
                                                <input type="text" value={template.background} onChange={(e) => update({ background: e.target.value })} className="flex-1 bg-transparent text-xs font-semibold text-neutral-900 outline-none" placeholder="#HEX OR GRADIENT" />
                                            </div>
                                        </div>

                                        <div className="flex flex-col gap-2">
                                            <label className="text-xs font-semibold text-neutral-500">Background Layer</label>
                                            <div className="relative group">
                                                <input type="file" accept="image/*" onChange={handleBgUpload} className="absolute inset-0 opacity-0 cursor-pointer z-10" />
                                                <div className="w-full py-6 rounded-xl border border-dashed border-neutral-200 group-hover:border-blue-500/50 group-hover:bg-blue-500/5 transition-all flex flex-col items-center justify-center gap-2">
                                                    <ImageIcon size={18} className="text-neutral-500 group-hover:text-blue-700" />
                                                    <span className="text-xs font-semibold text-neutral-500 group-hover:text-neutral-900">Upload background image</span>
                                                </div>
                                            </div>
                                            {backgroundImage && (
                                                <button onClick={() => { const next = { ...templateRef.current, backgroundImage: undefined, backgroundAspect: undefined, backgroundFit: undefined, backgroundZoom: undefined, backgroundX: undefined, backgroundY: undefined }; setTemplate(next); pushToHistory(next); }} className="text-xs font-semibold text-red-500 hover:text-red-600 transition-all">Remove image</button>
                                            )}
                                            {backgroundImage && (
                                                <div className="rounded-xl bg-white border border-neutral-200 p-3 space-y-3">
                                                    <div className="grid grid-cols-4 gap-1">
                                                        {([['cover', 'Fill'], ['contain', 'Fit'], ['stretch', 'Stretch'], ['tile', 'Tile']] as const).map(([v, t]) => (
                                                            <button key={v} onClick={() => { const next = { ...templateRef.current, backgroundFit: v }; setTemplate(next); pushToHistory(next); }}
                                                                className={`py-1.5 rounded-lg text-xs font-semibold transition-all ${(template.backgroundFit ?? 'cover') === v ? 'bg-neutral-900 text-white' : 'bg-white text-neutral-500 hover:text-white'}`}>{t}</button>
                                                        ))}
                                                    </div>
                                                    {([['backgroundZoom', 'Size', 25, 400, 100, '%'], ['backgroundX', 'Position left / right', 0, 100, 50, '%'], ['backgroundY', 'Position up / down', 0, 100, 50, '%']] as const).map(([key, label, min, max, def, unit]) => (
                                                        <div key={key} className="space-y-1">
                                                            <div className="flex items-center justify-between">
                                                                <span className="text-xs font-semibold text-neutral-500">{label}</span>
                                                                <span className="text-xs font-semibold text-neutral-900">{Math.round(template[key] ?? def)}{unit}</span>
                                                            </div>
                                                            <input type="range" min={min} max={max} value={template[key] ?? def}
                                                                onChange={(e) => update({ [key]: +e.target.value })}
                                                                onMouseUp={() => pushToHistory(templateRef.current)}
                                                                onTouchEnd={() => pushToHistory(templateRef.current)}
                                                                className="w-full accent-blue-500" />
                                                        </div>
                                                    ))}
                                                    <button onClick={() => { const next = { ...templateRef.current, backgroundFit: undefined, backgroundZoom: undefined, backgroundX: undefined, backgroundY: undefined }; setTemplate(next); pushToHistory(next); }}
                                                        className="text-xs font-semibold text-neutral-500 hover:text-neutral-900 transition-all">Reset position</button>
                                                </div>
                                            )}
                                        </div>

                                        <div className="rounded-2xl border border-neutral-200 bg-white p-4 space-y-3">
                                            <div>
                                                <h4 className="text-sm font-semibold text-neutral-900">Designed in Canva or another app?</h4>
                                                <p className="text-xs text-neutral-500 mt-1 leading-snug">Make your design {template.width * EXPORT_SCALE} × {template.height * EXPORT_SCALE} px so it lines up exactly, then upload it here.</p>
                                            </div>
                                            <button type="button" onClick={downloadGuide} className="w-full min-h-10 rounded-xl border border-neutral-200 bg-neutral-50 text-xs font-semibold text-neutral-800 hover:border-neutral-400">
                                                Download a guide showing where the photos go
                                            </button>
                                            <div className="relative group">
                                                <input type="file" accept="image/png,image/webp,image/*" onChange={handleFrameUpload} className="absolute inset-0 opacity-0 cursor-pointer z-10" />
                                                <div className="w-full min-h-10 py-2 rounded-xl border border-dashed border-neutral-300 group-hover:border-blue-500/60 flex items-center justify-center gap-2 text-xs font-semibold text-neutral-700">
                                                    <ImageIcon size={14} /> Upload a design with see-through photo windows (PNG)
                                                </div>
                                            </div>
                                            <p className="text-xs text-neutral-500 leading-snug">In Canva, export as PNG with <b>Transparent background</b>. The design lies over the photos, so they show through the windows. Line the windows up with the guide. The canvas resizes to match your image.</p>
                                            {backgroundImage && template.backgroundAspect && Math.abs(template.backgroundAspect - template.width / template.height) > 0.01 && (
                                                <button type="button" onClick={() => matchCanvasToAspect(template.backgroundAspect!)} className="w-full min-h-10 rounded-xl bg-neutral-900 text-white text-xs font-semibold">
                                                    Make the canvas the same shape as my background image
                                                </button>
                                            )}
                                        </div>

                                        <div className="flex flex-col gap-3">
                                            <label className="text-xs font-semibold text-neutral-500">Color Overlay</label>
                                            <div className="flex items-center gap-3 bg-white border border-neutral-200 rounded-xl p-2">
                                                <input type="color"
                                                    value={template.backgroundOverlay || '#000000'}
                                                    onChange={(e) => update({ backgroundOverlay: e.target.value })}
                                                    className="w-8 h-8 rounded-lg cursor-pointer border-0 bg-transparent"
                                                />
                                                <div className="flex-1 space-y-1">
                                                    <div className="flex items-center justify-between">
                                                        <span className="text-xs font-semibold text-neutral-500">Opacity</span>
                                                        <span className="text-xs font-semibold text-neutral-900">{Math.round((template.backgroundOverlayOpacity ?? 0) * 100)}%</span>
                                                    </div>
                                                    <input type="range" min={0} max={100}
                                                        value={Math.round((template.backgroundOverlayOpacity ?? 0) * 100)}
                                                        onChange={(e) => update({ backgroundOverlayOpacity: +e.target.value / 100 })}
                                                        onMouseUp={() => pushToHistory(templateRef.current)}
                                                        className="w-full accent-blue-500"
                                                    />
                                                </div>
                                                {template.backgroundOverlay && (template.backgroundOverlayOpacity ?? 0) > 0 && (
                                                    <button onClick={() => update({ backgroundOverlayOpacity: 0 })} className="text-xs font-semibold text-red-500 hover:text-red-600 transition-all shrink-0">Clear</button>
                                                )}
                                            </div>
                                        </div>
                                    </div>

                                    {!screen && (
<div className="space-y-6 pt-6 border-t border-neutral-200">
                                        <div className="space-y-3">
                                            <div className="flex items-center justify-between">
                                                <label className="text-xs font-semibold text-neutral-500">Padding</label>
                                                <span className="text-xs font-semibold text-neutral-900">{template.padding}px</span>
                                            </div>
                                            <input type="range" min={0} max={100} value={template.padding} onChange={(e) => update({ padding: +e.target.value })} onMouseUp={() => pushToHistory(template)} className="w-full accent-blue-500" />
                                        </div>
                                        <div className="space-y-3">
                                            <div className="flex items-center justify-between">
                                                <label className="text-xs font-semibold text-neutral-500">Internal Gap</label>
                                                <span className="text-xs font-semibold text-neutral-900">{template.gap}px</span>
                                            </div>
                                            <input type="range" min={0} max={50} value={template.gap} onChange={(e) => update({ gap: +e.target.value })} onMouseUp={() => pushToHistory(template)} className="w-full accent-blue-500" />
                                        </div>
                                        <div className="space-y-3">
                                            <div className="flex items-center justify-between">
                                                <label className="text-xs font-semibold text-neutral-500">Corner Radius</label>
                                                <span className="text-xs font-semibold text-neutral-900">{template.borderRadius}px</span>
                                            </div>
                                            <input type="range" min={0} max={60} value={template.borderRadius} onChange={(e) => update({ borderRadius: +e.target.value })} onMouseUp={() => pushToHistory(template)} className="w-full accent-blue-500" />
                                        </div>

                                        <div className="pt-4 space-y-4">
                                            <div className="flex flex-col gap-2">
                                                <label className="text-xs font-semibold text-neutral-500">Boundary Logic</label>
                                                <div className="flex items-center gap-3 bg-white border border-neutral-200 rounded-xl p-2">
                                                    <input type="color" value={template.borderColor} onChange={(e) => update({ borderColor: e.target.value })} className="w-8 h-8 rounded-lg cursor-pointer border-0 bg-transparent" />
                                                    <div className="flex-1 space-y-1">
                                                        <div className="flex items-center justify-between">
                                                            <span className="text-xs font-semibold text-neutral-500">Weight</span>
                                                            <span className="text-xs font-semibold text-neutral-900">{template.borderWidth}px</span>
                                                        </div>
                                                        <input type="range" min={0} max={20} value={template.borderWidth} onChange={(e) => update({ borderWidth: +e.target.value })} onMouseUp={() => pushToHistory(template)} className="w-full accent-blue-500" />
                                                    </div>
                                                </div>
                                            </div>

                                            <div className="flex flex-col gap-2">
                                                <label className="text-xs font-semibold text-neutral-500">Brand Identity</label>
                                                <div className="bg-white border border-neutral-200 rounded-xl p-2 flex items-center gap-2">
                                                    <Hash size={12} className="text-neutral-500 ml-2" />
                                                    <input 
                                                        type="text" 
                                                        value={template.watermarkText} 
                                                        onChange={(e) => update({ watermarkText: e.target.value })} 
                                                        onBlur={() => pushToHistory(template)}
                                                        className="flex-1 bg-transparent text-xs font-semibold text-neutral-900 outline-none px-2" 
                                                        placeholder="WATERMARK" 
                                                    />
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                    )}
                                </section>
                            )}

                            {/* ── Text ── */}
                            {activeTab === 'text' && (
                                <section className="space-y-8">
                                    <div data-list className="flex items-center justify-between">
                                        <h3 className="text-xs font-semibold text-neutral-500">Text on the page</h3>
                                        <button onClick={addTextElement} className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-neutral-900 text-white text-xs font-semibold hover:scale-105 transition-all">
                                            <Plus size={12} /> Add
                                        </button>
                                    </div>

                                    <div data-list className="space-y-2">
                                        {template.textElements.map(txt => (
                                            <div 
                                                role="button" tabIndex={0} 
                                                key={txt.id} 
                                                onClick={() => setSelectedTextId(txt.id)}
                                                className={`w-full p-4 rounded-xl border transition-all text-left group ${
                                                    selectedTextId === txt.id 
                                                    ? 'bg-blue-50 border-blue-400' 
                                                    : 'bg-white border-neutral-200 hover:border-neutral-400'
                                                }`}
                                            >
                                                <div className="flex items-center justify-between">
                                                    <div className="flex flex-col gap-1 overflow-hidden">
                                                        <span className={`text-xs font-semibold truncate ${selectedTextId === txt.id ? 'text-neutral-900' : 'text-neutral-700'}`}>
                                                            {txt.text}
                                                        </span>
                                                        <span className={`text-xs font-semibold ${selectedTextId === txt.id ? 'text-blue-700' : 'text-neutral-500'}`}>
                                                            {txt.fontSize}px · {txt.fontFamily}
                                                        </span>
                                                    </div>
                                                    <button onClick={(e) => { e.stopPropagation(); deleteTextElement(txt.id); }} className="text-neutral-500 hover:text-red-600 p-1 opacity-0 group-hover:opacity-100 transition-all">
                                                        <Trash2 size={14} />
                                                    </button>
                                                </div>
                                            </div>
                                        ))}
                                    </div>

                                    {selectedText && (
                                        <div className="pt-8 border-t border-neutral-200 space-y-6">
                                            <div className="space-y-3">
                                                <label htmlFor="tpl-words" className="text-xs font-semibold text-neutral-500">Words</label>
                                                <textarea id="tpl-words" 
                                                    value={selectedText.text}
                                                    onChange={(e) => updateText(selectedText.id, { text: e.target.value })}
                                                    className="w-full bg-white border border-neutral-200 rounded-xl p-4 text-xs font-semibold text-neutral-900 focus:outline-none focus:border-blue-500/50 h-20 resize-none"
                                                />
                                            </div>
                                            
                                            <div className="grid grid-cols-2 gap-4">
                                                <div className="space-y-3">
                                                    <label className="text-xs font-semibold text-neutral-500">Size</label>
                                                    <input type="number" value={selectedText.fontSize} onChange={(e) => updateText(selectedText.id, { fontSize: +e.target.value })} className="w-full bg-white border border-neutral-200 rounded-xl px-4 py-3 text-xs font-semibold text-neutral-900" />
                                                </div>
                                                <div className="space-y-3">
                                                    <label className="text-xs font-semibold text-neutral-500">Color</label>
                                                    <div className="flex bg-white border border-neutral-200 rounded-xl p-2 h-[42px]">
                                                        <input type="color" value={selectedText.color} onChange={(e) => updateText(selectedText.id, { color: e.target.value })} className="w-full h-full cursor-pointer bg-transparent border-0" />
                                                    </div>
                                                </div>
                                            </div>

                                            <div className="space-y-3">
                                                <label className="text-xs font-semibold text-neutral-500">Family</label>
                                                <FontPicker
                                                    value={selectedText.fontFamily}
                                                    currentWeight={selectedText.fontWeight}
                                                    onChange={(fontFamily, fontWeight) => { updateText(selectedText.id, { fontFamily, fontWeight }); pushToHistory(templateRef.current); }}
                                                />
                                            </div>

                                            <div className="space-y-3">
                                                <div className="flex items-center justify-between">
                                                    <label className="text-xs font-semibold text-neutral-500">Bend</label>
                                                    <span className="text-xs font-semibold text-neutral-900">
                                                        {(selectedText.curve ?? 0) === 0 ? 'Straight' : `${selectedText.curve! > 0 ? 'Arch' : 'Dip'} ${Math.abs(selectedText.curve!)}%`}
                                                    </span>
                                                </div>
                                                <input type="range" min={-100} max={100} step={1} value={selectedText.curve ?? 0}
                                                    onChange={(e) => updateText(selectedText.id, { curve: +e.target.value })}
                                                    onMouseUp={() => pushToHistory(templateRef.current)}
                                                    className="w-full accent-blue-500" />
                                                <div className="flex justify-between text-xs font-semibold text-neutral-500">
                                                    <span>Dip ∪</span>
                                                    <button type="button" onClick={() => { updateText(selectedText.id, { curve: 0 }); pushToHistory(templateRef.current); }} className="hover:text-neutral-900 transition-colors">Reset</button>
                                                    <span>Arch ∩</span>
                                                </div>
                                            </div>

                                            <div className="space-y-3">
                                                <div className="flex items-center justify-between">
                                                    <label className="text-xs font-semibold text-neutral-500">Kerning</label>
                                                    <span className="text-xs font-semibold text-neutral-900">{selectedText.letterSpacing || 0}px</span>
                                                </div>
                                                <input type="range" min={0} max={20} value={selectedText.letterSpacing || 0} onChange={(e) => updateText(selectedText.id, { letterSpacing: +e.target.value })} className="w-full accent-blue-500" />
                                            </div>

                                            <div className="space-y-3">
                                                <div className="flex items-center justify-between">
                                                    <label className="text-xs font-semibold text-neutral-500">Rotation</label>
                                                    <span className="text-xs font-semibold text-neutral-900">{selectedText.rotation || 0}°</span>
                                                </div>
                                                <input type="range" min={-180} max={180} value={selectedText.rotation || 0} onChange={(e) => updateText(selectedText.id, { rotation: +e.target.value })} onMouseUp={() => pushToHistory(templateRef.current)} className="w-full accent-blue-500" />
                                            </div>

                                            <div className="space-y-3">
                                                <label className="text-xs font-semibold text-neutral-500">Alignment</label>
                                                <div className="flex bg-white border border-neutral-200 rounded-xl p-1">
                                                    {(['left', 'center', 'right'] as const).map(align => (
                                                        <button 
                                                            key={align} 
                                                            onClick={() => updateText(selectedText.id, { textAlign: align })}
                                                            className={`flex-1 py-2 rounded-lg text-xs font-semibold transition-all ${selectedText.textAlign === align ? 'bg-neutral-900 text-white' : 'text-neutral-500 hover:text-neutral-900'}`}
                                                        >
                                                            {align}
                                                        </button>
                                                    ))}
                                                </div>
                                            </div>

                                            <div className="space-y-4 pt-4 border-t border-neutral-200">
                                                <h4 className="text-xs font-semibold text-neutral-500">Stroke / Outline</h4>
                                                <div className="grid grid-cols-2 gap-3">
                                                    <div className="space-y-2">
                                                        <label className="text-xs font-semibold text-neutral-500">Color</label>
                                                        <div className="flex bg-white border border-neutral-200 rounded-xl p-2 h-[42px]">
                                                            <input type="color" value={selectedText.textStroke || '#000000'} onChange={(e) => updateText(selectedText.id, { textStroke: e.target.value })} className="w-full h-full cursor-pointer bg-transparent border-0" />
                                                        </div>
                                                    </div>
                                                    <div className="space-y-2">
                                                        <div className="flex items-center justify-between">
                                                            <label className="text-xs font-semibold text-neutral-500">Width</label>
                                                            <span className="text-xs font-semibold text-neutral-900">{selectedText.textStrokeWidth ?? 0}px</span>
                                                        </div>
                                                        <input type="range" min={0} max={8} step={0.5} value={selectedText.textStrokeWidth ?? 0} onChange={(e) => updateText(selectedText.id, { textStrokeWidth: +e.target.value })} onMouseUp={() => pushToHistory(templateRef.current)} className="w-full accent-blue-500 mt-3" />
                                                    </div>
                                                </div>
                                            </div>

                                            <div className="space-y-3 pt-4 border-t border-neutral-200">
                                                <label className="text-xs font-semibold text-neutral-500">Alignment</label>
                                                <div className="grid grid-cols-2 gap-1.5">
                                                    <button onClick={() => alignElement(selectedText.id, 'text', 'centerH')} className="flex items-center justify-center gap-1.5 h-9 rounded-xl bg-white border border-neutral-200 text-neutral-500 hover:border-blue-500/50 hover:text-neutral-900 transition-all text-xs font-semibold">
                                                        <AlignCenterVertical size={12} /> H Center
                                                    </button>
                                                    <button onClick={() => alignElement(selectedText.id, 'text', 'centerV')} className="flex items-center justify-center gap-1.5 h-9 rounded-xl bg-white border border-neutral-200 text-neutral-500 hover:border-blue-500/50 hover:text-neutral-900 transition-all text-xs font-semibold">
                                                        <AlignCenterHorizontal size={12} /> V Center
                                                    </button>
                                                </div>
                                            </div>

                                            <div className="pt-4 border-t border-neutral-200 space-y-4">
                                                <h4 className="text-xs font-semibold text-neutral-500">Layering</h4>
                                                <div className="grid grid-cols-4 gap-1.5">
                                                    <button onClick={() => sendToBack(selectedText.id, 'text')} className="flex items-center justify-center h-10 rounded-xl bg-white border border-neutral-200 text-neutral-900 hover:border-blue-500/50 transition-all" title="Send to Back">
                                                        <ArrowDown size={14} className="translate-y-0.5" /><ArrowDown size={14} className="-translate-y-0.5" />
                                                    </button>
                                                    <button onClick={() => moveLayerDown(selectedText.id, 'text')} className="flex items-center justify-center h-10 rounded-xl bg-white border border-neutral-200 text-neutral-900 hover:border-blue-500/50 transition-all" title="Move Backward">
                                                        <ArrowDown size={14} />
                                                    </button>
                                                    <button onClick={() => moveLayerUp(selectedText.id, 'text')} className="flex items-center justify-center h-10 rounded-xl bg-white border border-neutral-200 text-neutral-900 hover:border-blue-500/50 transition-all" title="Move Forward">
                                                        <ArrowUp size={14} />
                                                    </button>
                                                    <button onClick={() => bringToFront(selectedText.id, 'text')} className="flex items-center justify-center h-10 rounded-xl bg-white border border-neutral-200 text-neutral-900 hover:border-blue-500/50 transition-all" title="Bring to Front">
                                                        <ArrowUp size={14} className="-translate-y-0.5" /><ArrowUp size={14} className="translate-y-0.5" />
                                                    </button>
                                                </div>
                                            </div>
                                        </div>
                                    )}
                                </section>
                            )}

                            {/* ── Stickers ── */}
                            {(activeTab === 'stickers' || activeTab === 'shapes') && !(editing && soleKind === 'shape') && (
                                <section className="space-y-8">
                                    <div data-list className="flex items-center justify-between">
                                        <h3 className="text-xs font-semibold text-neutral-500">Your stickers</h3>
                                        <div className="relative overflow-hidden">
                                            <input type="file" accept="image/*" onChange={handleStickerUpload} className="absolute inset-0 opacity-0 cursor-pointer z-10" />
                                            <button className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-neutral-900 text-white text-xs font-semibold hover:scale-105 transition-all">
                                                <Plus size={12} /> Import
                                            </button>
                                        </div>
                                    </div>

                                    <div data-list className="space-y-2">
                                        <label className="flex items-center gap-2 text-xs font-semibold text-neutral-500 cursor-pointer">
                                            <input type="checkbox" checked={autoRemoveBg} onChange={(e) => setAutoRemoveBg(e.target.checked)} className="accent-blue-500" />
                                            Remove background on import
                                        </label>
                                        {bgRemoval.busy && (
                                            <div className="flex items-center gap-2 text-xs font-semibold text-blue-700">
                                                <Loader2 size={12} className="animate-spin" /> {bgRemoval.message}
                                            </div>
                                        )}
                                        {bgRemoval.error && <p className="text-xs font-bold text-red-600 leading-snug">{bgRemoval.error}</p>}
                                    </div>

                                    {loadingStickers ? (
                                        <div data-list className="grid grid-cols-3 gap-2">
                                            {[1, 2, 3].map(i => (
                                                <div key={i} className="aspect-square bg-white rounded-xl animate-pulse border border-neutral-200" />
                                            ))}
                                        </div>
                                    ) : userStickers.length > 0 ? (
                                        <div data-list className="grid grid-cols-3 gap-2">
                                            {userStickers.map(stk => (
                                                <div key={stk.id} className="relative aspect-square group">
                                                    <button onClick={() => addSticker(stk.image_url)} className="w-full h-full bg-white border border-neutral-200 rounded-xl p-2 hover:border-blue-500/50 transition-all flex items-center justify-center overflow-hidden" aria-label="Add sticker">
                                                        <Image src={stk.image_url} alt="" width={60} height={60} className="object-contain transition-transform group-hover:scale-110" />
                                                    </button>
                                                    <button type="button" onClick={() => deleteLibrarySticker(stk)} aria-label="Delete this sticker from my library" title="Delete from my stickers"
                                                        className="absolute -top-1.5 -right-1.5 grid place-items-center w-7 h-7 rounded-full bg-white border border-neutral-200 text-red-500 shadow-sm opacity-100 sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100 transition-opacity hover:bg-red-50">
                                                        <Trash2 size={13} />
                                                    </button>
                                                </div>
                                            ))}
                                        </div>
                                    ) : (
                                        <div data-list className="py-6 text-center space-y-2 opacity-40">
                                            <ImageIcon size={32} className="mx-auto" />
                                            <p className="text-xs font-semibold">No stickers yet</p>
                                        </div>
                                    )}

                                    {selectedSticker && (
                                        <div className="pt-8 border-t border-neutral-200 space-y-6">
                                            <div className="flex items-center justify-between">
                                                <span className="text-xs font-semibold text-neutral-900">Active Asset</span>
                                                <button onClick={() => deleteSticker(selectedSticker.id)} className="text-red-500 hover:text-red-600 transition-colors">
                                                    <Trash2 size={16} />
                                                </button>
                                            </div>

                                            <button
                                                onClick={() => removeStickerBackground(selectedSticker.id)}
                                                disabled={bgRemoval.busy}
                                                className="w-full flex items-center justify-center gap-2 h-10 rounded-xl bg-blue-600/10 border border-blue-500/30 text-blue-700 hover:bg-blue-600/20 transition-all text-xs font-semibold disabled:opacity-50"
                                            >
                                                {bgRemoval.busy ? <Loader2 size={14} className="animate-spin" /> : <Eraser size={14} />}
                                                {bgRemoval.busy ? bgRemoval.message : 'Remove background'}
                                            </button>

                                            {/* Dimensions */}
                                            <div className="space-y-4">
                                                <h4 className="text-xs font-semibold text-neutral-500">Dimensions</h4>
                                                <div className="space-y-3">
                                                    <div className="flex items-center justify-between">
                                                        <label className="text-xs font-semibold text-neutral-500">Width</label>
                                                        <span className="text-xs font-semibold text-neutral-900">{selectedSticker.width}px</span>
                                                    </div>
                                                    <input type="range" min={20} max={400} value={selectedSticker.width} onChange={(e) => updateSticker(selectedSticker.id, { width: +e.target.value })} onMouseUp={() => pushToHistory(template)} className="w-full accent-blue-500" />
                                                </div>
                                                <div className="space-y-3">
                                                    <div className="flex items-center justify-between">
                                                        <label className="text-xs font-semibold text-neutral-500">Height</label>
                                                        <span className="text-xs font-semibold text-neutral-900">{(selectedSticker.height || 0) === 0 ? 'Auto' : `${selectedSticker.height}px`}</span>
                                                    </div>
                                                    <input type="range" min={0} max={400} value={selectedSticker.height || 0} onChange={(e) => updateSticker(selectedSticker.id, { height: +e.target.value })} onMouseUp={() => pushToHistory(template)} className="w-full accent-blue-500" />
                                                    <p className="text-xs text-neutral-600">Set to 0 for auto aspect ratio. Set a value to crop.</p>
                                                </div>
                                            </div>

                                            {/* Crop Pan (only when height is set) */}
                                            {(selectedSticker.height || 0) > 0 && (
                                                <div className="space-y-4">
                                                    <h4 className="text-xs font-semibold text-neutral-500">Crop Position</h4>
                                                    <div className="space-y-3">
                                                        <div className="flex items-center justify-between">
                                                            <label className="text-xs font-semibold text-neutral-500">Pan X</label>
                                                            <span className="text-xs font-semibold text-neutral-900">{selectedSticker.cropX || 0}%</span>
                                                        </div>
                                                        <input type="range" min={-50} max={50} value={selectedSticker.cropX || 0} onChange={(e) => updateSticker(selectedSticker.id, { cropX: +e.target.value })} onMouseUp={() => pushToHistory(template)} className="w-full accent-blue-500" />
                                                    </div>
                                                    <div className="space-y-3">
                                                        <div className="flex items-center justify-between">
                                                            <label className="text-xs font-semibold text-neutral-500">Pan Y</label>
                                                            <span className="text-xs font-semibold text-neutral-900">{selectedSticker.cropY || 0}%</span>
                                                        </div>
                                                        <input type="range" min={-50} max={50} value={selectedSticker.cropY || 0} onChange={(e) => updateSticker(selectedSticker.id, { cropY: +e.target.value })} onMouseUp={() => pushToHistory(template)} className="w-full accent-blue-500" />
                                                    </div>
                                                </div>
                                            )}

                                            {/* Alignment */}
                                            <div className="space-y-3">
                                                <h4 className="text-xs font-semibold text-neutral-500">Alignment</h4>
                                                <div className="grid grid-cols-2 gap-1.5">
                                                    <button onClick={() => alignElement(selectedSticker.id, 'sticker', 'centerH')} className="flex items-center justify-center gap-1.5 h-9 rounded-xl bg-white border border-neutral-200 text-neutral-500 hover:border-blue-500/50 hover:text-neutral-900 transition-all text-xs font-semibold">
                                                        <AlignCenterVertical size={12} /> H Center
                                                    </button>
                                                    <button onClick={() => alignElement(selectedSticker.id, 'sticker', 'centerV')} className="flex items-center justify-center gap-1.5 h-9 rounded-xl bg-white border border-neutral-200 text-neutral-500 hover:border-blue-500/50 hover:text-neutral-900 transition-all text-xs font-semibold">
                                                        <AlignCenterHorizontal size={12} /> V Center
                                                    </button>
                                                </div>
                                            </div>

                                            {/* Transform & Layering */}
                                            <div className="space-y-4">
                                                <h4 className="text-xs font-semibold text-neutral-500">Layering</h4>
                                                <div className="grid grid-cols-4 gap-1.5">
                                                    <button onClick={() => sendToBack(selectedSticker.id, 'sticker')} className="flex items-center justify-center h-10 rounded-xl bg-white border border-neutral-200 text-neutral-900 hover:border-blue-500/50 transition-all" title="Send to Back">
                                                        <ArrowDown size={14} className="translate-y-0.5" /><ArrowDown size={14} className="-translate-y-0.5" />
                                                    </button>
                                                    <button onClick={() => moveLayerDown(selectedSticker.id, 'sticker')} className="flex items-center justify-center h-10 rounded-xl bg-white border border-neutral-200 text-neutral-900 hover:border-blue-500/50 transition-all" title="Move Backward">
                                                        <ArrowDown size={14} />
                                                    </button>
                                                    <button onClick={() => moveLayerUp(selectedSticker.id, 'sticker')} className="flex items-center justify-center h-10 rounded-xl bg-white border border-neutral-200 text-neutral-900 hover:border-blue-500/50 transition-all" title="Move Forward">
                                                        <ArrowUp size={14} />
                                                    </button>
                                                    <button onClick={() => bringToFront(selectedSticker.id, 'sticker')} className="flex items-center justify-center h-10 rounded-xl bg-white border border-neutral-200 text-neutral-900 hover:border-blue-500/50 transition-all" title="Bring to Front">
                                                        <ArrowUp size={14} className="-translate-y-0.5" /><ArrowUp size={14} className="translate-y-0.5" />
                                                    </button>
                                                </div>
                                            </div>

                                            <div className="space-y-4">
                                                <h4 className="text-xs font-semibold text-neutral-500">Transform</h4>
                                                <div className="space-y-3">
                                                    <div className="flex items-center justify-between">
                                                        <label className="text-xs font-semibold text-neutral-500">Rotation</label>
                                                        <span className="text-xs font-semibold text-neutral-900">{selectedSticker.rotation}deg</span>
                                                    </div>
                                                    <input type="range" min={-180} max={180} value={selectedSticker.rotation} onChange={(e) => updateSticker(selectedSticker.id, { rotation: +e.target.value })} onMouseUp={() => pushToHistory(template)} className="w-full accent-blue-500" />
                                                    <div className="grid grid-cols-3 gap-2">
                                                        {[{ label: '-90°', by: -90 }, { label: '+90°', by: 90 }].map(q => (
                                                            <button key={q.label} onClick={() => {
                                                                const r = ((((selectedSticker.rotation + q.by + 180) % 360) + 360) % 360) - 180;
                                                                updateSticker(selectedSticker.id, { rotation: r });
                                                                pushToHistory(templateRef.current);
                                                            }} className="h-8 rounded-lg bg-white border border-neutral-200 text-neutral-500 hover:border-blue-500/50 hover:text-neutral-900 transition-all text-xs font-semibold">{q.label}</button>
                                                        ))}
                                                        <button onClick={() => { updateSticker(selectedSticker.id, { rotation: 0 }); pushToHistory(templateRef.current); }} className="h-8 rounded-lg bg-white border border-neutral-200 text-neutral-500 hover:border-blue-500/50 hover:text-neutral-900 transition-all text-xs font-semibold">Reset</button>
                                                    </div>
                                                </div>
                                                <div className="space-y-3">
                                                    <div className="flex items-center justify-between">
                                                        <label className="text-xs font-semibold text-neutral-500">Opacity</label>
                                                        <span className="text-xs font-semibold text-neutral-900">{Math.round((selectedSticker.opacity ?? 1) * 100)}%</span>
                                                    </div>
                                                    <input type="range" min={10} max={100} value={Math.round((selectedSticker.opacity ?? 1) * 100)} onChange={(e) => updateSticker(selectedSticker.id, { opacity: +e.target.value / 100 })} onMouseUp={() => pushToHistory(template)} className="w-full accent-blue-500" />
                                                </div>
                                                <div className="flex gap-2">
                                                    <button
                                                        onClick={() => { updateSticker(selectedSticker.id, { flipX: !(selectedSticker.flipX ?? false) }); pushToHistory(template); }}
                                                        className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl border text-xs font-semibold transition-all ${
                                                            selectedSticker.flipX ? 'bg-neutral-900 border-neutral-900 text-white' : 'bg-white border-neutral-200 text-neutral-500 hover:border-neutral-400'
                                                        }`}
                                                    >
                                                        <FlipHorizontal size={12} /> Flip X
                                                    </button>
                                                    <button
                                                        onClick={() => { updateSticker(selectedSticker.id, { flipY: !(selectedSticker.flipY ?? false) }); pushToHistory(template); }}
                                                        className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl border text-xs font-semibold transition-all ${
                                                            selectedSticker.flipY ? 'bg-neutral-900 border-neutral-900 text-white' : 'bg-white border-neutral-200 text-neutral-500 hover:border-neutral-400'
                                                        }`}
                                                    >
                                                        <FlipHorizontal size={12} className="rotate-90" /> Flip Y
                                                    </button>
                                                </div>
                                            </div>
                                        </div>
                                    )}
                                </section>
                            )}

                            {/* ── Shapes ── */}
                            {(activeTab === 'shapes' || activeTab === 'stickers') && !(editing && soleKind === 'sticker') && (
                                <section className="space-y-6">
                                    <h3 data-list className="text-xs font-semibold text-neutral-500">Add a shape</h3>
                                    <div data-list className="grid grid-cols-5 gap-2">
                                        {([
                                            { type: 'rect' as const,     icon: Square,    label: 'Rect'     },
                                            { type: 'circle' as const,   icon: Circle,    label: 'Circle'   },
                                            { type: 'triangle' as const, icon: Triangle,  label: 'Triangle' },
                                            { type: 'star' as const,     icon: StarIcon,  label: 'Star'     },
                                            { type: 'line' as const,     icon: Minus,     label: 'Line'     },
                                        ]).map(({ type, icon: Icon, label }) => (
                                            <button
                                                key={type}
                                                onClick={() => addShape(type)}
                                                className="flex flex-col items-center gap-1.5 p-3 rounded-xl border border-neutral-200 bg-white hover:border-neutral-400 hover:bg-neutral-100 transition-all text-neutral-500 hover:text-neutral-900"
                                            >
                                                <Icon size={18} />
                                                <span className="text-xs font-semibold">{label}</span>
                                            </button>
                                        ))}
                                    </div>

                                    {/* Shape properties */}
                                    {selectedShapeId && (() => {
                                        const shp = (template.shapes || []).find(s => s.id === selectedShapeId);
                                        if (!shp) return null;
                                        return (
                                            <div className="space-y-5 pt-4 border-t border-neutral-200">
                                                <h3 className="text-xs font-semibold text-neutral-500">Shape settings</h3>

                                                {/* Fill color */}
                                                {shp.shapeType !== 'line' && (
                                                    <div className="space-y-2">
                                                        <label className="text-xs font-semibold text-neutral-500">Fill Color</label>
                                                        <div className="flex items-center gap-2">
                                                            <input type="color" value={shp.fillColor} onChange={e => updateShape(shp.id, { fillColor: e.target.value })}
                                                                className="w-10 h-8 rounded cursor-pointer bg-transparent border-0 outline-none" />
                                                            <input type="text" value={shp.fillColor} onChange={e => updateShape(shp.id, { fillColor: e.target.value })}
                                                                className="flex-1 bg-white border border-neutral-200 rounded-lg px-3 py-2 text-xs text-neutral-900 font-mono" />
                                                        </div>
                                                    </div>
                                                )}

                                                {/* Stroke / Line color */}
                                                <div className="space-y-2">
                                                    <label className="text-xs font-semibold text-neutral-500">
                                                        {shp.shapeType === 'line' ? 'Line Color' : 'Stroke'}
                                                    </label>
                                                    <div className="flex items-center gap-2">
                                                        <input type="color" value={shp.strokeColor} onChange={e => updateShape(shp.id, { strokeColor: e.target.value })}
                                                            className="w-10 h-8 rounded cursor-pointer bg-transparent border-0 outline-none" />
                                                        <input type="range" min={shp.shapeType === 'line' ? 1 : 0} max={shp.shapeType === 'line' ? 40 : 20} value={shp.strokeWidth}
                                                            onChange={e => updateShape(shp.id, { strokeWidth: +e.target.value })}
                                                            className="flex-1" />
                                                        <span className="text-xs text-neutral-900 w-6 text-right">{shp.strokeWidth}</span>
                                                    </div>
                                                </div>

                                                {/* Corner radius (rect only) */}
                                                {shp.shapeType === 'rect' && (
                                                    <div className="space-y-2">
                                                        <label className="text-xs font-semibold text-neutral-500">Corner Radius</label>
                                                        <div className="flex items-center gap-3">
                                                            <input type="range" min={0} max={200} value={shp.borderRadius} onChange={e => updateShape(shp.id, { borderRadius: +e.target.value })}
                                                                className="flex-1" />
                                                            <span className="text-xs text-neutral-900 w-8 text-right">{shp.borderRadius}px</span>
                                                        </div>
                                                    </div>
                                                )}

                                                {/* Opacity */}
                                                <div className="space-y-2">
                                                    <label className="text-xs font-semibold text-neutral-500">Opacity</label>
                                                    <div className="flex items-center gap-3">
                                                        <input type="range" min={0} max={1} step={0.01} value={shp.opacity} onChange={e => updateShape(shp.id, { opacity: +e.target.value })}
                                                            className="flex-1" />
                                                        <span className="text-xs text-neutral-900 w-8 text-right">{Math.round(shp.opacity * 100)}%</span>
                                                    </div>
                                                </div>

                                                {/* Rotation */}
                                                <div className="space-y-2">
                                                    <label className="text-xs font-semibold text-neutral-500">Rotation</label>
                                                    <div className="flex items-center gap-3">
                                                        <input type="range" min={-180} max={180} value={shp.rotation} onChange={e => updateShape(shp.id, { rotation: +e.target.value })}
                                                            className="flex-1" />
                                                        <span className="text-xs text-neutral-900 w-10 text-right">{shp.rotation}°</span>
                                                    </div>
                                                </div>

                                                {/* Size */}
                                                <div className="grid grid-cols-2 gap-3">
                                                    <div className="space-y-1">
                                                        <label className="text-xs font-semibold text-neutral-500">Width %</label>
                                                        <input type="number" min={2} max={100} value={Math.round(shp.width)}
                                                            onChange={e => updateShape(shp.id, { width: +e.target.value })}
                                                            className="w-full bg-white border border-neutral-200 rounded-lg px-2 py-1.5 text-xs text-neutral-900" />
                                                    </div>
                                                    <div className="space-y-1">
                                                        <label className="text-xs font-semibold text-neutral-500">Height %</label>
                                                        <input type="number" min={2} max={100} value={Math.round(shp.height)}
                                                            onChange={e => updateShape(shp.id, { height: +e.target.value })}
                                                            className="w-full bg-white border border-neutral-200 rounded-lg px-2 py-1.5 text-xs text-neutral-900" />
                                                    </div>
                                                </div>

                                                {/* Alignment */}
                                                <div className="space-y-2">
                                                    <label className="text-xs font-semibold text-neutral-500">Align</label>
                                                    <div className="grid grid-cols-3 gap-1">
                                                        <button onClick={() => alignElement(shp.id, 'shape', 'left')}   className="py-1.5 rounded bg-white border border-neutral-200 hover:border-neutral-400 text-neutral-500 hover:text-neutral-900 transition-all flex items-center justify-center"><AlignStartVertical size={12} /></button>
                                                        <button onClick={() => alignElement(shp.id, 'shape', 'centerH')} className="py-1.5 rounded bg-white border border-neutral-200 hover:border-neutral-400 text-neutral-500 hover:text-neutral-900 transition-all flex items-center justify-center"><AlignCenterVertical size={12} /></button>
                                                        <button onClick={() => alignElement(shp.id, 'shape', 'right')}  className="py-1.5 rounded bg-white border border-neutral-200 hover:border-neutral-400 text-neutral-500 hover:text-neutral-900 transition-all flex items-center justify-center"><AlignEndVertical size={12} /></button>
                                                        <button onClick={() => alignElement(shp.id, 'shape', 'top')}    className="py-1.5 rounded bg-white border border-neutral-200 hover:border-neutral-400 text-neutral-500 hover:text-neutral-900 transition-all flex items-center justify-center"><AlignStartHorizontal size={12} /></button>
                                                        <button onClick={() => alignElement(shp.id, 'shape', 'centerV')} className="py-1.5 rounded bg-white border border-neutral-200 hover:border-neutral-400 text-neutral-500 hover:text-neutral-900 transition-all flex items-center justify-center"><AlignCenterHorizontal size={12} /></button>
                                                        <button onClick={() => alignElement(shp.id, 'shape', 'bottom')} className="py-1.5 rounded bg-white border border-neutral-200 hover:border-neutral-400 text-neutral-500 hover:text-neutral-900 transition-all flex items-center justify-center"><AlignEndHorizontal size={12} /></button>
                                                    </div>
                                                </div>

                                                {/* Delete */}
                                                <button onClick={() => deleteShape(shp.id)}
                                                    className="w-full py-2 rounded-xl border border-red-500/20 text-red-600 hover:bg-red-500/10 transition-all text-xs font-semibold flex items-center justify-center gap-2">
                                                    <Trash2 size={12} /> Delete Shape
                                                </button>
                                            </div>
                                        );
                                    })()}
                                </section>
                            )}

                            {/* ── Layers ── */}
                            {activeTab === 'layers' && (() => {
                                const allElements = [
                                    ...template.slots.map((s, i) => ({ id: s.id, type: 'slot' as const, zIndex: s.zIndex ?? 0, label: `Photo ${shotNumber(s, i)}` })),
                                    ...(template.shapes || []).map(s => ({ id: s.id, type: 'shape' as const, zIndex: s.zIndex ?? 0, label: s.shapeType[0].toUpperCase() + s.shapeType.slice(1) })),
                                    ...(template.stickers || []).map(s => ({ id: s.id, type: 'sticker' as const, zIndex: s.zIndex ?? 0, label: 'Sticker' })),
                                    ...template.textElements.map(t => ({ id: t.id, type: 'text' as const, zIndex: t.zIndex ?? 0, label: t.text.slice(0, 20) })),
                                ].sort((a, b) => b.zIndex - a.zIndex); // front-first

                                const selectedId = soleId;

                                const typeColors = {
                                    slot:    { bg: 'bg-blue-500/10',   border: 'border-blue-500/30',   text: 'text-blue-700',   badge: 'bg-blue-500'   },
                                    sticker: { bg: 'bg-orange-500/10', border: 'border-orange-500/30', text: 'text-orange-400', badge: 'bg-orange-500' },
                                    text:    { bg: 'bg-purple-500/10', border: 'border-purple-500/30', text: 'text-purple-400', badge: 'bg-purple-500'  },
                                    shape:   { bg: 'bg-emerald-500/10', border: 'border-emerald-500/30', text: 'text-emerald-400', badge: 'bg-emerald-500' },
                                };

                                return (
                                    <section className="space-y-4">
                                        <div className="flex items-center justify-between">
                                            <h3 className="text-xs font-semibold text-neutral-500">Layer Stack</h3>
                                            <span className="text-xs text-neutral-500">drag to reorder</span>
                                        </div>
                                        <div className="space-y-1">
                                            {allElements.length === 0 && (
                                                <div className="py-8 text-center text-xs text-neutral-500">No layers yet</div>
                                            )}
                                            {allElements.map((el) => {
                                                const isSelected = el.id === selectedId;
                                                const isDragOver = dragOverLayerId === el.id && dragLayerId !== el.id;
                                                const colors = typeColors[el.type];
                                                return (
                                                    <div
                                                        key={el.id}
                                                        draggable
                                                        onDragStart={(e) => {
                                                            setDragLayerId(el.id);
                                                            e.dataTransfer.effectAllowed = 'move';
                                                        }}
                                                        onDragOver={(e) => {
                                                            e.preventDefault();
                                                            e.dataTransfer.dropEffect = 'move';
                                                            setDragOverLayerId(el.id);
                                                        }}
                                                        onDragLeave={() => setDragOverLayerId(null)}
                                                        onDrop={(e) => {
                                                            e.preventDefault();
                                                            if (dragLayerId) reorderLayers(dragLayerId, el.id);
                                                            setDragLayerId(null);
                                                            setDragOverLayerId(null);
                                                        }}
                                                        onDragEnd={() => { setDragLayerId(null); setDragOverLayerId(null); }}
                                                        onClick={() => {
                                                            if (el.type === 'slot') { setSelectedSlotId(el.id); setSelectedTextId(null); setSelectedStickerId(null); setActiveTab('layout'); }
                                                            else if (el.type === 'text') { setSelectedTextId(el.id); setSelectedSlotId(null); setSelectedStickerId(null); setActiveTab('text'); }
                                                            else { setSelectedStickerId(el.id); setSelectedSlotId(null); setSelectedTextId(null); setActiveTab('stickers'); }
                                                        }}
                                                        className={`group flex items-center gap-2 px-3 py-2.5 rounded-xl border cursor-grab active:cursor-grabbing transition-all ${
                                                            dragLayerId === el.id
                                                                ? 'opacity-40 scale-95'
                                                                : isDragOver
                                                                ? 'border-blue-500/60 bg-blue-500/10 scale-[1.02]'
                                                                : isSelected
                                                                ? `${colors.bg} ${colors.border}`
                                                                : 'bg-white border-neutral-200 hover:border-neutral-400'
                                                        }`}
                                                    >
                                                        {/* drag grip */}
                                                        <div className="flex flex-col gap-[3px] flex-shrink-0 opacity-30 group-hover:opacity-60 transition-opacity">
                                                            {[0,1,2].map(i => <div key={i} className="w-3 h-px bg-neutral-400 rounded-full" />)}
                                                        </div>
                                                        <div className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${colors.badge}`} />
                                                        <div className="flex-1 min-w-0">
                                                            <span className={`text-xs font-semibold truncate block ${isSelected ? colors.text : 'text-neutral-700'}`}>
                                                                {el.label}
                                                            </span>
                                                            <span className="text-xs text-neutral-500">
                                                                {{ slot: 'Photo', text: 'Text', sticker: 'Sticker', shape: 'Shape' }[el.type]}
                                                            </span>
                                                        </div>
                                                        <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                                            <button
                                                                onClick={(e) => { e.stopPropagation(); toggleLock(el.id, el.type); }}
                                                                className={`w-6 h-6 flex items-center justify-center rounded-lg transition-all ${
                                                                    (el.type === 'slot' ? template.slots.find(s => s.id === el.id)?.locked :
                                                                     el.type === 'text' ? template.textElements.find(t => t.id === el.id)?.locked :
                                                                     el.type === 'shape' ? (template.shapes || []).find(s => s.id === el.id)?.locked :
                                                                     (template.stickers || []).find(s => s.id === el.id)?.locked)
                                                                    ? 'text-amber-400 bg-amber-500/10 opacity-100'
                                                                    : 'hover:bg-neutral-100 text-neutral-500 hover:text-amber-400'
                                                                }`}
                                                                title="Toggle lock"
                                                            >
                                                                {(el.type === 'slot' ? template.slots.find(s => s.id === el.id)?.locked :
                                                                  el.type === 'text' ? template.textElements.find(t => t.id === el.id)?.locked :
                                                                  el.type === 'shape' ? (template.shapes || []).find(s => s.id === el.id)?.locked :
                                                                     (template.stickers || []).find(s => s.id === el.id)?.locked)
                                                                    ? <Lock size={10} /> : <Unlock size={10} />}
                                                            </button>
                                                            <button
                                                                onClick={(e) => { e.stopPropagation(); moveLayerUp(el.id, el.type); }}
                                                                className="w-6 h-6 flex items-center justify-center rounded-lg hover:bg-neutral-100 text-neutral-500 hover:text-neutral-900 transition-all"
                                                                title="Bring forward"
                                                            >
                                                                <ArrowUp size={10} />
                                                            </button>
                                                            <button
                                                                onClick={(e) => { e.stopPropagation(); moveLayerDown(el.id, el.type); }}
                                                                className="w-6 h-6 flex items-center justify-center rounded-lg hover:bg-neutral-100 text-neutral-500 hover:text-neutral-900 transition-all"
                                                                title="Send backward"
                                                            >
                                                                <ArrowDown size={10} />
                                                            </button>
                                                            <button
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    if (el.type === 'slot') deleteSlot(el.id);
                                                                    else if (el.type === 'text') deleteTextElement(el.id);
                                                                    else deleteSticker(el.id);
                                                                }}
                                                                className="w-6 h-6 flex items-center justify-center rounded-lg hover:bg-red-500/10 text-neutral-500 hover:text-red-600 transition-all"
                                                            >
                                                                <Trash2 size={10} />
                                                            </button>
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </section>
                                );
                            })()}
                </div>
            </aside>

            <main ref={mainRef} className={ui.stage} onPointerDown={beginPan} style={{ cursor: panning ? 'grabbing' : 'default' }}>
                        {/* What the printer will do with the canvas: white margin around it, and any trimmed edges */}
                        {!screen && (() => {
                            const setup = readPrintSetup(template.print);
                            const frame = printFrame(template.width, template.height, planSheet(template.width, template.height, setup), setup.fit);
                            const place = { position: 'absolute' as const, transform: `translate(${workspacePan.x}px, ${workspacePan.y}px) scale(${workspaceZoom})`, transformOrigin: 'center center', pointerEvents: 'none' as const };
                            const showPaper = frame.margin > 0.5 || frame.paper.w - template.width > 0.5 || frame.paper.h - template.height > 0.5;
                            return (
                                <>
                                    {showPaper && <div aria-hidden style={{ ...place, width: frame.paper.w, height: frame.paper.h, background: '#fff', boxShadow: '0 0 0 1px rgba(0,0,0,.18), 0 10px 40px rgba(0,0,0,.18)' }} />}
                                    {frame.trimmed && (
                                        <div aria-hidden style={{ ...place, width: template.width, height: template.height, zIndex: 120, overflow: 'hidden' }}>
                                            <div style={{ position: 'absolute', left: (template.width - frame.printed.w) / 2, top: (template.height - frame.printed.h) / 2, width: frame.printed.w, height: frame.printed.h, outline: `${2 / workspaceZoom}px dashed #ef4444`, boxShadow: '0 0 0 9999px rgba(239,68,68,.18)' }} />
                                        </div>
                                    )}
                                </>
                            );
                        })()}
                        {/* Template Container */}
                        <div 
                            ref={previewRef}
                            className="relative shrink-0 shadow-2xl"
                            style={{ 
                                width: template.width, 
                                height: template.height, 
                                transform: `translate(${workspacePan.x}px, ${workspacePan.y}px) scale(${workspaceZoom})`,
                                transformOrigin: 'center center',
                                cursor: 'default',
                                backgroundColor: template.background.includes('gradient') ? undefined : template.background,
                                ...(() => {
                                    const css = backgroundImageCss(template, template.width, template.height);
                                    const grad = template.background.includes('gradient') ? template.background : null;
                                    const img = backgroundImage ? `url(${backgroundImage})` : template.backgroundImage ? `url(${template.backgroundImage})` : 'none';
                                    if (!grad) return { backgroundImage: img, ...css };
                                    return {
                                        backgroundImage: `${img}, ${grad}`,
                                        backgroundSize: `${css.backgroundSize}, auto`,
                                        backgroundPosition: `${css.backgroundPosition}, 0 0`,
                                        backgroundRepeat: `${css.backgroundRepeat}, repeat`,
                                    };
                                })(),
                                padding: template.padding,
                                border: `${template.borderWidth}px solid ${template.borderColor}`,
                                borderRadius: template.borderRadius,
                                overflow: 'hidden'
                            }}
                            onPointerDown={beginMarquee}
                        >
                            {/* Background overlay tint */}
                            {template.backgroundOverlay && (
                                <div className="absolute inset-0 pointer-events-none" style={{
                                    backgroundColor: template.backgroundOverlay,
                                    opacity: template.backgroundOverlayOpacity ?? 0.3,
                                    zIndex: 0,
                                }} />
                            )}

                            {/* Screen mode: where the booth draws the Start button */}
                            {screen && (
                                <div aria-hidden className="absolute pointer-events-none flex items-center justify-center rounded-full border-2 border-dashed text-sm font-bold"
                                    style={{ left: `${START_ZONE.x}%`, top: `${START_ZONE.y}%`, width: `${START_ZONE.width}%`, height: `${START_ZONE.height}%`, zIndex: 130, borderColor: 'rgba(255,255,255,0.9)', background: 'rgba(0,0,0,0.35)', color: '#fff' }}>
                                    Start button
                                </div>
                            )}

                            {/* Unified layer render — sorted by zIndex so DOM order matches stacking order */}
                            {[
                                ...template.slots.map(s => ({ type: 'slot' as const, data: s, zIndex: s.zIndex ?? 0 })),
                                ...(template.stickers || []).map(s => ({ type: 'sticker' as const, data: s, zIndex: s.zIndex ?? 0 })),
                                ...template.textElements.map(t => ({ type: 'text' as const, data: t, zIndex: t.zIndex ?? 0 })),
                                ...(template.shapes || []).map(s => ({ type: 'shape' as const, data: s, zIndex: s.zIndex ?? 0 })),
                            ].sort((a, b) => a.zIndex - b.zIndex).map((item) => {
                                if (item.type === 'slot') {
                                    const slot = item.data;
                                    return (
                                        <div key={slot.id}
                                            className={`absolute flex items-center justify-center group ${slot.locked ? 'cursor-default' : 'cursor-grab active:cursor-grabbing'} ${selectedIds.includes(slot.id) ? '' : 'hover:shadow-[0_0_0_1.5px_#2563eb]'}`}
                                            data-el-id={slot.id}
                                            style={{
                                                left: `${slot.x}%`,
                                                top: `${slot.y}%`,
                                                width: `${slot.width}%`,
                                                height: `${slot.height}%`,
                                                transform: `rotate(${slot.rotation || 0}deg)`,
                                                background: 'linear-gradient(160deg, rgba(128,128,136,0.62), rgba(128,128,136,0.42))',
                                                borderRadius: slot.clipShape === 'circle' ? '50%' : (slot.borderRadius ?? template.borderRadius),
                                                zIndex: item.zIndex,
                                                opacity: slot.opacity ?? 1,
                                            }}
                                            onPointerDown={(e) => beginElementPress(e, slot.id)}
                                            onClick={(e) => e.stopPropagation()}
                                            onContextMenu={(e) => openContextMenu(e, slot.id, 'slot')}
                                        >
                                            <div className="flex flex-col items-center gap-2">
                                                <ImageIcon size={22} className="text-white/80" />
                                                <span className="text-xs font-semibold text-white">Photo {shotNumber(slot, template.slots.indexOf(slot))}</span>
                                            </div>
                                            {slot.locked && (
                                                <div className="absolute top-1 right-1 text-white/30"><Lock size={10} /></div>
                                            )}
                                        </div>
                                    );
                                }

                                if (item.type === 'sticker') {
                                    const stk = item.data;
                                    return (
                                        <div
                                            key={stk.id}
                                            className={`absolute pointer-events-auto group ${stk.locked ? 'cursor-default' : 'cursor-grab active:cursor-grabbing'} ${selectedIds.includes(stk.id) ? '' : 'hover:shadow-[0_0_0_1px_rgba(91,140,255,0.7)]'}`}
                                            data-el-id={stk.id}
                                            style={{
                                                left: `${stk.x}%`,
                                                top: `${stk.y}%`,
                                                width: stk.width,
                                                height: (stk.height || 0) > 0 ? stk.height : 'auto',
                                                transform: `translate(-50%, -50%) rotate(${stk.rotation}deg) scaleX(${stk.flipX ? -1 : 1}) scaleY(${stk.flipY ? -1 : 1})`,
                                                zIndex: item.zIndex,
                                                opacity: stk.opacity ?? 1,
                                            }}
                                            onPointerDown={(e) => beginElementPress(e, stk.id)}
                                            onClick={(e) => e.stopPropagation()}
                                            onContextMenu={(e) => openContextMenu(e, stk.id, 'sticker')}
                                        >
                                            {stk.locked && (
                                                <div className="absolute top-0 right-0 text-white/40 z-10"><Lock size={10} /></div>
                                            )}
                                            <div className="w-full h-full" style={{ overflow: (stk.height || 0) > 0 ? 'hidden' : 'visible' }}>
                                                <Image
                                                    src={stk.src} alt="" width={stk.width} height={(stk.height || 0) > 0 ? stk.height : stk.width}
                                                    className={`w-full ${(stk.height || 0) > 0 ? 'h-full object-cover' : 'h-full object-contain'}`}
                                                    style={(stk.height || 0) > 0 ? { objectPosition: `${50 + (stk.cropX || 0)}% ${50 + (stk.cropY || 0)}%` } : undefined}
                                                    unoptimized
                                                    draggable={false}
                                                />
                                            </div>
                                        </div>
                                    );
                                }

                                // shape
                                if (item.type === 'shape') {
                                    const shp = item.data as ShapeElement;
                                    const isCircle = shp.shapeType === 'circle';
                                    const isLine = shp.shapeType === 'line';
                                    const svgShape = (() => {
                                        if (shp.shapeType === 'triangle') return (
                                            <svg viewBox="0 0 100 87" preserveAspectRatio="none" width="100%" height="100%" style={{ display: 'block' }}>
                                                <polygon points="50,0 100,87 0,87" fill={shp.fillColor} stroke={shp.strokeColor} strokeWidth={shp.strokeWidth || 0} />
                                            </svg>
                                        );
                                        if (shp.shapeType === 'star') return (
                                            <svg viewBox="0 0 100 95" preserveAspectRatio="none" width="100%" height="100%" style={{ display: 'block' }}>
                                                <polygon points="50,0 61,35 98,35 68,57 79,91 50,70 21,91 32,57 2,35 39,35" fill={shp.fillColor} stroke={shp.strokeColor} strokeWidth={shp.strokeWidth || 0} />
                                            </svg>
                                        );
                                        if (isLine) return (
                                            <div style={{ width: '100%', height: Math.max(2, shp.strokeWidth || 2), background: shp.strokeColor || shp.fillColor, borderRadius: 9999 }} />
                                        );
                                        return null;
                                    })();
                                    return (
                                        <div
                                            key={shp.id}
                                            className={`absolute group ${shp.locked ? 'cursor-default' : 'cursor-grab active:cursor-grabbing'} ${selectedIds.includes(shp.id) ? '' : 'hover:shadow-[0_0_0_1px_rgba(91,140,255,0.7)]'}`}
                                            data-el-id={shp.id}
                                            style={{
                                                left: `${shp.x}%`,
                                                top: `${shp.y}%`,
                                                width: `${shp.width}%`,
                                                height: isLine ? 'auto' : `${shp.height}%`,
                                                transform: `rotate(${shp.rotation || 0}deg)`,
                                                zIndex: item.zIndex,
                                                opacity: shp.opacity ?? 1,
                                                ...(svgShape === null ? {
                                                    background: shp.fillColor,
                                                    borderRadius: isCircle ? '50%' : shp.borderRadius,
                                                    border: shp.strokeWidth ? `${shp.strokeWidth}px solid ${shp.strokeColor}` : 'none',
                                                } : {}),
                                            }}
                                            onPointerDown={(e) => beginElementPress(e, shp.id)}
                                            onClick={(e) => e.stopPropagation()}
                                            onContextMenu={(e) => openContextMenu(e, shp.id, 'shape')}
                                        >
                                            {svgShape}
                                            {shp.locked && <div className="absolute top-0 right-0 text-white/40"><Lock size={10} /></div>}
                                        </div>
                                    );
                                }

                                // text
                                if (item.type !== 'text') return null;
                                const txt = item.data as TextElement;
                                return (
                                    <div
                                        key={txt.id}
                                        className={`absolute pointer-events-auto px-2 py-1 group ${txt.locked ? 'cursor-default' : 'cursor-grab active:cursor-grabbing'} ${selectedIds.includes(txt.id) ? '' : 'hover:shadow-[0_0_0_1px_rgba(91,140,255,0.7)]'}`}
                                        data-el-id={txt.id}
                                        style={textElementStyle(txt, n => `${n}px`, item.zIndex)}
                                        onPointerDown={(e) => beginElementPress(e, txt.id)}
                                        onClick={(e) => e.stopPropagation()}
                                        onContextMenu={(e) => openContextMenu(e, txt.id, 'text')}
                                        onDoubleClick={editWords}
                                    >
                                        <TemplateTextBody el={txt} len={n => `${n}px`} />
                                        {txt.locked && (
                                            <div className="absolute top-0 right-0 text-white/40"><Lock size={10} /></div>
                                        )}
                                    </div>
                                );
                            })}

                            {marquee && (
                                <div
                                    className="absolute pointer-events-none"
                                    style={{
                                        left: marquee.x, top: marquee.y, width: marquee.w, height: marquee.h,
                                        border: `${1 / workspaceZoom}px solid #5b8cff`,
                                        background: 'rgba(91,140,255,0.12)',
                                        zIndex: 9100,
                                    }}
                                />
                            )}
                        </div>

                        <SelectionOverlay
                            areaRef={mainRef}
                            canvasRef={previewRef}
                            zoom={workspaceZoom}
                            items={overlayItems}
                            handles={handles}
                            rotatable={!!soleElement && !soleElement.locked}
                            busy={!!gesture}
                            badge={gesture?.badge ?? null}
                            guides={gesture?.guides ?? []}
                            version={overlayVersion}
                            toolbar={toolbar}
                            onResizeStart={startResize}
                            onRotateStart={beginRotate}
                        />

                        <div className={ui.zoom}>
                            <button type="button" onClick={() => setWorkspaceZoom(z => Math.max(0.2, z - 0.1))} aria-label="Zoom out"><ZoomOut size={14} /></button>
                            <button type="button" className={ui.fit} onClick={fitToScreen} title="Fit the whole design (Ctrl+0)">Fit · {Math.round(workspaceZoom * 100)}%</button>
                            <button type="button" onClick={() => setWorkspaceZoom(z => Math.min(3, z + 0.1))} aria-label="Zoom in"><ZoomIn size={14} /></button>
                        </div>

                        {/* Context Menu Overlay */}
                        {contextMenu && (
                            <div
                                className="fixed z-[9999] min-w-[200px] py-2 bg-neutral-50 backdrop-blur-xl border border-neutral-200 rounded-xl shadow-md"
                                style={{ left: Math.min(contextMenu.x, window.innerWidth - 216), top: Math.min(contextMenu.y, window.innerHeight - 320) }}
                                onClick={(e) => e.stopPropagation()}
                            >
                                {/* Header */}
                                <div className="px-4 py-2 border-b border-neutral-200">
                                    <span className="text-xs font-semibold text-neutral-500">
                                        {{ slot: 'Photo', text: 'Text', sticker: 'Sticker', shape: 'Shape' }[contextMenu.elementType]}
                                    </span>
                                </div>

                                {/* Actions Group 1: Transform */}
                                <div className="py-1">
                                    <button
                                        onClick={() => duplicateElement(contextMenu.elementId, contextMenu.elementType)}
                                        className="w-full flex items-center gap-3 px-4 py-2.5 text-left hover:bg-neutral-100 transition-colors group"
                                    >
                                        <Copy size={14} className="text-neutral-500 group-hover:text-blue-700" />
                                        <span className="text-xs font-bold text-neutral-700 group-hover:text-neutral-900">Duplicate</span>
                                        <span className="ml-auto text-xs font-bold text-neutral-600">Ctrl+D</span>
                                    </button>
                                    <button
                                        onClick={() => resetElementPosition(contextMenu.elementId, contextMenu.elementType)}
                                        className="w-full flex items-center gap-3 px-4 py-2.5 text-left hover:bg-neutral-100 transition-colors group"
                                    >
                                        <AlignCenter size={14} className="text-neutral-500 group-hover:text-blue-700" />
                                        <span className="text-xs font-bold text-neutral-700 group-hover:text-neutral-900">Reset Position</span>
                                    </button>
                                    <button
                                        onClick={() => resetElementRotation(contextMenu.elementId, contextMenu.elementType)}
                                        className="w-full flex items-center gap-3 px-4 py-2.5 text-left hover:bg-neutral-100 transition-colors group"
                                    >
                                        <RotateCcw size={14} className="text-neutral-500 group-hover:text-blue-700" />
                                        <span className="text-xs font-bold text-neutral-700 group-hover:text-neutral-900">Reset Rotation</span>
                                    </button>
                                </div>

                                {/* Divider */}
                                <div className="h-px bg-neutral-100 mx-3" />

                                {/* Actions Group 2: Layer Order */}
                                <div className="py-1">
                                    <button
                                        onClick={() => bringToFront(contextMenu.elementId, contextMenu.elementType)}
                                        className="w-full flex items-center gap-3 px-4 py-2.5 text-left hover:bg-neutral-100 transition-colors group"
                                    >
                                        <ArrowUp size={14} className="text-neutral-500 group-hover:text-emerald-400" />
                                        <span className="text-xs font-bold text-neutral-700 group-hover:text-neutral-900">Bring to Front</span>
                                    </button>
                                    <button
                                        onClick={() => sendToBack(contextMenu.elementId, contextMenu.elementType)}
                                        className="w-full flex items-center gap-3 px-4 py-2.5 text-left hover:bg-neutral-100 transition-colors group"
                                    >
                                        <ArrowDown size={14} className="text-neutral-500 group-hover:text-emerald-400" />
                                        <span className="text-xs font-bold text-neutral-700 group-hover:text-neutral-900">Send to Back</span>
                                    </button>
                                </div>

                                {/* Divider */}
                                <div className="h-px bg-neutral-100 mx-3" />

                                {/* Actions Group 3: Destructive */}
                                <div className="py-1">
                                    <button
                                        onClick={() => deleteFromContextMenu(contextMenu.elementId, contextMenu.elementType)}
                                        className="w-full flex items-center gap-3 px-4 py-2.5 text-left hover:bg-red-500/10 transition-colors group"
                                    >
                                        <Trash2 size={14} className="text-red-600 group-hover:text-red-300" />
                                        <span className="text-xs font-bold text-red-600 group-hover:text-red-300">Delete</span>
                                        <span className="ml-auto text-xs font-bold text-neutral-600">Del</span>
                                    </button>
                                </div>
                            </div>
                        )}
            </main>
        </div>
    );
}
