'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useLoader, useThree } from '@react-three/fiber';
import type { MotionValue } from 'framer-motion';
import * as THREE from 'three';

/** Scroll story: a printed strip comes out, then unrolls and curls into the S of the logo. */

const SEG_U = 220;
const SEG_V = 6;

// The S of the logo (components/ui/Logo.tsx), in its 64×64 box
const S_CURVES: [number, number][][] = [
  [[45, 19.5], [43, 15.5], [38.5, 13], [32.5, 13]],
  [[32.5, 13], [25, 13], [19.5, 17], [19.5, 22.5]],
  [[19.5, 22.5], [19.5, 34], [44.5, 29.5], [44.5, 41.5]],
  [[44.5, 41.5], [44.5, 47], [39, 51], [31.5, 51]],
  [[31.5, 51], [25.5, 51], [21, 48.5], [19, 44.5]],
];
const UNIT = 0.15;
const toWorld = ([x, y]: [number, number]) => new THREE.Vector3((x - 32) * UNIT, (32 - y) * UNIT, 0);

function sCurve() {
  const path = new THREE.CurvePath<THREE.Vector3>();
  for (const [a, b, c, d] of S_CURVES) path.add(new THREE.CubicBezierCurve3(toWorld(a), toWorld(b), toWorld(c), toWorld(d)));
  return path;
}

const STRIP_W = 1.6;
const STRIP_H = STRIP_W * 3;
const RIBBON_W = 8.4 * UNIT;

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = THREE.MathUtils.lerp;

function usePhoto() {
  const source = useLoader(THREE.TextureLoader, '/landing/real/strip.webp');
  const texture = useMemo(() => {
    const t = source.clone();
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    t.needsUpdate = true;
    return t;
  }, [source]);
  useEffect(() => () => texture.dispose(), [texture]);
  return texture;
}

/** Keeps the composition on the right on wide screens and below the words on narrow ones */
function useLayout() {
  const { viewport } = useThree();
  const wide = viewport.width > viewport.height * 1.05;
  return wide
    ? { x: viewport.width * 0.22, y: 0, scale: Math.min(1, viewport.width / 11), sScale: Math.min(1, viewport.width / 11, viewport.height / 9.2) }
    : { x: -viewport.width * 0.03, y: -viewport.height * 0.19, scale: Math.min(0.58, viewport.width / 7.6), sScale: Math.min(0.56, viewport.width / 7.8) };
}

