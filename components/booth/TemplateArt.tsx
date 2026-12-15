'use client';

import React from 'react';
import type { TemplateConfig, ShapeElement } from '@/components/templates/TemplateDesigner';
import TemplateTextBody from '@/components/templates/TemplateTextBody';
import { textElementStyle } from '@/lib/template-text';
import { backgroundImageCss, overlayStyle, stickerBoxStyle, stickerImageStyle } from '@/lib/template-render';

type Slot = TemplateConfig['slots'][number];

interface Props {
    template: TemplateConfig;
    /** What goes in a photo slot. The returned element must position itself (see slotStyle) */
    renderSlot: (slot: Slot, index: number, zIndex: number) => React.ReactNode;
    slotZ?: (index: number) => number | undefined;
    className?: string;
    style?: React.CSSProperties;
    /** Extra things drawn over the artwork */
    children?: React.ReactNode;
}

/** A length in template pixels, scaled with the preview */
const len = (template: TemplateConfig) => (n: number | string) => `calc(${n} / ${template.width} * 100cqw)`;

/** Position, corners and border of a slot, matching the saved photo */
export function slotStyle(template: TemplateConfig, slot: Slot, zIndex: number): React.CSSProperties {
    const l = len(template);
    return {
        position: 'absolute',
        left: `${slot.x}%`,
        top: `${slot.y}%`,
        width: `${slot.width}%`,
        height: `${slot.height}%`,
        transform: `rotate(${slot.rotation || 0}deg)`,
        zIndex,
        overflow: 'hidden',
        borderRadius: slot.clipShape === 'circle' ? '50%' : l(slot.borderRadius ?? template.borderRadius ?? 0),
        border: template.borderWidth > 0 ? `${l(template.borderWidth)} solid ${template.borderColor}` : 'none',
    };
}

function Shape({ shp, template, zIndex }: { shp: ShapeElement; template: TemplateConfig; zIndex: number }) {
    const l = len(template);
    const line = shp.shapeType === 'line';
    const points = shp.shapeType === 'triangle' ? '50,0 100,87 0,87' : shp.shapeType === 'star' ? '50,0 61,35 98,35 68,57 79,91 50,70 21,91 32,57 2,35 39,35' : null;
    return (
        <div style={{
            position: 'absolute', left: `${shp.x}%`, top: `${shp.y}%`, width: `${shp.width}%`, height: line ? 'auto' : `${shp.height}%`,
            transform: `rotate(${shp.rotation || 0}deg)`, zIndex, opacity: shp.opacity ?? 1, pointerEvents: 'none',
            ...(!points && !line && {
                background: shp.fillColor,
                borderRadius: shp.shapeType === 'circle' ? '50%' : l(shp.borderRadius),
                border: shp.strokeWidth ? `${l(shp.strokeWidth)} solid ${shp.strokeColor}` : 'none',
            }),
        }}>
            {points && (
                <svg viewBox={shp.shapeType === 'triangle' ? '0 0 100 87' : '0 0 100 95'} preserveAspectRatio="none" width="100%" height="100%" style={{ display: 'block' }}>
                    <polygon points={points} fill={shp.fillColor} stroke={shp.strokeColor} strokeWidth={shp.strokeWidth || 0} />
                </svg>
            )}
            {line && <div style={{ width: '100%', height: l(Math.max(2, shp.strokeWidth || 2)), background: shp.strokeColor || shp.fillColor, borderRadius: 9999 }} />}
        </div>
    );
}

/** The template as the guest sees it: background, photo slots, stickers, text and shapes in layer order */
export default function TemplateArt({ template, renderSlot, slotZ, className, style, children }: Props) {
    const l = len(template);
    const items = [
        ...template.slots.map((slot, i) => ({ z: slotZ?.(i) ?? slot.zIndex ?? 0, node: (z: number) => renderSlot(slot, i, z), key: `p-${slot.id}` })),
        ...(template.stickers || []).map(stk => ({
            z: stk.zIndex ?? 0, key: stk.id,
            node: (z: number) => (
                <div style={stickerBoxStyle(stk, l, z)}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={stk.src} alt="" style={stickerImageStyle(stk)} draggable={false} />
                </div>
            ),
        })),
        ...template.textElements.map(el => ({
            z: el.zIndex ?? 0, key: el.id,
            node: (z: number) => (
                <div style={{ ...textElementStyle(el, l, z), pointerEvents: 'none' }}>
                    <TemplateTextBody el={el} len={l} />
                </div>
            ),
        })),
        ...(template.shapes || []).map(shp => ({ z: shp.zIndex ?? 0, key: shp.id, node: (z: number) => <Shape shp={shp} template={template} zIndex={z} /> })),
    ].sort((a, b) => a.z - b.z);

    return (
        <div
            className={className}
            style={{
                position: 'relative',
                overflow: 'hidden',
                aspectRatio: `${template.width} / ${template.height}`,
                containerType: 'inline-size',
                borderRadius: template.borderRadius,
                border: template.borderWidth ? `${template.borderWidth}px solid ${template.borderColor || 'transparent'}` : undefined,
                ...style,
            }}
        >
            <div
                style={{
                    position: 'absolute',
                    inset: 0,
                    background: template.background,
                    // Only when there is a picture: an empty value would erase a gradient set just above
                    ...(template.backgroundImage && { backgroundImage: `url(${template.backgroundImage})` }),
                    ...backgroundImageCss(template, template.width, template.height),
                }}
            />
            {overlayStyle(template) && <div style={overlayStyle(template)!} />}
            {items.map(item => <React.Fragment key={item.key}>{item.node(item.z)}</React.Fragment>)}
            {template.watermarkText && (
                <div style={{ position: 'absolute', bottom: 8, left: 0, right: 0, textAlign: 'center', fontSize: '2cqw', opacity: 0.3, letterSpacing: 2, textTransform: 'uppercase', color: '#000', pointerEvents: 'none', zIndex: 999 }}>
                    {template.watermarkText}
                </div>
            )}
            {children}
        </div>
    );
}
