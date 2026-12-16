'use client';

import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { getDesktop } from '@/lib/desktop';

/**
 * The desktop app has no browser toolbar, so pages that open inside it (Launch booth, links between admin
 * pages) need their own way back. Shown only inside the app and only when there is a page to go back to.
 */
export default function DesktopBackButton() {
    const router = useRouter();
    const pathname = usePathname();
    const [canGoBack, setCanGoBack] = useState(false);

    useEffect(() => {
        // The Navigation API says exactly whether a previous page of this window exists; history.length also counts
        // the blank page a window starts with
        const nav = (window as unknown as { navigation?: { canGoBack: boolean } }).navigation;
        setCanGoBack(!!getDesktop() && (nav ? nav.canGoBack : window.history.length > 1));
    }, [pathname]);

    if (!canGoBack) return null;
    return (
        <button
            onClick={() => router.back()}
            aria-label="Back"
            className="fixed right-3 bottom-[calc(var(--sw-tabbar,0px)+0.75rem)] z-[60] flex items-center gap-1.5 rounded-full bg-black/80 text-white text-sm font-bold pl-3 pr-4 py-2.5 shadow-lg backdrop-blur"
        >
            <ArrowLeft size={16} /> Back
        </button>
    );
}
