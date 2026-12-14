'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { CalendarCheck } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import MessageButtons from '@/components/booking/MessageButtons';
import type { MessageLinks } from '@/lib/message-links';

/** Floating buttons: message the business, plus "Book now" when it has turned online booking on. */
export default function BookNowButton({ username, accent, accentContrast, messages }: { username: string; accent: string; accentContrast: string; messages: MessageLinks }) {
    const [enabled, setEnabled] = useState(false);
    useEffect(() => {
        let alive = true;
        supabase.rpc('booking_public_config', { p_username: username }).then(({ data, error }) => {
            if (alive && !error && data && (data as { enabled?: boolean }).enabled === true) setEnabled(true);
        });
        return () => { alive = false; };
    }, [username]);
    if (!enabled && !messages.messenger && !messages.instagram) return null;
    return (
        <div className="fixed z-40 bottom-5 right-5 left-5 flex flex-wrap items-center justify-end gap-2 pointer-events-none [&_a]:pointer-events-auto">
            <MessageButtons links={messages} accent={accent} accentContrast={accentContrast} className="justify-end" compact />
            {enabled && (
                <Link href={`/u/${username}/book`}
                    className="inline-flex items-center gap-2 rounded-full px-5 py-3 text-sm font-semibold shadow-lg shadow-black/20 transition-transform active:scale-95 hover:-translate-y-0.5"
                    style={{ background: accent, color: accentContrast }}>
                    <CalendarCheck className="w-4 h-4" /> Book now
                </Link>
            )}
        </div>
    );
}
