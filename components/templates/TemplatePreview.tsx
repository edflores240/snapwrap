'use client';

import React from 'react';
import { TemplateConfig } from './TemplateDesigner';
import { textElementStyle } from '@/lib/template-text';
import TemplateTextBody from './TemplateTextBody';
import { useTemplateFonts } from '@/lib/fonts';
import { backgroundImageCss, stickerBoxStyle, stickerImageStyle } from '@/lib/template-render';

interface TemplatePreviewProps {
    template: TemplateConfig;
    width?: number;
    showLabels?: boolean;
    className?: string;
}

/**
 * A reusable mini-preview that renders a TemplateConfig
 * exactly as the editor shows it — background, grid, text, watermark.
 */
export default function TemplatePreview({
    template: tpl,
    width = 220,
    showLabels = true,
    className = '',
}: TemplatePreviewProps) {
    useTemplateFonts(tpl.textElements);
    const scale = width / (tpl.width || 420); // text/stickers are stored in template pixels

    return (
        <div
            className={`relative overflow-hidden select-none ${className}`}
            style={{
                width,
                aspectRatio: `${tpl.width} / ${tpl.height}`,
                borderRadius: tpl.borderRadius * scale,
            }}
        >
            {/* 1. Template Background */}
            {tpl.backgroundSnapshot ? (
                <img 
                    src={tpl.backgroundSnapshot} 
                    className="absolute inset-0 w-full h-full object-cover" 
                    alt=""
                />
            ) : (
                <div
                    className="absolute inset-0 w-full h-full"
                    style={{
                        background: tpl.background,
                        // Only when there is a picture: an empty value would erase a gradient set just above
                        ...(tpl.backgroundImage && { backgroundImage: `url(${tpl.backgroundImage})` }),
                        ...backgroundImageCss(tpl, tpl.width, tpl.height),
                        padding: tpl.padding * scale,
                        border: tpl.borderWidth ? `${tpl.borderWidth * scale}px solid ${tpl.borderColor}` : 'none',
                    }}
                />
            )}
            {/* Photo Slots (Visual Matrix Architecture) */}
            <div className="absolute inset-0 pointer-events-none">
                {tpl.slots.map((slot, i) => (
                    <div
                        key={slot.id}
                        className="absolute overflow-hidden flex items-center justify-center"
                        style={{
                            left: `${slot.x}%`,
                            top: `${slot.y}%`,
                            width: `${slot.width}%`,
                            height: `${slot.height}%`,
                            transform: `rotate(${slot.rotation || 0}deg)`,
                            background: 'linear-gradient(160deg, rgba(128,128,136,0.55), rgba(128,128,136,0.3))',
                            borderRadius: slot.clipShape === 'circle' ? '50%' : (slot.borderRadius ?? tpl.borderRadius) * scale,
                            zIndex: slot.zIndex ?? 0,
                        }}
                    >
                        {showLabels && (
                            <span
                                className="text-[7px] font-black uppercase tracking-tighter"
                                style={{
                                    fontSize: Math.max(6 * scale, 5),
                                    color: '#fff',
                                }}
                            >
                                P{i + 1}
                            </span>
                        )}
                    </div>
                ))}
            </div>

            {/* 3. Text & Stickers Overlay */}
            {tpl.foregroundSnapshot ? (
                <img 
                    src={tpl.foregroundSnapshot} 
                    className="absolute inset-0 w-full h-full pointer-events-none z-20" 
                    alt=""
                />
            ) : (
                <>
                    {(tpl.shapes || []).map((shp) => (
                        <div key={shp.id} className="pointer-events-none" style={{
                            position: 'absolute', left: `${shp.x}%`, top: `${shp.y}%`, width: `${shp.width}%`,
                            height: `${shp.height}%`, transform: `rotate(${shp.rotation || 0}deg)`, opacity: shp.opacity ?? 1, zIndex: shp.zIndex ?? 0,
                            ...(shp.shapeType === 'rect' || shp.shapeType === 'circle' ? {
                                background: shp.fillColor,
                                borderRadius: shp.shapeType === 'circle' ? '50%' : shp.borderRadius * scale,
                                border: shp.strokeWidth ? `${shp.strokeWidth * scale}px solid ${shp.strokeColor}` : undefined,
                            } : shp.shapeType === 'line' ? { height: Math.max(1, shp.strokeWidth * scale), background: shp.strokeColor } : {
                                background: shp.fillColor,
                                clipPath: shp.shapeType === 'triangle' ? 'polygon(50% 0, 100% 100%, 0 100%)'
                                    : 'polygon(50% 0, 61% 37%, 98% 37%, 68% 60%, 79% 96%, 50% 74%, 21% 96%, 32% 60%, 2% 37%, 39% 37%)',
                            }),
                        }} />
                    ))}

                    {/* Text elements */}
                    {tpl.textElements.map((el) => (
                        <div key={el.id} className="pointer-events-none" style={textElementStyle(el, n => `${n * scale}px`, el.zIndex)}>
                            <TemplateTextBody el={el} len={n => `${n * scale}px`} />
                        </div>
                    ))}

                    {/* Stickers */}
                    {(tpl.stickers || []).map((stk) => (
                        <div key={stk.id} style={stickerBoxStyle(stk, n => `${n * scale}px`, 15)}>
                            <img src={stk.src} alt="" style={stickerImageStyle(stk)} />
                        </div>
                    ))}

                    {/* Watermark fallback */}
                    {tpl.watermarkText && (
                        <div className="absolute bottom-1 left-0 right-0 text-center text-[5px] font-black opacity-30 text-white uppercase tracking-widest">
                            {tpl.watermarkText}
                        </div>
                    )}
                </>
            )}
        </div >
    );
}
