'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { CalendarCheck } from 'lucide-react';
import { supabase } from '@/lib/supabase';

/** Floating "Book now" pill — only renders when the business has turned online booking on. */
export default function BookNowButton({ username, accent, accentContrast }: { username: string; accent: string; accentContrast: string }) {
    const [enabled, setEnabled] = useState(false);
    useEffect(() => {
        let alive = true;
        supabase.rpc('booking_public_config', { p_username: username }).then(({ data, error }) => {
            if (alive && !error && data && (data as { enabled?: boolean }).enabled === true) setEnabled(true);
        });
        return () => { alive = false; };
    }, [username]);
    if (!enabled) return null;
    return (
        <Link href={`/u/${username}/book`}
            className="fixed z-40 bottom-5 right-5 inline-flex items-center gap-2 rounded-full px-5 py-3 text-sm font-semibold shadow-lg shadow-black/20 transition-transform active:scale-95 hover:-translate-y-0.5"
            style={{ background: accent, color: accentContrast }}>
            <CalendarCheck className="w-4 h-4" /> Book now
        </Link>
    );
}
