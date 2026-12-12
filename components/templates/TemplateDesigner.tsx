'use client';

import React, { useState, useCallback, useRef, useEffect, useLayoutEffect } from 'react';
import {
    Save, Palette, Layout, Type, Star, Image as ImageIcon,
    ChevronRight, Plus, Trash2,
    Move, RotateCw, Hash, Copy, Layers, AlignCenter, Printer,
    FlipHorizontal, ArrowUp, ArrowDown, RotateCcw, RefreshCcw,
    ZoomIn, ZoomOut, Lock, Unlock,
    AlignStartHorizontal, AlignCenterHorizontal, AlignEndHorizontal,
    AlignStartVertical, AlignCenterVertical, AlignEndVertical,
    Square, Circle, Triangle, Star as StarIcon, Minus, Eraser, Loader2,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import Image from 'next/image';
import { motion, AnimatePresence } from 'framer-motion';
import TemplateVisualizer, { TemplateVisualizerHandle } from './TemplateVisualizer';
import { textElementStyle } from '@/lib/template-text';
import TemplateTextBody from './TemplateTextBody';
import FontPicker from './FontPicker';
import SelectionBox, { ALL_HANDLES, SIDE_HANDLES } from './SelectionBox';
import { useTemplateFonts } from '@/lib/fonts';
import { shotGroups } from '@/lib/template-shots';
import { backgroundImageCss } from '@/lib/template-render';
import { normalizeTemplate } from '@/lib/template-normalize';
import { PAPER_LABELS, PAPER_SIZES, PER_SHEET_OPTIONS, planSheet, readPrintSetup, type PrintSetup } from '@/lib/print-sheet';
import { removeBackground, type BackgroundRemovalProgress } from '@/lib/background-removal';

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

export const PRESET_TEMPLATES: Omit<TemplateConfig, 'id'>[] = [
    // ── 1. Classic Elegant ─────────────────────────────────────────
    {
        name: 'Classic Elegant',
        width: 420,
        height: 630,
        layout: { rows: 1, cols: 1 },
        slots: [{ id: 's1', x: 5, y: 15, width: 90, height: 70, rotation: 0 }],
        background: '#ffffff',
        borderColor: '#d4af37',
        borderWidth: 3,
        borderRadius: 16,
        gap: 0,
        padding: 36,
        textElements: [
            createDefaultTextElement({ text: 'Our Special Day', x: 50, y: 5, fontSize: 24, fontFamily: 'Georgia, serif', color: '#92400e', letterSpacing: 2 }),
            createDefaultTextElement({ id: 'date1', text: '14 February 2026', x: 50, y: 92, fontSize: 13, color: '#b45309', fontWeight: '400', fontStyle: 'italic', letterSpacing: 3 }),
        ],
        watermarkText: 'SnapWrap',
    },
    // ── 2. Neon Glow ───────────────────────────────────────────────
    {
        name: 'Neon Glow',
        width: 420,
        height: 630,
        layout: { rows: 4, cols: 1 },
        slots: [
            { id: 's1', x: 5, y: 7, width: 90, height: 18, rotation: 0 },
            { id: 's2', x: 5, y: 28, width: 90, height: 18, rotation: 0 },
            { id: 's3', x: 5, y: 49, width: 90, height: 18, rotation: 0 },
            { id: 's4', x: 5, y: 70, width: 90, height: 18, rotation: 0 },
        ],
        background: '#0a0a0a',
        borderColor: '#ff2d95',
        borderWidth: 2,
        borderRadius: 12,
        gap: 6,
        padding: 16,
        textElements: [
            createDefaultTextElement({ text: 'PHOTO BOOTH', x: 50, y: 2, fontSize: 18, fontFamily: 'Arial, sans-serif', color: '#ff2d95', fontWeight: '900', letterSpacing: 6, textShadow: '0 0 10px #ff2d95, 0 0 20px #ff2d95' }),
            createDefaultTextElement({ id: 'sub1', text: '#GOODVIBES', x: 50, y: 97, fontSize: 10, color: '#00f0ff', fontWeight: '700', letterSpacing: 4, textShadow: '0 0 8px #00f0ff' }),
        ],
        watermarkText: '',
    },
    // ── 3. Retro Polaroid ──────────────────────────────────────────
    {
        name: 'Retro Polaroid',
        width: 420,
        height: 630,
        layout: { rows: 1, cols: 1 },
        slots: [{ id: 's1', x: 10, y: 10, width: 80, height: 70, rotation: 0 }],
        background: '#fefce8',
        borderColor: '#e5e5e5',
        borderWidth: 0,
        borderRadius: 4,
        gap: 0,
        padding: 24,
        textElements: [
            createDefaultTextElement({ text: 'instant memories', x: 50, y: 90, fontSize: 18, fontFamily: 'cursive', color: '#44403c', fontWeight: '400', rotation: -2 }),
        ],
        watermarkText: '',
    },
    // ── 4. Sunset Vibes ────────────────────────────────────────────
    {
        name: 'Sunset Vibes',
        width: 420,
        height: 630,
        layout: { rows: 2, cols: 2 },
        slots: [
            { id: 's1', x: 4, y: 15, width: 44, height: 35, rotation: 0 },
            { id: 's2', x: 52, y: 15, width: 44, height: 35, rotation: 0 },
            { id: 's3', x: 4, y: 55, width: 44, height: 35, rotation: 0 },
            { id: 's4', x: 52, y: 55, width: 44, height: 35, rotation: 0 },
        ],
        background: 'linear-gradient(135deg, #f97316 0%, #ec4899 50%, #8b5cf6 100%)',
        borderColor: 'rgba(255,255,255,0.4)',
        borderWidth: 2,
        borderRadius: 20,
        gap: 8,
        padding: 24,
        textElements: [
            createDefaultTextElement({ text: 'SUNSET VIBES', x: 50, y: 4, fontSize: 22, color: '#ffffff', fontWeight: '900', letterSpacing: 4, textShadow: '0 2px 8px rgba(0,0,0,0.3)' }),
            createDefaultTextElement({ id: 'sub1', text: 'golden hour', x: 50, y: 94, fontSize: 13, color: 'rgba(255,255,255,0.9)', fontWeight: '400', fontStyle: 'italic' }),
        ],
        watermarkText: 'SnapWrap',
    },
    // ── 5. Emerald Luxe ────────────────────────────────────────────
    {
        name: 'Emerald Luxe',
        width: 420,
        height: 630,
        layout: { rows: 2, cols: 1 },
        slots: [
            { id: 's1', x: 10, y: 10, width: 80, height: 38, rotation: 0 },
            { id: 's2', x: 10, y: 52, width: 80, height: 38, rotation: 0 },
        ],
        background: '#064e3b',
        borderColor: '#d4af37',
        borderWidth: 3,
        borderRadius: 24,
        gap: 12,
        padding: 32,
        textElements: [
            createDefaultTextElement({ text: 'EMERALD GALA', x: 50, y: 4, fontSize: 22, fontFamily: 'Georgia, serif', color: '#d4af37', letterSpacing: 5 }),
            createDefaultTextElement({ id: 'sub1', text: '— an evening to remember —', x: 50, y: 94, fontSize: 11, color: '#86efac', fontWeight: '400', fontStyle: 'italic', letterSpacing: 2 }),
        ],
        watermarkText: 'SnapWrap',
    },
    // ── 6. Film Strip ──────────────────────────────────────────────
    {
        name: 'Film Strip',
        width: 420,
        height: 630,
        layout: { rows: 3, cols: 1 },
        slots: [
            { id: 's1', x: 15, y: 5, width: 70, height: 28, rotation: 0 },
            { id: 's2', x: 15, y: 35, width: 70, height: 28, rotation: 0 },
            { id: 's3', x: 15, y: 65, width: 70, height: 28, rotation: 0 },
        ],
        background: '#18181b',
        borderColor: '#3f3f46',
        borderWidth: 1,
        borderRadius: 8,
        gap: 4,
        padding: 14,
        textElements: [
            createDefaultTextElement({ text: '35mm', x: 10, y: 2, fontSize: 10, color: '#71717a', fontWeight: '400', fontFamily: 'monospace' }),
            createDefaultTextElement({ id: 'strip', text: '▷ FILM STRIP ◁', x: 50, y: 97, fontSize: 12, color: '#a1a1aa', fontWeight: '600', letterSpacing: 3 }),
        ],
        watermarkText: '',
    },
    // ── 7. Insta Grid ──────────────────────────────────────────────
    {
        name: 'Insta Grid',
        width: 420,
        height: 630,
        layout: { rows: 3, cols: 3 },
        slots: [
            { id: 's1', x: 5, y: 15, width: 28, height: 25, rotation: 0 }, { id: 's2', x: 36, y: 15, width: 28, height: 25, rotation: 0 }, { id: 's3', x: 67, y: 15, width: 28, height: 25, rotation: 0 },
            { id: 's4', x: 5, y: 43, width: 28, height: 25, rotation: 0 }, { id: 's5', x: 36, y: 43, width: 28, height: 25, rotation: 0 }, { id: 's6', x: 67, y: 43, width: 28, height: 25, rotation: 0 },
            { id: 's7', x: 5, y: 71, width: 28, height: 25, rotation: 0 }, { id: 's8', x: 36, y: 71, width: 28, height: 25, rotation: 0 }, { id: 's9', x: 67, y: 71, width: 28, height: 25, rotation: 0 },
        ],
        background: 'linear-gradient(135deg, #833ab4 0%, #fd1d1d 50%, #fcb045 100%)',
        borderColor: 'rgba(255,255,255,0.2)',
        borderWidth: 0,
        borderRadius: 16,
        gap: 3,
        padding: 16,
        textElements: [
            createDefaultTextElement({ text: '@yourhandle', x: 50, y: 3, fontSize: 16, color: '#ffffff', fontWeight: '700', textShadow: '0 1px 4px rgba(0,0,0,0.4)' }),
        ],
        watermarkText: '',
    },
    // ── 8. Tropical Party ──────────────────────────────────────────
    {
        name: 'Tropical Party',
        width: 420,
        height: 630,
        layout: { rows: 2, cols: 2 },
        slots: [
            { id: 's1', x: 5, y: 15, width: 42, height: 35, rotation: 0 },
            { id: 's2', x: 53, y: 15, width: 42, height: 35, rotation: 0 },
            { id: 's3', x: 5, y: 55, width: 42, height: 35, rotation: 0 },
            { id: 's4', x: 53, y: 55, width: 42, height: 35, rotation: 0 },
        ],
        background: 'linear-gradient(180deg, #0ea5e9 0%, #06b6d4 40%, #10b981 100%)',
        borderColor: 'rgba(255,255,255,0.5)',
        borderWidth: 3,
        borderRadius: 24,
        gap: 10,
        padding: 28,
        textElements: [
            createDefaultTextElement({ text: 'TROPICAL VIBES', x: 50, y: 4, fontSize: 18, color: '#ffffff', fontWeight: '800', textShadow: '0 2px 6px rgba(0,0,0,0.25)' }),
            createDefaultTextElement({ id: 'sub1', text: 'Summer Party 2026', x: 50, y: 94, fontSize: 12, color: 'rgba(255,255,255,0.85)', fontWeight: '400' }),
        ],
        watermarkText: 'SnapWrap',
    },
    // ── 9. Lavender Dreams ─────────────────────────────────────────
    {
        name: 'Lavender Dreams',
        width: 420,
        height: 630,
        layout: { rows: 1, cols: 2 },
        slots: [
            { id: 's1', x: 5, y: 20, width: 44, height: 60, rotation: 0 },
            { id: 's2', x: 51, y: 20, width: 44, height: 60, rotation: 0 },
        ],
        background: 'linear-gradient(135deg, #c4b5fd 0%, #f0abfc 50%, #fecdd3 100%)',
        borderColor: 'rgba(255,255,255,0.6)',
        borderWidth: 2,
        borderRadius: 20,
        gap: 10,
        padding: 28,
        textElements: [
            createDefaultTextElement({ text: 'Dreamy Duo', x: 50, y: 8, fontSize: 26, fontFamily: 'Georgia, serif', color: '#581c87', fontStyle: 'italic' }),
        ],
        watermarkText: 'SnapWrap',
    },
    // ── 10. Midnight Blue ──────────────────────────────────────────
    {
        name: 'Midnight Blue',
        width: 420,
        height: 630,
        layout: { rows: 3, cols: 2 },
        slots: [
            { id: 's1', x: 5, y: 10, width: 44, height: 25, rotation: 0 }, { id: 's2', x: 51, y: 10, width: 44, height: 25, rotation: 0 },
            { id: 's3', x: 5, y: 38, width: 44, height: 25, rotation: 0 }, { id: 's4', x: 51, y: 38, width: 44, height: 25, rotation: 0 },
            { id: 's5', x: 5, y: 66, width: 44, height: 25, rotation: 0 }, { id: 's6', x: 51, y: 66, width: 44, height: 25, rotation: 0 },
        ],
        background: 'linear-gradient(180deg, #020617 0%, #0f172a 50%, #1e1b4b 100%)',
        borderColor: '#6366f1',
        borderWidth: 2,
        borderRadius: 16,
        gap: 6,
        padding: 20,
        textElements: [
            createDefaultTextElement({ text: 'MIDNIGHT GALA', x: 50, y: 2, fontSize: 18, color: '#c7d2fe', fontWeight: '800', letterSpacing: 3, textShadow: '0 0 12px rgba(99,102,241,0.5)' }),
            createDefaultTextElement({ id: 'sub1', text: 'Under the Stars', x: 50, y: 96, fontSize: 11, color: '#818cf8', fontWeight: '400', fontStyle: 'italic' }),
        ],
        watermarkText: 'SnapWrap',
    },
    // ── 11. Modern Mono ────────────────────────────────────────────
    {
        name: 'Modern Mono',
        width: 420,
        height: 630,
        layout: { rows: 1, cols: 3 },
        slots: [
            { id: 's1', x: 5, y: 25, width: 28, height: 50, rotation: 0 },
            { id: 's2', x: 36, y: 25, width: 28, height: 50, rotation: 0 },
            { id: 's3', x: 67, y: 25, width: 28, height: 50, rotation: 0 },
        ],
        background: '#ffffff',
        borderColor: '#171717',
        borderWidth: 2,
        borderRadius: 0,
        gap: 8,
        padding: 24,
        textElements: [
            createDefaultTextElement({ text: 'SNAPSHOT', x: 50, y: 6, fontSize: 22, fontFamily: 'Arial, sans-serif', color: '#171717', fontWeight: '900', letterSpacing: 8 }),
            createDefaultTextElement({ id: 'sub1', text: '2026', x: 50, y: 92, fontSize: 14, color: '#525252', fontWeight: '300', letterSpacing: 6 }),
        ],
        watermarkText: '',
    },
    // ── 12. Rose Gold ──────────────────────────────────────────────
    {
        name: 'Rose Gold',
        width: 420,
        height: 630,
        layout: { rows: 2, cols: 1 },
        slots: [
            { id: 's1', x: 10, y: 15, width: 80, height: 35, rotation: 0 },
            { id: 's2', x: 10, y: 55, width: 80, height: 35, rotation: 0 },
        ],
        background: 'linear-gradient(180deg, #1c1917 0%, #292524 100%)',
        borderColor: '#d4a574',
        borderWidth: 3,
        borderRadius: 20,
        gap: 10,
        padding: 32,
        textElements: [
            createDefaultTextElement({ text: 'With Love', x: 50, y: 4, fontSize: 24, fontFamily: 'Georgia, serif', color: '#d4a574', fontStyle: 'italic', textShadow: '0 1px 3px rgba(0,0,0,0.3)' }),
            createDefaultTextElement({ id: 'sub1', text: 'FOREVER & ALWAYS', x: 50, y: 95, fontSize: 10, color: '#a8a29e', fontWeight: '600', letterSpacing: 5 }),
        ],
        watermarkText: 'SnapWrap',
    },
    // ── 13. Valentine's Day 💕 ────────────────────────────────────
    {
        name: "Valentine's Day",
        width: 420,
        height: 630,
        layout: { rows: 2, cols: 2 },
        slots: [
            { id: 's1', x: 4, y: 15, width: 44, height: 35, rotation: 0 },
            { id: 's2', x: 52, y: 15, width: 44, height: 35, rotation: 0 },
            { id: 's3', x: 4, y: 55, width: 44, height: 35, rotation: 0 },
            { id: 's4', x: 52, y: 55, width: 44, height: 35, rotation: 0 },
        ],
        background: 'linear-gradient(135deg, #4a0020 0%, #1a0010 40%, #2d0015 70%, #0d0008 100%)',
        borderColor: '#e11d48',
        borderWidth: 3,
        borderRadius: 24,
        gap: 10,
        padding: 32,
        textElements: [
            createDefaultTextElement({ text: 'Happy Valentine\'s', x: 50, y: 4, fontSize: 22, fontFamily: "'Playfair Display', Georgia, serif", color: '#fda4af', fontWeight: '700', letterSpacing: 1, textShadow: '0 0 20px rgba(225,29,72,0.5)' }),
            createDefaultTextElement({ id: 'date1', text: '14 February 2026', x: 50, y: 95, fontSize: 12, fontFamily: "'Playfair Display', Georgia, serif", color: '#fecdd3', fontWeight: '400', fontStyle: 'italic', letterSpacing: 3, textShadow: '0 0 10px rgba(225,29,72,0.4)' }),
        ],
        watermarkText: 'SnapWrap',
    },
    // ── 14. Cerulean Romance 💙 ────────────────────────────────────
    {
        name: "Cerulean Romance",
        width: 420,
        height: 630,
        layout: { rows: 3, cols: 2 },
        slots: [
            { id: 's1', x: 38, y: 5, width: 57, height: 60, rotation: 0 },
            { id: 's2', x: 38, y: 68, width: 27, height: 25, rotation: 0 },
            { id: 's3', x: 68, y: 68, width: 27, height: 25, rotation: 0 },
        ],
        background: '#f0f9ff',
        borderColor: '#94a3b8',
        borderWidth: 1,
        borderRadius: 4,
        gap: 12,
        padding: 24,
        textElements: [
            createDefaultTextElement({ text: 'Garvin & Christina', x: 18, y: 42, fontSize: 26, fontFamily: "'Playfair Display', serif", color: '#1e293b', fontWeight: '700' }),
            createDefaultTextElement({ id: 'date1', text: 'MAY 13, 2026', x: 18, y: 62, fontSize: 10, color: '#64748b', fontWeight: '900', letterSpacing: 4 }),
        ],
        watermarkText: 'SnapWrap',
    },
    // ── 15. Cinematic Panorama (Landscape) 🎞️ ──────────────────────────
    {
        name: "Cinematic Panorama",
        width: 630,
        height: 420,
        layout: { rows: 1, cols: 3 },
        slots: [
            { id: 's1', x: 4, y: 15, width: 30, height: 70, rotation: 0 },
            { id: 's2', x: 35, y: 15, width: 30, height: 70, rotation: 0 },
            { id: 's3', x: 66, y: 15, width: 30, height: 70, rotation: 0 },
        ],
        background: '#09090b',
        borderColor: '#3f3f46',
        borderWidth: 1,
        borderRadius: 4,
        gap: 10,
        padding: 20,
        textElements: [
            createDefaultTextElement({ text: 'WIDESCREEN SERIES', x: 50, y: 5, fontSize: 14, color: '#ffffff', fontWeight: '900', letterSpacing: 10 }),
            createDefaultTextElement({ id: 'sub', text: 'SHOT ON LOCATION', x: 50, y: 92, fontSize: 8, color: '#71717a', fontWeight: '600', letterSpacing: 4 }),
        ],
        watermarkText: '',
    },
    // ── 16. Heritage Strip (2x6) 📽️ ──────────────────────────────────
    {
        name: "Heritage Strip",
        width: 210,
        height: 630,
        layout: { rows: 4, cols: 1 },
        slots: [
            { id: 's1', x: 10, y: 8, width: 80, height: 18, rotation: 0 },
            { id: 's2', x: 10, y: 28, width: 80, height: 18, rotation: 0 },
            { id: 's3', x: 10, y: 48, width: 80, height: 18, rotation: 0 },
            { id: 's4', x: 10, y: 68, width: 80, height: 18, rotation: 0 },
        ],
        background: '#fafafa',
        borderColor: '#e5e7eb',
        borderWidth: 0,
        borderRadius: 0,
        gap: 6,
        padding: 12,
        textElements: [
            createDefaultTextElement({ text: 'EST. 2026', x: 50, y: 3, fontSize: 8, color: '#9ca3af', fontWeight: '800' }),
            createDefaultTextElement({ id: 'sub', text: 'PHOTOSTRIP', x: 50, y: 92, fontSize: 12, fontFamily: 'serif', color: '#111827', fontWeight: '700', fontStyle: 'italic' }),
        ],
        watermarkText: 'SnapWrap',
    },
    // ── 17. Social Square (1:1) 📸 ──────────────────────────────────
    {
        name: "Social Square",
        width: 600,
        height: 600,
        layout: { rows: 2, cols: 2 },
        slots: [
            { id: 's1', x: 5, y: 5, width: 44, height: 44, rotation: 0 },
            { id: 's2', x: 51, y: 5, width: 44, height: 44, rotation: 0 },
            { id: 's3', x: 5, y: 51, width: 44, height: 44, rotation: 0 },
            { id: 's4', x: 51, y: 51, width: 44, height: 44, rotation: 0 },
        ],
        background: '#ffffff',
        borderColor: '#f1f5f9',
        borderWidth: 2,
        borderRadius: 32,
        gap: 10,
        padding: 30,
        textElements: [
            createDefaultTextElement({ text: 'SQUARE COLLECTION', x: 50, y: 50, fontSize: 14, color: '#0f172a', fontWeight: '900', letterSpacing: 2, textShadow: '0 0 10px white' }),
        ],
        watermarkText: '',
    },
];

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

export default function TemplateDesigner({ initialTemplate, onSave, onClose }: TemplateDesignerProps) {
    const [template, setTemplate] = useState<TemplateConfig>(() => {
        if (initialTemplate) return normalizeTemplate({ ...initialTemplate }) as TemplateConfig;
        return normalizeTemplate({ id: generateId(), ...PRESET_TEMPLATES[0] }) as TemplateConfig;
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
    const [rotatingId, setRotatingId] = useState<string | null>(null);
    const [groupBox, setGroupBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
    // The background image lives only in the template (one source of truth, so undo/save/preview agree)
    const backgroundImage = template.backgroundImage || null;
    const [userStickers, setUserStickers] = useState<{ id: string; image_url: string }[]>([]);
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
            normalizeTemplate(initialTemplate ?? { id: generateId(), ...PRESET_TEMPLATES[0] })
        ))],
        index: 0,
    });
    // Bumped on every history change to trigger re-renders for canUndo/canRedo.
    const [, setHistoryVersion] = useState(0);
    const canUndo = historyRef.current.index > 0;
    const canRedo = historyRef.current.index < historyRef.current.list.length - 1;

    const pushToHistory = useCallback((newTemplate: TemplateConfig) => {
        const h = historyRef.current;
        const next = h.list.slice(0, h.index + 1);
        if (next.length >= 50) next.shift();
        next.push(JSON.parse(JSON.stringify(newTemplate)));
        historyRef.current = { list: next, index: next.length - 1 };
        setHistoryVersion(v => v + 1);
    }, []);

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
        const pad = window.innerWidth < 1024 ? 24 : 120;
        const z = Math.min(1, (box.width - pad) / t.width, (box.height - pad) / t.height);
        setWorkspaceZoom(Math.max(0.2, Math.round(z * 100) / 100));
        setWorkspacePan({ x: 0, y: 0 });
    }, []);
    // Fit when the editor opens and whenever the canvas size changes
    useEffect(() => {
        const id = requestAnimationFrame(fitToScreen);
        return () => cancelAnimationFrame(id);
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
    const beginPan = (e: React.MouseEvent) => {
        if (e.button !== 0 && e.button !== 1) return;
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        const sx = e.clientX, sy = e.clientY;
        const base = panRef.current;
        setPanning(true);
        const move = (ev: MouseEvent) => {
            setWorkspacePan({ x: base.x + ev.clientX - sx, y: base.y + ev.clientY - sy });
        };
        const up = () => { setPanning(false); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', up);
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

    const rotateCanvas = () => {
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
                .select('id, image_url')
                .eq('user_id', user.id)
                .order('created_at', { ascending: false });

            if (!error && data) {
                setUserStickers(data);
            }
            setLoadingStickers(false);
        };

        fetchUserStickers();
    }, []);
/**
 * Drag a resize handle. Works in the element's own (rotated) frame and keeps the opposite edge fixed.
 * Slots and shapes are top-left anchored in percent; stickers and text are centre-anchored with auto height,
 * so they scale about their centre by how far the pointer moved relative to the start.
 */
type ResizeGeom =
    | { kind: 'box'; x: number; y: number; w: number; h: number; rotation: number }
    | { kind: 'scale'; x: number; y: number; rotation: number };

function useResizable(
    containerRef: React.RefObject<HTMLDivElement | null>,
    getGeom: (id: string) => ResizeGeom | null,
    apply: (id: string, kind: 'box' | 'scale', v: { x: number; y: number; w: number; h: number; scale: number }) => void,
    onEnd?: () => void,
) {
    const stop = useRef<(() => void) | null>(null);
    useEffect(() => () => stop.current?.(), []);

    return useCallback((e: React.MouseEvent, id: string, type: string) => {
        e.stopPropagation();
        e.preventDefault();
        const g = getGeom(id);
        const box = containerRef.current?.getBoundingClientRect();
        if (!g || !box) return;
        const cw = box.width, ch = box.height;
        const th = (g.rotation || 0) * Math.PI / 180;
        const cos = Math.cos(th), sin = Math.sin(th);
        const sx = e.clientX, sy = e.clientY;
        const hx = type.includes('e') ? 1 : type.includes('w') ? -1 : 0;
        const hy = type.includes('s') ? 1 : type.includes('n') ? -1 : 0;
        const MIN_PX = 16;

        let onMove: (ev: PointerEvent) => void;
        if (g.kind === 'box') {
            const W0 = g.w * cw / 100, H0 = g.h * ch / 100;
            const c0x = (g.x + g.w / 2) * cw / 100, c0y = (g.y + g.h / 2) * ch / 100;
            onMove = (ev) => {
                const dx = ev.clientX - sx, dy = ev.clientY - sy;
                // pointer movement expressed along the element's own axes
                const lx = dx * cos + dy * sin;
                const ly = -dx * sin + dy * cos;
                let W = W0 + hx * lx, H = H0 + hy * ly;
                W = hx ? Math.max(MIN_PX, W) : W0;
                H = hy ? Math.max(MIN_PX, H) : H0;
                // keep the edge opposite the handle where it was
                const ox = hx * (W - W0) / 2, oy = hy * (H - H0) / 2;
                const cx = c0x + ox * cos - oy * sin;
                const cy = c0y + ox * sin + oy * cos;
                apply(id, 'box', { x: (cx - W / 2) / cw * 100, y: (cy - H / 2) / ch * 100, w: W / cw * 100, h: H / ch * 100, scale: 1 });
            };
        } else {
            const cx = box.left + g.x * cw / 100, cy = box.top + g.y * ch / 100;
            const d0 = Math.max(8, Math.hypot(sx - cx, sy - cy));
            onMove = (ev) => {
                const scale = Math.min(8, Math.max(0.1, Math.hypot(ev.clientX - cx, ev.clientY - cy) / d0));
                apply(id, 'scale', { x: g.x, y: g.y, w: 0, h: 0, scale });
            };
        }
        const up = () => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', up);
            window.removeEventListener('pointercancel', up);
            stop.current = null;
            onEnd?.();
        };
        stop.current = up;
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', up);
        window.addEventListener('pointercancel', up);
    }, [containerRef, getGeom, apply, onEnd]);
}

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
            ...preset, stickers: [], shapes: [],
            id: cur.id, name: cur.name ?? preset.name, print: cur.print ?? preset.print,
        }) as TemplateConfig;
        setTemplate(next);
        pushToHistory(next);
        setSelectedTextId(null);
        setSelectedStickerId(null);
        setSelectedSlotId(null);
        setSelectedShapeId(null);
    }, [pushToHistory]);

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

    // Size of the element when a resize gesture starts (stickers/text scale relative to this)
    const resizeBase = useRef<number>(0);
    const getResizeGeom = useCallback((id: string): ResizeGeom | null => {
        const t = templateRef.current;
        const kind = kindOf(id);
        if (kind === 'sticker') {
            const el = (t.stickers || []).find(x => x.id === id);
            if (!el) return null;
            resizeBase.current = el.width;
            return { kind: 'scale', x: el.x, y: el.y, rotation: el.rotation || 0 };
        }
        if (kind === 'text') {
            const el = t.textElements.find(x => x.id === id);
            if (!el) return null;
            resizeBase.current = el.fontSize;
            return { kind: 'scale', x: el.x, y: el.y, rotation: el.rotation || 0 };
        }
        const el = (kind === 'shape' ? (t.shapes || []) : t.slots).find(x => x.id === id);
        if (!el) return null;
        return { kind: 'box', x: el.x, y: el.y, w: el.width, h: el.height, rotation: el.rotation || 0 };
    }, []);

    const applyResize = useCallback((id: string, mode: 'box' | 'scale', v: { x: number; y: number; w: number; h: number; scale: number }) => {
        const kind = kindOf(id);
        if (mode === 'scale') {
            if (kind === 'sticker') updateSticker(id, { width: Math.max(10, Math.round(resizeBase.current * v.scale)) });
            else updateText(id, { fontSize: Math.min(400, Math.max(6, Math.round(resizeBase.current * v.scale * 10) / 10)) });
        } else if (kind === 'shape') {
            updateShape(id, { x: v.x, y: v.y, width: v.w, height: v.h });
        } else {
            updateSlot(id, { x: v.x, y: v.y, width: v.w, height: v.h });
        }
    }, [updateSticker, updateText, updateShape, updateSlot]);

    const startResize = useResizable(previewRef, getResizeGeom, applyResize, () => pushToHistory(templateRef.current));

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

    /** Mouse-down on an element: selects it (shift/ctrl/cmd adds to the selection) and drags the whole selection */
    const beginElementPress = useCallback((e: React.MouseEvent, id: string) => {
        e.stopPropagation();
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
        if (movable.length === 0) return;
        e.preventDefault();

        const origin = new Map(movable.map(el => [el.id, { x: el.x, y: el.y }]));
        // Keep the whole group on the canvas, using each element's size and not only its anchor point
        const ext = movable.map(el => ({ el, e: extentOf(templateRef.current, el.id) }));
        const minX = Math.min(...ext.map(({ el, e }) => el.x - e.l));
        const maxX = Math.max(...ext.map(({ el, e }) => el.x + e.r));
        const minY = Math.min(...ext.map(({ el, e }) => el.y - e.u));
        const maxY = Math.max(...ext.map(({ el, e }) => el.y + e.d));
        const startX = e.clientX;
        const startY = e.clientY;
        let moved = false;

        const onMove = (ev: MouseEvent) => {
            if (!previewRef.current) return;
            if (!moved && Math.hypot(ev.clientX - startX, ev.clientY - startY) < 3) return;
            moved = true;
            const rect = previewRef.current.getBoundingClientRect();
            // Clamp the shared offset so the group keeps its shape at the edges
            const dx = Math.max(-minX, Math.min(100 - maxX, ((ev.clientX - startX) / rect.width) * 100));
            const dy = Math.max(-minY, Math.min(100 - maxY, ((ev.clientY - startY) / rect.height) * 100));
            const shift = <T extends { id: string; x: number; y: number }>(el: T): T => {
                const o = origin.get(el.id);
                return o ? { ...el, x: o.x + dx, y: o.y + dy } : el;
            };
            setTemplate(prev => ({
                ...prev,
                slots: prev.slots.map(shift),
                stickers: (prev.stickers || []).map(shift),
                textElements: prev.textElements.map(shift),
                shapes: (prev.shapes || []).map(shift),
            }));
        };
        const onUp = () => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
            if (moved) pushToHistory(templateRef.current);
            else if (!additive && ids.length > 1) setSelectedIds([id]);
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
    }, [findElement, pushToHistory]);

    /** Drag from a corner zone to rotate around the element's centre; Shift snaps to 15° */
    const beginRotate = useCallback((e: React.MouseEvent, id: string) => {
        e.stopPropagation();
        e.preventDefault();
        const node = previewRef.current?.querySelector(`[data-el-id="${id}"]`);
        const el = findElement(id);
        if (!node || !el || el.locked) return;
        const box = node.getBoundingClientRect();
        const cx = box.left + box.width / 2;
        const cy = box.top + box.height / 2;
        const angleOf = (x: number, y: number) => (Math.atan2(y - cy, x - cx) * 180) / Math.PI;
        const startAngle = angleOf(e.clientX, e.clientY);
        const startRotation = el.rotation || 0;
        setRotatingId(id);

        const onMove = (ev: MouseEvent) => {
            let deg = startRotation + (angleOf(ev.clientX, ev.clientY) - startAngle);
            deg = ((((deg + 180) % 360) + 360) % 360) - 180;
            if (ev.shiftKey) deg = Math.round(deg / 15) * 15;
            else {
                // Magnet to the right angles
                const nearest = Math.round(deg / 45) * 45;
                if (Math.abs(deg - nearest) < 3) deg = nearest;
            }
            setRotation(id, Math.round(deg));
        };
        const onUp = () => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
            setRotatingId(null);
            pushToHistory(templateRef.current);
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
    }, [findElement, setRotation, pushToHistory]);

    /** Drag on empty canvas to box-select every element the rectangle touches */
    const beginMarquee = useCallback((e: React.MouseEvent) => {
        if (e.button !== 0 || e.target !== e.currentTarget || !previewRef.current) return;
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
        const onUp = () => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
            setMarquee(null);
            if (!dragging) {
                if (!additive) setSelectedIds([]);
                return;
            }
            const ids = selectedIdsRef.current;
            if (ids.length === 1) setActiveTab(TAB_FOR_KIND[kindOf(ids[0])]);
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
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

    // Bounding box of a multi-selection, measured from the rendered elements
    useLayoutEffect(() => {
        const root = previewRef.current;
        if (!root || selectedIds.length < 2) { setGroupBox(null); return; }
        const rect = root.getBoundingClientRect();
        const k = root.offsetWidth / rect.width;
        let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
        selectedIds.forEach(id => {
            const node = root.querySelector(`[data-el-id="${id}"]`);
            if (!node) return;
            const n = node.getBoundingClientRect();
            l = Math.min(l, n.left); t = Math.min(t, n.top); r = Math.max(r, n.right); b = Math.max(b, n.bottom);
        });
        setGroupBox(Number.isFinite(l) ? { x: (l - rect.left) * k, y: (t - rect.top) * k, w: (r - l) * k, h: (b - t) * k } : null);
    }, [selectedIds, template, workspaceZoom]);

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

    /** Stores an image in the user's sticker library and returns its public URL (or null when not signed in). */
    const saveToLibrary = async (blob: Blob, fileName: string): Promise<string | null> => {
        try {
            const { data: { user } } = await supabase.auth.getUser();
            if (!user) return null;
            const path = `stickers/${user.id}/${Date.now()}_${fileName}`;
            const { error: uploadError } = await supabase.storage.from('booth-photos').upload(path, blob, { contentType: blob.type || 'image/png', upsert: false });
            if (uploadError) throw uploadError;
            const publicUrl = supabase.storage.from('booth-photos').getPublicUrl(path).data.publicUrl;
            const { data: row, error: insertError } = await supabase
                .from('user_stickers')
                .insert({ user_id: user.id, storage_path: path, image_url: publicUrl })
                .select('id, image_url')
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

        // Read and add to current template immediately
        const reader = new FileReader();
        reader.onload = async (ev) => {
            const dataUrl = ev.target?.result as string;
            if (!dataUrl) return;

            // Add to template
            addSticker(dataUrl);

            // Save to database for reuse
            try {
                const { data: { user } } = await supabase.auth.getUser();
                if (!user) return; // Not logged in, skip DB save

                // Upload to storage
                const fileName = `stickers/${user.id}/${Date.now()}_${file.name}`;
                const { error: uploadError } = await supabase.storage
                    .from('booth-photos')
                    .upload(fileName, file, { contentType: file.type, upsert: false });

                if (uploadError) {
                    console.error('Sticker upload error:', uploadError);
                    return;
                }

                // Get public URL
                const { data: urlData } = supabase.storage
                    .from('booth-photos')
                    .getPublicUrl(fileName);

                const publicUrl = urlData.publicUrl;

                // Insert into user_stickers table
                const { data: newSticker, error: insertError } = await supabase
                    .from('user_stickers')
                    .insert({
                        user_id: user.id,
                        storage_path: fileName,
                        image_url: publicUrl,
                    })
                    .select('id, image_url')
                    .single();

                if (!insertError && newSticker) {
                    // Add to local state
                    setUserStickers(prev => [newSticker, ...prev]);
                }
            } catch (err) {
                console.error('Error saving sticker:', err);
            }
        };
        reader.readAsDataURL(file);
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

    const handleSaveClick = async () => {
        if (isSaving) return;
        setIsSaving(true);
        try {
            const finalTemplate = { ...template };

            // Generate snapshots if visualizer is ready (the template still saves without them)
            if (visualizerRef.current) {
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

    // ── Tabs ─────────────────────────────────────────────────────────────
    const tabs: { key: DesignTab; label: string; icon: any }[] = [
        { key: 'presets', label: 'Presets', icon: Palette },
        { key: 'layout', label: 'Layout', icon: Layout },
        { key: 'style', label: 'Style', icon: Palette },
        { key: 'text', label: 'Text', icon: Type },
        { key: 'stickers', label: 'Stickers', icon: Star },
        { key: 'shapes', label: 'Shapes', icon: Square },
        { key: 'layers', label: 'Layers', icon: Layers },
    ];

    return (
        <AnimatePresence>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                className="fixed inset-0 z-[500] bg-neutral-900/95 backdrop-blur-xl flex flex-col font-sans"
            >
                {/* Hidden Visualizer for Snapshotting */}
                <div className="fixed -top-[5000px] -left-[5000px] pointer-events-none opacity-0">
                    <TemplateVisualizer 
                        ref={visualizerRef}
                        template={template}
                    />
                </div>
                <style dangerouslySetInnerHTML={{ __html: `
                    .custom-scrollbar::-webkit-scrollbar {
                        width: 4px;
                        height: 4px;
                    }
                    .custom-scrollbar::-webkit-scrollbar-track {
                        background: transparent;
                    }
                    .custom-scrollbar::-webkit-scrollbar-thumb {
                        background: rgba(255,255,255,0.1);
                        border-radius: 10px;
                    }
                    .custom-scrollbar::-webkit-scrollbar-thumb:hover {
                        background: rgba(255,255,255,0.2);
                    }
                `}} />

                {/* Header */}
                <header className="shrink-0 bg-neutral-950 border-b border-white/5 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-3 sm:px-5 lg:px-10 py-2 short:py-1 lg:py-0 lg:h-20">
                    <div className="flex items-center gap-3 lg:gap-6 min-w-0">
                        <div className="hidden sm:flex short:hidden flex-col">
                            <h1 className="text-base lg:text-xl font-black text-white uppercase tracking-tight">Template Designer</h1>
                            <p className="text-[10px] font-black text-neutral-500 uppercase tracking-widest">Design your photo layout</p>
                        </div>
                        <div className="hidden lg:block h-8 w-px bg-white/10" />
                        <div className="flex items-center gap-4 min-w-0">
                            <label className="hidden lg:block text-[11px] font-black text-neutral-500 uppercase tracking-widest">Template name</label>
                            <input
                                type="text"
                                value={template.name}
                                onChange={(e) => update({ name: e.target.value })}
                                className="bg-neutral-900 border border-white/5 rounded-full px-5 py-2 text-xs font-black text-white focus:outline-none focus:border-blue-500/50 transition-all w-40 sm:w-52 lg:w-64 min-w-0"
                                placeholder="e.g. Wedding strip"
                            />
                        </div>
                    </div>

                    <div className="flex items-center gap-2 lg:gap-3">
                        <div className="hidden sm:flex items-center gap-3 lg:gap-4 bg-neutral-900 border border-white/5 rounded-full px-4 py-1.5 lg:mr-4">
                            <button onClick={() => setWorkspaceZoom(prev => Math.max(0.2, prev - 0.1))} className="text-neutral-500 hover:text-white transition-colors">
                                <ZoomOut size={16} />
                            </button>
                            <div className="w-16 text-center">
                                <span className="text-[10px] font-black text-white">{Math.round(workspaceZoom * 100)}%</span>
                            </div>
                            <button onClick={() => setWorkspaceZoom(prev => Math.min(3, prev + 0.1))} className="text-neutral-500 hover:text-white transition-colors">
                                <ZoomIn size={16} />
                            </button>
                            <div className="w-px h-3 bg-white/10 mx-1" />
                            <button onClick={fitToScreen} title="Fit the whole design in view (Ctrl+0)" className="text-[10px] font-black text-neutral-500 hover:text-white uppercase tracking-widest">Fit</button>
                        </div>

                        <div className="flex items-center gap-1 bg-neutral-900 border border-white/5 rounded-full p-1 lg:mr-4">
                            <button 
                                onClick={undo} 
                                disabled={!canUndo}
                                className="w-9 h-9 flex items-center justify-center hover:bg-white/5 disabled:opacity-20 transition-all rounded-full text-neutral-400"
                                title="Undo (Ctrl+Z)"
                            >
                                <RotateCw size={16} className="scale-x-[-1]" />
                            </button>
                            <button
                                onClick={redo}
                                disabled={!canRedo}
                                className="w-9 h-9 flex items-center justify-center hover:bg-white/5 disabled:opacity-20 transition-all rounded-full text-neutral-400"
                                title="Redo (Ctrl+Shift+Z)"
                            >
                                <RotateCw size={16} />
                            </button>
                        </div>

                        <button onClick={requestClose} className="px-3 lg:px-6 py-2.5 rounded-full text-[10px] font-black uppercase tracking-widest text-neutral-400 hover:text-white transition-all">Cancel</button>
                        <button 
                            onClick={handleSaveClick}
                            disabled={isSaving}
                            className="px-4 lg:px-8 py-2.5 rounded-full text-[10px] font-black uppercase tracking-widest transition-all flex items-center gap-2 text-white bg-blue-600 hover:scale-105 active:scale-95 disabled:opacity-50"
                        >
                            {isSaving ? (
                                <span className="flex items-center gap-2">
                                    <div className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                    Saving…
                                </span>
                            ) : (
                                <>
                                    <Save size={14} /> 
                                    Save
                                </>
                            )}
                        </button>
                    </div>
                </header>

                <div className="flex-1 flex flex-col lg:flex-row short:flex-row overflow-hidden min-h-0">
                    {/* Sidebar: beside the canvas on desktop, below it on phones and tablets */}
                    <aside className="order-2 lg:order-none short:order-none w-full lg:w-80 short:w-72 h-[44dvh] lg:h-auto short:h-auto shrink-0 bg-neutral-950 border-t lg:border-t-0 short:border-t-0 lg:border-r short:border-r border-white/5 flex flex-col overflow-hidden">
                        {/* Tab Bar */}
                        <div className="grid grid-cols-7 gap-1 p-3 bg-white/5 border-b border-white/5">
                            {tabs.map((t) => (
                                <button
                                    key={t.key}
                                    onClick={() => setActiveTab(t.key)}
                                    aria-label={t.label}
                                    className={`flex flex-col items-center gap-1.5 py-3 short:py-1.5 rounded-lg transition-all ${
                                        activeTab === t.key 
                                        ? 'bg-white text-neutral-900 shadow-xl' 
                                        : 'text-neutral-500 hover:text-white'
                                    }`}
                                >
                                    <t.icon size={14} />
                                    <span className="hidden sm:inline short:hidden text-[10px] font-black uppercase tracking-tighter">{t.label}</span>
                                </button>
                            ))}
                        </div>

                        <div className="flex-1 overflow-y-auto p-6 space-y-8 custom-scrollbar">
                            {/* ── Presets ── */}
                            {activeTab === 'presets' && (
                                <section className="space-y-4">
                                    <h3 className="text-[11px] font-black text-neutral-500 uppercase tracking-[0.2em]">Starting points</h3>
                                    <div className="grid grid-cols-2 gap-3">
                                        {PRESET_TEMPLATES.map((preset, i) => (
                                            <button
                                                key={i}
                                                onClick={() => applyPreset(preset)}
                                                className={`group relative rounded-xl overflow-hidden border transition-all ${
                                                    template.name === preset.name 
                                                    ? 'border-blue-500 shadow-2xl shadow-blue-500/20' 
                                                    : 'border-white/5 hover:border-white/20 bg-white/5'
                                                }`}
                                                style={{ aspectRatio: `${preset.width} / ${preset.height}` }}
                                            >
                                                <div className="absolute inset-0 p-1">
                                                    <div className="w-full h-full rounded-lg overflow-hidden relative" style={{ background: preset.background }}>
                                                        <div className="absolute inset-0 grid" style={{
                                                            gridTemplateRows: `repeat(${preset.layout.rows}, 1fr)`,
                                                            gridTemplateColumns: `repeat(${preset.layout.cols}, 1fr)`,
                                                            gap: 1, padding: 2
                                                        }}>
                                                            {preset.slots.map(s => (
                                                                <div key={s.id} className="bg-black/10 rounded-sm border border-white/10" />
                                                            ))}
                                                        </div>
                                                    </div>
                                                </div>
                                                <div className="absolute inset-x-0 bottom-0 bg-neutral-900/90 backdrop-blur-md p-2 border-t border-white/5">
                                                    <p className="text-[10px] font-black text-white uppercase truncate">{preset.name}</p>
                                                    <p className="text-[10px] font-black text-neutral-500 uppercase tracking-widest">{preset.layout.rows}x{preset.layout.cols} photos</p>
                                                </div>
                                            </button>
                                        ))}
                                    </div>
                                    {userPresets.length > 0 && (
                                        <div className="pt-6 border-t border-white/5 space-y-4">
                                            <h3 className="text-[11px] font-black text-neutral-500 uppercase tracking-[0.2em]">Your saved templates</h3>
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
                                                                ? 'border-blue-500 shadow-2xl shadow-blue-500/20' 
                                                                : 'border-white/5 hover:border-white/20 bg-white/5'
                                                            }`}
                                                            style={{ aspectRatio: `${preset.width} / ${preset.height}` }}
                                                        >
                                                            <div className="absolute inset-0 flex flex-col items-center justify-center bg-neutral-900/40 group-hover:bg-neutral-900/20 transition-all p-3">
                                                                <p className="text-[10px] font-black text-white uppercase truncate text-center">{preset.name}</p>
                                                                <p className="text-[10px] font-black text-neutral-500 uppercase tracking-widest mt-1">{preset.width}x{preset.height}</p>
                                                            </div>
                                                        </button>
                                                        <button 
                                                            onClick={(e) => { e.stopPropagation(); deleteCustomPreset(i); }}
                                                            className="absolute -top-1 -right-1 w-5 h-5 bg-red-500 text-white rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all shadow-lg hover:scale-110 z-10"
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
                                    <h3 className="text-[11px] font-black text-neutral-500 uppercase tracking-[0.2em]">Photo grid</h3>
                                    <div className="grid grid-cols-3 gap-3">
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
                                                    ? 'bg-blue-600 border-blue-400 shadow-xl'
                                                    : 'bg-neutral-900 border-white/5 hover:border-white/20'
                                                }`}
                                            >
                                                <div className="w-full aspect-[3/4] grid gap-1 p-1 bg-black/20 rounded"
                                                    style={{ gridTemplateRows: `repeat(${r}, 1fr)`, gridTemplateColumns: `repeat(${c}, 1fr)` }}
                                                >
                                                    {Array.from({ length: r * c }).map((_, i) => (
                                                        <div key={i} className={`rounded-sm ${template.layout.rows === r && template.layout.cols === c ? 'bg-white/40' : 'bg-white/10'}`} />
                                                    ))}
                                                </div>
                                                <span className={`text-[11px] font-black uppercase tracking-widest ${template.layout.rows === r && template.layout.cols === c ? 'text-white' : 'text-neutral-500'}`}>{r}×{c}</span>
                                            </button>
                                        ))}
                                    </div>

                                    <div className="pt-6 border-t border-white/5 space-y-4">
                                        <div className="flex items-center justify-between">
                                            <h3 className="text-[11px] font-black text-neutral-500 uppercase tracking-[0.2em]">Canvas Orientation</h3>
                                            <button 
                                                onClick={rotateCanvas}
                                                className="p-2 rounded-lg bg-white/5 border border-white/5 text-neutral-400 hover:text-blue-400 hover:bg-blue-500/10 transition-all flex items-center gap-2 text-[10px] font-black uppercase tracking-widest"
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
                                                        const next = { ...template, width: opt.w, height: opt.h };
                                                        setTemplate(next);
                                                        pushToHistory(next);
                                                    }}
                                                    className={`flex-1 flex items-center justify-center gap-2 py-3 rounded-xl border text-[10px] font-black uppercase tracking-widest transition-all ${
                                                        (template.width === opt.w && template.height === opt.h)
                                                        ? 'bg-blue-600 border-blue-400 text-white shadow-lg shadow-blue-500/20'
                                                        : 'bg-neutral-900 border-white/5 text-neutral-500 hover:border-white/20'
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
                                            const numberInput = 'w-full bg-neutral-950 border border-white/10 rounded-lg px-2 py-2 text-[10px] font-bold text-white outline-none focus:border-blue-500';
                                            return (
                                                <div className="rounded-2xl border border-white/5 bg-neutral-900/50 p-4 space-y-4">
                                                    <div>
                                                        <span className="text-[10px] font-black text-neutral-500 uppercase tracking-widest flex items-center gap-1.5"><Printer size={11} /> Print paper</span>
                                                        <p className="text-[11px] text-neutral-600 mt-1 leading-snug">The booth prints on this paper in one tap. The photo is turned to fit. Pick the 6×4 landscape size if your paper feeds sideways.</p>
                                                    </div>
                                                    <div className="flex gap-4 items-center">
                                                        <div className="shrink-0 bg-white rounded-sm shadow relative" style={{ width: plan.width * box, height: plan.height * box }}>
                                                            {plan.cells.map((c, i) => (
                                                                <div key={i} className="absolute bg-blue-500/70 rounded-[1px] flex items-center justify-center" style={{ left: c.x * box, top: c.y * box, width: c.w * box, height: c.h * box }}>
                                                                    {plan.rotate && <RotateCw size={10} className="text-white" />}
                                                                </div>
                                                            ))}
                                                        </div>
                                                        <div className="flex-1 space-y-2 min-w-0">
                                                            <select
                                                                value={setup.paper.name}
                                                                onChange={(e) => {
                                                                    const found = PAPER_SIZES.find(sz => sz.name === e.target.value);
                                                                    if (found) setPrint({ paper: found.name === 'Custom' ? { ...setup.paper, name: 'Custom', landscape: undefined } : found });
                                                                }}
                                                                className="w-full bg-neutral-950 border border-white/10 rounded-lg px-2 py-2 text-[10px] font-bold text-white outline-none focus:border-blue-500"
                                                            >
                                                                {PAPER_SIZES.map(sz => <option key={sz.name} value={sz.name}>{PAPER_LABELS[sz.name] ?? sz.name}</option>)}
                                                            </select>
                                                            {setup.paper.name === 'Custom' && (
                                                                <div className="grid grid-cols-2 gap-2">
                                                                    <input type="number" min={20} value={setup.paper.width} onChange={e => setPrint({ paper: { ...setup.paper, width: Math.max(20, +e.target.value || 20) } })} className={numberInput} aria-label="Paper width in mm" />
                                                                    <input type="number" min={20} value={setup.paper.height} onChange={e => setPrint({ paper: { ...setup.paper, height: Math.max(20, +e.target.value || 20) } })} className={numberInput} aria-label="Paper height in mm" />
                                                                </div>
                                                            )}
                                                            <p className="text-[11px] text-neutral-500">
                                                                {plan.cells.length > 1 ? `${plan.cells.length} copies per sheet` : '1 copy per sheet'}{plan.rotate ? ' · turned sideways' : ''}
                                                            </p>
                                                        </div>
                                                    </div>
                                                    <div className="grid grid-cols-2 gap-2">
                                                        {([['fill', 'Fill sheet', 'Edge to edge, may trim'], ['fit', 'Fit whole', 'White border, no trim']] as const).map(([v, t, hint]) => (
                                                            <button key={v} onClick={() => setPrint({ fit: v })} className={`rounded-xl border px-3 py-2 text-left transition-all ${setup.fit === v ? 'bg-blue-600 border-blue-400 text-white' : 'bg-neutral-950 border-white/5 text-neutral-400 hover:border-white/20'}`}>
                                                                <span className="block text-[11px] font-black uppercase tracking-widest">{t}</span>
                                                                <span className="block text-[10px] opacity-70 mt-0.5">{hint}</span>
                                                            </button>
                                                        ))}
                                                    </div>
                                                    <div className="grid grid-cols-2 gap-2 items-center">
                                                        <label className="flex items-center gap-2 text-[11px] font-bold text-neutral-500">
                                                            Per sheet
                                                            <select value={setup.perSheet} onChange={e => setPrint({ perSheet: +e.target.value })} className={`${numberInput} w-14`}>
                                                                {PER_SHEET_OPTIONS.map(n => <option key={n} value={n}>{n}</option>)}
                                                            </select>
                                                        </label>
                                                        <label className="flex items-center gap-2 text-[11px] font-bold text-neutral-500">
                                                            Margin
                                                            <input type="number" min={0} max={20} value={setup.margin} onChange={e => setPrint({ margin: +e.target.value })} className={`${numberInput} w-14`} />
                                                            mm
                                                        </label>
                                                    </div>
                                                    {!canvasMatches && (
                                                        <button
                                                            onClick={() => {
                                                                const next = landscape
                                                                    ? { ...template, height: Math.round(template.width / paperRatio) }
                                                                    : { ...template, height: Math.round(template.width * paperRatio) };
                                                                setTemplate(next);
                                                                pushToHistory(next);
                                                            }}
                                                            className="w-full py-2 rounded-lg bg-white/5 border border-white/10 text-[10px] font-black text-neutral-300 uppercase tracking-widest hover:text-white hover:bg-white/10 transition-all"
                                                        >
                                                            Match canvas shape to the paper
                                                        </button>
                                                    )}
                                                </div>
                                            );
                                        })()}

                                        <div className="space-y-2">
                                            <label className="text-[10px] font-black text-neutral-500 uppercase tracking-widest">Base Preset</label>
                                            <div className="relative group">
                                                <select 
                                                    onChange={(e) => {
                                                        const val = e.target.value;
                                                        if (val === 'Square') setTemplate({ ...template, width: 600, height: 600 });
                                                        else if (val === 'Strip') setTemplate({ ...template, width: 210, height: 630 });
                                                        else if (val === '4x6') setTemplate({ ...template, width: 420, height: 630 });
                                                    }}
                                                    value={template.width === 600 ? 'Square' : template.width === 210 ? 'Strip' : '4x6'}
                                                    className="w-full bg-neutral-900 border border-white/5 rounded-xl px-4 py-3 text-[10px] font-black text-white uppercase tracking-widest outline-none appearance-none focus:border-blue-500 transition-all cursor-pointer"
                                                >
                                                    <option value="4x6">102mm x 152mm (4x6)</option>
                                                    <option value="Square">Square (1:1)</option>
                                                    <option value="Strip">Photo Strip (2x6)</option>
                                                </select>
                                                <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-neutral-500">
                                                    <ChevronRight size={14} className="rotate-90" />
                                                </div>
                                            </div>
                                        </div>

                                        <div className="grid grid-cols-2 gap-3 pt-4 border-t border-white/5">
                                            <div className="space-y-2">
                                                <label className="text-[10px] font-black text-neutral-500 uppercase tracking-widest">Custom Width (px)</label>
                                                <div className="relative group">
                                                    <input 
                                                        type="number" min={100} max={4000}
                                                        key={template.width}
                                                        defaultValue={template.width}
                                                        onBlur={(e) => {
                                                            // Commit when typing is finished, so "600" is not clamped on the way to 600
                                                            const w = Math.min(4000, Math.max(100, Math.round(+e.target.value) || template.width));
                                                            if (w !== template.width) {
                                                                const next = { ...templateRef.current, width: w };
                                                                setTemplate(next);
                                                                pushToHistory(next);
                                                            }
                                                            localStorage.setItem('snapwrap_last_custom_w', w.toString());
                                                        }}
                                                        onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
                                                        className="w-full bg-neutral-900 border border-white/5 rounded-xl px-4 py-3 text-[11px] font-black text-white outline-none focus:border-blue-500 transition-all"
                                                    />
                                                    <div className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-neutral-600 text-[10px] font-black">PX</div>
                                                </div>
                                            </div>
                                            <div className="space-y-2">
                                                <label className="text-[10px] font-black text-neutral-500 uppercase tracking-widest">Custom Height (px)</label>
                                                <div className="relative group">
                                                    <input 
                                                        type="number" min={100} max={4000}
                                                        key={template.height}
                                                        defaultValue={template.height}
                                                        onBlur={(e) => {
                                                            // Commit when typing is finished, so "600" is not clamped on the way to 600
                                                            const h = Math.min(4000, Math.max(100, Math.round(+e.target.value) || template.height));
                                                            if (h !== template.height) {
                                                                const next = { ...templateRef.current, height: h };
                                                                setTemplate(next);
                                                                pushToHistory(next);
                                                            }
                                                            localStorage.setItem('snapwrap_last_custom_h', h.toString());
                                                        }}
                                                        onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
                                                        className="w-full bg-neutral-900 border border-white/5 rounded-xl px-4 py-3 text-[11px] font-black text-white outline-none focus:border-blue-500 transition-all"
                                                    />
                                                    <div className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-neutral-600 text-[10px] font-black">PX</div>
                                                </div>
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
                                                    className="w-full py-2 rounded-lg bg-white/5 border border-white/10 text-[10px] font-black text-neutral-400 uppercase tracking-widest hover:text-white hover:bg-white/10 transition-all"
                                                >
                                                    Recall Last Custom: {localStorage.getItem('snapwrap_last_custom_w')}x{localStorage.getItem('snapwrap_last_custom_h')}
                                                </button>
                                            </div>
                                        )}
                                        <div className="pt-4">
                                            <button 
                                                onClick={saveCustomPreset}
                                                className="w-full py-3 rounded-xl bg-blue-600/10 border border-blue-500/30 text-blue-400 text-[11px] font-black uppercase tracking-widest hover:bg-blue-600 hover:text-white transition-all flex items-center justify-center gap-2"
                                            >
                                                <Save size={14} /> Bookmark Current Dimensions
                                            </button>
                                        </div>
                                    </div>

                                    <div className="pt-6 border-t border-white/5 space-y-6">
                                        <div className="flex items-center justify-between">
                                            <h3 className="text-[11px] font-black text-neutral-500 uppercase tracking-[0.2em]">Arrange layers</h3>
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
                                                className="flex items-center gap-2 px-3 py-1.5 bg-blue-500 hover:bg-blue-400 text-white rounded-lg transition-all"
                                            >
                                                <Plus size={12} />
                                                <span className="text-[10px] font-black uppercase tracking-widest">Add Slot</span>
                                            </button>
                                        </div>

                                        {template.slots.length > 1 && (
                                            <div className="bg-neutral-900/50 border border-white/5 rounded-2xl p-4 space-y-3">
                                                <div>
                                                    <span className="text-[10px] font-black text-neutral-500 uppercase tracking-widest">Photo order</span>
                                                    <p className="text-[11px] text-neutral-600 mt-1 leading-snug">The order guests take their photos. Slots that share a number show the same photo.</p>
                                                </div>
                                                <div className="space-y-1.5">
                                                    {shotGroups(template.slots).map((group, n, all) => (
                                                        <div key={n} className="flex items-center gap-2 bg-neutral-950/60 border border-white/5 rounded-xl px-2 py-1.5">
                                                            <span className="w-5 h-5 rounded-md bg-blue-500 text-white text-[11px] font-black flex items-center justify-center shrink-0">{n + 1}</span>
                                                            <button
                                                                onClick={() => setSelectedIds(group.map(i => template.slots[i].id))}
                                                                className="flex-1 min-w-0 text-left text-[11px] font-bold text-neutral-300 truncate hover:text-white"
                                                            >
                                                                {group.map(i => template.slots[i].id).join(' + ')}{group.length > 1 ? ' · same photo' : ''}
                                                            </button>
                                                            <button disabled={n === 0} onClick={() => swapShots(all[n - 1], group)} className="text-neutral-500 hover:text-white disabled:opacity-20" aria-label="Move earlier"><ArrowUp size={12} /></button>
                                                            <button disabled={n === all.length - 1} onClick={() => swapShots(group, all[n + 1])} className="text-neutral-500 hover:text-white disabled:opacity-20" aria-label="Move later"><ArrowDown size={12} /></button>
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>
                                        )}

                                        {selectedSlotId && (
                                            <div className="bg-neutral-900/50 border border-white/5 rounded-2xl p-4 space-y-6">
                                                <div className="flex items-center justify-between">
                                                    <span className="text-[10px] font-black text-blue-400 uppercase tracking-widest">Active Slot: {selectedSlotId}</span>
                                                    <button onClick={() => deleteSlot(selectedSlotId)} className="text-red-500 hover:text-red-400">
                                                        <Trash2 size={14} />
                                                    </button>
                                                </div>

                                                <div className="space-y-4">
                                                    <div className="space-y-2">
                                                        <label className="text-[10px] font-black text-neutral-500 uppercase tracking-widest">Shows photo #</label>
                                                        <select
                                                            value={shotNumber(template.slots.find(s => s.id === selectedSlotId) || {}, Math.max(0, template.slots.findIndex(s => s.id === selectedSlotId)))}
                                                            onChange={(e) => {
                                                                const photo = +e.target.value;
                                                                const cur = templateRef.current;
                                                                const next = { ...cur, slots: cur.slots.map(sl => sl.id === selectedSlotId ? { ...sl, photo } : sl) };
                                                                setTemplate(next);
                                                                pushToHistory(next);
                                                            }}
                                                            className="w-full h-9 rounded-xl bg-neutral-950 border border-white/10 text-white text-xs font-bold px-3"
                                                        >
                                                            {Array.from({ length: template.slots.length }, (_, k) => k + 1).map(n => (
                                                                <option key={n} value={n}>Photo {n}{template.slots.filter((s, i) => shotNumber(s, i) === n).length > 0 ? '' : ' (unused)'}</option>
                                                            ))}
                                                        </select>
                                                        <p className="text-[11px] text-neutral-600 leading-snug">Pick the same number on two slots to print one photo twice, like a strip you cut in half.</p>
                                                    </div>
                                                    <div className="space-y-2">
                                                        <label className="text-[10px] font-black text-neutral-500 uppercase tracking-widest">Exact size (px)</label>
                                                        <div className="grid grid-cols-2 gap-2">
                                                            {([['width', 'W', template.width], ['height', 'H', template.height]] as const).map(([key, label, full]) => {
                                                                const slot = template.slots.find(s => s.id === selectedSlotId);
                                                                return (
                                                                    <label key={key} className="flex items-center gap-2 h-9 rounded-xl bg-neutral-950 border border-white/10 px-3 focus-within:border-blue-500/60">
                                                                        <span className="text-[11px] font-black text-neutral-500">{label}</span>
                                                                        <input
                                                                            type="number"
                                                                            min={1}
                                                                            max={full}
                                                                            value={slot ? Math.round(slot[key] / 100 * full) : 0}
                                                                            onChange={(e) => { const px = +e.target.value; if (px > 0) updateSlot(selectedSlotId, { [key]: Math.min(100, px / full * 100) }); }}
                                                                            onBlur={() => pushToHistory(templateRef.current)}
                                                                            className="w-full bg-transparent text-white text-xs font-bold outline-none tabular-nums"
                                                                        />
                                                                    </label>
                                                                );
                                                            })}
                                                        </div>
                                                    </div>
                                                    <div className="space-y-3">
                                                        <div className="flex items-center justify-between">
                                                            <label className="text-[10px] font-black text-neutral-500 uppercase tracking-widest">Width (%)</label>
                                                            <span className="text-[11px] font-black text-white">{Math.round(template.slots.find(s => s.id === selectedSlotId)?.width || 0)}%</span>
                                                        </div>
                                                        <input type="range" min={5} max={100} value={template.slots.find(s => s.id === selectedSlotId)?.width || 0} onChange={(e) => updateSlot(selectedSlotId, { width: +e.target.value })} onMouseUp={() => pushToHistory(template)} className="w-full accent-blue-500" />
                                                    </div>

                                                    <div className="space-y-3">
                                                        <div className="flex items-center justify-between">
                                                            <label className="text-[10px] font-black text-neutral-500 uppercase tracking-widest">Height (%)</label>
                                                            <span className="text-[11px] font-black text-white">{Math.round(template.slots.find(s => s.id === selectedSlotId)?.height || 0)}%</span>
                                                        </div>
                                                        <input type="range" min={5} max={100} value={template.slots.find(s => s.id === selectedSlotId)?.height || 0} onChange={(e) => updateSlot(selectedSlotId, { height: +e.target.value })} onMouseUp={() => pushToHistory(template)} className="w-full accent-blue-500" />
                                                    </div>

                                                    <div className="space-y-3">
                                                        <div className="flex items-center justify-between">
                                                            <label className="text-[10px] font-black text-neutral-500 uppercase tracking-widest">Rotation</label>
                                                            <span className="text-[11px] font-black text-white">{template.slots.find(s => s.id === selectedSlotId)?.rotation || 0}°</span>
                                                        </div>
                                                        <input type="range" min={-180} max={180} value={template.slots.find(s => s.id === selectedSlotId)?.rotation || 0} onChange={(e) => updateSlot(selectedSlotId, { rotation: +e.target.value })} onMouseUp={() => pushToHistory(templateRef.current)} className="w-full accent-blue-500" />
                                                    </div>

                                                    <div className="space-y-3">
                                                        <div className="flex items-center justify-between">
                                                            <label className="text-[10px] font-black text-neutral-500 uppercase tracking-widest">Opacity</label>
                                                            <span className="text-[11px] font-black text-white">{Math.round((template.slots.find(s => s.id === selectedSlotId)?.opacity ?? 1) * 100)}%</span>
                                                        </div>
                                                        <input type="range" min={10} max={100} value={Math.round((template.slots.find(s => s.id === selectedSlotId)?.opacity ?? 1) * 100)} onChange={(e) => updateSlot(selectedSlotId, { opacity: +e.target.value / 100 })} onMouseUp={() => pushToHistory(templateRef.current)} className="w-full accent-blue-500" />
                                                    </div>
                                                    <div className="space-y-1.5">
                                                        <div className="flex justify-between">
                                                            <label className="text-[10px] font-black text-neutral-500 uppercase tracking-widest">Corner Radius</label>
                                                            <span className="text-[11px] font-black text-white">{template.slots.find(s => s.id === selectedSlotId)?.borderRadius ?? template.borderRadius}px</span>
                                                        </div>
                                                        <input type="range" min={0} max={120} value={template.slots.find(s => s.id === selectedSlotId)?.borderRadius ?? template.borderRadius} onChange={(e) => updateSlot(selectedSlotId, { borderRadius: +e.target.value })} onMouseUp={() => pushToHistory(templateRef.current)} className="w-full accent-blue-500" disabled={template.slots.find(s => s.id === selectedSlotId)?.clipShape === 'circle'} />
                                                    </div>
                                                    <div className="space-y-1.5">
                                                        <label className="text-[10px] font-black text-neutral-500 uppercase tracking-widest">Frame Shape</label>
                                                        <div className="flex gap-2">
                                                            {(['rect', 'circle'] as const).map((shape) => {
                                                                const active = shape === 'circle'
                                                                    ? template.slots.find(s => s.id === selectedSlotId)?.clipShape === 'circle'
                                                                    : !template.slots.find(s => s.id === selectedSlotId)?.clipShape;
                                                                return (
                                                                    <button key={shape}
                                                                        onClick={() => updateSlot(selectedSlotId, { clipShape: shape === 'circle' ? 'circle' : undefined })}
                                                                        className={`flex-1 py-2 rounded-xl text-[11px] font-black uppercase tracking-widest transition-all border ${active ? 'bg-blue-500/20 border-blue-500 text-blue-400' : 'bg-white/5 border-white/10 text-neutral-500 hover:border-white/20'}`}
                                                                    >
                                                                        {shape === 'rect' ? '▭ Rect' : '◯ Circle'}
                                                                    </button>
                                                                );
                                                            })}
                                                        </div>
                                                    </div>
                                                </div>

                                                <div className="space-y-3 pt-4 border-t border-white/5">
                                                    <label className="text-[10px] font-black text-neutral-500 uppercase tracking-widest">Alignment</label>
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
                                                                className="flex flex-col items-center justify-center gap-1 h-10 rounded-xl bg-neutral-900 border border-white/5 text-neutral-400 hover:border-blue-500/50 hover:text-white transition-all"
                                                                title={label}
                                                            >
                                                                <Icon size={12} />
                                                                <span className="text-[10px] font-black uppercase tracking-widest">{label}</span>
                                                            </button>
                                                        ))}
                                                    </div>
                                                </div>

                                                <div className="space-y-3 pt-4 border-t border-white/5">
                                                    <label className="text-[10px] font-black text-neutral-500 uppercase tracking-widest">Layer Order</label>
                                                    <div className="grid grid-cols-2 gap-1.5">
                                                        <button onClick={() => moveLayerDown(selectedSlotId, 'slot')} className="flex items-center justify-center gap-1 h-9 rounded-xl bg-neutral-900 border border-white/5 text-white hover:border-blue-500/50 transition-all text-[10px] font-black uppercase tracking-widest">
                                                            <ArrowDown size={12} /> Back
                                                        </button>
                                                        <button onClick={() => moveLayerUp(selectedSlotId, 'slot')} className="flex items-center justify-center gap-1 h-9 rounded-xl bg-neutral-900 border border-white/5 text-white hover:border-blue-500/50 transition-all text-[10px] font-black uppercase tracking-widest">
                                                            <ArrowUp size={12} /> Front
                                                        </button>
                                                    </div>
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                </section>
                            )}

                            {/* ── Style ── */}
                            {activeTab === 'style' && (
                                <section className="space-y-8">
                                    <h3 className="text-[11px] font-black text-neutral-500 uppercase tracking-[0.2em]">Visual Configuration</h3>
                                    
                                    <div className="space-y-4">
                                        <div className="flex flex-col gap-2">
                                            <label className="text-[10px] font-black text-neutral-500 uppercase tracking-widest">Base Color</label>
                                            <div className="flex items-center gap-3 bg-neutral-900 border border-white/5 rounded-xl p-2">
                                                <input type="color" value={template.background.startsWith('#') ? template.background : '#ffffff'} onChange={(e) => update({ background: e.target.value })} className="w-8 h-8 rounded-lg cursor-pointer border-0 bg-transparent" />
                                                <input type="text" value={template.background} onChange={(e) => update({ background: e.target.value })} className="flex-1 bg-transparent text-[10px] font-black text-white uppercase outline-none" placeholder="#HEX OR GRADIENT" />
                                            </div>
                                        </div>

                                        <div className="flex flex-col gap-2">
                                            <label className="text-[10px] font-black text-neutral-500 uppercase tracking-widest">Background Layer</label>
                                            <div className="relative group">
                                                <input type="file" accept="image/*" onChange={handleBgUpload} className="absolute inset-0 opacity-0 cursor-pointer z-10" />
                                                <div className="w-full py-6 rounded-xl border border-dashed border-white/10 group-hover:border-blue-500/50 group-hover:bg-blue-500/5 transition-all flex flex-col items-center justify-center gap-2">
                                                    <ImageIcon size={18} className="text-neutral-500 group-hover:text-blue-400" />
                                                    <span className="text-[10px] font-black text-neutral-500 uppercase tracking-widest group-hover:text-white">Upload background image</span>
                                                </div>
                                            </div>
                                            {backgroundImage && (
                                                <button onClick={() => { const next = { ...templateRef.current, backgroundImage: undefined, backgroundAspect: undefined, backgroundFit: undefined, backgroundZoom: undefined, backgroundX: undefined, backgroundY: undefined }; setTemplate(next); pushToHistory(next); }} className="text-[10px] font-black text-red-500 uppercase tracking-widest hover:text-red-400 transition-all">Remove image</button>
                                            )}
                                            {backgroundImage && (
                                                <div className="rounded-xl bg-neutral-900 border border-white/5 p-3 space-y-3">
                                                    <div className="grid grid-cols-4 gap-1">
                                                        {([['cover', 'Fill'], ['contain', 'Fit'], ['stretch', 'Stretch'], ['tile', 'Tile']] as const).map(([v, t]) => (
                                                            <button key={v} onClick={() => { const next = { ...templateRef.current, backgroundFit: v }; setTemplate(next); pushToHistory(next); }}
                                                                className={`py-1.5 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all ${(template.backgroundFit ?? 'cover') === v ? 'bg-blue-600 text-white' : 'bg-neutral-950 text-neutral-500 hover:text-white'}`}>{t}</button>
                                                        ))}
                                                    </div>
                                                    {([['backgroundZoom', 'Size', 25, 400, 100, '%'], ['backgroundX', 'Position left / right', 0, 100, 50, '%'], ['backgroundY', 'Position up / down', 0, 100, 50, '%']] as const).map(([key, label, min, max, def, unit]) => (
                                                        <div key={key} className="space-y-1">
                                                            <div className="flex items-center justify-between">
                                                                <span className="text-[10px] font-black text-neutral-500 uppercase tracking-widest">{label}</span>
                                                                <span className="text-[10px] font-black text-white">{Math.round(template[key] ?? def)}{unit}</span>
                                                            </div>
                                                            <input type="range" min={min} max={max} value={template[key] ?? def}
                                                                onChange={(e) => update({ [key]: +e.target.value })}
                                                                onMouseUp={() => pushToHistory(templateRef.current)}
                                                                onTouchEnd={() => pushToHistory(templateRef.current)}
                                                                className="w-full accent-blue-500" />
                                                        </div>
                                                    ))}
                                                    <button onClick={() => { const next = { ...templateRef.current, backgroundFit: undefined, backgroundZoom: undefined, backgroundX: undefined, backgroundY: undefined }; setTemplate(next); pushToHistory(next); }}
                                                        className="text-[10px] font-black text-neutral-400 uppercase tracking-widest hover:text-white transition-all">Reset position</button>
                                                </div>
                                            )}
                                        </div>

                                        <div className="flex flex-col gap-3">
                                            <label className="text-[10px] font-black text-neutral-500 uppercase tracking-widest">Color Overlay</label>
                                            <div className="flex items-center gap-3 bg-neutral-900 border border-white/5 rounded-xl p-2">
                                                <input type="color"
                                                    value={template.backgroundOverlay || '#000000'}
                                                    onChange={(e) => update({ backgroundOverlay: e.target.value })}
                                                    className="w-8 h-8 rounded-lg cursor-pointer border-0 bg-transparent"
                                                />
                                                <div className="flex-1 space-y-1">
                                                    <div className="flex items-center justify-between">
                                                        <span className="text-[10px] font-black text-neutral-500 uppercase">Opacity</span>
                                                        <span className="text-[10px] font-black text-white">{Math.round((template.backgroundOverlayOpacity ?? 0) * 100)}%</span>
                                                    </div>
                                                    <input type="range" min={0} max={100}
                                                        value={Math.round((template.backgroundOverlayOpacity ?? 0) * 100)}
                                                        onChange={(e) => update({ backgroundOverlayOpacity: +e.target.value / 100 })}
                                                        onMouseUp={() => pushToHistory(templateRef.current)}
                                                        className="w-full accent-blue-500"
                                                    />
                                                </div>
                                                {template.backgroundOverlay && (template.backgroundOverlayOpacity ?? 0) > 0 && (
                                                    <button onClick={() => update({ backgroundOverlayOpacity: 0 })} className="text-[10px] font-black text-red-500 hover:text-red-400 transition-all shrink-0">Clear</button>
                                                )}
                                            </div>
                                        </div>
                                    </div>

                                    <div className="space-y-6 pt-6 border-t border-white/5">
                                        <div className="space-y-3">
                                            <div className="flex items-center justify-between">
                                                <label className="text-[10px] font-black text-neutral-500 uppercase tracking-widest">Padding</label>
                                                <span className="text-[11px] font-black text-white">{template.padding}px</span>
                                            </div>
                                            <input type="range" min={0} max={100} value={template.padding} onChange={(e) => update({ padding: +e.target.value })} onMouseUp={() => pushToHistory(template)} className="w-full accent-blue-500" />
                                        </div>
                                        <div className="space-y-3">
                                            <div className="flex items-center justify-between">
                                                <label className="text-[10px] font-black text-neutral-500 uppercase tracking-widest">Internal Gap</label>
                                                <span className="text-[11px] font-black text-white">{template.gap}px</span>
                                            </div>
                                            <input type="range" min={0} max={50} value={template.gap} onChange={(e) => update({ gap: +e.target.value })} onMouseUp={() => pushToHistory(template)} className="w-full accent-blue-500" />
                                        </div>
                                        <div className="space-y-3">
                                            <div className="flex items-center justify-between">
                                                <label className="text-[10px] font-black text-neutral-500 uppercase tracking-widest">Corner Radius</label>
                                                <span className="text-[11px] font-black text-white">{template.borderRadius}px</span>
                                            </div>
                                            <input type="range" min={0} max={60} value={template.borderRadius} onChange={(e) => update({ borderRadius: +e.target.value })} onMouseUp={() => pushToHistory(template)} className="w-full accent-blue-500" />
                                        </div>

                                        <div className="pt-4 space-y-4">
                                            <div className="flex flex-col gap-2">
                                                <label className="text-[10px] font-black text-neutral-500 uppercase tracking-widest">Boundary Logic</label>
                                                <div className="flex items-center gap-3 bg-neutral-900 border border-white/5 rounded-xl p-2">
                                                    <input type="color" value={template.borderColor} onChange={(e) => update({ borderColor: e.target.value })} className="w-8 h-8 rounded-lg cursor-pointer border-0 bg-transparent" />
                                                    <div className="flex-1 space-y-1">
                                                        <div className="flex items-center justify-between">
                                                            <span className="text-[10px] font-black text-neutral-500 uppercase">Weight</span>
                                                            <span className="text-[10px] font-black text-white">{template.borderWidth}px</span>
                                                        </div>
                                                        <input type="range" min={0} max={20} value={template.borderWidth} onChange={(e) => update({ borderWidth: +e.target.value })} onMouseUp={() => pushToHistory(template)} className="w-full accent-blue-500" />
                                                    </div>
                                                </div>
                                            </div>

                                            <div className="flex flex-col gap-2">
                                                <label className="text-[10px] font-black text-neutral-500 uppercase tracking-widest">Brand Identity</label>
                                                <div className="bg-neutral-900 border border-white/5 rounded-xl p-2 flex items-center gap-2">
                                                    <Hash size={12} className="text-neutral-500 ml-2" />
                                                    <input 
                                                        type="text" 
                                                        value={template.watermarkText} 
                                                        onChange={(e) => update({ watermarkText: e.target.value })} 
                                                        onBlur={() => pushToHistory(template)}
                                                        className="flex-1 bg-transparent text-[10px] font-black text-white uppercase outline-none px-2" 
                                                        placeholder="WATERMARK" 
                                                    />
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                </section>
                            )}

                            {/* ── Text ── */}
                            {activeTab === 'text' && (
                                <section className="space-y-8">
                                    <div className="flex items-center justify-between">
                                        <h3 className="text-[11px] font-black text-neutral-500 uppercase tracking-[0.2em]">Text Layers</h3>
                                        <button onClick={addTextElement} className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-blue-600 text-white text-[10px] font-black uppercase tracking-widest hover:scale-105 transition-all">
                                            <Plus size={12} /> Add
                                        </button>
                                    </div>

                                    <div className="space-y-2">
                                        {template.textElements.map(txt => (
                                            <div 
                                                role="button" tabIndex={0} 
                                                key={txt.id} 
                                                onClick={() => setSelectedTextId(txt.id)}
                                                className={`w-full p-4 rounded-xl border transition-all text-left group ${
                                                    selectedTextId === txt.id 
                                                    ? 'bg-blue-600 border-blue-400' 
                                                    : 'bg-neutral-900 border-white/5 hover:border-white/20'
                                                }`}
                                            >
                                                <div className="flex items-center justify-between">
                                                    <div className="flex flex-col gap-1 overflow-hidden">
                                                        <span className={`text-[10px] font-black truncate uppercase tracking-tight ${selectedTextId === txt.id ? 'text-white' : 'text-neutral-300'}`}>
                                                            {txt.text}
                                                        </span>
                                                        <span className={`text-[10px] font-black uppercase tracking-widest ${selectedTextId === txt.id ? 'text-blue-100' : 'text-neutral-500'}`}>
                                                            {txt.fontSize}px · {txt.fontFamily}
                                                        </span>
                                                    </div>
                                                    <button onClick={(e) => { e.stopPropagation(); deleteTextElement(txt.id); }} className="text-neutral-500 hover:text-red-400 p-1 opacity-0 group-hover:opacity-100 transition-all">
                                                        <Trash2 size={14} />
                                                    </button>
                                                </div>
                                            </div>
                                        ))}
                                    </div>

                                    {selectedText && (
                                        <div className="pt-8 border-t border-white/5 space-y-6">
                                            <div className="space-y-3">
                                                <label className="text-[10px] font-black text-neutral-500 uppercase tracking-widest">Content</label>
                                                <textarea 
                                                    value={selectedText.text}
                                                    onChange={(e) => updateText(selectedText.id, { text: e.target.value })}
                                                    className="w-full bg-neutral-900 border border-white/5 rounded-xl p-4 text-xs font-black text-white focus:outline-none focus:border-blue-500/50 h-20 resize-none"
                                                />
                                            </div>
                                            
                                            <div className="grid grid-cols-2 gap-4">
                                                <div className="space-y-3">
                                                    <label className="text-[10px] font-black text-neutral-500 uppercase tracking-widest">Size</label>
                                                    <input type="number" value={selectedText.fontSize} onChange={(e) => updateText(selectedText.id, { fontSize: +e.target.value })} className="w-full bg-neutral-900 border border-white/5 rounded-xl px-4 py-3 text-xs font-black text-white" />
                                                </div>
                                                <div className="space-y-3">
                                                    <label className="text-[10px] font-black text-neutral-500 uppercase tracking-widest">Color</label>
                                                    <div className="flex bg-neutral-900 border border-white/5 rounded-xl p-2 h-[42px]">
                                                        <input type="color" value={selectedText.color} onChange={(e) => updateText(selectedText.id, { color: e.target.value })} className="w-full h-full cursor-pointer bg-transparent border-0" />
                                                    </div>
                                                </div>
                                            </div>

                                            <div className="space-y-3">
                                                <label className="text-[10px] font-black text-neutral-500 uppercase tracking-widest">Family</label>
                                                <FontPicker
                                                    value={selectedText.fontFamily}
                                                    currentWeight={selectedText.fontWeight}
                                                    onChange={(fontFamily, fontWeight) => { updateText(selectedText.id, { fontFamily, fontWeight }); pushToHistory(templateRef.current); }}
                                                />
                                            </div>

                                            <div className="space-y-3">
                                                <div className="flex items-center justify-between">
                                                    <label className="text-[10px] font-black text-neutral-500 uppercase tracking-widest">Bend</label>
                                                    <span className="text-[11px] font-black text-white">
                                                        {(selectedText.curve ?? 0) === 0 ? 'Straight' : `${selectedText.curve! > 0 ? 'Arch' : 'Dip'} ${Math.abs(selectedText.curve!)}%`}
                                                    </span>
                                                </div>
                                                <input type="range" min={-100} max={100} step={1} value={selectedText.curve ?? 0}
                                                    onChange={(e) => updateText(selectedText.id, { curve: +e.target.value })}
                                                    onMouseUp={() => pushToHistory(templateRef.current)}
                                                    className="w-full accent-blue-500" />
                                                <div className="flex justify-between text-[10px] font-black text-neutral-600 uppercase tracking-widest">
                                                    <span>Dip ∪</span>
                                                    <button type="button" onClick={() => { updateText(selectedText.id, { curve: 0 }); pushToHistory(templateRef.current); }} className="hover:text-white transition-colors">Reset</button>
                                                    <span>Arch ∩</span>
                                                </div>
                                            </div>

                                            <div className="space-y-3">
                                                <div className="flex items-center justify-between">
                                                    <label className="text-[10px] font-black text-neutral-500 uppercase tracking-widest">Kerning</label>
                                                    <span className="text-[11px] font-black text-white">{selectedText.letterSpacing || 0}px</span>
                                                </div>
                                                <input type="range" min={0} max={20} value={selectedText.letterSpacing || 0} onChange={(e) => updateText(selectedText.id, { letterSpacing: +e.target.value })} className="w-full accent-blue-500" />
                                            </div>

                                            <div className="space-y-3">
                                                <div className="flex items-center justify-between">
                                                    <label className="text-[10px] font-black text-neutral-500 uppercase tracking-widest">Rotation</label>
                                                    <span className="text-[11px] font-black text-white">{selectedText.rotation || 0}°</span>
                                                </div>
                                                <input type="range" min={-180} max={180} value={selectedText.rotation || 0} onChange={(e) => updateText(selectedText.id, { rotation: +e.target.value })} onMouseUp={() => pushToHistory(templateRef.current)} className="w-full accent-blue-500" />
                                            </div>

                                            <div className="space-y-3">
                                                <label className="text-[10px] font-black text-neutral-500 uppercase tracking-widest">Alignment</label>
                                                <div className="flex bg-neutral-900 border border-white/5 rounded-xl p-1">
                                                    {(['left', 'center', 'right'] as const).map(align => (
                                                        <button 
                                                            key={align} 
                                                            onClick={() => updateText(selectedText.id, { textAlign: align })}
                                                            className={`flex-1 py-2 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all ${selectedText.textAlign === align ? 'bg-white text-neutral-900' : 'text-neutral-500 hover:text-white'}`}
                                                        >
                                                            {align}
                                                        </button>
                                                    ))}
                                                </div>
                                            </div>

                                            <div className="space-y-4 pt-4 border-t border-white/5">
                                                <h4 className="text-[10px] font-black text-neutral-600 uppercase tracking-[0.2em]">Stroke / Outline</h4>
                                                <div className="grid grid-cols-2 gap-3">
                                                    <div className="space-y-2">
                                                        <label className="text-[10px] font-black text-neutral-500 uppercase tracking-widest">Color</label>
                                                        <div className="flex bg-neutral-900 border border-white/5 rounded-xl p-2 h-[42px]">
                                                            <input type="color" value={selectedText.textStroke || '#000000'} onChange={(e) => updateText(selectedText.id, { textStroke: e.target.value })} className="w-full h-full cursor-pointer bg-transparent border-0" />
                                                        </div>
                                                    </div>
                                                    <div className="space-y-2">
                                                        <div className="flex items-center justify-between">
                                                            <label className="text-[10px] font-black text-neutral-500 uppercase tracking-widest">Width</label>
                                                            <span className="text-[11px] font-black text-white">{selectedText.textStrokeWidth ?? 0}px</span>
                                                        </div>
                                                        <input type="range" min={0} max={8} step={0.5} value={selectedText.textStrokeWidth ?? 0} onChange={(e) => updateText(selectedText.id, { textStrokeWidth: +e.target.value })} onMouseUp={() => pushToHistory(templateRef.current)} className="w-full accent-blue-500 mt-3" />
                                                    </div>
                                                </div>
                                            </div>

                                            <div className="space-y-3 pt-4 border-t border-white/5">
                                                <label className="text-[10px] font-black text-neutral-500 uppercase tracking-widest">Alignment</label>
                                                <div className="grid grid-cols-2 gap-1.5">
                                                    <button onClick={() => alignElement(selectedText.id, 'text', 'centerH')} className="flex items-center justify-center gap-1.5 h-9 rounded-xl bg-neutral-900 border border-white/5 text-neutral-400 hover:border-blue-500/50 hover:text-white transition-all text-[10px] font-black uppercase tracking-widest">
                                                        <AlignCenterVertical size={12} /> H Center
                                                    </button>
                                                    <button onClick={() => alignElement(selectedText.id, 'text', 'centerV')} className="flex items-center justify-center gap-1.5 h-9 rounded-xl bg-neutral-900 border border-white/5 text-neutral-400 hover:border-blue-500/50 hover:text-white transition-all text-[10px] font-black uppercase tracking-widest">
                                                        <AlignCenterHorizontal size={12} /> V Center
                                                    </button>
                                                </div>
                                            </div>

                                            <div className="pt-4 border-t border-white/5 space-y-4">
                                                <h4 className="text-[10px] font-black text-neutral-600 uppercase tracking-[0.2em]">Layering</h4>
                                                <div className="grid grid-cols-4 gap-1.5">
                                                    <button onClick={() => sendToBack(selectedText.id, 'text')} className="flex items-center justify-center h-10 rounded-xl bg-neutral-900 border border-white/5 text-white hover:border-blue-500/50 transition-all" title="Send to Back">
                                                        <ArrowDown size={14} className="translate-y-0.5" /><ArrowDown size={14} className="-translate-y-0.5" />
                                                    </button>
                                                    <button onClick={() => moveLayerDown(selectedText.id, 'text')} className="flex items-center justify-center h-10 rounded-xl bg-neutral-900 border border-white/5 text-white hover:border-blue-500/50 transition-all" title="Move Backward">
                                                        <ArrowDown size={14} />
                                                    </button>
                                                    <button onClick={() => moveLayerUp(selectedText.id, 'text')} className="flex items-center justify-center h-10 rounded-xl bg-neutral-900 border border-white/5 text-white hover:border-blue-500/50 transition-all" title="Move Forward">
                                                        <ArrowUp size={14} />
                                                    </button>
                                                    <button onClick={() => bringToFront(selectedText.id, 'text')} className="flex items-center justify-center h-10 rounded-xl bg-neutral-900 border border-white/5 text-white hover:border-blue-500/50 transition-all" title="Bring to Front">
                                                        <ArrowUp size={14} className="-translate-y-0.5" /><ArrowUp size={14} className="translate-y-0.5" />
                                                    </button>
                                                </div>
                                            </div>
                                        </div>
                                    )}
                                </section>
                            )}

                            {/* ── Stickers ── */}
                            {activeTab === 'stickers' && (
                                <section className="space-y-8">
                                    <div className="flex items-center justify-between">
                                        <h3 className="text-[11px] font-black text-neutral-500 uppercase tracking-[0.2em]">Graphical Assets</h3>
                                        <div className="relative overflow-hidden">
                                            <input type="file" accept="image/*" onChange={handleStickerUpload} className="absolute inset-0 opacity-0 cursor-pointer z-10" />
                                            <button className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-blue-600 text-white text-[10px] font-black uppercase tracking-widest hover:scale-105 transition-all">
                                                <Plus size={12} /> Import
                                            </button>
                                        </div>
                                    </div>

                                    <div className="space-y-2">
                                        <label className="flex items-center gap-2 text-[10px] font-black text-neutral-400 uppercase tracking-widest cursor-pointer">
                                            <input type="checkbox" checked={autoRemoveBg} onChange={(e) => setAutoRemoveBg(e.target.checked)} className="accent-blue-500" />
                                            Remove background on import
                                        </label>
                                        {bgRemoval.busy && (
                                            <div className="flex items-center gap-2 text-[10px] font-black text-blue-400 uppercase tracking-widest">
                                                <Loader2 size={12} className="animate-spin" /> {bgRemoval.message}
                                            </div>
                                        )}
                                        {bgRemoval.error && <p className="text-[10px] font-bold text-red-400 leading-snug">{bgRemoval.error}</p>}
                                    </div>

                                    {loadingStickers ? (
                                        <div className="grid grid-cols-3 gap-2">
                                            {[1, 2, 3].map(i => (
                                                <div key={i} className="aspect-square bg-neutral-900 rounded-xl animate-pulse border border-white/5" />
                                            ))}
                                        </div>
                                    ) : userStickers.length > 0 ? (
                                        <div className="grid grid-cols-3 gap-2">
                                            {userStickers.map(stk => (
                                                <button key={stk.id} onClick={() => addSticker(stk.image_url)} className="aspect-square bg-neutral-900 border border-white/5 rounded-xl p-2 hover:border-blue-500/50 transition-all flex items-center justify-center group overflow-hidden">
                                                    <Image src={stk.image_url} alt="" width={60} height={60} className="object-contain transition-transform group-hover:scale-110" />
                                                </button>
                                            ))}
                                        </div>
                                    ) : (
                                        <div className="py-10 text-center space-y-2 opacity-20">
                                            <ImageIcon size={32} className="mx-auto" />
                                            <p className="text-[10px] font-black uppercase tracking-widest">No Assets Found</p>
                                        </div>
                                    )}

                                    {selectedSticker && (
                                        <div className="pt-8 border-t border-white/5 space-y-6">
                                            <div className="flex items-center justify-between">
                                                <span className="text-[10px] font-black text-white uppercase tracking-widest">Active Asset</span>
                                                <button onClick={() => deleteSticker(selectedSticker.id)} className="text-red-500 hover:text-red-400 transition-colors">
                                                    <Trash2 size={16} />
                                                </button>
                                            </div>

                                            <button
                                                onClick={() => removeStickerBackground(selectedSticker.id)}
                                                disabled={bgRemoval.busy}
                                                className="w-full flex items-center justify-center gap-2 h-10 rounded-xl bg-blue-600/10 border border-blue-500/30 text-blue-400 hover:bg-blue-600/20 transition-all text-[10px] font-black uppercase tracking-widest disabled:opacity-50"
                                            >
                                                {bgRemoval.busy ? <Loader2 size={14} className="animate-spin" /> : <Eraser size={14} />}
                                                {bgRemoval.busy ? bgRemoval.message : 'Remove background'}
                                            </button>

                                            {/* Dimensions */}
                                            <div className="space-y-4">
                                                <h4 className="text-[10px] font-black text-neutral-600 uppercase tracking-[0.2em]">Dimensions</h4>
                                                <div className="space-y-3">
                                                    <div className="flex items-center justify-between">
                                                        <label className="text-[10px] font-black text-neutral-500 uppercase tracking-widest">Width</label>
                                                        <span className="text-[11px] font-black text-white">{selectedSticker.width}px</span>
                                                    </div>
                                                    <input type="range" min={20} max={400} value={selectedSticker.width} onChange={(e) => updateSticker(selectedSticker.id, { width: +e.target.value })} onMouseUp={() => pushToHistory(template)} className="w-full accent-blue-500" />
                                                </div>
                                                <div className="space-y-3">
                                                    <div className="flex items-center justify-between">
                                                        <label className="text-[10px] font-black text-neutral-500 uppercase tracking-widest">Height</label>
                                                        <span className="text-[11px] font-black text-white">{(selectedSticker.height || 0) === 0 ? 'Auto' : `${selectedSticker.height}px`}</span>
                                                    </div>
                                                    <input type="range" min={0} max={400} value={selectedSticker.height || 0} onChange={(e) => updateSticker(selectedSticker.id, { height: +e.target.value })} onMouseUp={() => pushToHistory(template)} className="w-full accent-blue-500" />
                                                    <p className="text-[10px] text-neutral-600">Set to 0 for auto aspect ratio. Set a value to crop.</p>
                                                </div>
                                            </div>

                                            {/* Crop Pan (only when height is set) */}
                                            {(selectedSticker.height || 0) > 0 && (
                                                <div className="space-y-4">
                                                    <h4 className="text-[10px] font-black text-neutral-600 uppercase tracking-[0.2em]">Crop Position</h4>
                                                    <div className="space-y-3">
                                                        <div className="flex items-center justify-between">
                                                            <label className="text-[10px] font-black text-neutral-500 uppercase tracking-widest">Pan X</label>
                                                            <span className="text-[11px] font-black text-white">{selectedSticker.cropX || 0}%</span>
                                                        </div>
                                                        <input type="range" min={-50} max={50} value={selectedSticker.cropX || 0} onChange={(e) => updateSticker(selectedSticker.id, { cropX: +e.target.value })} onMouseUp={() => pushToHistory(template)} className="w-full accent-blue-500" />
                                                    </div>
                                                    <div className="space-y-3">
                                                        <div className="flex items-center justify-between">
                                                            <label className="text-[10px] font-black text-neutral-500 uppercase tracking-widest">Pan Y</label>
                                                            <span className="text-[11px] font-black text-white">{selectedSticker.cropY || 0}%</span>
                                                        </div>
                                                        <input type="range" min={-50} max={50} value={selectedSticker.cropY || 0} onChange={(e) => updateSticker(selectedSticker.id, { cropY: +e.target.value })} onMouseUp={() => pushToHistory(template)} className="w-full accent-blue-500" />
                                                    </div>
                                                </div>
                                            )}

                                            {/* Alignment */}
                                            <div className="space-y-3">
                                                <h4 className="text-[10px] font-black text-neutral-600 uppercase tracking-[0.2em]">Alignment</h4>
                                                <div className="grid grid-cols-2 gap-1.5">
                                                    <button onClick={() => alignElement(selectedSticker.id, 'sticker', 'centerH')} className="flex items-center justify-center gap-1.5 h-9 rounded-xl bg-neutral-900 border border-white/5 text-neutral-400 hover:border-blue-500/50 hover:text-white transition-all text-[10px] font-black uppercase tracking-widest">
                                                        <AlignCenterVertical size={12} /> H Center
                                                    </button>
                                                    <button onClick={() => alignElement(selectedSticker.id, 'sticker', 'centerV')} className="flex items-center justify-center gap-1.5 h-9 rounded-xl bg-neutral-900 border border-white/5 text-neutral-400 hover:border-blue-500/50 hover:text-white transition-all text-[10px] font-black uppercase tracking-widest">
                                                        <AlignCenterHorizontal size={12} /> V Center
                                                    </button>
                                                </div>
                                            </div>

                                            {/* Transform & Layering */}
                                            <div className="space-y-4">
                                                <h4 className="text-[10px] font-black text-neutral-600 uppercase tracking-[0.2em]">Layering</h4>
                                                <div className="grid grid-cols-4 gap-1.5">
                                                    <button onClick={() => sendToBack(selectedSticker.id, 'sticker')} className="flex items-center justify-center h-10 rounded-xl bg-neutral-900 border border-white/5 text-white hover:border-blue-500/50 transition-all" title="Send to Back">
                                                        <ArrowDown size={14} className="translate-y-0.5" /><ArrowDown size={14} className="-translate-y-0.5" />
                                                    </button>
                                                    <button onClick={() => moveLayerDown(selectedSticker.id, 'sticker')} className="flex items-center justify-center h-10 rounded-xl bg-neutral-900 border border-white/5 text-white hover:border-blue-500/50 transition-all" title="Move Backward">
                                                        <ArrowDown size={14} />
                                                    </button>
                                                    <button onClick={() => moveLayerUp(selectedSticker.id, 'sticker')} className="flex items-center justify-center h-10 rounded-xl bg-neutral-900 border border-white/5 text-white hover:border-blue-500/50 transition-all" title="Move Forward">
                                                        <ArrowUp size={14} />
                                                    </button>
                                                    <button onClick={() => bringToFront(selectedSticker.id, 'sticker')} className="flex items-center justify-center h-10 rounded-xl bg-neutral-900 border border-white/5 text-white hover:border-blue-500/50 transition-all" title="Bring to Front">
                                                        <ArrowUp size={14} className="-translate-y-0.5" /><ArrowUp size={14} className="translate-y-0.5" />
                                                    </button>
                                                </div>
                                            </div>

                                            <div className="space-y-4">
                                                <h4 className="text-[10px] font-black text-neutral-600 uppercase tracking-[0.2em]">Transform</h4>
                                                <div className="space-y-3">
                                                    <div className="flex items-center justify-between">
                                                        <label className="text-[10px] font-black text-neutral-500 uppercase tracking-widest">Rotation</label>
                                                        <span className="text-[11px] font-black text-white">{selectedSticker.rotation}deg</span>
                                                    </div>
                                                    <input type="range" min={-180} max={180} value={selectedSticker.rotation} onChange={(e) => updateSticker(selectedSticker.id, { rotation: +e.target.value })} onMouseUp={() => pushToHistory(template)} className="w-full accent-blue-500" />
                                                    <div className="grid grid-cols-3 gap-2">
                                                        {[{ label: '-90°', by: -90 }, { label: '+90°', by: 90 }].map(q => (
                                                            <button key={q.label} onClick={() => {
                                                                const r = ((((selectedSticker.rotation + q.by + 180) % 360) + 360) % 360) - 180;
                                                                updateSticker(selectedSticker.id, { rotation: r });
                                                                pushToHistory(templateRef.current);
                                                            }} className="h-8 rounded-lg bg-neutral-900 border border-white/5 text-neutral-400 hover:border-blue-500/50 hover:text-white transition-all text-[10px] font-black uppercase tracking-widest">{q.label}</button>
                                                        ))}
                                                        <button onClick={() => { updateSticker(selectedSticker.id, { rotation: 0 }); pushToHistory(templateRef.current); }} className="h-8 rounded-lg bg-neutral-900 border border-white/5 text-neutral-400 hover:border-blue-500/50 hover:text-white transition-all text-[10px] font-black uppercase tracking-widest">Reset</button>
                                                    </div>
                                                </div>
                                                <div className="space-y-3">
                                                    <div className="flex items-center justify-between">
                                                        <label className="text-[10px] font-black text-neutral-500 uppercase tracking-widest">Opacity</label>
                                                        <span className="text-[11px] font-black text-white">{Math.round((selectedSticker.opacity ?? 1) * 100)}%</span>
                                                    </div>
                                                    <input type="range" min={10} max={100} value={Math.round((selectedSticker.opacity ?? 1) * 100)} onChange={(e) => updateSticker(selectedSticker.id, { opacity: +e.target.value / 100 })} onMouseUp={() => pushToHistory(template)} className="w-full accent-blue-500" />
                                                </div>
                                                <div className="flex gap-2">
                                                    <button
                                                        onClick={() => { updateSticker(selectedSticker.id, { flipX: !(selectedSticker.flipX ?? false) }); pushToHistory(template); }}
                                                        className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl border text-[10px] font-black uppercase tracking-widest transition-all ${
                                                            selectedSticker.flipX ? 'bg-blue-600 border-blue-400 text-white' : 'bg-neutral-900 border-white/5 text-neutral-400 hover:border-white/20'
                                                        }`}
                                                    >
                                                        <FlipHorizontal size={12} /> Flip X
                                                    </button>
                                                    <button
                                                        onClick={() => { updateSticker(selectedSticker.id, { flipY: !(selectedSticker.flipY ?? false) }); pushToHistory(template); }}
                                                        className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl border text-[10px] font-black uppercase tracking-widest transition-all ${
                                                            selectedSticker.flipY ? 'bg-blue-600 border-blue-400 text-white' : 'bg-neutral-900 border-white/5 text-neutral-400 hover:border-white/20'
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
                            {activeTab === 'shapes' && (
                                <section className="space-y-6">
                                    <h3 className="text-[11px] font-black text-neutral-500 uppercase tracking-[0.2em]">Add Shape</h3>
                                    <div className="grid grid-cols-5 gap-2">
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
                                                className="flex flex-col items-center gap-1.5 p-3 rounded-xl border border-white/5 bg-neutral-900 hover:border-white/20 hover:bg-white/5 transition-all text-neutral-400 hover:text-white"
                                            >
                                                <Icon size={18} />
                                                <span className="text-[10px] font-black uppercase tracking-widest">{label}</span>
                                            </button>
                                        ))}
                                    </div>

                                    {/* Shape properties */}
                                    {selectedShapeId && (() => {
                                        const shp = (template.shapes || []).find(s => s.id === selectedShapeId);
                                        if (!shp) return null;
                                        return (
                                            <div className="space-y-5 pt-4 border-t border-white/5">
                                                <h3 className="text-[11px] font-black text-neutral-500 uppercase tracking-[0.2em]">{shp.shapeType.toUpperCase()} Properties</h3>

                                                {/* Fill color */}
                                                {shp.shapeType !== 'line' && (
                                                    <div className="space-y-2">
                                                        <label className="text-[10px] font-black text-neutral-400 uppercase tracking-widest">Fill Color</label>
                                                        <div className="flex items-center gap-2">
                                                            <input type="color" value={shp.fillColor} onChange={e => updateShape(shp.id, { fillColor: e.target.value })}
                                                                className="w-10 h-8 rounded cursor-pointer bg-transparent border-0 outline-none" />
                                                            <input type="text" value={shp.fillColor} onChange={e => updateShape(shp.id, { fillColor: e.target.value })}
                                                                className="flex-1 bg-neutral-900 border border-white/10 rounded-lg px-3 py-2 text-[10px] text-white font-mono" />
                                                        </div>
                                                    </div>
                                                )}

                                                {/* Stroke / Line color */}
                                                <div className="space-y-2">
                                                    <label className="text-[10px] font-black text-neutral-400 uppercase tracking-widest">
                                                        {shp.shapeType === 'line' ? 'Line Color' : 'Stroke'}
                                                    </label>
                                                    <div className="flex items-center gap-2">
                                                        <input type="color" value={shp.strokeColor} onChange={e => updateShape(shp.id, { strokeColor: e.target.value })}
                                                            className="w-10 h-8 rounded cursor-pointer bg-transparent border-0 outline-none" />
                                                        <input type="range" min={shp.shapeType === 'line' ? 1 : 0} max={shp.shapeType === 'line' ? 40 : 20} value={shp.strokeWidth}
                                                            onChange={e => updateShape(shp.id, { strokeWidth: +e.target.value })}
                                                            className="flex-1" />
                                                        <span className="text-[11px] text-white w-6 text-right">{shp.strokeWidth}</span>
                                                    </div>
                                                </div>

                                                {/* Corner radius (rect only) */}
                                                {shp.shapeType === 'rect' && (
                                                    <div className="space-y-2">
                                                        <label className="text-[10px] font-black text-neutral-400 uppercase tracking-widest">Corner Radius</label>
                                                        <div className="flex items-center gap-3">
                                                            <input type="range" min={0} max={200} value={shp.borderRadius} onChange={e => updateShape(shp.id, { borderRadius: +e.target.value })}
                                                                className="flex-1" />
                                                            <span className="text-[11px] text-white w-8 text-right">{shp.borderRadius}px</span>
                                                        </div>
                                                    </div>
                                                )}

                                                {/* Opacity */}
                                                <div className="space-y-2">
                                                    <label className="text-[10px] font-black text-neutral-400 uppercase tracking-widest">Opacity</label>
                                                    <div className="flex items-center gap-3">
                                                        <input type="range" min={0} max={1} step={0.01} value={shp.opacity} onChange={e => updateShape(shp.id, { opacity: +e.target.value })}
                                                            className="flex-1" />
                                                        <span className="text-[11px] text-white w-8 text-right">{Math.round(shp.opacity * 100)}%</span>
                                                    </div>
                                                </div>

                                                {/* Rotation */}
                                                <div className="space-y-2">
                                                    <label className="text-[10px] font-black text-neutral-400 uppercase tracking-widest">Rotation</label>
                                                    <div className="flex items-center gap-3">
                                                        <input type="range" min={-180} max={180} value={shp.rotation} onChange={e => updateShape(shp.id, { rotation: +e.target.value })}
                                                            className="flex-1" />
                                                        <span className="text-[11px] text-white w-10 text-right">{shp.rotation}°</span>
                                                    </div>
                                                </div>

                                                {/* Size */}
                                                <div className="grid grid-cols-2 gap-3">
                                                    <div className="space-y-1">
                                                        <label className="text-[10px] font-black text-neutral-400 uppercase tracking-widest">Width %</label>
                                                        <input type="number" min={2} max={100} value={Math.round(shp.width)}
                                                            onChange={e => updateShape(shp.id, { width: +e.target.value })}
                                                            className="w-full bg-neutral-900 border border-white/10 rounded-lg px-2 py-1.5 text-[10px] text-white" />
                                                    </div>
                                                    <div className="space-y-1">
                                                        <label className="text-[10px] font-black text-neutral-400 uppercase tracking-widest">Height %</label>
                                                        <input type="number" min={2} max={100} value={Math.round(shp.height)}
                                                            onChange={e => updateShape(shp.id, { height: +e.target.value })}
                                                            className="w-full bg-neutral-900 border border-white/10 rounded-lg px-2 py-1.5 text-[10px] text-white" />
                                                    </div>
                                                </div>

                                                {/* Alignment */}
                                                <div className="space-y-2">
                                                    <label className="text-[10px] font-black text-neutral-400 uppercase tracking-widest">Align</label>
                                                    <div className="grid grid-cols-3 gap-1">
                                                        <button onClick={() => alignElement(shp.id, 'shape', 'left')}   className="py-1.5 rounded bg-neutral-900 border border-white/5 hover:border-white/20 text-neutral-400 hover:text-white transition-all flex items-center justify-center"><AlignStartVertical size={12} /></button>
                                                        <button onClick={() => alignElement(shp.id, 'shape', 'centerH')} className="py-1.5 rounded bg-neutral-900 border border-white/5 hover:border-white/20 text-neutral-400 hover:text-white transition-all flex items-center justify-center"><AlignCenterVertical size={12} /></button>
                                                        <button onClick={() => alignElement(shp.id, 'shape', 'right')}  className="py-1.5 rounded bg-neutral-900 border border-white/5 hover:border-white/20 text-neutral-400 hover:text-white transition-all flex items-center justify-center"><AlignEndVertical size={12} /></button>
                                                        <button onClick={() => alignElement(shp.id, 'shape', 'top')}    className="py-1.5 rounded bg-neutral-900 border border-white/5 hover:border-white/20 text-neutral-400 hover:text-white transition-all flex items-center justify-center"><AlignStartHorizontal size={12} /></button>
                                                        <button onClick={() => alignElement(shp.id, 'shape', 'centerV')} className="py-1.5 rounded bg-neutral-900 border border-white/5 hover:border-white/20 text-neutral-400 hover:text-white transition-all flex items-center justify-center"><AlignCenterHorizontal size={12} /></button>
                                                        <button onClick={() => alignElement(shp.id, 'shape', 'bottom')} className="py-1.5 rounded bg-neutral-900 border border-white/5 hover:border-white/20 text-neutral-400 hover:text-white transition-all flex items-center justify-center"><AlignEndHorizontal size={12} /></button>
                                                    </div>
                                                </div>

                                                {/* Delete */}
                                                <button onClick={() => deleteShape(shp.id)}
                                                    className="w-full py-2 rounded-xl border border-red-500/20 text-red-400 hover:bg-red-500/10 transition-all text-[11px] font-black uppercase tracking-widest flex items-center justify-center gap-2">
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
                                    ...template.slots.map(s => ({ id: s.id, type: 'slot' as const, zIndex: s.zIndex ?? 0, label: s.id })),
                                    ...(template.stickers || []).map(s => ({ id: s.id, type: 'sticker' as const, zIndex: s.zIndex ?? 0, label: 'Sticker' })),
                                    ...template.textElements.map(t => ({ id: t.id, type: 'text' as const, zIndex: t.zIndex ?? 0, label: t.text.slice(0, 20) })),
                                ].sort((a, b) => b.zIndex - a.zIndex); // front-first

                                const selectedId = selectedSlotId || selectedTextId || selectedStickerId;

                                const typeColors = {
                                    slot:    { bg: 'bg-blue-500/10',   border: 'border-blue-500/30',   text: 'text-blue-400',   badge: 'bg-blue-500'   },
                                    sticker: { bg: 'bg-orange-500/10', border: 'border-orange-500/30', text: 'text-orange-400', badge: 'bg-orange-500' },
                                    text:    { bg: 'bg-purple-500/10', border: 'border-purple-500/30', text: 'text-purple-400', badge: 'bg-purple-500'  },
                                };

                                return (
                                    <section className="space-y-4">
                                        <div className="flex items-center justify-between">
                                            <h3 className="text-[11px] font-black text-neutral-500 uppercase tracking-[0.2em]">Layer Stack</h3>
                                            <span className="text-[10px] text-neutral-600 uppercase tracking-widest">drag to reorder</span>
                                        </div>
                                        <div className="space-y-1">
                                            {allElements.length === 0 && (
                                                <div className="py-8 text-center text-[10px] text-neutral-600 uppercase tracking-widest">No layers yet</div>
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
                                                                : 'bg-neutral-900 border-white/5 hover:border-white/20'
                                                        }`}
                                                    >
                                                        {/* drag grip */}
                                                        <div className="flex flex-col gap-[3px] flex-shrink-0 opacity-30 group-hover:opacity-60 transition-opacity">
                                                            {[0,1,2].map(i => <div key={i} className="w-3 h-px bg-neutral-400 rounded-full" />)}
                                                        </div>
                                                        <div className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${colors.badge}`} />
                                                        <div className="flex-1 min-w-0">
                                                            <span className={`text-[11px] font-black truncate block ${isSelected ? colors.text : 'text-neutral-300'}`}>
                                                                {el.label}
                                                            </span>
                                                            <span className="text-[10px] text-neutral-600 uppercase tracking-widest">
                                                                {el.type}
                                                            </span>
                                                        </div>
                                                        <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                                            <button
                                                                onClick={(e) => { e.stopPropagation(); toggleLock(el.id, el.type); }}
                                                                className={`w-6 h-6 flex items-center justify-center rounded-lg transition-all ${
                                                                    (el.type === 'slot' ? template.slots.find(s => s.id === el.id)?.locked :
                                                                     el.type === 'text' ? template.textElements.find(t => t.id === el.id)?.locked :
                                                                     (template.stickers || []).find(s => s.id === el.id)?.locked)
                                                                    ? 'text-amber-400 bg-amber-500/10 opacity-100'
                                                                    : 'hover:bg-white/10 text-neutral-400 hover:text-amber-400'
                                                                }`}
                                                                title="Toggle lock"
                                                            >
                                                                {(el.type === 'slot' ? template.slots.find(s => s.id === el.id)?.locked :
                                                                  el.type === 'text' ? template.textElements.find(t => t.id === el.id)?.locked :
                                                                  (template.stickers || []).find(s => s.id === el.id)?.locked)
                                                                    ? <Lock size={10} /> : <Unlock size={10} />}
                                                            </button>
                                                            <button
                                                                onClick={(e) => { e.stopPropagation(); moveLayerUp(el.id, el.type); }}
                                                                className="w-6 h-6 flex items-center justify-center rounded-lg hover:bg-white/10 text-neutral-400 hover:text-white transition-all"
                                                                title="Bring forward"
                                                            >
                                                                <ArrowUp size={10} />
                                                            </button>
                                                            <button
                                                                onClick={(e) => { e.stopPropagation(); moveLayerDown(el.id, el.type); }}
                                                                className="w-6 h-6 flex items-center justify-center rounded-lg hover:bg-white/10 text-neutral-400 hover:text-white transition-all"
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
                                                                className="w-6 h-6 flex items-center justify-center rounded-lg hover:bg-red-500/10 text-neutral-400 hover:text-red-400 transition-all"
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

                    {/* MAIN: Preview Canvas */}
                    <main ref={mainRef} className="order-1 lg:order-none min-h-0 touch-none flex-1 bg-[#fafafa] p-3 sm:p-6 lg:p-10 flex flex-col items-center justify-center relative overflow-hidden"
                        onPointerDown={beginPan}
                        style={{ 
                            cursor: panning ? 'grabbing' : 'grab',
                            backgroundImage: 'radial-gradient(circle, #e2e8f0 1px, transparent 1px)', 
                            backgroundSize: '30px 30px' 
                        }}
                    >
                        {/* Floating Selection Toolbar */}
                        {(selectedSlotId || selectedTextId || selectedStickerId || selectedShapeId) && (() => {
                            const id = selectedSlotId || selectedTextId || selectedStickerId || selectedShapeId;
                            const type = selectedSlotId ? 'slot' : selectedTextId ? 'text' : selectedStickerId ? 'sticker' : 'shape';
                            const typeLabels = { slot: 'Photo Slot', text: 'Text Layer', sticker: 'Sticker', shape: 'Shape' };
                            const typeColors = { slot: '#3b82f6', text: '#a855f7', sticker: '#f97316', shape: '#10b981' };
                            const allElements = [
                                ...template.slots.map(s => ({ id: s.id, zIndex: s.zIndex ?? 0 })),
                                ...(template.stickers || []).map(s => ({ id: s.id, zIndex: s.zIndex ?? 0 })),
                                ...template.textElements.map(t => ({ id: t.id, zIndex: t.zIndex ?? 0 })),
                                ...(template.shapes || []).map(s => ({ id: s.id, zIndex: s.zIndex ?? 0 })),
                            ].sort((a, b) => a.zIndex - b.zIndex);
                            const pos = allElements.findIndex(e => e.id === id) + 1;
                            const total = allElements.length;
                            const isLocked =
                                type === 'slot' ? template.slots.find(s => s.id === id)?.locked :
                                type === 'text' ? template.textElements.find(t => t.id === id)?.locked :
                                type === 'sticker' ? (template.stickers || []).find(s => s.id === id)?.locked :
                                (template.shapes || []).find(s => s.id === id)?.locked;
                            return (
                                <div className="absolute top-4 left-1/2 -translate-x-1/2 flex items-center gap-1 bg-neutral-950/90 backdrop-blur border border-white/10 rounded-full px-3 py-1.5 shadow-xl z-[200]">
                                    <div className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: typeColors[type] }} />
                                    <span className="text-[10px] font-black text-white uppercase tracking-widest">{typeLabels[type]}</span>
                                    <div className="h-3 w-px bg-white/10 mx-1" />
                                    <span className="text-[10px] font-black text-neutral-400 uppercase tracking-widest">Layer {pos}/{total}</span>
                                    <div className="h-3 w-px bg-white/10 mx-1" />

                                    {/* Alignment */}
                                    <button onClick={() => alignElement(id!, type, 'centerH')} className="w-6 h-6 flex items-center justify-center rounded-full hover:bg-white/10 text-neutral-400 hover:text-white transition-all" title="Center Horizontally">
                                        <AlignCenterVertical size={10} />
                                    </button>
                                    <button onClick={() => alignElement(id!, type, 'centerV')} className="w-6 h-6 flex items-center justify-center rounded-full hover:bg-white/10 text-neutral-400 hover:text-white transition-all" title="Center Vertically">
                                        <AlignCenterHorizontal size={10} />
                                    </button>
                                    {(type === 'slot' || type === 'shape') && (<>
                                        <button onClick={() => alignElement(id!, type, 'left')} className="w-6 h-6 flex items-center justify-center rounded-full hover:bg-white/10 text-neutral-400 hover:text-white transition-all" title="Align Left"><AlignStartVertical size={10} /></button>
                                        <button onClick={() => alignElement(id!, type, 'right')} className="w-6 h-6 flex items-center justify-center rounded-full hover:bg-white/10 text-neutral-400 hover:text-white transition-all" title="Align Right"><AlignEndVertical size={10} /></button>
                                        <button onClick={() => alignElement(id!, type, 'top')} className="w-6 h-6 flex items-center justify-center rounded-full hover:bg-white/10 text-neutral-400 hover:text-white transition-all" title="Align Top"><AlignStartHorizontal size={10} /></button>
                                        <button onClick={() => alignElement(id!, type, 'bottom')} className="w-6 h-6 flex items-center justify-center rounded-full hover:bg-white/10 text-neutral-400 hover:text-white transition-all" title="Align Bottom"><AlignEndHorizontal size={10} /></button>
                                    </>)}

                                    <div className="h-3 w-px bg-white/10 mx-1" />
                                    <button onClick={() => moveLayerDown(id!, type)} className="w-6 h-6 flex items-center justify-center rounded-full hover:bg-white/10 text-neutral-400 hover:text-white transition-all" title="Send backward"><ArrowDown size={10} /></button>
                                    <button onClick={() => moveLayerUp(id!, type)} className="w-6 h-6 flex items-center justify-center rounded-full hover:bg-white/10 text-neutral-400 hover:text-white transition-all" title="Bring forward"><ArrowUp size={10} /></button>

                                    <div className="h-3 w-px bg-white/10 mx-1" />
                                    {/* Lock */}
                                    <button
                                        onClick={() => toggleLock(id!, type)}
                                        className={`w-6 h-6 flex items-center justify-center rounded-full transition-all ${isLocked ? 'bg-amber-500/20 text-amber-400 hover:bg-amber-500/30' : 'hover:bg-white/10 text-neutral-400 hover:text-white'}`}
                                        title={isLocked ? 'Unlock' : 'Lock'}
                                    >
                                        {isLocked ? <Lock size={10} /> : <Unlock size={10} />}
                                    </button>

                                    <div className="h-3 w-px bg-white/10 mx-1" />
                                    <button
                                        onClick={() => {
                                            if (isLocked) return;
                                            if (selectedSlotId) deleteSlot(selectedSlotId);
                                            else if (selectedTextId) deleteTextElement(selectedTextId);
                                            else if (selectedStickerId) deleteSticker(selectedStickerId);
                                            else if (selectedShapeId) deleteShape(selectedShapeId);
                                        }}
                                        className={`w-6 h-6 flex items-center justify-center rounded-full transition-all ${isLocked ? 'opacity-20 cursor-not-allowed' : 'hover:bg-red-500/10 text-neutral-400 hover:text-red-400'}`}
                                        title="Delete"
                                    >
                                        <Trash2 size={10} />
                                    </button>
                                </div>
                            );
                        })()}

                        {/* Zoom/Pan info */}
                        <div className="hidden lg:flex absolute top-6 left-1/2 -translate-x-1/2 items-center gap-4 bg-neutral-900 border border-white/5 px-6 py-2 rounded-full">
                            <span className="text-[11px] font-black text-neutral-500 uppercase tracking-widest">Preview</span>
                            <div className="h-3 w-px bg-white/10" />
                            <span className="text-[11px] font-black text-white uppercase tracking-widest">{template.layout.rows}x{template.layout.cols} Active Grid</span>
                        </div>

                        {/* Template Container */}
                        <div 
                            ref={previewRef}
                            className="relative shadow-2xl transition-all duration-300 ease-out"
                            style={{ 
                                width: template.width, 
                                height: template.height, 
                                transform: `translate(${workspacePan.x}px, ${workspacePan.y}px) scale(${workspaceZoom})`,
                                transformOrigin: 'center center',
                                transitionProperty: 'width, height',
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
                                            className={`absolute flex items-center justify-center group border-2 transition-shadow ${slot.locked ? 'cursor-default' : 'cursor-grab active:cursor-grabbing'} ${selectedIds.includes(slot.id) ? 'border-white/10' : 'border-white/10 hover:border-[#5b8cff]/70'}`}
                                            data-el-id={slot.id}
                                            style={{
                                                left: `${slot.x}%`,
                                                top: `${slot.y}%`,
                                                width: `${slot.width}%`,
                                                height: `${slot.height}%`,
                                                transform: `rotate(${slot.rotation || 0}deg)`,
                                                backgroundColor: 'rgba(0,0,0,0.4)',
                                                borderRadius: slot.clipShape === 'circle' ? '50%' : (slot.borderRadius ?? template.borderRadius),
                                                zIndex: item.zIndex,
                                                opacity: slot.opacity ?? 1,
                                            }}
                                            onPointerDown={(e) => beginElementPress(e, slot.id)}
                                            onClick={(e) => e.stopPropagation()}
                                            onContextMenu={(e) => openContextMenu(e, slot.id, 'slot')}
                                        >
                                            <div className="flex flex-col items-center gap-2">
                                                <ImageIcon size={24} className="text-white/20 group-hover:text-white/40 transition-colors" />
                                                <span className="text-[10px] font-black text-white/30 uppercase tracking-[0.2em]">Photo {shotNumber(slot, template.slots.indexOf(slot))}</span>
                                            </div>
                                            {slot.locked && (
                                                <div className="absolute top-1 right-1 text-white/30"><Lock size={10} /></div>
                                            )}
                                            {selectedIds.includes(slot.id) && (
                                                <SelectionBox
                                                    zoom={workspaceZoom}
                                                    handles={selectedIds.length === 1 && !slot.locked ? ALL_HANDLES : []}
                                                    rotatable={selectedIds.length === 1 && !slot.locked}
                                                    rotation={slot.rotation || 0}
                                                    rotating={rotatingId === slot.id}
                                                    onResizeStart={(e, type) => startResize(e, slot.id, type)}
                                                    onRotateStart={(e) => beginRotate(e, slot.id)}
                                                />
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
                                            {selectedIds.includes(stk.id) && (
                                                <SelectionBox
                                                    zoom={workspaceZoom}
                                                    handles={selectedIds.length === 1 && !stk.locked ? ALL_HANDLES : []}
                                                    rotatable={selectedIds.length === 1 && !stk.locked}
                                                    rotation={stk.rotation || 0}
                                                    rotating={rotatingId === stk.id}
                                                    onResizeStart={(e, type) => startResize(e, stk.id, type)}
                                                    onRotateStart={(e) => beginRotate(e, stk.id)}
                                                />
                                            )}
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
                                            {selectedIds.includes(shp.id) && (
                                                <SelectionBox
                                                    zoom={workspaceZoom}
                                                    handles={selectedIds.length === 1 && !shp.locked ? ALL_HANDLES : []}
                                                    rotatable={selectedIds.length === 1 && !shp.locked}
                                                    rotation={shp.rotation || 0}
                                                    rotating={rotatingId === shp.id}
                                                    onResizeStart={(e, type) => startResize(e, shp.id, type)}
                                                    onRotateStart={(e) => beginRotate(e, shp.id)}
                                                />
                                            )}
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
                                    >
                                        <TemplateTextBody el={txt} len={n => `${n}px`} />
                                        {txt.locked && (
                                            <div className="absolute top-0 right-0 text-white/40"><Lock size={10} /></div>
                                        )}
                                        {selectedIds.includes(txt.id) && (
                                            <SelectionBox
                                                zoom={workspaceZoom}
                                                handles={selectedIds.length === 1 && !txt.locked ? SIDE_HANDLES : []}
                                                rotatable={selectedIds.length === 1 && !txt.locked}
                                                rotation={txt.rotation || 0}
                                                rotating={rotatingId === txt.id}
                                                onResizeStart={(e, type) => startResize(e, txt.id, type)}
                                                onRotateStart={(e) => beginRotate(e, txt.id)}
                                            />
                                        )}
                                    </div>
                                );
                            })}

                            {groupBox && (
                                <div
                                    className="absolute pointer-events-none"
                                    style={{
                                        left: groupBox.x, top: groupBox.y, width: groupBox.w, height: groupBox.h,
                                        border: `${1 / workspaceZoom}px dashed #5b8cff`,
                                        background: 'rgba(91,140,255,0.06)',
                                        zIndex: 9000,
                                    }}
                                />
                            )}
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

                        {/* Multi-selection toolbar */}
                        {selectedIds.length > 1 && (
                            <div className="absolute top-4 left-1/2 -translate-x-1/2 flex items-center gap-1 bg-neutral-950/90 backdrop-blur border border-white/10 rounded-full px-3 py-1.5 shadow-xl z-[200]">
                                <div className="w-1.5 h-1.5 rounded-full bg-[#5b8cff]" />
                                <span className="text-[10px] font-black text-white uppercase tracking-widest">{selectedIds.length} selected</span>
                                <div className="h-3 w-px bg-white/10 mx-1" />
                                <button onClick={duplicateSelected} className="w-6 h-6 flex items-center justify-center rounded-full hover:bg-white/10 text-neutral-400 hover:text-white transition-all" title="Duplicate (Ctrl+D)"><Copy size={10} /></button>
                                <button onClick={toggleLockSelected} className="w-6 h-6 flex items-center justify-center rounded-full hover:bg-white/10 text-neutral-400 hover:text-white transition-all" title="Lock / unlock"><Lock size={10} /></button>
                                <div className="h-3 w-px bg-white/10 mx-1" />
                                <button onClick={deleteSelected} className="w-6 h-6 flex items-center justify-center rounded-full hover:bg-red-500/10 text-neutral-400 hover:text-red-400 transition-all" title="Delete"><Trash2 size={10} /></button>
                            </div>
                        )}

                        {/* Shortcuts */}
                        <div className="hidden lg:flex absolute bottom-10 right-10 flex-col items-end gap-2">
                            <div className="flex items-center gap-2 text-[10px] font-black text-neutral-500 uppercase tracking-[0.2em]">
                                <Move size={10} /> Drag to move · Shift-click or drag a box to multi-select
                            </div>
                            <div className="flex items-center gap-2 text-[10px] font-black text-neutral-500 uppercase tracking-[0.2em]">
                                <RotateCw size={10} /> Drag outside a corner to rotate
                            </div>
                            <div className="flex items-center gap-2 text-[10px] font-black text-neutral-500 uppercase tracking-[0.2em]">
                                <Copy size={10} /> Ctrl+C / X / V copy, cut and paste, even into another template
                            </div>
                            <div className="flex items-center gap-2 text-[10px] font-black text-neutral-500 uppercase tracking-[0.2em]">
                                <Layers size={10} /> Right-click for options
                            </div>
                        </div>

                        {/* Context Menu Overlay */}
                        {contextMenu && (
                            <div
                                className="fixed z-[9999] min-w-[200px] py-2 bg-neutral-900/95 backdrop-blur-xl border border-white/10 rounded-xl shadow-2xl shadow-black/50"
                                style={{ left: contextMenu.x, top: contextMenu.y }}
                                onClick={(e) => e.stopPropagation()}
                            >
                                {/* Header */}
                                <div className="px-4 py-2 border-b border-white/5">
                                    <span className="text-[10px] font-black text-neutral-400 uppercase tracking-[0.25em]">
                                        {contextMenu.elementType === 'slot' ? 'Photo Slot' : contextMenu.elementType === 'text' ? 'Text Layer' : 'Sticker Asset'}
                                        {' '} -- {contextMenu.elementId}
                                    </span>
                                </div>

                                {/* Actions Group 1: Transform */}
                                <div className="py-1">
                                    <button
                                        onClick={() => duplicateElement(contextMenu.elementId, contextMenu.elementType)}
                                        className="w-full flex items-center gap-3 px-4 py-2.5 text-left hover:bg-white/5 transition-colors group"
                                    >
                                        <Copy size={14} className="text-neutral-400 group-hover:text-blue-400" />
                                        <span className="text-[10px] font-bold text-neutral-300 group-hover:text-white">Duplicate</span>
                                        <span className="ml-auto text-[10px] font-bold text-neutral-600">Ctrl+D</span>
                                    </button>
                                    <button
                                        onClick={() => resetElementPosition(contextMenu.elementId, contextMenu.elementType)}
                                        className="w-full flex items-center gap-3 px-4 py-2.5 text-left hover:bg-white/5 transition-colors group"
                                    >
                                        <AlignCenter size={14} className="text-neutral-400 group-hover:text-blue-400" />
                                        <span className="text-[10px] font-bold text-neutral-300 group-hover:text-white">Reset Position</span>
                                    </button>
                                    <button
                                        onClick={() => resetElementRotation(contextMenu.elementId, contextMenu.elementType)}
                                        className="w-full flex items-center gap-3 px-4 py-2.5 text-left hover:bg-white/5 transition-colors group"
                                    >
                                        <RotateCcw size={14} className="text-neutral-400 group-hover:text-blue-400" />
                                        <span className="text-[10px] font-bold text-neutral-300 group-hover:text-white">Reset Rotation</span>
                                    </button>
                                </div>

                                {/* Divider */}
                                <div className="h-px bg-white/5 mx-3" />

                                {/* Actions Group 2: Layer Order */}
                                <div className="py-1">
                                    <button
                                        onClick={() => bringToFront(contextMenu.elementId, contextMenu.elementType)}
                                        className="w-full flex items-center gap-3 px-4 py-2.5 text-left hover:bg-white/5 transition-colors group"
                                    >
                                        <ArrowUp size={14} className="text-neutral-400 group-hover:text-emerald-400" />
                                        <span className="text-[10px] font-bold text-neutral-300 group-hover:text-white">Bring to Front</span>
                                    </button>
                                    <button
                                        onClick={() => sendToBack(contextMenu.elementId, contextMenu.elementType)}
                                        className="w-full flex items-center gap-3 px-4 py-2.5 text-left hover:bg-white/5 transition-colors group"
                                    >
                                        <ArrowDown size={14} className="text-neutral-400 group-hover:text-emerald-400" />
                                        <span className="text-[10px] font-bold text-neutral-300 group-hover:text-white">Send to Back</span>
                                    </button>
                                </div>

                                {/* Divider */}
                                <div className="h-px bg-white/5 mx-3" />

                                {/* Actions Group 3: Destructive */}
                                <div className="py-1">
                                    <button
                                        onClick={() => deleteFromContextMenu(contextMenu.elementId, contextMenu.elementType)}
                                        className="w-full flex items-center gap-3 px-4 py-2.5 text-left hover:bg-red-500/10 transition-colors group"
                                    >
                                        <Trash2 size={14} className="text-red-400 group-hover:text-red-300" />
                                        <span className="text-[10px] font-bold text-red-400 group-hover:text-red-300">Delete</span>
                                        <span className="ml-auto text-[10px] font-bold text-neutral-600">Del</span>
                                    </button>
                                </div>
                            </div>
                        )}
                    </main>
                </div>
            </motion.div>
        </AnimatePresence>
    );
}
