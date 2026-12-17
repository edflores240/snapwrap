import type { Metadata } from 'next';
import Link from 'next/link';
import { Geist, Instrument_Serif } from 'next/font/google';
import { ArrowDownToLine, Apple, Monitor } from 'lucide-react';
import Logo from '@/components/ui/Logo';
import { latestDesktopRelease, type Installer } from '@/lib/desktop-release';

const sans = Geist({ subsets: ['latin'], display: 'swap' });
const serif = Instrument_Serif({ subsets: ['latin'], weight: '400', style: ['normal', 'italic'], display: 'swap' });

export const metadata: Metadata = {
    title: 'Download the booth app',
    description: 'SnapWrap Booth for Windows and Mac (Apple silicon and Intel): direct printing, kiosk mode and offline start for your booth computer.',
    alternates: { canonical: '/download' },
};

// Ask GitHub again at most every ten minutes, so a new release shows up without a redeploy
export const revalidate = 600;

const size = (bytes: number) => `${Math.round(bytes / 1e6)} MB`;

function Card({ icon: Icon, title, hint, file, steps }: { icon: typeof Apple; title: string; hint: string; file?: Installer; steps: string[] }) {
    return (
        <div className="group flex flex-col rounded-3xl border border-white/10 bg-white/[0.03] p-7 transition-[transform,border-color] duration-300 ease-out [@media(hover:hover)]:hover:-translate-y-1.5 [@media(hover:hover)]:hover:border-[#D4FF3A]/50">
            <Icon size={26} className="text-[#D4FF3A]" />
            <h2 className="mt-7 text-xl font-semibold tracking-tight">{title}</h2>
            <p className="mt-2 text-sm leading-relaxed text-[#F4F2EC]/55">{hint}</p>
            {file ? (
                <a href={file.url} className="mt-6 inline-flex items-center justify-center gap-2 rounded-full bg-[#D4FF3A] px-6 py-3.5 text-sm font-semibold text-[#0B0B0C] transition-transform duration-150 active:scale-[0.97]">
                    <ArrowDownToLine size={17} /> Download <span className="font-normal opacity-60">{size(file.size)}</span>
                </a>
            ) : (
                <p className="mt-6 rounded-full border border-white/10 px-6 py-3.5 text-center text-sm text-[#F4F2EC]/45">Not available yet</p>
            )}
            <p className="mt-7 border-t border-white/10 pt-5 text-xs font-semibold uppercase tracking-[0.18em] text-[#F4F2EC]/40">First time opening it</p>
            <ol className="mt-3 list-decimal space-y-2 pl-4 text-sm leading-relaxed text-[#F4F2EC]/65">
                {steps.map((s) => <li key={s}>{s}</li>)}
            </ol>
        </div>
    );
}

const MAC_STEPS = [
    'Open the file and drag SnapWrap Booth into Applications.',
    'Open it once. macOS will say it cannot check the app.',
    'Go to System Settings, Privacy & Security, and choose Open Anyway.',
];

export default async function DownloadPage() {
    const release = await latestDesktopRelease();
    return (
        <div className={`${sans.className} min-h-screen overflow-hidden bg-[#0B0B0C] text-[#F4F2EC] antialiased`}>
            <nav className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5">
                <Link href="/" className="flex items-center gap-2.5" aria-label="SnapWrap home"><Logo size={32} priority /><span className="text-[17px] font-semibold tracking-tight">SnapWrap</span></Link>
                <Link href="/admin/login" className="rounded-full border border-white/10 px-4 py-2 text-sm text-[#F4F2EC]/70">Sign in</Link>
            </nav>
            <main className="relative mx-auto max-w-6xl px-5 pb-28 pt-16">
                <div className="pointer-events-none absolute -right-40 top-0 h-[60vh] w-[60vh] rounded-full bg-[#D4FF3A]/[0.08] blur-[140px]" />
                <h1 className={`${serif.className} relative max-w-3xl text-6xl leading-[0.95] sm:text-[110px]`}>
                    The booth app, <span className="italic text-[#D4FF3A]">for your computer.</span>
                </h1>
                <p className="relative mt-7 max-w-xl text-base leading-relaxed text-[#F4F2EC]/65 sm:text-lg">
                    Prints without a dialog, locks to the booth with your PIN and opens events you saved even without internet. You sign in with the same SnapWrap account.
                </p>
                <p className="relative mt-6 text-sm text-[#F4F2EC]/45">
                    {release ? `Version ${release.version}, released ${new Date(release.published).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}` : 'The first installers are not published yet. Check back soon.'}
                </p>
                <div className="relative mt-12 grid gap-3 lg:grid-cols-3">
                    <Card icon={Monitor} title="Windows" hint="64-bit Windows 10 or 11." file={release?.windows}
                        steps={['Run the installer.', 'If Windows says it protected your PC, choose More info.', 'Choose Run anyway.']} />
                    <Card icon={Apple} title="Mac with Apple silicon" hint="About This Mac shows a chip such as M1, M2 or newer." file={release?.macArm} steps={MAC_STEPS} />
                    <Card icon={Apple} title="Mac with Intel" hint="About This Mac shows an Intel processor." file={release?.macIntel} steps={MAC_STEPS} />
                </div>
                <p className="relative mt-10 max-w-2xl text-sm leading-relaxed text-[#F4F2EC]/45">
                    The installers are not yet signed with Apple or Microsoft, which is why your computer asks before opening them. Only download SnapWrap Booth from this page.
                </p>
            </main>
        </div>
    );
}