function Ribbon({ progress, play }: { progress: MotionValue<number>; play: boolean }) {
  const photo = usePhoto();
  const curve = useMemo(sCurve, []);
  const layout = useLayout();
  const group = useRef<THREE.Group>(null);
  const born = useRef<number | null>(null);
  const front = useRef<THREE.MeshLambertMaterial>(null);

  const { geometry, flat, wrapped, tangents } = useMemo(() => {
    const geometry = new THREE.PlaneGeometry(1, 1, SEG_V, SEG_U);
    const count = (SEG_U + 1) * (SEG_V + 1);
    const flat = new Float32Array(count * 3);
    const wrapped: THREE.Vector3[] = [];
    const tangents: THREE.Vector3[] = [];
    for (let i = 0; i <= SEG_U; i++) {
      const u = i / SEG_U;
      wrapped.push(curve.getPointAt(u));
      tangents.push(curve.getTangentAt(u).normalize());
      for (let j = 0; j <= SEG_V; j++) {
        const k = (i * (SEG_V + 1) + j) * 3;
        flat[k] = (j / SEG_V - 0.5) * STRIP_W;
        flat[k + 1] = (0.5 - u) * STRIP_H;
      }
    }
    return { geometry, flat, wrapped, tangents };
  }, [curve]);
  useEffect(() => () => geometry.dispose(), [geometry]);

  const across = useMemo(() => new THREE.Vector3(), []);
  const axis = useMemo(() => new THREE.Vector3(), []);

  useFrame(({ clock, pointer }) => {
    const p = progress.get();
    // The clock for the entrance starts when the page is uncovered, so it is seen
    if (play) born.current ??= clock.elapsedTime;
    // The strip feeds out of the top once, like a booth printer
    const out = born.current === null ? 0 : 1 - Math.pow(1 - clamp((clock.elapsedTime - born.current - 0.35) / 1.5), 3);
    const wrap = smooth(0.42, 0.86, p);
    const position = geometry.attributes.position as THREE.BufferAttribute;

    for (let i = 0; i <= SEG_U; i++) {
      const u = i / SEG_U;
      // Each part of the ribbon sets off a little after the one before it
      const t = smooth(u * 0.35, u * 0.35 + 0.65, wrap);
      const twist = Math.sin(t * Math.PI) * Math.sin(u * Math.PI * 2) * 1.5;
      across.set(-tangents[i].y, tangents[i].x, 0).applyAxisAngle(axis.copy(tangents[i]), twist);
      const lift = Math.sin(t * Math.PI) * Math.sin(u * Math.PI * 3) * 1.6;
      // While it is still a strip it bends gently, like paper
      const curl = Math.sin(u * Math.PI) * 0.22 * (1 - t) + Math.sin(u * 5 + clock.elapsedTime * 0.9) * 0.03;
      for (let j = 0; j <= SEG_V; j++) {
        const n = i * (SEG_V + 1) + j;
        const side = (j / SEG_V - 0.5) * RIBBON_W;
        position.setXYZ(n,
          mix(flat[n * 3], wrapped[i].x + across.x * side, t),
          mix(flat[n * 3 + 1], wrapped[i].y + across.y * side, t),
          mix(curl, across.z * side + lift, t));
      }
    }
    position.needsUpdate = true;
    geometry.computeVertexNormals();
    // The longer ribbon carries more photos, so they keep their shape
    const map = front.current!.map!;
    map.repeat.set(1, mix(1, 3.5, wrap));
    map.offset.set(0, 1 - map.repeat.y);

    const g = group.current!;
    const turn = 1 - smooth(0.55, 0.9, p);
    g.rotation.y = THREE.MathUtils.damp(g.rotation.y, pointer.x * 0.35 - 0.25 * turn + Math.sin(smooth(0.1, 0.45, p) * Math.PI) * 0.55, 4, 0.016);
    g.rotation.x = THREE.MathUtils.damp(g.rotation.x, -pointer.y * 0.18, 4, 0.016);
    g.rotation.z = -0.09 * (1 - wrap);
    g.position.set(layout.x, layout.y + (1 - out) * 7, 0);
    g.scale.setScalar(mix(layout.scale, layout.sScale, wrap));
  });

  return (
    <group ref={group} position={[0, 20, 0]}>
      <mesh geometry={geometry} frustumCulled={false}>
        <meshLambertMaterial ref={front} map={photo} side={THREE.FrontSide} />
      </mesh>
      {/* The back of the paper */}
      <mesh geometry={geometry} frustumCulled={false}>
        <meshLambertMaterial color="#e9e5da" side={THREE.BackSide} />
      </mesh>
      <Dot progress={progress} />
    </group>
  );
}

/** The dot of the logo: a small fresh print that drops into place at the end */
function Dot({ progress }: { progress: MotionValue<number> }) {
  const ref = useRef<THREE.Group>(null);
  const home = useMemo(() => toWorld([48.5, 49]), []);
  useFrame(({ clock }) => {
    const t = smooth(0.8, 0.96, progress.get());
    const g = ref.current!;
    g.visible = t > 0.001;
    g.position.set(home.x + (1 - t) * 3, home.y + (1 - t) * 4, 0.25 + (1 - t) * 3);
    g.rotation.set((1 - t) * 2.5, (1 - t) * 3, -0.24 + (1 - t) * 2 + Math.sin(clock.elapsedTime) * 0.03);
    g.scale.setScalar(Math.max(t, 0.001));
  });
  return (
    <group ref={ref}>
      <mesh><boxGeometry args={[11 * UNIT, 13 * UNIT, 0.14]} /><meshLambertMaterial color="#D4FF3A" /></mesh>
      <mesh position={[0, 0.75 * UNIT, 0.075]}><planeGeometry args={[7 * UNIT, 6.5 * UNIT]} /><meshBasicMaterial color="#0B0B0C" /></mesh>
    </group>
  );
}

