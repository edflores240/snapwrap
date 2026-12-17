'use client';

import React, { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import dynamic from 'next/dynamic';
import { motion, transform, useInView, useReducedMotion, useScroll, useTransform, type MotionValue, useMotionValueEvent } from 'framer-motion';
import Lenis from 'lenis';
import { Geist, Instrument_Serif } from 'next/font/google';
import { ArrowUpRight, Camera, Check, Globe, Images, Lock, Plus, Printer, QrCode, Smartphone, WifiOff } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import Logo from '@/components/ui/Logo';
import { preload } from '@/lib/preload';
import Loader from './Loader';
import { Fan, Float, GhostNumber, PrinterSlot, PrintReel, Spotlight } from './Flourishes';

// The 3D code is large: fetched after the words are on screen
const Scene = dynamic(() => import('./Scene'), { ssr: false });
const ShutterScene = dynamic(() => import('./ShutterScene'), { ssr: false });

const sans = Geist({ subsets: ['latin'], display: 'swap' });
const serif = Instrument_Serif({ subsets: ['latin'], weight: '400', style: ['normal', 'italic'], display: 'swap' });
const EASE = [0.23, 1, 0.32, 1] as const;
const press = 'transition-transform duration-150 ease-out active:scale-[0.97]';
const hoverOnly = '[@media(hover:hover)]:hover';

// Everything the page shows. The page stays covered until these have arrived.
const ASSETS = [
  ...['strip', 'design', 'booth-final', 'print', 'stats', 'phone-booth', 'guest-camera', 'guest-album', 'guest-live', 'guest-shot-1', 'guest-shot-2', 'guest-shot-3'].map(n => `/landing/real/${n}.webp`),
  ...[1, 2, 3, 4, 5, 6].map(n => `/landing/real/print-${n}.webp`),
];
const loadImage = (src: string, retries = 1) => new Promise<void>((resolve, reject) => {
  const img = new window.Image();
  img.onload = () => { img.decode().then(resolve, () => resolve()); };
  // a phone connection can drop one request: ask once more before giving up on the picture
  img.onerror = () => { if (retries) loadImage(src, retries - 1).then(resolve, reject); else reject(new Error(src)); };
  img.src = src;
});
// The longest the loading screen stays. It only matters when something never arrives: a missing file fails at once.
const MAX_WAIT_MS = 60_000;

const glow = (a: number) => `radial-gradient(closest-side, rgba(212,255,58,${a}), rgba(212,255,58,${a / 2}) 45%, transparent)`;
// Safari (and every browser on iPhone) is left to scroll by itself: smoothing it in script stutters there
const isWebKit = () => navigator.vendor === 'Apple Computer, Inc.';

// Pictures cannot be right-clicked, long-pressed or dragged off the page: clicks pass straight through them.
// This stops casual saving only; anything a browser shows can still be captured.
const PHOTOS_LOCKED = '[&_img]:pointer-events-none [&_img]:select-none [&_img]:[-webkit-touch-callout:none] [&_canvas]:pointer-events-none';

/** True once the loading screen is gone, so the opening animations are seen */
const Ready = createContext(false);

/** Fades and lifts into place once when it scrolls into view */
function Reveal({ children, delay = 0, className = '' }: { children: React.ReactNode; delay?: number; className?: string }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className={className}
      initial={reduce ? false : { opacity: 0, y: 14 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-60px' }}
      transition={{ duration: 0.55, ease: EASE, delay }}
    >
      {children}
    </motion.div>
  );
}

/** A screen from the app in a plain window frame */
function Shot({ src, alt, width, height, priority, className = '' }: { src: string; alt: string; width: number; height: number; priority?: boolean; className?: string }) {
  return (
    <div className={`overflow-hidden rounded-2xl border border-white/10 bg-[#161618] p-1.5 shadow-[0_40px_90px_-30px_rgba(0,0,0,0.9)] ${className}`}>
      <Image loading="eager" src={src} alt={alt} width={width} height={height} priority={priority} unoptimized className="h-auto w-full rounded-[10px]" />
    </div>
  );
}

const STEPS = [
  {
    n: '01', title: 'Design the print',
    text: 'Start from a ready design or a blank sheet. The layout you make is the one guests see on the booth and the one that comes out of the printer.',
    points: ['Photo slots, text, stickers and shapes', '4×6, 6×4, A4, Letter or your own size', 'See the margin and trim before you print'],
    shot: { src: '/landing/real/design.webp', alt: 'The template editor with a Thanksgiving double photo strip design open', width: 1866, height: 963 },
  },
  {
    n: '02', title: 'Run the booth',
    text: 'Open the booth on a tablet or laptop. Guests see themselves, pick a look and watch their print fill up.',
    points: ['Countdown, burst mode, filters and a fisheye lens', 'Your colors and welcome message for each event', 'Keeps shooting if the wifi drops, uploads when it is back'],
    shot: { src: '/landing/real/booth-final.webp', alt: 'The booth camera screen with filters, a shutter and the print design filling up', width: 2000, height: 1390 },
  },
  {
    n: '03', title: 'Print it',
    text: 'The sheet appears exactly as it will print. One button sends it, two strips to a page if you like.',
    points: ['Preview first, or print the moment a session ends', 'A copy limit per guest to save paper', 'A sign on screen while the printer is working'],
    shot: { src: '/landing/real/print.webp', alt: 'The print screen showing two photo strips on one 4×6 sheet', width: 2360, height: 1640 },
  },
];

const PHONE_FRAME = 'rounded-[2rem] border border-black/10 bg-[#161618] p-1.5 shadow-[0_40px_70px_-35px_rgba(40,32,16,0.6)] sm:rounded-[2.4rem] sm:p-2';

const START_SMALL = [
  { icon: Smartphone, title: 'Run it on a phone', text: 'Open your event link and the phone is the booth. No app to install.' },
  { icon: QrCode, title: 'Add a phone as the camera', text: 'Booth on a laptop or tablet? Scan a code and your phone becomes its camera, no cable.' },
  { icon: Camera, title: 'And as the remote', text: 'Shoot, retake or keep from the phone while the big screen shows your guests.' },
  { icon: Images, title: 'No printer yet', text: 'Guests scan a QR code for their photos, and can save the shots as a GIF. Add printing when you are ready.' },
];

const DESKTOP = [
  { icon: Printer, title: 'Straight to the printer', text: 'No print dialog for guests. Pick a printer for each event and see whether it is online.' },
  { icon: WifiOff, title: 'Opens without internet', text: 'Save an event to the computer beforehand, and the booth starts even when the venue wifi does not.' },
  { icon: Lock, title: 'Locked to the booth', text: 'Kiosk mode and an operator PIN keep guests out of your admin pages.' },
  { icon: Camera, title: 'Your camera', text: 'Use a webcam, or take in the photos a camera saves to a folder or sends over Wi-Fi by FTP.' },
];

const BUSINESS = [
  { icon: QrCode, title: 'QR delivery', text: 'Guests scan a code and download their photos on their own phone.' },
  { icon: Images, title: 'Event gallery', text: 'The photos from each event on one page you can share, ready to download.' },
  { icon: Globe, title: 'Your business page', text: 'One link for clients with your services, portfolio, FAQ and a way to book.' },
];

const FAQ = [
  ['What do I need to run a booth?', 'A phone, tablet or laptop with a camera and a web browser. Add a printer if you want to hand out prints.'],
  ['Can I use my phone as the camera for a bigger screen?', 'Yes. On the booth, tap the phone button and scan the code. It needs an internet connection, and works best with both on the same wifi.'],
  ['Which printers work?', 'Printers your computer can already print to. In a browser you confirm in the print dialog; the desktop app sends the print straight through.'],
  ['What is the guest camera?', 'Guests take photos on their own phones during your event, into one shared album. It comes with an event pass or Pro.'],
  ['Do guests need to install anything?', 'No. They scan a QR code and their photos open in the phone browser.'],
  ['What happens if the venue wifi drops?', 'An open booth keeps taking photos and uploads them when the connection returns.'],
  ['What does the desktop app add?', 'It runs on the booth computer and adds direct printing, a printer per event, print statistics, kiosk locking and more camera options.'],
];

/** True for people who ask for less motion. False on the server, so the first render matches. */
const useStill = () => useSyncExternalStore(onMotionChange, () => reducedQuery().matches, () => false);

/** A screen that lies back in space and stands up as it scrolls into view */
function Tilt({ children, side = 1 }: { children: React.ReactNode; side?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useStill();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'start 55%'] });
  const rotateX = useTransform(scrollYProgress, [0, 1], [32, 0]);
  const rotateY = useTransform(scrollYProgress, [0, 1], [-16 * side, 0]);
  const scale = useTransform(scrollYProgress, [0, 1], [0.84, 1]);
  return (
    <div ref={ref} style={{ perspective: 1200 }}>
      <motion.div key={String(reduce)} className="will-change-transform" style={reduce ? undefined : { rotateX, rotateY, scale, transformOrigin: '50% 100%' }}>{children}</motion.div>
    </div>
  );
}

