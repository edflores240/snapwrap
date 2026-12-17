'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { motion, useReducedMotion } from 'framer-motion';
import { Geist, Instrument_Serif } from 'next/font/google';
import { ArrowUpRight, Camera, Check, Globe, Images, Lock, Plus, Printer, QrCode, WifiOff } from 'lucide-react';
import Image from 'next/image';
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

/** A screen from the app in a plain window frame */
function Shot({ src, alt, width, height, priority, className = '' }: { src: string; alt: string; width: number; height: number; priority?: boolean; className?: string }) {
  return (
    <div className={`overflow-hidden rounded-2xl border border-white/10 bg-[#161618] p-1.5 shadow-[0_40px_90px_-30px_rgba(0,0,0,0.9)] ${className}`}>
      <Image src={src} alt={alt} width={width} height={height} priority={priority} sizes="(min-width: 1024px) 660px, 100vw" className="h-auto w-full rounded-[10px]" />
    </div>
  );
}

const STEPS = [
  {
    n: '01', title: 'Design the print',
    text: 'Start from a ready design or a blank sheet. The layout you make is the one guests see on the booth and the one that comes out of the printer.',
    points: ['Photo slots, text, stickers and shapes', '4×6, 6×4, A4, Letter or your own size', 'See the margin and trim before you print'],
    shot: { src: '/landing/design.jpg', alt: 'The template editor with a party design open', width: 2000, height: 1250 },
  },
  {
    n: '02', title: 'Run the booth',
    text: 'Open the booth on a tablet or laptop. Guests see themselves, pick a look and watch their print fill up.',
    points: ['Countdown, burst mode, filters and a fisheye lens', 'Your colors and welcome message for each event', 'Keeps shooting if the wifi drops, uploads when it is back'],
    shot: { src: '/landing/booth.jpg', alt: 'The booth camera screen with filters, a shutter and the print design filling up', width: 2360, height: 1640 },
  },
  {
    n: '03', title: 'Print it',
    text: 'The sheet appears exactly as it will print. One button sends it, two strips to a page if you like.',
    points: ['Preview first, or print the moment a session ends', 'A copy limit per guest to save paper', 'A sign on screen while the printer is working'],
    shot: { src: '/landing/print.jpg', alt: 'The print screen showing two photo strips on one 4×6 sheet', width: 2360, height: 1640 },
  },
];

const DESKTOP = [
  { icon: Printer, title: 'Straight to the printer', text: 'No print dialog for guests. Pick a printer for each event and see whether it is online.' },
  { icon: WifiOff, title: 'Opens without internet', text: 'Save an event to the computer beforehand, and the booth starts even when the venue wifi does not.' },
  { icon: Lock, title: 'Locked to the booth', text: 'Kiosk mode and an operator PIN keep guests out of your admin pages.' },
  { icon: Camera, title: 'Your camera', text: 'Use a webcam, or take in the photos a camera saves to a folder or sends over Wi-Fi by FTP.' },
];

const BUSINESS = [
  { icon: QrCode, title: 'QR delivery', text: 'Guests scan a code and download their photos on their own phone.' },
  { icon: Images, title: 'Guest camera and live slideshow', text: 'Guests add their own shots to a shared album. You approve what reaches the screen.' },
  { icon: Globe, title: 'Your business page', text: 'One link for clients with your services, portfolio, FAQ and a way to book.' },
];

