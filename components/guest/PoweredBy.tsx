import Link from 'next/link';
import type { EventOperator } from '@/lib/event-operator';

export type GuestSource = 'guest' | 'album' | 'live';

/** Footer of the guest pages: credits the operator (with a link to their page) and SnapWrap. */
export default function PoweredBy({ operator, src, className = '' }: { operator?: EventOperator | null; src: GuestSource; className?: string }) {
    return (
        <p className={`text-center text-[10px] uppercase tracking-[0.3em] opacity-60 ${className}`}>
            {operator && (
                <>
                    <Link href={`/u/${operator.username}?src=${src}`} className="underline underline-offset-4 decoration-white/30">Photos by {operator.name}</Link>
                    <span className="mx-2 opacity-50">·</span>
                </>
            )}
            <Link href="/" className="opacity-70">Made with SnapWrap</Link>
        </p>
    );
}
