import Link from 'next/link';
import { Geist, Instrument_Serif } from 'next/font/google';
import { ArrowUpRight } from 'lucide-react';
import Logo from '@/components/ui/Logo';

const sans = Geist({ subsets: ['latin'] });
export const serif = Instrument_Serif({ subsets: ['latin'], weight: '400', style: ['normal', 'italic'] });

/** The dark opening (header and whatever the page puts in it), the light page, and the invitation to get listed */
export default function ExploreShell({ hero, children }: { hero: React.ReactNode; children: React.ReactNode }) {
    return (
        <div className={`${sans.className} min-h-screen bg-[#F4F2EC] text-[#0B0B0C] antialiased selection:bg-[#D4FF3A] selection:text-[#0B0B0C]`}>
            <div className="relative overflow-hidden bg-[#0B0B0C] text-[#F4F2EC]">
                <div className="pointer-events-none absolute -left-40 -top-40 h-[34rem] w-[34rem]" style={{ background: 'radial-gradient(closest-side, rgba(212,255,58,0.16), transparent)' }} />
                <header className="relative z-10 mx-auto flex max-w-6xl items-center justify-between px-5 py-5">
                    <Link href="/" className="flex items-center gap-2.5 text-[17px] font-semibold tracking-tight"><Logo size={32} /> SnapWrap</Link>
                    <Link href="/signup" className="rounded-full bg-[#D4FF3A] px-4 py-2 text-sm font-semibold text-[#0B0B0C] transition-transform active:scale-95">List your booth</Link>
                </header>
                {hero}
            </div>

            <main className="mx-auto max-w-6xl px-5 py-16 lg:py-24">{children}</main>

            <section className="px-5 pb-20">
                <div className="mx-auto flex max-w-6xl flex-col items-start gap-8 rounded-[2rem] bg-[#0B0B0C] p-9 text-[#F4F2EC] sm:p-14 lg:flex-row lg:items-end lg:justify-between">
                    <div>
                        <p className="text-xs uppercase tracking-[0.35em] text-[#F4F2EC]/55">Run a photo booth?</p>
                        <h2 className={`${serif.className} mt-3 max-w-2xl text-4xl leading-[0.98] sm:text-6xl`}>Let your next client <span className="italic text-[#D4FF3A]">find you.</span></h2>
                        <p className="mt-4 max-w-md text-sm leading-relaxed text-[#F4F2EC]/60">Make a public page with your packages and testimonials, take date requests, and choose to be listed here.</p>
                    </div>
                    <Link href="/signup" className="inline-flex shrink-0 items-center gap-2 rounded-full bg-[#D4FF3A] px-7 py-4 text-[15px] font-semibold text-[#0B0B0C] transition-transform active:scale-95">List your booth <ArrowUpRight size={18} /></Link>
                </div>
            </section>
        </div>
    );
}
