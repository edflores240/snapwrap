'use client';

import React, { useCallback, useLayoutEffect, useState } from 'react';
import { RotateCw } from 'lucide-react';
import { resizeCursor, type Frame, type Guide, type Handle } from '@/lib/template-geometry';
import s from './designer.module.css';

interface Props {
    /** The work area; everything here is positioned inside it */
    areaRef: React.RefObject<HTMLElement | null>;
    canvasRef: React.RefObject<HTMLDivElement | null>;
    zoom: number;
    /** Selected elements with their rotation */
    items: { id: string; rotation: number }[];
    handles: Handle[];
    rotatable: boolean;
    /** A gesture is running: show the outline only, so nothing covers what is being moved */
    busy: boolean;
    badge: string | null;
    guides: Guide[];
    /** Anything that can move or resize the selection; a change means measure again */
    version: unknown;
    toolbar: React.ReactNode;
    onResizeStart: (e: React.PointerEvent, handle: Handle, frame: Frame) => void;
    onRotateStart: (e: React.PointerEvent) => void;
}

interface Box extends Frame { top: number; bottom: number; areaW: number; areaH: number }

/**
 * Selection outline, handles and toolbar, drawn above the canvas rather than inside the element,
 * so they are never clipped by the canvas edge, hidden under other layers or mirrored by a flip.
 */
export default function SelectionOverlay({ areaRef, canvasRef, zoom, items, handles, rotatable, busy, badge, guides, version, toolbar, onResizeStart, onRotateStart }: Props) {
    const [box, setBox] = useState<Box | null>(null);

    const measure = useCallback(() => {
        const area = areaRef.current, canvas = canvasRef.current;
        if (!area || !canvas || items.length === 0) { setBox(null); return; }
        const origin = area.getBoundingClientRect();
        const nodes = items.map(it => canvas.querySelector<HTMLElement>(`[data-el-id="${it.id}"]`)).filter(n => !!n);
        if (nodes.length === 0) { setBox(null); return; }
        const rects = nodes.map(n => n.getBoundingClientRect());
        const l = Math.min(...rects.map(r => r.left)) - origin.left;
        const t = Math.min(...rects.map(r => r.top)) - origin.top;
        const r = Math.max(...rects.map(x => x.right)) - origin.left;
        const b = Math.max(...rects.map(x => x.bottom)) - origin.top;
        const single = nodes.length === 1;
        setBox({
            cx: (l + r) / 2,
            cy: (t + b) / 2,
            // One element keeps its own size and angle; several get the upright box around them
            w: single ? nodes[0].offsetWidth * zoom : r - l,
            h: single ? nodes[0].offsetHeight * zoom : b - t,
            rotation: single ? items[0].rotation : 0,
            top: t,
            bottom: b,
            areaW: area.clientWidth,
            areaH: area.clientHeight,
        });
    }, [areaRef, canvasRef, items, zoom]);

    useLayoutEffect(() => {
        // Measuring the DOM after it updates is what layout effects are for
        // eslint-disable-next-line react-hooks/set-state-in-effect
        measure();
        const area = areaRef.current, canvas = canvasRef.current;
        if (!area || !canvas) return;
        // Pictures and web fonts change an element's size after it first renders
        const watch = new ResizeObserver(measure);
        watch.observe(area);
        items.forEach(it => { const n = canvas.querySelector(`[data-el-id="${it.id}"]`); if (n) watch.observe(n); });
        return () => watch.disconnect();
    }, [measure, version, areaRef, canvasRef, items]);

    const lines = guides.map(g => (
        <div key={`${g.axis}${g.at}`} className={g.axis === 'x' ? s.guideX : s.guideY} style={g.axis === 'x' ? { left: g.at } : { top: g.at }} />
    ));
    if (!box) return <>{lines}</>;

    const knobBelow = box.bottom + 46 < box.areaH;
    // With no room underneath, the rotate handle moves on top and the toolbar makes way for it
    const above = 54 + (rotatable && !knobBelow ? 42 : 0);
    const toolbarTop = box.top >= above + 8 ? box.top - above : Math.max(8, Math.min(box.bottom + (rotatable && knobBelow ? 56 : 12), box.areaH - 48));
    const small = box.w < 56 || box.h < 40;

    return (
        <>
            {lines}
            <div className={s.selection} style={{ left: box.cx - box.w / 2, top: box.cy - box.h / 2, width: box.w, height: box.h, transform: `rotate(${box.rotation}deg)` }}>
                {!busy && handles.map(h => {
                    const corner = h.length === 2;
                    if (!corner && small) return null;
                    return (
                        <button
                            key={h}
                            type="button"
                            tabIndex={-1}
                            aria-label={`Resize ${h}`}
                            className={`${s.handle} ${corner ? s.corner : h === 'e' || h === 'w' ? s.sideV : s.sideH}`}
                            style={{
                                left: h.includes('w') ? '0%' : h.includes('e') ? '100%' : '50%',
                                top: h.includes('n') ? '0%' : h.includes('s') ? '100%' : '50%',
                                cursor: resizeCursor(h, box.rotation),
                            }}
                            onPointerDown={e => onResizeStart(e, h, box)}
                        />
                    );
                })}
                {!busy && rotatable && (
                    <button type="button" tabIndex={-1} aria-label="Rotate" className={s.knob} style={knobBelow ? { top: 'calc(100% + 26px)' } : { top: -26 }} onPointerDown={onRotateStart}>
                        <RotateCw size={14} style={{ transform: `rotate(${-box.rotation}deg)` }} />
                    </button>
                )}
            </div>
            {badge && <div className={s.badge} style={{ left: box.cx, top: Math.min(box.bottom + 14, box.areaH - 30) }}>{badge}</div>}
            {!busy && toolbar && (
                <div className={s.toolbarAnchor} style={{ top: toolbarTop, left: Math.max(8, Math.min(box.cx, box.areaW - 8)) }}>
                    <div className={s.toolbar} ref={el => { keepInside(el, box.cx, box.areaW); }}>{toolbar}</div>
                </div>
            )}
        </>
    );
}

/** Centre the toolbar on the selection, nudged so it never runs off the work area */
function keepInside(el: HTMLDivElement | null, cx: number, areaW: number) {
    if (!el) return;
    const half = el.offsetWidth / 2;
    const anchor = Math.max(8, Math.min(cx, areaW - 8));
    const left = Math.max(8, Math.min(cx - half, areaW - el.offsetWidth - 8));
    el.style.transform = `translateX(${left - anchor}px)`;
}