/** One line of a headline rising out of a mask */
function Line({ children, delay, className = '' }: { children: React.ReactNode; delay: number; className?: string }) {
  const reduce = useReducedMotion();
  const ready = useContext(Ready);
  return (
    <span className="block overflow-hidden pb-[0.08em] pr-[0.08em]">
      <motion.span className={`block ${className}`} initial={reduce ? false : { y: '110%' }} animate={{ y: ready || reduce ? 0 : '110%' }} transition={{ duration: 1.1, ease: EASE, delay }}>
        {children}
      </motion.span>
    </span>
  );
}

/** Words over the 3D story: fade in and out with their part of the scroll */
function Chapter({ progress, range, children, still }: { progress: MotionValue<number>; range: number[]; children: React.ReactNode; still: boolean }) {
  // A function, not a range: ranges are handed to the browser's scroll timeline, which mistimes them inside a sticky panel
  const fade = transform(range, range[0] === 0 ? [1, 1, 0] : range.length === 3 ? [0, 1, 1] : [0, 1, 1, 0]);
  const opacity = useTransform(progress, v => fade(v));
  const y = useTransform(progress, range, range[0] === 0 ? [0, 0, -60] : range.length === 3 ? [60, 0, 0] : [60, 0, 0, -60]);
  const pointerEvents = useTransform(opacity, o => (o > 0.5 ? 'auto' : 'none'));
  const visibility = useTransform(opacity, o => (o > 0.01 ? 'visible' : 'hidden'));
  return (
    <motion.div key={String(still)} style={still ? undefined : { opacity, y, pointerEvents, visibility }} className={still ? 'px-5 py-20' : 'absolute inset-0 flex items-start px-5 pt-[13vh] lg:items-center lg:pt-0'}>
      <div className="mx-auto w-full max-w-6xl">{children}</div>
    </motion.div>
  );
}

