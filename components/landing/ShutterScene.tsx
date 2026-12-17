'use client';

// The guest camera moment: a phone swings in over a party backdrop, fires three shots, and each photo flies
// out of it. Everything is worked out from the scroll position, and nothing is redrawn unless that changes.

import React, { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useLoader, useThree } from '@react-three/fiber';
import type { MotionValue } from 'framer-motion';
import * as THREE from 'three';

export const SHOTS = [0.3, 0.5, 0.7];
const PHOTOS = [1, 2, 3].map((n) => `/landing/real/guest-shot-${n}.webp`);
const IDEAS = ['Catch the kiss', 'Your table', 'Dance floor moves'];

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = THREE.MathUtils.lerp;
/** The shutter and flash run on the clock, like a real camera, so stopping the scroll never leaves the screen white */
type Flash = React.RefObject<number>;
function flashNow(at: number) {
    const age = (performance.now() - at) / 1000;
    return age < 0.06 ? clamp(age / 0.06) : clamp(1 - (age - 0.06) / 0.45);
}

function rounded(w: number, h: number, r: number) {
    const s = new THREE.Shape();
    const x = -w / 2, y = -h / 2;
    s.moveTo(x + r, y);
    s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
    s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
    s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
    return s;
}

/** A flat rounded rectangle whose picture covers it exactly */
function panel(w: number, h: number, r: number) {
    const g = new THREE.ShapeGeometry(rounded(w, h, r), 12);
    const p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / w + 0.5, p.getY(i) / h + 0.5);
    return g;
}

const W = 2.6, H = 5.4, SW = 2.42, SH = 5.22;
const CW = 600, CH = Math.round(CW * SH / SW);
/** Where the shutter sits, from the top of the screen picture */
const SHUTTER_Y = 1150;

/** A soft drop shadow, so things stand off the light page. Drawn with shadowBlur, which Safari has. */
function shadowTexture(w: number, h: number) {
    const c = document.createElement('canvas');
    c.width = 256; c.height = Math.round(256 * h / w);
    const g = c.getContext('2d')!;
    g.shadowColor = 'rgba(40,32,16,0.55)';
    g.shadowBlur = 34;
    g.shadowOffsetX = c.width;
    g.fillStyle = '#000';
    g.beginPath(); g.roundRect(38 - c.width, 38, c.width - 76, c.height - 76, 18); g.fill();
    return new THREE.CanvasTexture(c);
}

/** What the phone shows before each shot */
function drawScreen(photo: CanvasImageSource, index: number) {
    const c = document.createElement('canvas');
    c.width = CW; c.height = CH;
    const g = c.getContext('2d')!;
    const pill = (text: string, y: number, bg: string, fg: string) => {
        g.font = '600 24px system-ui, sans-serif';
        const w = g.measureText(text).width + 48;
        g.fillStyle = bg; g.beginPath(); g.roundRect((CW - w) / 2, y, w, 50, 25); g.fill();
        g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, CW / 2, y + 26);
    };
    g.fillStyle = '#000'; g.fillRect(0, 0, CW, CH);
    g.fillStyle = '#111'; g.beginPath(); g.roundRect(CW / 2 - 80, 20, 160, 44, 22); g.fill();
    pill(`${7 - index} SHOTS LEFT`, 82, '#1c1c1e', '#fff');
    pill(IDEAS[index], 146, '#ded8cd', '#1a1a1a');
    g.save(); g.beginPath(); g.roundRect(20, 214, 560, 747, 22); g.clip(); g.drawImage(photo, 20, 214, 560, 747); g.restore();
    ['#e9e4da', '#f08a3c', '#f2bd4a', '#bfdcd2', '#7fb8a0'].forEach((color, i) => {
        const x = 100 + i * 100;
        g.fillStyle = color; g.beginPath(); g.arc(x, 1016, 28, 0, Math.PI * 2); g.fill();
        if (i === 0) { g.strokeStyle = '#fff'; g.lineWidth = 4; g.beginPath(); g.arc(x, 1016, 35, 0, Math.PI * 2); g.stroke(); }
    });
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
}

