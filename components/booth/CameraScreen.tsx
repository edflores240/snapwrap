'use client';

import React, { useState } from 'react';
import { Aperture, ChevronLeft, FlipHorizontal2, SwitchCamera, Timer, X } from 'lucide-react';
import type { TemplateConfig } from '@/components/templates/TemplateDesigner';
import FisheyeView from './FisheyeView';
import TemplateArt, { slotStyle } from './TemplateArt';
import { groupOfSlot, shotGroups } from '@/lib/template-shots';
import s from './camera.module.css';

export interface BoothFilter { id: string; label: string; css: string }

interface Props {
    template: TemplateConfig;
    accent: string;
    photos: string[];
    slotIndex: number;
    /** Width / height of the slot being filled: the viewfinder has exactly this shape */
    aspect: number;
    state: 'live' | 'countdown' | 'preview';
    countdown: number | null;
    autoKeep: number;
    attachVideo: (node: HTMLVideoElement | null) => void;
    stream: MediaStream | null;
    mirrored: boolean;
    zoom: number;
    filters: BoothFilter[];
    filter: string;
    fisheye: boolean;
    fisheyeLive: boolean;
    timer: number;
    ready: boolean;
    error: boolean;
    /** The photo comes from a camera that saves into a folder: no live picture and no shutter here, the camera takes it */
    external?: boolean;
    canSwitchCamera: boolean;
    /** Booth-only control for using a phone as the camera */
    phonePanel?: React.ReactNode;
    /** Press and hold the counter to open the operator panel */
    holdProps: React.HTMLAttributes<HTMLElement>;
    onBack: () => void;
    onShutter: () => void;
    onCancel: () => void;
    onRetake: () => void;
    onKeep: () => void;
    onFilter: (id: string) => void;
    onZoom: () => void;
    onTimer: () => void;
    onMirror: () => void;
    onSwitchCamera: () => void;
    onFisheye: () => void;
    onFisheyeStatus: (live: boolean) => void;
    onRetry: () => void;
}

