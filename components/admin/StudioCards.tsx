import Link from 'next/link';
import { ArrowRight, Image as ImageIcon, LayoutTemplate, MonitorPlay, Smartphone } from 'lucide-react';
import { studioHref, type StudioKey } from '@/lib/studio-config';

interface Props {
    eventId: string;
    /** One short line under each card's title, such as the current look or "On" */
    hints: Record<StudioKey, string>;
}

const CARDS: { key: StudioKey; title: string; about: string; icon: typeof ImageIcon; action: string }[] = [
    { key: 'welcome', title: 'Welcome screen', about: 'The first thing guests see at the booth.', icon: MonitorPlay, action: 'Open studio' },
    { key: 'guest', title: 'Guest camera', about: 'Let guests take photos on their own phones.', icon: Smartphone, action: 'Open' },
    { key: 'gallery', title: 'Gallery page', about: 'Where guests find and download their photos.', icon: ImageIcon, action: 'Open' },
    { key: 'designs', title: 'Print designs', about: 'The layouts your photos are printed in.', icon: LayoutTemplate, action: 'Open' },
];

/** Four big doors from the event's Overview into the places you design it */
export default function StudioCards({ eventId, hints }: Props) {
    return (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2" aria-label="Design this event">
            {CARDS.map(({ key, title, about, icon: Icon, action }) => (
                <li key={key}>
                    <Link href={studioHref(eventId, key)} className="group flex h-full min-h-[132px] flex-col justify-between gap-4 rounded-2xl border border-[var(--sw-line)] bg-[var(--sw-surface)] p-5 transition-colors hover:border-[var(--sw-ink)]">
                        <span className="flex items-start gap-4">
                            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[var(--sw-surface2)]"><Icon size={22} /></span>
                            <span className="min-w-0">
                                <span className="block text-base font-semibold tracking-tight">{title}</span>
                                <span className="mt-0.5 block text-sm text-[var(--sw-muted)]">{about}</span>
                            </span>
                        </span>
                        <span className="flex items-center justify-between gap-3 text-sm">
                            <span className="truncate font-medium text-[var(--sw-muted)]">{hints[key]}</span>
                            <span className="inline-flex shrink-0 items-center gap-1.5 font-semibold">{action}<ArrowRight size={16} className="transition-transform group-hover:translate-x-0.5" /></span>
                        </span>
                    </Link>
                </li>
            ))}
        </ul>
    );
}
