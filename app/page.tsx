'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { motion, useReducedMotion } from 'framer-motion';
import { Geist, Instrument_Serif } from 'next/font/google';
import { ArrowUpRight, Camera, LayoutTemplate, Printer, QrCode, Globe, Images } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import Logo from '@/components/ui/Logo';

const sans = Geist({ subsets: ['latin'], display: 'swap' });
const serif = Instrument_Serif({ subsets: ['latin'], weight: '400', style: ['normal', 'italic'], display: 'swap' });

const EASE = [0.23, 1, 0.32, 1] as const;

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

/** A printed strip whose frames develop one after another; the last one fires with a flash */
function PhotoStrip() {
  const reduce = useReducedMotion();
  const frames = [
    { bg: 'linear-gradient(160deg,#3b2f5c,#c2577a)', head: '#f2c9b0', body: '#1d1a2b' },
    { bg: 'linear-gradient(160deg,#16424a,#53b6a0)', head: '#e6b896', body: '#0f2a2e' },
    { bg: 'linear-gradient(160deg,#5c3a14,#f0b545)', head: '#f0c7a4', body: '#2b1b08' },
  ];
  return (
    <div className="relative" style={{ transform: 'rotate(-3deg)' }}>
      <div className="w-[190px] sm:w-[220px] rounded-[10px] bg-[#F4F2EC] p-3 pb-14 shadow-[0_40px_80px_-20px_rgba(0,0,0,0.7)]">
        <div className="space-y-3">
          {frames.map((f, i) => (
            <motion.div
              key={i}
              className="relative aspect-[4/3] overflow-hidden rounded-[4px]"
              style={{ background: f.bg }}
              initial={reduce ? false : { opacity: 0, y: 10, filter: 'blur(6px)' }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
              transition={{ duration: 0.7, ease: EASE, delay: 0.5 + i * 0.55 }}
            >
              <div className="absolute left-1/2 top-[30%] h-[26%] w-[20%] -translate-x-1/2 rounded-full" style={{ background: f.head }} />
              <div className="absolute left-1/2 top-[58%] h-[60%] w-[56%] -translate-x-1/2 rounded-t-[999px]" style={{ background: f.body }} />
              {i === frames.length - 1 && !reduce && (
                <motion.div
                  className="absolute inset-0 bg-white"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: [0, 0.95, 0] }}
                  transition={{ duration: 0.5, delay: 0.5 + i * 0.55 }}
                />
              )}
            </motion.div>
          ))}
        </div>
        <div className="absolute bottom-4 left-0 right-0 text-center text-[10px] font-semibold uppercase tracking-[0.25em] text-[#0B0B0C]/55">
          SnapWrap
        </div>
      </div>
    </div>
  );
}

const TICKER = ['Fisheye lens', 'Modern filters', 'Burst mode', 'Offline uploads', 'QR delivery', '4×6 and 6×4', 'A4 and Letter', 'Live slideshow', 'Guest camera', 'Print templates', 'One-tap printing'];

const FEATURES = [
  {
    icon: Camera,
    title: 'The booth',
    text: 'Tap, countdown, snap. Fisheye, filters and burst mode on a kiosk that keeps shooting if the wifi drops and uploads when it is back.',
    span: 'lg:col-span-2',
  },
  {
    icon: QrCode,
    title: 'Instant delivery',
    text: 'Every photo gets a QR code. Guests scan, download, done.',
    span: '',
  },
  {
    icon: LayoutTemplate,
    title: 'Template editor',
    text: 'Drag slots, stickers and text onto the canvas. Set backgrounds, fit and position. Print on 4×6, 6×4, A4 or your own size.',
    span: '',
  },
  {
    icon: Printer,
    title: 'One-tap printing',
    text: 'Print the second a session ends, or preview first. Two strips to a sheet, and a copy limit per guest to save paper.',
    span: '',
  },
  {
    icon: Globe,
    title: 'Your business page',
    text: 'One link for clients: services, portfolio, FAQ and a way to get in touch, in your colors.',
    span: '',
  },
  {
    icon: Images,
    title: 'Guest camera and live gallery',
    text: 'Guests shoot on their own phones into a shared album. You approve what goes on the live slideshow.',
    span: 'sm:col-span-2 lg:col-span-3',
  },
];

const STEPS = [
  { n: '01', title: 'Design the print', text: 'Build your template and pick the paper. It is the same layout on the booth screen and on the printout.' },
  { n: '02', title: 'Run the night', text: 'Open the booth link on any tablet or laptop. Guests tap, pose and take their strip home.' },
  { n: '03', title: 'Send them home with it', text: 'QR downloads, printed strips and a live gallery, all from the same session.' },
];