/** The camera: one big viewfinder shaped like the photo slot, a shutter, and the design filling up */
export default function CameraScreen({ attachVideo, ...p }: Props) {
    const groups = shotGroups(p.template.slots);
    const shot = groups.findIndex(g => g.includes(p.slotIndex));
    const last = groups.at(-1)?.includes(p.slotIndex);
    const current = groupOfSlot(groups, p.slotIndex);
    const css = p.filters.find(f => f.id === p.filter)?.css || 'none';
    const circle = p.template.slots[p.slotIndex]?.clipShape === 'circle';
    const live = p.state === 'live';
    const taken = p.state === 'preview' ? p.photos[p.slotIndex] : '';

    // The window shows exactly the middle crop that gets saved (see takePhoto); the rest of the camera
    // picture carries on around it, dimmed, so the screen is filled without misleading anyone
    const [video, setVideo] = useState({ w: 0, h: 0 });
    const measure = (e: React.SyntheticEvent<HTMLVideoElement>) => setVideo({ w: e.currentTarget.videoWidth, h: e.currentTarget.videoHeight });
    const cropW = Math.min(video.w, video.h * p.aspect);
    const spill: React.CSSProperties = cropW
        ? { left: '50%', top: '50%', width: `${video.w / cropW * 100}%`, height: `${video.h / (cropW / p.aspect) * 100}%`, translate: '-50% -50%' }
        : { inset: 0, width: '100%', height: '100%' };

    return (
        <div className={s.screen} style={{ ['--accent' as string]: p.accent }}>
            <div className={s.top}>
                {live ? <button type="button" className={s.round} onClick={p.onBack} aria-label="Back"><ChevronLeft size={22} /></button> : <span className={s.round} style={{ visibility: 'hidden' }} />}
                <span className={s.pill} {...p.holdProps}>Photo {shot + 1} of {groups.length}</span>
                <div className={s.tools}>
                    {live && (
                        <>
                            <button type="button" className={s.round} onClick={p.onMirror} aria-pressed={p.mirrored} aria-label="Mirror the picture"><FlipHorizontal2 size={19} /></button>
                            <button type="button" className={s.round} onClick={p.onFisheye} aria-pressed={p.fisheye} aria-label="Fisheye lens"><Aperture size={19} /></button>
                            {p.phonePanel && <span className={s.wideOnly}>{p.phonePanel}</span>}
                            {p.canSwitchCamera && <button type="button" className={s.round} onClick={p.onSwitchCamera} aria-label="Switch camera"><SwitchCamera size={19} /></button>}
                        </>
                    )}
                </div>
            </div>

            <div className={s.stage}>
                <div className={s.frame} style={{ aspectRatio: p.aspect, width: `min(100cqw, calc(100cqh * ${p.aspect}))`, borderRadius: circle ? '50%' : undefined }}>
                    <video
                        ref={attachVideo}
                        onLoadedMetadata={measure}
                        onResize={measure}
                        className={s.live}
                        data-booth-cam=""
                        autoPlay
                        playsInline
                        muted
                        style={{
                            ...spill,
                            transform: `${p.mirrored ? 'scaleX(-1)' : ''} scale(${p.zoom})`,
                            filter: css,
                            visibility: p.fisheye && p.fisheyeLive ? 'hidden' : 'visible',
                        }}
                    />
                    <span className={s.shade} data-solid={!!taken || undefined} style={{ borderRadius: circle ? '50%' : undefined }} />
                    {p.fisheye && (
                        <FisheyeView stream={p.stream} aspect={p.aspect} zoom={p.zoom} mirrored={p.mirrored} filter={css}
                            onStatus={st => p.onFisheyeStatus(st === 'ok')} className={s.lens} />
                    )}
                    {/* The photo just taken covers the camera; the camera keeps running underneath */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {taken && <img src={taken} alt="The photo you just took" />}
                    {p.external && live && !p.error && (
                        <div className={s.error} role="status">
                            <p style={{ fontSize: 20, fontWeight: 700 }}>Get ready!</p>
                            <p>Press the shutter on the camera.</p>
                        </div>
                    )}
                    {p.error && (
                        <div className={s.error}>
                            <p>{p.external ? 'We can’t read the camera folder. Check the folder in the event settings, then try again.' : 'We can’t reach the camera. Allow camera access, then try again.'}</p>
                            <button type="button" onClick={p.onRetry}>Try again</button>
                        </div>
                    )}
                </div>
                {p.countdown !== null && <span key={p.countdown} className={s.count}>{p.countdown}</span>}
                {live && !p.error && !p.external && <button type="button" className={s.zoom} onClick={p.onZoom} aria-label="Zoom">{p.zoom}×</button>}
            </div>

            <div className={s.filters} style={{ visibility: live ? 'visible' : 'hidden' }}>
                {p.filters.map(f => (
                    <button type="button" key={f.id} aria-pressed={p.filter === f.id} onClick={() => p.onFilter(f.id)}>
                        <i style={{ filter: f.css }} />
                        {f.label}
                    </button>
                ))}
            </div>

            <div className={s.controls}>
                {p.state === 'preview' ? (
                    <div className={s.choice}>
                        <button type="button" id="retake-slot-button" className={s.retake} onClick={p.onRetake}>Retake</button>
                        <button type="button" id="keep-slot-button" className={s.keep} onClick={p.onKeep}>
                            {/* Fills up, then keeps the photo by itself */}
                            <span style={{ width: `${p.autoKeep}%` }} />
                            <b>{last ? 'Done ✓' : 'Keep it ✓'}</b>
                        </button>
                    </div>
                ) : (
                    <>
                        <TemplateArt
                            template={p.template}
                            className={s.mini}
                            style={{ ['--ratio' as string]: p.template.width / p.template.height }}
                            renderSlot={(slot, i, z) => (
                                <div style={{ ...slotStyle(p.template, slot, z), outline: current.includes(i) ? `2px solid ${p.accent}` : undefined, background: 'rgba(120,120,128,0.55)' }}>
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    {p.photos[i] && <img src={p.photos[i]} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
                                </div>
                            )}
                        />
                        {live ? (
                            <button type="button" id="snap-button" className={s.shutter} onClick={p.onShutter} disabled={!p.ready || p.error || p.external} aria-label="Take photo"><i /></button>
                        ) : (
                            <button type="button" className={s.shutter} onClick={p.onCancel} aria-label="Cancel"><X size={28} /></button>
                        )}
                        <button type="button" className={s.timer} onClick={p.onTimer} disabled={!live || p.external} aria-label={`Countdown ${p.timer} seconds`}>
                            <Timer size={16} />{p.timer}s
                        </button>
                    </>
                )}
            </div>
        </div>
    );
}
