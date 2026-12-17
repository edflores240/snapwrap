'use client';

import React, { useRef } from 'react';
import Image from 'next/image';
import { motion, transform, useScroll, useTransform, type MotionValue } from 'framer-motion';

// The moving pieces between and inside the sections. Each takes `still` for people who ask for less motion.

/** How far an element has travelled through the screen, 0 to 1 */
function usePass(offset: ['start end', 'end start'] | ['start end', 'center center'] = ['start end', 'end start']) {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset });
  return { ref, progress: scrollYProgress };
}

/** A function, not a range: ranges are handed to the browser's scroll timeline, which can mistime them */
const useMove = (progress: MotionValue<number>, from: number, to: number) => {
  const move = transform([0, 1], [from, to]);
  return useTransform(progress, (v) => move(v));
};

const PRINTS = [1, 2, 3, 4, 5, 6, 1, 2, 3, 4, 5, 6];

function Reel({ x, still, tilt }: { x: MotionValue<number>; still: boolean; tilt: number }) {
  return (
    <motion.div key={String(still)} style={still ? undefined : { x }} className="flex w-max items-center gap-4">
      {PRINTS.map((n, i) => (
        <Image key={i} src={`/landing/real/print-${n}.jpg`} alt="" width={600} height={900} unoptimized
          className="h-40 w-auto rounded-md shadow-[0_20px_40px_-15px_rgba(0,0,0,0.9)] sm:h-56" style={{ rotate: `${(i % 2 ? -1 : 1) * tilt}deg` }} />
      ))}
    </motion.div>
  );
}

/** Two rows of real prints sliding past each other as you scroll */
export function PrintReel({ still }: { still: boolean }) {
  const { ref, progress } = usePass();
  const left = useMove(progress, 0, -900);
  const right = useMove(progress, -900, 0);
  return (
    <div ref={ref} aria-hidden className="relative space-y-4 overflow-hidden border-y border-white/[0.07] py-10">
      <Reel x={left} still={still} tilt={2} />
      <div className="hidden sm:block"><Reel x={right} still={still} tilt={-1.5} /></div>
    </div>
  );
}

/** A huge outlined step number drifting behind the words */
export function GhostNumber({ n, still, className = '' }: { n: string; still: boolean; className?: string }) {
  const { ref, progress } = usePass();
  const y = useMove(progress, 90, -90);
  return (
    <div ref={ref} aria-hidden className={`pointer-events-none absolute select-none ${className}`}>
      <motion.span key={String(still)} style={{ ...(still ? {} : { y }), WebkitTextStroke: '1px rgba(212,255,58,0.16)' }} className="block text-[46vw] italic leading-none text-transparent lg:text-[300px]">{n}</motion.span>
    </div>
  );
}

/** Small labels floating around the phone */
export function Float({ children, delay = 0, still, className = '' }: { children: React.ReactNode; delay?: number; still: boolean; className?: string }) {
  return (
    <motion.div key={String(still)} aria-hidden animate={still ? undefined : { y: [0, -12, 0] }} transition={{ duration: 4.5, repeat: Infinity, ease: 'easeInOut', delay }}
      className={`absolute z-10 flex items-center gap-2 whitespace-nowrap rounded-full border border-white/15 bg-[#161618]/90 px-4 py-2.5 text-xs font-medium shadow-2xl backdrop-blur ${className}`}>
      {children}
    </motion.div>
  );
}

/** A strip feeding out of a printer slot as the section scrolls in */
export function PrinterSlot({ still }: { still: boolean }) {
  const { ref, progress } = usePass(['start end', 'center center']);
  const y = useMove(progress, -330, 0);
  return (
    <div ref={ref} aria-hidden className="mx-auto w-[180px]">
      <div className="relative z-10 h-7 rounded-full bg-[#0B0B0C] shadow-xl"><span className="absolute inset-x-5 top-1/2 h-1 -translate-y-1/2 rounded-full bg-black shadow-[inset_0_0_0_1px_rgba(255,255,255,0.12)]" /><span className="absolute right-3 top-2 h-1.5 w-1.5 rounded-full bg-[#D4FF3A]" /></div>
      <div className="-mt-3.5 h-[360px] overflow-hidden px-4">
        <motion.div key={String(still)} style={still ? undefined : { y }}>
          <Image src="/landing/real/strip.jpg" alt="" width={600} height={1800} unoptimized className="w-full drop-shadow-2xl" style={{ height: 'auto' }} />
        </motion.div>
      </div>
    </div>
  );
}

/** A card that leans toward the pointer, with a soft light under it */
export function Spotlight({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  const move = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const el = e.currentTarget, r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    el.style.setProperty('--x', `${x * 100}%`);
    el.style.setProperty('--y', `${y * 100}%`);
    el.style.transform = `perspective(900px) rotateX(${(0.5 - y) * 6}deg) rotateY(${(x - 0.5) * 6}deg)`;
  };
  return (
    <div onPointerMove={move} onPointerLeave={(e) => { e.currentTarget.style.transform = ''; }}
      className={`group relative h-full overflow-hidden transition-transform duration-200 ease-out ${className}`}>
      <div className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100" style={{ background: 'radial-gradient(320px circle at var(--x, 50%) var(--y, 50%), rgba(212,255,58,0.16), transparent 70%)' }} />
      <div className="relative">{children}</div>
    </div>
  );
}

/** Prints that fan out as the last call to action arrives */
export function Fan({ still }: { still: boolean }) {
  const { ref, progress } = usePass(['start end', 'center center']);
  const spreadA = useMove(progress, 0, -16);
  const spreadB = useMove(progress, 0, 14);
  const xa = useMove(progress, 0, -70);
  const xb = useMove(progress, 0, 70);
  return (
    <div ref={ref} aria-hidden className="pointer-events-none absolute bottom-[-70px] right-[120px] hidden h-[380px] w-[230px] lg:block">
      {[{ n: 2, rotate: spreadA, x: xa, rest: -16, dx: -70 }, { n: 4, rotate: spreadB, x: xb, rest: 14, dx: 70 }, { n: 1, rotate: undefined, x: undefined, rest: -2, dx: 0 }].map((p) => (
        <motion.div key={`${p.n}${still}`} className="absolute inset-0 flex items-end justify-center" style={still || !p.rotate ? { rotate: p.rest, x: p.dx, transformOrigin: '50% 100%' } : { rotate: p.rotate, x: p.x, transformOrigin: '50% 100%' }}>
          <Image src={`/landing/real/print-${p.n}.jpg`} alt="" width={600} height={900} unoptimized className="max-h-full w-auto rounded-md shadow-2xl" />
        </motion.div>
      ))}
    </div>
  );
}