let supported: boolean | undefined;
const canUse3D = () => {
  if (supported === undefined) { try { supported = !!document.createElement('canvas').getContext('webgl2'); } catch { supported = false; } }
  return supported;
};
const noChange = () => () => { };
const reducedQuery = () => window.matchMedia('(prefers-reduced-motion: reduce)');
const onMotionChange = (cb: () => void) => { const q = reducedQuery(); q.addEventListener('change', cb); return () => q.removeEventListener('change', cb); };

const SHUTTER_STEPS = ['Point', 'Snap', 'It is in the album'];

/** The guest camera heading, over a phone that takes its pictures as the page scrolls */
function GuestShutter() {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useStill();
  const webgl = useSyncExternalStore<boolean | null>(noChange, canUse3D, () => null);
  const still = reduce || webgl === false;
  // the second 3D scene is only set up once it is nearly on screen
  const near = useInView(ref, { once: true, margin: '100% 0px' });
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end end'] });
  const [step, setStep] = useState(0);
  useMotionValueEvent(scrollYProgress, 'change', (p) => setStep(p < 0.22 ? 0 : p < 0.8 ? 1 : 2));

  return (
    <div ref={ref} className={still ? 'relative' : 'relative h-[360vh]'}>
      <div className={still ? 'relative pb-16 pt-28 lg:pt-40' : 'sticky top-0 h-[100svh] overflow-hidden'}>
        {!still && webgl && near && <div className="absolute inset-0"><ShutterScene progress={scrollYProgress} /></div>}
        <div className={`pointer-events-none relative mx-auto max-w-6xl px-5 ${still ? '' : 'pt-24 lg:flex lg:h-full lg:flex-col lg:justify-center lg:pt-0'}`}>
          <p className="text-xs uppercase tracking-[0.35em] text-[#0B0B0C]/55">Guest camera</p>
          <h2 className={`${serif.className} mt-3 max-w-xl text-5xl leading-[0.98] sm:text-7xl lg:text-8xl`}>Every guest is a <span className="italic text-[#567300]">photographer.</span></h2>
          <p className={`mt-6 max-w-sm text-base leading-relaxed text-[#0B0B0C]/70 sm:text-lg ${still ? '' : 'hidden lg:block'}`}>The booth catches the posed shots. The guest camera catches the rest of the night, from every table, on the phones people already brought.</p>
          {!still && (
            <ol aria-hidden className="mt-5 flex gap-5 text-xs uppercase tracking-[0.2em] lg:mt-9">
              {SHUTTER_STEPS.map((label, i) => (
                <li key={label} className={`border-t pt-2 transition-colors duration-300 ${i === step ? 'border-[#567300] text-[#0B0B0C]' : 'border-black/10 text-[#0B0B0C]/40'}`}>{label}</li>
              ))}
            </ol>
          )}
        </div>
      </div>
    </div>
  );
}

const CARD = 'flex h-full flex-col overflow-hidden rounded-[2rem]';

function CardText({ title, children, dark }: { title: string; children: React.ReactNode; dark?: boolean }) {
  return (
    <div className="p-7 sm:p-8">
      <h3 className={`${serif.className} text-3xl leading-none sm:text-4xl`}>{title}</h3>
      <p className={`mt-3 max-w-md text-sm leading-relaxed ${dark ? 'text-[#F4F2EC]/65' : 'text-[#0B0B0C]/65'}`}>{children}</p>
    </div>
  );
}

