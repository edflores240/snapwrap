'use client';

import { useEffect } from 'react';

export const REFERRAL_KEY = 'sw-referral';
const ALLOWED = ['album', 'live', 'guest', 'explore'];

/** Remembers where a visitor came from (?src=) so a booking made later on this visit can say so. */
export default function ReferralCapture() {
    useEffect(() => {
        try {
            const src = new URLSearchParams(window.location.search).get('src');
            if (src && ALLOWED.includes(src)) sessionStorage.setItem(REFERRAL_KEY, src);
        } catch { /* private mode */ }
    }, []);
    return null;
}
