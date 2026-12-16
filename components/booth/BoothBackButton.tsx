'use client';

import { useEffect, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { getDesktop } from '@/lib/desktop';

/**
 * The desktop app has no browser toolbar. When someone opens the booth from the admin area to check it, this gives
 * them the way back. It never shows in kiosk mode (guests must not leave the booth) or in a normal browser.
 */
export default function BoothBackButton() {
    const [show, setShow] = useState(false);

    useEffect(() => {
        const desktop = getDesktop();
        if (!desktop) return;
        let live = true;
        desktop.settings.get().then(s => { if (live && !(s.kioskActive ?? s.kiosk)) setShow(true); }).catch(() => {});
        return () => { live = false; };
    }, []);

    if (!show) return null;
    return (
        <button
            onClick={() => {
                // No earlier page (the app opened straight on the booth): go to the admin area instead
                const nav = (window as unknown as { navigation?: { canGoBack: boolean } }).navigation;
                if (nav ? nav.canGoBack : window.history.length > 1) window.history.back();
                else window.location.href = '/admin/dashboard';
            }}
            className="fixed left-3 top-3 z-[60] flex items-center gap-1.5 rounded-full bg-white/10 border border-white/15 text-white text-sm font-semibold pl-3 pr-4 py-2.5 backdrop-blur active:scale-95 transition-transform"
        >
            <ArrowLeft size={16} /> Back to admin
        </button>
    );
}