/** What the guest camera does, one card each, with the thing itself in the card */
function GuestCards() {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-6 lg:gap-5">
      <Reveal className="sm:col-span-2 lg:col-span-4">
        <div className={`${CARD} bg-white`}>
          <CardText title="Live on the big screen">Put approved shots on a projector as they arrive. The code in the corner lets the next guest join.</CardText>
          <div className="mt-auto px-7 sm:px-8">
            <Image loading="eager" src="/landing/real/guest-live.webp" alt="The live slideshow showing a choir on stage, with a code to add your own" width={1920} height={1080} unoptimized className="h-auto w-full rounded-t-2xl" />
          </div>
        </div>
      </Reveal>

      <Reveal delay={0.08} className="lg:col-span-2">
        <div className={`${CARD} bg-[#D4FF3A]`}>
          <CardText title="Scan and shoot">Guests scan a code on their table and their phone opens the camera. No app, no account.</CardText>
          <div className="mt-auto flex justify-center px-7 pb-10">
            <div className="w-48 -rotate-3 rounded-2xl bg-white p-5 text-center shadow-[0_30px_50px_-25px_rgba(40,32,16,0.55)]">
              <Image loading="eager" src="/landing/real/table-qr.svg" alt="A table card with a code to scan" width={150} height={150} unoptimized className="h-auto w-full" />
              <p className={`${serif.className} mt-3 text-xl leading-none`}>Scan to add your photos</p>
            </div>
          </div>
        </div>
      </Reveal>

      <Reveal className="lg:col-span-2">
        <div className={`${CARD} bg-[#161618] text-[#F4F2EC]`}>
          <CardText dark title="Film camera feel">Disposable, Polaroid and other film looks, a set number of shots each, and photo ideas to chase.</CardText>
          <div className="relative mt-auto h-[330px] overflow-hidden">
            <Image loading="eager" src="/landing/real/guest-camera.webp" alt="The guest camera on a phone, with film looks and the shutter button" width={1170} height={2340} unoptimized className="absolute bottom-0 left-1/2 h-auto w-[240px] max-w-none -translate-x-1/2" />
            <div className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-[#161618] to-transparent" />
          </div>
        </div>
      </Reveal>

      <Reveal delay={0.08} className="lg:col-span-2">
        <div className={`${CARD} bg-white`}>
          <CardText title="You decide what shows">Approve photos before they reach the album, and reveal it when you are ready.</CardText>
          <div aria-hidden className="mt-auto space-y-3 px-7 pb-8 sm:px-8">
            {[1, 2, 3].map(n => (
              <div key={n} className="flex items-center gap-4 rounded-2xl bg-[#F4F2EC] p-2.5 pr-4">
                <Image loading="eager" src={`/landing/real/guest-shot-${n}.webp`} alt="" width={720} height={960} unoptimized className="h-[72px] w-14 rounded-lg object-cover" />
                <span className="text-sm font-medium">{n < 3 ? 'In the album' : 'Waiting for you'}</span>
                {n < 3
                  ? <span className="ml-auto grid h-8 w-8 place-items-center rounded-full bg-[#D4FF3A]"><Check size={16} /></span>
                  : <span className="ml-auto rounded-full bg-[#0B0B0C] px-4 py-2 text-xs font-semibold text-white">Approve</span>}
              </div>
            ))}
          </div>
        </div>
      </Reveal>

      <Reveal delay={0.16} className="lg:col-span-2">
        <div className={`${CARD} bg-[#E7E0D1]`}>
          <CardText title="One shared album">Everyone&rsquo;s photos in one place, with the most loved ones on top.</CardText>
          <div className="relative mt-auto h-[330px]">
            <div className={`${PHONE_FRAME} absolute left-1/2 top-0 w-[240px] -translate-x-1/2`}>
              <Image loading="eager" src="/landing/real/guest-album.webp" alt="The shared album on a phone, showing the most loved photos from guests" width={1170} height={2340} unoptimized className="h-auto w-full rounded-[1.6rem] sm:rounded-[1.9rem]" />
            </div>
          </div>
        </div>
      </Reveal>
    </div>
  );
}