function useShots() {
    const loaded = useLoader(THREE.TextureLoader, PHOTOS);
    const prints = useMemo(() => loaded.map((source) => {
        const t = source.clone();
        t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.needsUpdate = true;
        return t;
    }), [loaded]);
    const screens = useMemo(() => loaded.map((t, i) => drawScreen(t.image as HTMLImageElement, i)), [loaded]);
    useEffect(() => () => [...prints, ...screens].forEach((t) => t.dispose()), [prints, screens]);
    return { prints, screens };
}

/** Wide screens keep the phone to the right of the words, narrow ones below them */
function useLayout() {
    const { viewport } = useThree();
    const wide = viewport.width > viewport.height * 1.05;
    return wide
        ? { wide, x: viewport.width * 0.19, y: -0.15, scale: Math.min(1, viewport.width / 11.5) }
        : { wide, x: 0, y: -viewport.height * 0.15, scale: Math.min(0.72, viewport.width / 4.4, viewport.height / 9) };
}

// where each photo comes to rest around the phone, and how it ends up side by side
const REST = { wide: [[-1.9, 0.75, 0.6, 0.2], [2.0, 0.1, 0.7, -0.17], [-1.75, -1.75, 1.0, 0.12]], narrow: [[-1.45, 1.5, 0.6, 0.2], [1.5, 0.35, 0.9, -0.17], [-1.3, -1.5, 1.2, 0.12]] };
const ROW = { wide: [[-1.85, -0.1, 0.6, 0.09], [0, 0.15, 0.8, 0], [1.85, -0.1, 0.6, -0.09]], narrow: [[-1.2, -0.2, 0.8, 0.09], [0, 0.1, 1, 0], [1.2, -0.2, 0.8, -0.09]] };