const PRINTS = [1, 2, 3, 4, 5, 6].map(n => `/landing/real/print-${n}.webp`);

/** Finished prints drifting far behind, for depth */
function Prints({ progress }: { progress: MotionValue<number> }) {
  const sources = useLoader(THREE.TextureLoader, PRINTS);
  const maps = useMemo(() => sources.map(source => {
    const map = source.clone();
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    map.needsUpdate = true;
    return map;
  }), [sources]);
  useEffect(() => () => maps.forEach(m => m.dispose()), [maps]);
  const group = useRef<THREE.Group>(null);
  const prints = useMemo(() => Array.from({ length: 14 }, (_, i) => {
    // Scattered, but the same every time
    const rnd = (k: number) => { const n = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return n - Math.floor(n); };
    const map = maps[i % maps.length];
    const image = map.image as HTMLImageElement;
    const ratio = image.width / image.height;
    // Tall strips and wide sheets all get about the same area of paper
    const height = 1.7 / Math.sqrt(ratio);
    const side = i % 2 ? 1 : -1;
    return { map, width: height * ratio, height, x: side * (1.5 + rnd(1) * 9), y: (rnd(2) - 0.5) * 11, z: -3 - rnd(3) * 9, r: (rnd(4) - 0.5) * 0.9, spin: rnd(5) * 6 };
  }), [maps]);

  useFrame(({ clock, pointer }) => {
    const p = progress.get();
    const g = group.current!;
    g.position.set(-pointer.x * 0.6, p * 4 - pointer.y * 0.4, smooth(0.2, 0.45, p) * 2 - smooth(0.7, 0.95, p) * 6);
    g.children.forEach((c, i) => {
      const it = prints[i];
      c.position.set(it.x, it.y + Math.sin(clock.elapsedTime * 0.35 + it.spin) * 0.3, it.z);
      c.rotation.set(Math.sin(clock.elapsedTime * 0.25 + it.spin) * 0.25, Math.cos(clock.elapsedTime * 0.2 + it.spin) * 0.4, it.r);
    });
  });

  return (
    <group ref={group}>
      {prints.map((p, i) => (
        <mesh key={i}>
          <planeGeometry args={[p.width, p.height]} />
          <meshBasicMaterial map={p.map} color="#8a8a8a" side={THREE.DoubleSide} />
        </mesh>
      ))}
    </group>
  );
}

/** Sits after everything that loads, and reports once it has really been drawn */
function FirstDraw({ onDrawn }: { onDrawn: () => void }) {
  const frames = useRef(0);
  // The first frame compiles the shaders and sends the pictures to the graphics card; by the second it is on screen
  useFrame(() => { if (++frames.current === 2) onDrawn(); });
  return null;
}

export default function Scene({ progress, active, play, onDrawn }: { progress: MotionValue<number>; active: boolean; play: boolean; onDrawn: () => void }) {
  const [drawn, setDrawn] = useState(false);
  return (
    <Canvas
      flat
      // It fills the screen, so every extra step of sharpness costs a lot; Safari gets a little less
      dpr={[1, typeof navigator !== 'undefined' && navigator.vendor === 'Apple Computer, Inc.' ? 1.25 : 1.5]}
      camera={{ position: [0, 0, 10], fov: 38 }}
      // Drawn once even when off screen (a reload further down the page), or the loading screen would wait for nothing
      frameloop={active || !drawn ? 'always' : 'never'}
      // Follow the pointer over the whole window, although the words sit on top of the canvas
      eventSource={typeof document === 'undefined' ? undefined : document.body}
      eventPrefix="client"
      gl={{ antialias: true, alpha: true }}
      aria-hidden
    >
      <fog attach="fog" args={['#0b0b0c', 11, 22]} />
      <ambientLight intensity={2.3} />
      <directionalLight position={[4, 5, 8]} intensity={1.1} />
      <React.Suspense fallback={null}>
        <Ribbon progress={progress} play={play} />
        <Prints progress={progress} />
        <FirstDraw onDrawn={() => { setDrawn(true); onDrawn(); }} />
      </React.Suspense>
    </Canvas>
  );
}
