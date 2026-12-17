import type { Metadata } from 'next';
import Link from 'next/link';
import { Geist, Instrument_Serif } from 'next/font/google';
import Logo from '@/components/ui/Logo';
import { UPGRADE_CONTACT } from '@/lib/plans';

const sans = Geist({ subsets: ['latin'], display: 'swap' });
const serif = Instrument_Serif({ subsets: ['latin'], weight: '400', style: ['italic'], display: 'swap' });

export const metadata: Metadata = {
    title: 'Privacy policy',
    description: 'What SnapWrap keeps about operators, their clients and their guests, and how to have it deleted.',
    alternates: { canonical: '/privacy' },
};

const UPDATED = '17 December 2026';

function Section({ id, title, children }: { id?: string; title: string; children: React.ReactNode }) {
    return (
        <section id={id} className="mt-12 scroll-mt-8">
            <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
            <div className="mt-4 space-y-3 text-[15px] leading-relaxed text-[#F4F2EC]/70 [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:space-y-2 [&_ol]:pl-5 [&_a]:underline">
                {children}
            </div>
        </section>
    );
}

export default function PrivacyPage() {
    const mail = <a href={`mailto:${UPGRADE_CONTACT.email}`} className="break-all">{UPGRADE_CONTACT.email}</a>;
    return (
        <div className={`${sans.className} min-h-dvh bg-[#0B0B0C] px-5 py-8 text-[#F4F2EC]`}>
            <main className="mx-auto max-w-2xl pb-16">
                <Link href="/" className="inline-flex items-center gap-2.5" aria-label="SnapWrap home">
                    <Logo size={28} />
                    <span className="text-[15px] font-semibold tracking-tight">SnapWrap</span>
                </Link>

                <h1 className="mt-12 text-4xl font-semibold tracking-[-0.03em] sm:text-5xl">
                    Privacy <span className={`${serif.className} italic text-[#D4FF3A]`}>policy</span>
                </h1>
                <p className="mt-4 text-sm text-[#F4F2EC]/50">Last updated {UPDATED}</p>
                <p className="mt-6 text-[15px] leading-relaxed text-[#F4F2EC]/70">
                    SnapWrap is photo booth software. Operators use it to run booths at events, and their guests use it to take and get photos. This page says what is kept, why, and how to have it removed.
                </p>

                <Section title="What we keep">
                    <ul>
                        <li><strong>Operator accounts:</strong> your email address, your password in scrambled form if you set one, and what you add to your profile and events, such as business name, logo, location, packages and print designs.</li>
                        <li><strong>Sign in with Google or Facebook:</strong> your name, email address and profile picture link, as that service shares them. We do not get your password, friends or posts, and we never post anything.</li>
                        <li><strong>Photos:</strong> pictures taken at an event, by the booth or by guests on their phones, including anyone who appears in them.</li>
                        <li><strong>Booking requests:</strong> the name, email, phone number if given, and message a client sends to an operator.</li>
                    </ul>
                </Section>

                <Section title="Who can see it">
                    <ul>
                        <li>Event photos can be seen by the operator who runs the event, and by people who have the event&apos;s link or code, depending on how the operator set it up. A direct link to a photo opens for anyone who has it.</li>
                        <li>An operator&apos;s public page and directory listing are visible to everyone.</li>
                        <li>Booking requests go to the operator they were sent to.</li>
                        <li>SnapWrap&apos;s administrator can see accounts and content in order to run the service and remove abuse.</li>
                    </ul>
                    <p>We do not sell personal information and we do not use advertising trackers. We rely on Supabase to store accounts and photos, on Vercel to serve the website, and on an email provider to send account messages.</p>
                </Section>

                <Section title="On your device">
                    <p>Your browser stores what is needed to keep you signed in and to remember your settings. The desktop booth app also keeps events and photos on the booth computer so it can work without internet.</p>
                </Section>

                <Section title="How long we keep it">
                    <p>We keep your information while your account is open. Deleting an event removes its photos from our storage. Operators decide how long their event galleries stay up.</p>
                </Section>

                <Section id="delete-data" title="Deleting your data">
                    <p>To delete your account and everything in it:</p>
                    <ol>
                        <li>Email {mail} from the address on your account, with the subject &ldquo;Delete my account&rdquo;.</li>
                        <li>We confirm it is you, then delete your account, profile, events and photos within 30 days, and tell you when it is done.</li>
                    </ol>
                    <p>This covers accounts made with Google or Facebook. Removing SnapWrap from your Facebook or Google settings stops future sign-ins but does not delete what is already here, so send the email too.</p>
                    <p><strong>Guests:</strong> to have a photo of you removed, ask the operator who ran the event, or email us with the event link.</p>
                </Section>

                <Section title="Contact">
                    <p>Questions or requests about your information: {mail}.</p>
                </Section>
            </main>
        </div>
    );
}