function Phone({ progress, fired, onShot }: { progress: MotionValue<number>; fired: Flash; onShot: () => void }) {
    const { prints, screens } = useShots();
    const layout = useLayout();
    const geo = useMemo(() => {
        const body = new THREE.ExtrudeGeometry(rounded(W - 0.06, H - 0.06, 0.38), { depth: 0.2, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 3, curveSegments: 16 });
        body.translate(0, 0, -0.23);
        return { body, screen: panel(SW, SH, 0.32), card: panel(1.5, 2.16, 0.07), photo: panel(1.36, 1.81, 0.03) };
    }, []);
    useEffect(() => () => Object.values(geo).forEach((g) => g.dispose()), [geo]);
    const shade = useMemo(() => ({ phone: shadowTexture(W * 1.4, H * 1.2), card: shadowTexture(2.05, 2.7) }), []);
    useEffect(() => () => Object.values(shade).forEach((t) => t.dispose()), [shade]);

    const phone = useRef<THREE.Group>(null);
    const screen = useRef<THREE.MeshBasicMaterial>(null);
    const flash = useRef<THREE.MeshBasicMaterial>(null);
    const shutter = useRef<THREE.Group>(null);
    const cards = useRef<(THREE.Group | null)[]>([]);
    const shutterY = (0.5 - SHUTTER_Y / CH) * SH;
    const before = useRef<number | null>(null);

    useFrame(({ invalidate }) => {
        const p = progress.get();
        const enter = smooth(0, 0.18, p), gather = smooth(0.8, 0.94, p);
        const taken = SHOTS.filter((at) => p >= at).length;
        // fires on the way down, not when the page opens part of the way through or when scrolling back up
        if (before.current !== null && taken > before.current) onShot();
        before.current = taken;
        const kick = flashNow(fired.current);
        if (kick > 0 || performance.now() - fired.current < 100) invalidate();
        const side = layout.wide ? 'wide' : 'narrow';
        const g = phone.current!;
        // at the end the phone drops away and the photos are left as the album
        g.position.set(layout.x, layout.y + mix(-6, 0, enter) - gather * 9, mix(-6, 0, enter) - kick * 0.18);
        g.rotation.set(mix(0.7, 0.04, enter) - kick * 0.03, mix(-1.9, -0.24, enter) + smooth(0.25, 0.75, p) * 0.46, mix(0.3, 0, enter));
        g.scale.setScalar(layout.scale);

        const shown = Math.min(taken, SHOTS.length - 1);
        if (screen.current!.map !== screens[shown]) { screen.current!.map = screens[shown]; screen.current!.needsUpdate = true; }
        flash.current!.opacity = kick * 0.95;
        shutter.current!.scale.setScalar(1 - kick * 0.22);

        cards.current.forEach((card, i) => {
            if (!card) return;
            const out = smooth(SHOTS[i] + 0.012, SHOTS[i] + 0.13, p);
            card.visible = out > 0;
            const [rx, ry, rz, tilt] = REST[side][i], [ex, ey, ez, etilt] = ROW[side][i];
            const s = layout.scale;
            // leaves from the viewfinder, loops toward the viewer, settles, and at the end lines up with the others
            const x = mix(mix(layout.x, layout.x + rx * s, out), layout.x + ex * s, gather);
            const y = mix(mix(layout.y + 0.35 * s, layout.y + ry * s, out), layout.y * (layout.wide ? 1 : 0.6) + ey * s, gather);
            card.position.set(x, y, mix(mix(0.25, rz, out), ez, gather) + Math.sin(out * Math.PI) * 1.6);
            card.rotation.set(0, (1 - out) * (i % 2 ? 1 : -1) * 2.2, mix(tilt * out, etilt, gather));
            card.scale.setScalar(s * mix(0.5, mix(0.82, layout.wide ? 1 : 0.76, gather), out));
        });
    });

    return (
        <>
            <group ref={phone}>
                <mesh position={[0.1, -0.22, -0.34]}><planeGeometry args={[W * 1.4, H * 1.2]} /><meshBasicMaterial map={shade.phone} transparent depthWrite={false} /></mesh>
                <mesh geometry={geo.body}><meshStandardMaterial color="#2a2a2f" metalness={0.75} roughness={0.32} /></mesh>
                <mesh geometry={geo.screen} position={[0, 0, 0.012]}><meshBasicMaterial ref={screen} map={screens[0]} toneMapped={false} /></mesh>
                <group ref={shutter} position={[0, shutterY, 0.03]}>
                    <mesh><ringGeometry args={[0.215, 0.255, 48]} /><meshBasicMaterial color="#ffffff" /></mesh>
                    <mesh><circleGeometry args={[0.18, 48]} /><meshBasicMaterial color="#ffffff" /></mesh>
                </group>
                <mesh geometry={geo.screen} position={[0, 0, 0.06]}><meshBasicMaterial ref={flash} color="#ffffff" transparent opacity={0} depthWrite={false} /></mesh>
                {/* side buttons */}
                <mesh position={[W / 2, 0.8, -0.1]}><boxGeometry args={[0.05, 0.75, 0.09]} /><meshStandardMaterial color="#3a3a40" metalness={0.8} roughness={0.3} /></mesh>
                <mesh position={[-W / 2, 1.2, -0.1]}><boxGeometry args={[0.05, 0.45, 0.09]} /><meshStandardMaterial color="#3a3a40" metalness={0.8} roughness={0.3} /></mesh>
            </group>
            {prints.map((t, i) => (
                <group key={PHOTOS[i]} ref={(el) => { cards.current[i] = el; }} visible={false}>
                    <mesh position={[0.03, -0.1, -0.02]}><planeGeometry args={[2.05, 2.7]} /><meshBasicMaterial map={shade.card} transparent depthWrite={false} /></mesh>
                    <mesh geometry={geo.card}><meshBasicMaterial color="#ffffff" toneMapped={false} /></mesh>
                    <mesh geometry={geo.photo} position={[0, 0.1, 0.01]}><meshBasicMaterial map={t} toneMapped={false} /></mesh>
                </group>
            ))}
        </>
    );
}

/** A soft round dot, so lights look out of focus rather than square */
function useGlow() {
    const texture = useMemo(() => {
        const c = document.createElement('canvas');
        c.width = c.height = 64;
        const g = c.getContext('2d')!;
        const fill = g.createRadialGradient(32, 32, 0, 32, 32, 32);
        fill.addColorStop(0, 'rgba(255,255,255,1)'); fill.addColorStop(0.35, 'rgba(255,255,255,0.75)'); fill.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = fill; g.fillRect(0, 0, 64, 64);
        return new THREE.CanvasTexture(c);
    }, []);
    useEffect(() => () => texture.dispose(), [texture]);
    return texture;
}

// deep enough to read on the light page
const COLORS = ['#9cc40c', '#f0a232', '#8f63e8', '#2f8fe0', '#ec6a6a'];
/** The same scatter every time */
const noise = (n: number) => { const v = Math.sin(n * 91.7) * 43758.5453; return v - Math.floor(v); };