/** The scroll story: snap, print, wrap */
function Story({ onDrawn }: { onDrawn: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useStill();
  // Unknown while rendering on the server
  const webgl = useSyncExternalStore<boolean | null>(noChange, canUse3D, () => null);
  const still = reduce || webgl === false;
  const active = useInView(ref);
  const ready = useContext(Ready);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end end'] });
  const big = 'text-[15vw] leading-[0.92] tracking-[-0.02em] sm:text-7xl lg:text-[112px]';

  return (
    <section ref={ref} className={still ? 'relative' : 'relative h-[420vh]'}>
      <div className={still ? 'relative overflow-hidden pt-24' : 'sticky top-0 h-[100svh] overflow-hidden'}>
        <div className="pointer-events-none absolute right-[-30%] top-[-10%] h-[110vh] w-[110vh]" style={{ background: glow(0.08) }} />
        {!still && webgl && <div className="absolute inset-0"><Scene progress={scrollYProgress} active={active} play={ready} onDrawn={onDrawn} /></div>}
        {!still && ready && (
          <motion.div aria-hidden className="pointer-events-none absolute inset-0 z-20 bg-white" initial={{ opacity: 0 }} animate={{ opacity: [0, 0.85, 0] }} transition={{ duration: 0.55, times: [0, 0.12, 1], delay: 0.15 }} />
        )}

        {/* Without motion (or 3D): the print itself, standing still */}
        {still && <Image loading="eager" src="/landing/real/strip.webp" alt="A printed three-photo strip" width={600} height={1800} className="absolute right-[10%] top-32 hidden w-[240px] rotate-3 rounded-lg lg:block" />}

        <Chapter progress={scrollYProgress} range={[0, 0.14, 0.24]} still={!!still}>
          <p className="mb-6 text-xs uppercase tracking-[0.35em] text-[#F4F2EC]/55">Photo booth software</p>
          <h1 className={`${serif.className} ${big}`}>
            <Line delay={0.3}>Photo booths,</Line>
            <Line delay={0.42} className="italic text-[#D4FF3A]">run properly.</Line>
          </h1>
          <p className="mt-7 max-w-md text-base leading-relaxed text-[#F4F2EC]/65 sm:text-lg">
            Run the booth, design the prints and send every guest home with their photos. Built by someone who runs a photo booth business.
          </p>
          <div className="mt-9 flex flex-wrap gap-3">
            <Link href="/signup" className={`inline-flex items-center gap-2 rounded-full bg-[#D4FF3A] px-7 py-4 text-[15px] font-semibold text-[#0B0B0C] ${press}`}>Create an account <ArrowUpRight size={18} /></Link>
            <Link href="/admin/login" className={`rounded-full border border-white/15 px-7 py-4 text-[15px] font-medium text-[#F4F2EC]/85 ${press}`}>Sign in</Link>
          </div>
          {/* the header has no room for this on phones, and it is for hosts rather than booth owners */}
          <Link href="/explore" className="mt-4 inline-flex min-h-11 items-center gap-1.5 rounded-full border border-white/15 bg-[#0B0B0C]/90 px-5 text-sm text-[#F4F2EC]/75 sm:hidden">Planning an event? <span className="font-semibold text-[#D4FF3A] underline underline-offset-4">Find a booth</span></Link>
        </Chapter>

        <Chapter progress={scrollYProgress} range={[0.22, 0.3, 0.42, 0.52]} still={!!still}>
          <h2 className={`${serif.className} ${big} max-w-xl`}>Every guest takes one <span className="italic text-[#D4FF3A]">home.</span></h2>
          <p className="mt-7 max-w-sm text-base leading-relaxed text-[#F4F2EC]/65 sm:text-lg">Printed on the spot, and on their phone by QR code before they reach the dance floor.</p>
        </Chapter>

        <Chapter progress={scrollYProgress} range={[0.76, 0.88, 1]} still={!!still}>
          <h2 className={`${serif.className} ${big} max-w-xl`}>From snap <span className="block italic text-[#D4FF3A]">to wrap.</span></h2>
          <p className="mt-7 max-w-sm text-base leading-relaxed text-[#F4F2EC]/65 sm:text-lg">The design, the booth, the printer and the gallery, in one place.</p>
        </Chapter>
      </div>
    </section>
  );
}

/** Turns light while a light section is under it */
function Header({ loggedIn }: { loggedIn: boolean }) {
  const [light, setLight] = useState(false);
  const { scrollY } = useScroll();
  const check = () => setLight([...document.querySelectorAll('[data-light]')].some(el => {
    const r = el.getBoundingClientRect();
    return r.top <= 40 && r.bottom > 40;
  }));
  useMotionValueEvent(scrollY, 'change', check);
  // a reload part of the way down starts on the right one
  useEffect(() => { const id = requestAnimationFrame(check); return () => cancelAnimationFrame(id); }, []);
  const quiet = light ? 'text-[#0B0B0C]/70' : 'text-[#F4F2EC]/70';

  return (
    <header className={`fixed inset-x-0 top-0 z-30 transition-colors duration-300 ${light ? 'text-[#0B0B0C]' : ''}`}>
      {/* two fades laid over each other: a gradient itself cannot be animated */}
      <div aria-hidden className={`absolute inset-0 bg-gradient-to-b from-[#0B0B0C] via-[#0B0B0C]/80 to-transparent transition-opacity duration-300 ${light ? 'opacity-0' : ''}`} />
      <div aria-hidden className={`absolute inset-0 bg-gradient-to-b from-[#F4F2EC] via-[#F4F2EC]/85 to-transparent transition-opacity duration-300 ${light ? '' : 'opacity-0'}`} />
      <nav className="relative mx-auto flex max-w-6xl items-center justify-between px-5 py-5">
        <Link href="/" className="flex items-center gap-2.5" aria-label="SnapWrap home"><Logo size={32} priority /><span className="text-[17px] font-semibold tracking-tight">SnapWrap</span></Link>
        <div className={`flex items-center gap-1 rounded-full border p-1 transition-colors duration-300 ${light ? 'border-black/10 bg-white/95' : 'border-white/10 bg-[#141416]/95'}`}>
          <Link href="/explore" className={`hidden rounded-full px-4 py-2 text-sm sm:block ${quiet}`}>Find a booth</Link>
          {loggedIn ? (
            <Link href="/admin/dashboard" className={`rounded-full bg-[#D4FF3A] px-4 py-2 text-sm font-semibold text-[#0B0B0C] ${press}`}>Dashboard</Link>
          ) : (
            <>
              <Link href="/admin/login" className={`whitespace-nowrap rounded-full px-3 py-2 text-sm sm:px-4 ${quiet}`}>Sign in</Link>
              <Link href="/signup" className={`whitespace-nowrap rounded-full bg-[#D4FF3A] px-3 py-2 text-sm font-semibold text-[#0B0B0C] sm:px-4 ${press}`}>Get started</Link>
            </>
          )}
        </div>
      </nav>
    </header>
  );
}

export default function Landing3D() {
  const [loggedIn, setLoggedIn] = useState(false);
  const reduce = useReducedMotion();
  const still = useStill();
  const [progress, setProgress] = useState(0);
  const [ready, setReady] = useState(false);
  // Resolves when the 3D scene has drawn itself
  const [drawn] = useState(() => {
    let done = () => { };
    const promise = new Promise<void>(resolve => { done = resolve; });
    return { promise, done: () => done() };
  });

  useEffect(() => {
    let alive = true;
    const loaders = [...ASSETS.map(src => () => loadImage(src)), () => document.fonts.ready,
      // No 3D for people who ask for less motion, or without WebGL: nothing to wait for
      () => (reducedQuery().matches || !canUse3D() ? Promise.resolve() : drawn.promise),
      // the second scene is set up further down the page, but its code is fetched now
      () => (reducedQuery().matches || !canUse3D() ? Promise.resolve() : import('./ShutterScene'))];
    void preload(loaders, p => { if (alive) setProgress(p); }, MAX_WAIT_MS).then(() => { if (alive) setReady(true); });
    return () => { alive = false; };
  }, [drawn]);

  // The page does not scroll underneath the loading screen
  useEffect(() => {
    if (ready) return;
    document.documentElement.style.overflow = 'hidden';
    return () => { document.documentElement.style.overflow = ''; };
  }, [ready]);

  useEffect(() => {
    let alive = true;
    supabase.auth.getSession().then(({ data: { session } }) => { if (alive) setLoggedIn(!!session); });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => { if (alive) setLoggedIn(!!session); });
    return () => { alive = false; sub.subscription.unsubscribe(); };
  }, []);

  // Smooth wheel scrolling; people who ask for less motion keep the browser's own
  useEffect(() => {
    if (reduce || isWebKit()) return;
    const lenis = new Lenis({ autoRaf: true, lerp: 0.085 });
    return () => lenis.destroy();
  }, [reduce]);

  return (
    <Ready.Provider value={ready}>
    <div className={`${sans.className} min-h-screen bg-[#0B0B0C] text-[#F4F2EC] antialiased selection:bg-[#D4FF3A] selection:text-[#0B0B0C] ${PHOTOS_LOCKED}`}>
      <Loader progress={progress} done={ready} />
      <Header loggedIn={loggedIn} />

      <Story onDrawn={drawn.done} />

      <PrintReel still={still} />

      {/* ── How a booth night runs ── */}
      <section className="relative mx-auto max-w-6xl px-5 py-28 lg:py-40">
        <Reveal>
          <h2 className={`${serif.className} max-w-3xl text-5xl leading-[0.98] sm:text-8xl`}>One booth night, <span className="italic text-[#F4F2EC]/45">start to finish.</span></h2>
        </Reveal>
        <div className="mt-20 space-y-32 lg:space-y-44">
          {STEPS.map((step, i) => (
            <div key={step.n} className={`relative grid items-center gap-10 lg:gap-16 ${i % 2 ? 'lg:grid-cols-[1.5fr_1fr]' : 'lg:grid-cols-[1fr_1.5fr]'}`}>
              <GhostNumber n={step.n} still={still} className={`${serif.className} -top-24 ${i % 2 ? 'right-0' : 'left-0'}`} />
              <Reveal className={`relative ${i % 2 ? 'lg:order-2' : ''}`}>
                <p className={`${serif.className} text-7xl italic text-[#D4FF3A]`}>{step.n}</p>
                <h3 className={`${serif.className} mt-3 text-4xl sm:text-5xl`}>{step.title}</h3>
                <p className="mt-4 text-base leading-relaxed text-[#F4F2EC]/65">{step.text}</p>
                <ul className="mt-6 space-y-3">
                  {step.points.map(point => (
                    <li key={point} className="flex gap-3 text-sm text-[#F4F2EC]/80"><Check size={16} className="mt-0.5 shrink-0 text-[#D4FF3A]" /> {point}</li>
                  ))}
                </ul>
              </Reveal>
              <div className={i % 2 ? 'lg:order-1' : ''}><Tilt side={i % 2 ? -1 : 1}><Shot {...step.shot} /></Tilt></div>
            </div>
          ))}
        </div>
        <p className="mt-14 text-center text-xs text-[#F4F2EC]/40">Screens from SnapWrap, shown with photos from our own booth events. Print figures are samples.</p>
      </section>

      {/* ── Guest camera ── */}
      {/* clip, not hidden: hidden would stop the scene inside from sticking */}
      <section data-light className="relative overflow-clip bg-[#F4F2EC] text-[#0B0B0C]">
        <GuestShutter />
        <div className="relative mx-auto max-w-6xl px-5 pb-28 lg:pb-40">
          <GuestCards />
          <p className="mt-12 text-center text-xs text-[#0B0B0C]/55">Included with an event pass or Pro. Phone and slideshow screens are from SnapWrap with a sample event. The slideshow shows our own event photo; the camera and album use photos from Unsplash.</p>
        </div>
      </section>

      {/* ── Starting small ── */}
      <section className="relative overflow-hidden border-t border-white/[0.07]">
        <div className="pointer-events-none absolute left-[-30%] top-0 h-[100vh] w-[100vh]" style={{ background: glow(0.07) }} />
        <div className="relative mx-auto grid max-w-6xl items-center gap-16 px-5 py-28 lg:grid-cols-[1.4fr_1fr] lg:py-40">
          <div>
            <Reveal>
              <p className="text-xs uppercase tracking-[0.35em] text-[#F4F2EC]/55">Just starting out?</p>
              <h2 className={`${serif.className} mt-4 text-5xl leading-[0.98] sm:text-8xl`}>Start with the phone <span className="italic text-[#D4FF3A]">in your pocket.</span></h2>
              <p className="mt-7 max-w-lg text-base leading-relaxed text-[#F4F2EC]/65 sm:text-lg">You don&apos;t need a camera rig to take your first booking. Begin with what you own, then add a tablet or a printer as you grow.</p>
            </Reveal>
            <div className="mt-12 grid gap-x-8 gap-y-9 sm:grid-cols-2">
              {START_SMALL.map(({ icon: Icon, title, text }, i) => (
                <Reveal key={title} delay={i * 0.06} className="border-t border-white/10 pt-6">
                  <Icon size={20} className="text-[#D4FF3A]" />
                  <h3 className="mt-4 text-base font-semibold">{title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#F4F2EC]/55">{text}</p>
                </Reveal>
              ))}
            </div>
          </div>
          <div className="relative mx-auto w-full max-w-[300px]">
            <Float still={still} className="-left-4 top-[14%] sm:-left-24"><QrCode size={15} className="text-[#D4FF3A]" /> Scan to pair</Float>
            <Float still={still} delay={1.4} className="-right-4 top-[52%] sm:-right-20"><Camera size={15} className="text-[#D4FF3A]" /> Remote shutter</Float>
            <Float still={still} delay={2.6} className="bottom-[8%] -left-3 sm:-left-16"><Images size={15} className="text-[#D4FF3A]" /> Save as GIF</Float>
          <Tilt side={-1}>
            <div className="mx-auto w-full max-w-[300px] rounded-[2.75rem] border border-white/15 bg-[#161618] p-2.5 shadow-[0_50px_100px_-30px_rgba(0,0,0,0.9)]">
              <Image loading="eager" src="/landing/real/phone-booth.webp" alt="The booth running on a phone, with filters, a shutter and the print design filling up" width={1170} height={2340} unoptimized className="h-auto w-full rounded-[2.2rem]" />
            </div>
          </Tilt>
          </div>
        </div>
      </section>

      {/* ── The booth computer (desktop app) ── */}
      <section data-light className="bg-[#F4F2EC] text-[#0B0B0C]">
        <div className="mx-auto max-w-6xl px-5 py-24 lg:py-32">
          <div className="grid items-center gap-12 lg:grid-cols-[1fr_220px]">
            <Reveal>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#0B0B0C]/50">Desktop app</p>
              <h2 className={`${serif.className} mt-4 max-w-3xl text-5xl leading-[0.98] sm:text-8xl`}>
                A booth computer that <span className={`${serif.className} font-normal italic`}>behaves itself.</span>
              </h2>
            </Reveal>
            <PrinterSlot still={still} />
          </div>
          <div className="mt-14 grid gap-x-10 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
            {DESKTOP.map((f, i) => (
              <Reveal key={f.title} delay={i * 0.05} className="border-t border-[#0B0B0C]/15 pt-6">
                <f.icon size={22} />
                <h3 className="mt-4 text-lg font-semibold tracking-tight">{f.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-[#0B0B0C]/65">{f.text}</p>
              </Reveal>
            ))}
          </div>
          <Reveal className="mt-10">
            <Link href="/download" className={`inline-flex items-center gap-2 rounded-full bg-[#0B0B0C] px-7 py-4 text-[15px] font-semibold text-[#F4F2EC] ${press}`}>Download for Windows or Mac <ArrowUpRight size={18} /></Link>
          </Reveal>
          <Reveal className="mt-16 grid items-center gap-10 lg:grid-cols-[1fr_1.45fr] lg:gap-16">
            <div>
              <h3 className="text-3xl font-semibold tracking-tight">Know your print pace.</h3>
              <p className="mt-4 text-base leading-relaxed text-[#0B0B0C]/65">See how long a print takes, how many you made in the last hour and when the queue was busiest, for each event.</p>
            </div>
            <Tilt><Shot src="/landing/real/stats.webp" alt="Print statistics: prints, average time per print and prints by hour" width={1800} height={1000} /></Tilt>
          </Reveal>
        </div>
      </section>

      {/* ── For the business ── */}
      <section className="mx-auto max-w-6xl px-5 py-24 lg:py-32">
        <Reveal>
          <h2 className={`${serif.className} max-w-3xl text-5xl leading-[0.98] sm:text-8xl`}>
            Past the print, <span className={`${serif.className} font-normal italic text-[#F4F2EC]/55`}>it keeps working.</span>
          </h2>
        </Reveal>
        <div className="mt-14 grid gap-3 sm:grid-cols-3">
          {BUSINESS.map((f, i) => (
            <Reveal key={f.title} delay={i * 0.05}>
              <Spotlight className="rounded-3xl border border-white/10 bg-white/[0.03] p-7">
              <f.icon size={22} className="text-[#D4FF3A]" />
              <h3 className="mt-8 text-xl font-semibold tracking-tight">{f.title}</h3>
              <p className="mt-3 text-sm leading-relaxed text-[#F4F2EC]/60">{f.text}</p>
              </Spotlight>
            </Reveal>
          ))}
        </div>
      </section>

      {/* ── Common questions ── */}
      <section className="border-t border-white/[0.07]">
        <div className="mx-auto max-w-3xl px-5 py-24">
          <h2 className={`${serif.className} text-5xl sm:text-6xl`}>Common questions</h2>
          <div className="mt-10 border-t border-white/10">
            {FAQ.map(([q, a]) => (
              <details key={q} className="group border-b border-white/10">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-5 text-base font-medium [&::-webkit-details-marker]:hidden">
                  {q}
                  <Plus size={18} className="shrink-0 text-[#D4FF3A] transition-transform duration-200 group-open:rotate-45" />
                </summary>
                <p className="pb-6 text-sm leading-relaxed text-[#F4F2EC]/65">{a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section className="px-5 pb-24">
        <Reveal>
          <div className="relative mx-auto max-w-6xl overflow-hidden rounded-[2rem] bg-[#D4FF3A] px-7 py-16 text-[#0B0B0C] sm:px-14 sm:py-24">
            <Fan still={still} />
            <h2 className={`${serif.className} relative max-w-4xl text-6xl leading-[0.95] sm:text-[120px]`}>
              Your next event, <span className={`${serif.className} font-normal italic`}>sorted.</span>
            </h2>
            <p className="relative mt-6 max-w-lg text-lg leading-relaxed text-[#0B0B0C]/70">Make an account, build a template and open the booth on a tablet. That is the whole setup.</p>
            <Link href="/signup" className={`relative mt-10 inline-flex items-center gap-2 rounded-full bg-[#0B0B0C] px-8 py-4 text-[15px] font-semibold text-[#F4F2EC] ${press}`}>
              Create an account <ArrowUpRight size={18} />
            </Link>
          </div>
        </Reveal>
      </section>

      {/* Footer */}
      <footer className="border-t border-white/[0.07]">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 px-5 py-10 sm:flex-row sm:items-center">
          <Link href="/" className="flex items-center gap-2.5" aria-label="SnapWrap home">
            <Logo size={26} />
            <span className="text-[15px] font-semibold tracking-tight">SnapWrap</span>
          </Link>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3 text-sm text-[#F4F2EC]/55">
            <Link href="/admin/login" className={`transition-colors ${hoverOnly}:text-white`}>Sign in</Link>
            <Link href="/signup" className={`transition-colors ${hoverOnly}:text-white`}>Create an account</Link>
            <Link href="/download" className={`transition-colors ${hoverOnly}:text-white`}>Download</Link>
            <Link href="/privacy" className={`transition-colors ${hoverOnly}:text-white`}>Privacy</Link>
          </div>
        </div>
      </footer>
    </div>
    </Ready.Provider>
  );
}