const FAQ = [
  ['What do I need to run a booth?', 'A tablet or laptop with a camera and a web browser. Add a printer if you want to hand out prints.'],
  ['Which printers work?', 'Printers your computer can already print to. In a browser you confirm in the print dialog; the desktop app sends the print straight through.'],
  ['Do guests need to install anything?', 'No. They scan a QR code and their photos open in the phone browser.'],
  ['What happens if the venue wifi drops?', 'An open booth keeps taking photos and uploads them when the connection returns.'],
  ['What does the desktop app add?', 'It runs on the booth computer and adds direct printing, a printer per event, print statistics, kiosk locking and more camera options.'],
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
      <section className="relative mx-auto grid max-w-6xl items-center gap-14 px-5 pb-20 pt-16 sm:pt-24 lg:grid-cols-[1fr_1.1fr] lg:pb-28">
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
            className="text-[44px] font-semibold leading-[0.98] tracking-[-0.035em] sm:text-7xl lg:text-[74px]"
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

        <motion.div
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, ease: EASE, delay: 0.2 }}
          className="relative pb-14 pl-10 sm:pl-16"
        >
          <Shot src="/landing/booth.jpg" alt="The SnapWrap booth camera screen" width={2360} height={1640} priority />
          <div className="absolute bottom-0 left-0 w-[21%] -rotate-6 overflow-hidden rounded-lg shadow-[0_30px_60px_-15px_rgba(0,0,0,0.85)]">
            <Image src="/landing/strip.jpg" alt="A printed three-photo strip" width={600} height={1800} priority sizes="(min-width: 1024px) 160px, 26vw" className="h-auto w-full" />
          </div>
        </motion.div>
      </section>

      {/* ── How a booth night runs ── */}
      <section className="border-t border-white/[0.07]">
        <div className="mx-auto max-w-6xl px-5 py-24 lg:py-32">
          <Reveal>
            <h2 className="max-w-2xl text-4xl font-semibold leading-[1.02] tracking-[-0.03em] sm:text-6xl">
              One booth night, <span className={`${serif.className} font-normal italic text-[#F4F2EC]/55`}>start to finish.</span>
            </h2>
          </Reveal>
          <div className="mt-16 space-y-24 lg:space-y-32">
            {STEPS.map((step, i) => (
              <Reveal key={step.n} className={`grid items-center gap-10 lg:gap-16 ${i % 2 ? 'lg:grid-cols-[1.45fr_1fr]' : 'lg:grid-cols-[1fr_1.45fr]'}`}>
                <div className={i % 2 ? 'lg:order-2' : ''}>
                  <p className={`${serif.className} text-4xl italic text-[#D4FF3A]`}>{step.n}</p>
                  <h3 className="mt-4 text-3xl font-semibold tracking-tight">{step.title}</h3>
                  <p className="mt-4 text-base leading-relaxed text-[#F4F2EC]/65">{step.text}</p>
                  <ul className="mt-6 space-y-3">
                    {step.points.map(point => (
                      <li key={point} className="flex gap-3 text-sm text-[#F4F2EC]/80">
                        <Check size={16} className="mt-0.5 shrink-0 text-[#D4FF3A]" /> {point}
                      </li>
                    ))}
                  </ul>
                </div>
                <Shot {...step.shot} className={i % 2 ? 'lg:order-1' : ''} />
              </Reveal>
            ))}
          </div>
          <p className="mt-12 text-center text-xs text-[#F4F2EC]/40">Screens from SnapWrap, shown with drawn sample photos and sample figures.</p>
        </div>
      </section>

      {/* ── The booth computer (desktop app) ── */}
      <section className="bg-[#F4F2EC] text-[#0B0B0C]">
        <div className="mx-auto max-w-6xl px-5 py-24 lg:py-32">
          <Reveal>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#0B0B0C]/50">Desktop app</p>
            <h2 className="mt-4 max-w-3xl text-4xl font-semibold leading-[1.02] tracking-[-0.03em] sm:text-6xl">
              A booth computer that <span className={`${serif.className} font-normal italic`}>behaves itself.</span>
            </h2>
          </Reveal>
          <div className="mt-14 grid gap-x-10 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
            {DESKTOP.map((f, i) => (
              <Reveal key={f.title} delay={i * 0.05} className="border-t border-[#0B0B0C]/15 pt-6">
                <f.icon size={22} />
                <h3 className="mt-4 text-lg font-semibold tracking-tight">{f.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-[#0B0B0C]/65">{f.text}</p>
              </Reveal>
            ))}
          </div>
          <Reveal className="mt-16 grid items-center gap-10 lg:grid-cols-[1fr_1.45fr] lg:gap-16">
            <div>
              <h3 className="text-3xl font-semibold tracking-tight">Know your print pace.</h3>
              <p className="mt-4 text-base leading-relaxed text-[#0B0B0C]/65">See how long a print takes, how many you made in the last hour and when the queue was busiest, for each event.</p>
            </div>
            <Shot src="/landing/stats.jpg" alt="Print statistics: prints, average time per print and prints by hour" width={1800} height={1000} />
          </Reveal>
        </div>
      </section>

      {/* ── For the business ── */}
      <section className="mx-auto max-w-6xl px-5 py-24 lg:py-32">
        <Reveal>
          <h2 className="max-w-2xl text-4xl font-semibold leading-[1.02] tracking-[-0.03em] sm:text-6xl">
            Past the print, <span className={`${serif.className} font-normal italic text-[#F4F2EC]/55`}>it keeps working.</span>
          </h2>
        </Reveal>
        <div className="mt-14 grid gap-3 sm:grid-cols-3">
          {BUSINESS.map((f, i) => (
            <Reveal key={f.title} delay={i * 0.05} className="rounded-3xl border border-white/10 bg-white/[0.03] p-7">
              <f.icon size={22} className="text-[#D4FF3A]" />
              <h3 className="mt-8 text-xl font-semibold tracking-tight">{f.title}</h3>
              <p className="mt-3 text-sm leading-relaxed text-[#F4F2EC]/60">{f.text}</p>
            </Reveal>
          ))}
        </div>
      </section>

      {/* ── Common questions ── */}
      <section className="border-t border-white/[0.07]">
        <div className="mx-auto max-w-3xl px-5 py-24">
          <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">Common questions</h2>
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
