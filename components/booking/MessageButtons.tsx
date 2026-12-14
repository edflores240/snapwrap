import { FacebookIcon, InstagramIcon } from '@/components/SocialIcons';
import type { MessageLinks } from '@/lib/message-links';

/** "Message us" buttons. Renders nothing when the business has no Facebook or Instagram link. */
export default function MessageButtons({ links, accent, accentContrast, className = '', compact = false }: {
    links: MessageLinks; accent: string; accentContrast: string; className?: string;
    /** Icon-only on phones, so floating buttons don't cover the page */
    compact?: boolean;
}) {
    const items = [
        { href: links.messenger, label: 'Messenger', Icon: FacebookIcon },
        { href: links.instagram, label: 'Instagram', Icon: InstagramIcon },
    ].filter((i) => i.href);
    if (items.length === 0) return null;
    return (
        <div className={`flex flex-wrap gap-2 ${className}`}>
            {items.map(({ href, label, Icon }) => (
                <a key={label} href={href} target="_blank" rel="noopener noreferrer" aria-label={`Message us on ${label}`}
                    className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-2 rounded-full px-3.5 py-2.5 text-sm font-semibold shadow-lg shadow-black/20 transition-transform hover:-translate-y-0.5 active:scale-95"
                    style={{ background: accent, color: accentContrast }}>
                    <Icon size={compact ? 18 : 16} /> <span className={compact ? 'hidden sm:inline' : ''}>{label}</span>
                </a>
            ))}
        </div>
    );
}
