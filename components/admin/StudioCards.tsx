import Link from 'next/link';
import { ArrowRight, Image as ImageIcon, LayoutTemplate, MonitorPlay, Smartphone } from 'lucide-react';
import { studioHref, type StudioKey } from '@/lib/studio-config';

interface Props {
    eventId: string;
    /** One short line under each card's title, such as the current look or "On" */
    hints: Record<StudioKey, string>;
    /** Show just this studio's card, for use above its own tab */
    only?: StudioKey;
    /** Event colour, tints the cards */
    accent?: string;
}

const ALL_CARDS: { key: StudioKey; title: string; about: string; icon: typeof ImageIcon; action: string }[] = [
    { key: 'welcome', title: 'Welcome screen', about: 'The first thing guests see at the booth.', icon: MonitorPlay, action: 'Open studio' },
    { key: 'guest', title: 'Guest camera', about: 'Let guests take photos on their own phones.', icon: Smartphone, action: 'Open studio' },
    { key: 'gallery', title: 'Gallery page', about: 'Where guests find and download their photos.', icon: ImageIcon, action: 'Open studio' },
    { key: 'designs', title: 'Print designs', about: 'The layouts your photos are printed in.', icon: LayoutTemplate, action: 'Open' },
];

const CARDS_FOR = (only?: StudioKey) => (only ? ALL_CARDS.filter((c) => c.key === only) : ALL_CARDS);

/** The doors into the places you design an event: all four on the Overview, or just one above its own tab */
export default function StudioCards({ eventId, hints, only, accent = '#888888' }: Props) {
    return (
        <ul className={`grid gap-3 ${only ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2'}`} aria-label="Design this event">
            {CARDS_FOR(only).map(({ key, title, about, icon: Icon, action }) => {
                const inner = (
                    <>
                        <span className="flex items-start gap-3">
                            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl"
                                style={{ background: `color-mix(in srgb, ${accent} 22%, transparent)` }}>
                                <Icon size={22} />
                            </span>
                            <span className="min-w-0">
                                <span className="block text-[15px] font-semibold tracking-tight">{title}</span>
                                <span className="mt-0.5 block text-sm text-[var(--sw-muted)]">{about}</span>
                            </span>
                        </span>
                        <span className="flex items-center justify-between gap-3 text-sm">
                            <span className="truncate font-medium text-[var(--sw-muted)]">{hints[key]}</span>
                            <span className="inline-flex shrink-0 items-center gap-1.5 font-semibold">{action}<ArrowRight size={16} className="transition-transform group-hover:translate-x-0.5" /></span>
                        </span>
                    </>
                );
                const cls = `sw-glass group flex h-full flex-col justify-between gap-3 rounded-2xl border transition-all min-h-[120px] p-5 hover:-translate-y-0.5`;
                const style = { backgroundImage: `linear-gradient(135deg, color-mix(in srgb, ${accent} 12%, transparent), transparent 70%)` };
                return (
                    <li key={key}>
                        <Link href={studioHref(eventId, key)} className={cls} style={style}>{inner}</Link>
                    </li>
                );
            })}
        </ul>
    );
}