export default function Home() {
  const [loggedIn, setLoggedIn] = useState(false);

  // No redirect here: a signed-in visitor can still read the landing page.
  // We only swap the nav buttons for a Dashboard link.
  useEffect(() => {
    let alive = true;
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (alive) setLoggedIn(!!session);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => {
      if (alive) setLoggedIn(!!session);
    });
    return () => { alive = false; sub.subscription.unsubscribe(); };
  }, []);

  const press = 'transition-transform duration-150 ease-out active:scale-[0.97]';
  const hoverOnly = '[@media(hover:hover)]:hover';

  return (
    <main className={`${sans.className} min-h-dvh overflow-x-clip bg-[#0B0B0C] text-[#F4F2EC] selection:bg-[#D4FF3A] selection:text-[#0B0B0C]`}>
      {/* Nav */}
      <header className="sticky top-0 z-50 border-b border-white/[0.07] bg-[#0B0B0C]/80 backdrop-blur-md">
        <nav className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5">
          <Link href="/" className="flex items-center gap-2.5" aria-label="SnapWrap home">
            <Logo size={30} priority />
            <span className="text-[17px] font-semibold tracking-tight">SnapWrap</span>
          </Link>
          <div className="flex items-center gap-1.5 sm:gap-3">
            <Link href="/explore" className={`hidden rounded-full px-4 py-2 text-sm text-[#F4F2EC]/70 transition-colors sm:block ${hoverOnly}:text-white`}>
              Find a booth
            </Link>
            {loggedIn ? (
              <Link href="/admin/dashboard" className={`rounded-full bg-[#D4FF3A] px-4 py-2 text-sm font-semibold text-[#0B0B0C] ${press}`}>
                Dashboard
              </Link>
            ) : (
              <>
                <Link href="/admin/login" className={`rounded-full px-4 py-2 text-sm text-[#F4F2EC]/70 transition-colors ${hoverOnly}:text-white`}>
                  Sign in
                </Link>
                <Link href="/signup" className={`rounded-full bg-[#D4FF3A] px-4 py-2 text-sm font-semibold text-[#0B0B0C] ${press}`}>
                  Get started
                </Link>
              </>
            )}
          </div>
        </nav>
      </header>

      {/* Hero */}
      <section className="relative mx-auto grid max-w-6xl items-center gap-14 px-5 pb-20 pt-16 sm:pt-24 lg:grid-cols-[1.25fr_1fr] lg:pb-28">
        <div className="pointer-events-none absolute -right-40 top-10 h-[520px] w-[520px] rounded-full bg-[#D4FF3A]/[0.07] blur-[120px]" />
        <div className="relative">
          <motion.p
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, ease: EASE }}
            className="mb-6 inline-flex items-center gap-2 rounded-full border border-white/10 px-3.5 py-1.5 text-xs text-[#F4F2EC]/70"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-[#D4FF3A]" /> Photo booth software
          </motion.p>
          <motion.h1
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.65, ease: EASE, delay: 0.05 }}
            className="text-[44px] font-semibold leading-[0.98] tracking-[-0.035em] sm:text-7xl lg:text-[88px]"
          >
            Photo booths,
            <br />
            <span className={`${serif.className} font-normal italic text-[#D4FF3A]`}>run properly.</span>
          </motion.h1>
          <motion.p
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.65, ease: EASE, delay: 0.15 }}
            className="mt-7 max-w-xl text-lg leading-relaxed text-[#F4F2EC]/65"
          >
            Run the booth, design the prints and send every guest home with their photos, all from one place. Built by someone who runs a photo booth business.
          </motion.p>
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.65, ease: EASE, delay: 0.25 }}
            className="mt-10 flex flex-wrap items-center gap-3"
          >
            <Link href="/signup" className={`group inline-flex items-center gap-2 rounded-full bg-[#D4FF3A] px-7 py-4 text-[15px] font-semibold text-[#0B0B0C] ${press}`}>
              Create an account
              <ArrowUpRight size={18} className="transition-transform duration-200 ease-out [@media(hover:hover)]:group-hover:-translate-y-0.5 [@media(hover:hover)]:group-hover:translate-x-0.5" />
            </Link>
            <Link href="/admin/login" className={`rounded-full border border-white/15 px-7 py-4 text-[15px] font-medium text-[#F4F2EC]/85 transition-colors ${hoverOnly}:border-white/35 ${press}`}>
              Sign in
            </Link>
          </motion.div>
        </div>

        <div className="relative mx-auto flex items-center justify-center py-6 lg:justify-self-end">
          <PhotoStrip />
          <motion.div
            initial={{ opacity: 0, x: -10 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.6, ease: EASE, delay: 2.2 }}
            className="absolute -left-2 bottom-24 flex items-center gap-2.5 rounded-2xl border border-white/10 bg-[#161618]/95 px-3.5 py-2.5 shadow-xl backdrop-blur sm:-left-10"
          >
            <Printer size={16} className="text-[#D4FF3A]" />
            <span className="text-xs leading-tight"><span className="block font-semibold">Printing</span><span className="text-[#F4F2EC]/55">2 strips · 6×4</span></span>
          </motion.div>
          <motion.div
            initial={{ opacity: 0, x: 10 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.6, ease: EASE, delay: 2.45 }}
            className="absolute -right-1 top-6 flex items-center gap-2.5 rounded-2xl border border-white/10 bg-[#161618]/95 px-3.5 py-2.5 shadow-xl backdrop-blur sm:-right-8"
          >
            <QrCode size={16} className="text-[#D4FF3A]" />
            <span className="text-xs leading-tight"><span className="block font-semibold">Scan to download</span><span className="text-[#F4F2EC]/55">Ready now</span></span>
          </motion.div>
        </div>
      </section>

      {/* Ticker */}
      <div className="overflow-hidden border-y border-white/[0.07] py-5" aria-hidden="true">
        <div className="sw-marquee flex w-max gap-10 whitespace-nowrap text-sm uppercase tracking-[0.2em] text-[#F4F2EC]/40">
          {[...TICKER, ...TICKER].map((t, i) => (
            <span key={i} className="flex items-center gap-10">{t}<span className="h-1 w-1 rounded-full bg-[#D4FF3A]/70" /></span>
          ))}
        </div>
      </div>

      {/* Features */}
      <section className="mx-auto max-w-6xl px-5 py-24 lg:py-32">
        <Reveal>
          <h2 className="max-w-2xl text-4xl font-semibold leading-[1.02] tracking-[-0.03em] sm:text-6xl">
            Everything a booth night needs, <span className={`${serif.className} font-normal italic text-[#F4F2EC]/55`}>in one place.</span>
          </h2>
        </Reveal>
        <div className="mt-14 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f, i) => (
            <Reveal key={f.title} delay={(i % 3) * 0.06} className={f.span}>
              <div className={`group h-full rounded-3xl border border-white/[0.08] bg-[#121214] p-7 transition-colors duration-200 ${hoverOnly}:border-white/20`}>
                <div className="mb-10 flex h-11 w-11 items-center justify-center rounded-2xl bg-[#D4FF3A]/10 text-[#D4FF3A]">
                  <f.icon size={20} strokeWidth={1.75} />
                </div>
                <h3 className="text-xl font-semibold tracking-tight">{f.title}</h3>
                <p className="mt-2.5 max-w-md text-[15px] leading-relaxed text-[#F4F2EC]/60">{f.text}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      {/* How it runs */}
      <section className="border-t border-white/[0.07]">
        <div className="mx-auto max-w-6xl px-5 py-24 lg:py-32">
          <Reveal>
            <p className="text-sm uppercase tracking-[0.2em] text-[#D4FF3A]">How a night runs</p>
          </Reveal>
          <div className="mt-10 grid gap-10 md:grid-cols-3 md:gap-8">
            {STEPS.map((s, i) => (
              <Reveal key={s.n} delay={i * 0.08}>
                <div className="border-t border-white/15 pt-6">
                  <span className={`${serif.className} text-5xl italic text-[#D4FF3A]`}>{s.n}</span>
                  <h3 className="mt-5 text-2xl font-semibold tracking-tight">{s.title}</h3>
                  <p className="mt-3 text-[15px] leading-relaxed text-[#F4F2EC]/60">{s.text}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* Closing call */}
      <section className="px-5 pb-24">
        <Reveal>
          <div className="relative mx-auto max-w-6xl overflow-hidden rounded-[2rem] bg-[#D4FF3A] px-7 py-16 text-[#0B0B0C] sm:px-14 sm:py-24">
            <h2 className="max-w-3xl text-5xl font-semibold leading-[0.98] tracking-[-0.035em] sm:text-7xl">
              Your next event, <span className={`${serif.className} font-normal italic`}>sorted.</span>
            </h2>
            <p className="mt-6 max-w-lg text-lg leading-relaxed text-[#0B0B0C]/70">Make an account, build a template and open the booth on a tablet. That is the whole setup.</p>
            <Link href="/signup" className={`mt-10 inline-flex items-center gap-2 rounded-full bg-[#0B0B0C] px-8 py-4 text-[15px] font-semibold text-[#F4F2EC] ${press}`}>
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
          <div className="flex items-center gap-6 text-sm text-[#F4F2EC]/55">
            <Link href="/admin/login" className={`transition-colors ${hoverOnly}:text-white`}>Sign in</Link>
            <Link href="/signup" className={`transition-colors ${hoverOnly}:text-white`}>Create an account</Link>
          </div>
        </div>
      </footer>
    </main>
  );
}