function points(count: number, place: (i: number) => [number, number, number]) {
    const position = new Float32Array(count * 3), color = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
        position.set(place(i), i * 3);
        new THREE.Color(COLORS[Math.floor(noise(i + 7) * COLORS.length)]).toArray(color, i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(position, 3));
    g.setAttribute('color', new THREE.BufferAttribute(color, 3));
    return g;
}

/** A party behind the phone: two strings of lights and a room full of out-of-focus ones, moving at their own depths */
function Backdrop({ progress, fired }: { progress: MotionValue<number>; fired: Flash }) {
    const glow = useGlow();
    const geo = useMemo(() => ({
        far: points(90, (i) => [(noise(i) - 0.5) * 30, (noise(i + 100) - 0.5) * 18, -8 - noise(i + 200) * 8]),
        // a few big soft washes of colour, like lamps far out of focus
        wash: points(9, (i) => [(noise(i + 600) - 0.4) * 18, (noise(i + 700) - 0.5) * 9, -6 - noise(i + 800) * 2]),
        near: points(26, (i) => [(noise(i + 300) - 0.5) * 18, (noise(i + 400) - 0.5) * 12, -3 - noise(i + 500) * 3]),
        // two sagging strings across the top
        strings: points(80, (i) => {
            const row = i % 2, t = Math.floor(i / 2) / 39, x = (t - 0.5) * 22;
            const sag = Math.abs(Math.sin(t * Math.PI * (row ? 3 : 4)));
            return [x, (row ? 4.3 : 5.4) - sag * (row ? 1.1 : 0.8), row ? -4 : -6];
        }),
    }), []);
    useEffect(() => () => Object.values(geo).forEach((g) => g.dispose()), [geo]);
    const wash = useRef<THREE.Points>(null), far = useRef<THREE.Points>(null), near = useRef<THREE.Points>(null), strings = useRef<THREE.Points>(null);
    const flashLight = useRef<THREE.PointsMaterial>(null);
    useFrame(() => {
        const p = progress.get();
        wash.current!.position.y = p * 3; wash.current!.position.x = p * 1.5;
        far.current!.position.y = p * 2.2; far.current!.rotation.z = p * 0.12;
        near.current!.position.y = p * 5; near.current!.position.x = -p * 1.2;
        strings.current!.position.y = mix(1.2, -0.5, smooth(0, 0.6, p));
        flashLight.current!.size = 0.36 + flashNow(fired.current) * 0.3;
    });
    const look = { map: glow, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.NormalBlending } as const;
    return (
        <>
            <points ref={wash} geometry={geo.wash}><pointsMaterial {...look} size={6} opacity={0.16} /></points>
            <points ref={far} geometry={geo.far}><pointsMaterial {...look} size={0.8} opacity={0.42} /></points>
            <points ref={near} geometry={geo.near}><pointsMaterial {...look} size={0.6} opacity={0.34} /></points>
            <points ref={strings} geometry={geo.strings}><pointsMaterial ref={flashLight} {...look} size={0.36} opacity={0.95} /></points>
        </>
    );
}

/** Draws a frame when the scroll position changes, and only then */
function OnScroll({ progress }: { progress: MotionValue<number> }) {
    const invalidate = useThree((s) => s.invalidate);
    useEffect(() => { invalidate(); return progress.on('change', () => invalidate()); }, [progress, invalidate]);
    return null;
}

export default function ShutterScene({ progress }: { progress: MotionValue<number> }) {
    const fired = useRef(-Infinity);
    return (
        <Canvas flat frameloop="demand" dpr={[1, 1.5]} camera={{ position: [0, 0, 10], fov: 38 }} gl={{ antialias: true, alpha: true }} aria-hidden>
            <ambientLight intensity={1.9} />
            <directionalLight position={[-4, 5, 6]} intensity={2.2} />
            <directionalLight position={[5, -1, 2]} intensity={1.6} color="#d4ff3a" />
            <OnScroll progress={progress} />
            <Backdrop progress={progress} fired={fired} />
            <React.Suspense fallback={null}><Phone progress={progress} fired={fired} onShot={() => { fired.current = performance.now(); }} /></React.Suspense>
        </Canvas>
    );
}
