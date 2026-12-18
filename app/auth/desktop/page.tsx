'use client';

import { useEffect, useState } from 'react';
import { desktopBounce } from '@/lib/desktop-link';

/**
 * Where Google and Facebook send a sign-in that was started from the SnapWrap Booth desktop app.
 * The browser can't sign the app in, so this page passes the one-time code on through a snapwrap:// link.
 */
export default function DesktopSignInPage() {
    const [link, setLink] = useState<string | null | undefined>(undefined);

    useEffect(() => {
        const target = desktopBounce(window.location.search);
        // The code is single-use and worthless without the app's own secret, but it need not stay in the address bar or history
        window.history.replaceState(null, '', window.location.pathname);
        setLink(target); // eslint-disable-line react-hooks/set-state-in-effect -- reads the address once, on arrival
        if (target) window.location.replace(target);
    }, []);

    const failed = link === 'snapwrap://auth?error=1';
    return (
        <main className="min-h-dvh flex items-center justify-center bg-neutral-50 px-6 text-neutral-900">
            <div className="max-w-sm text-center">
                <h1 className="text-2xl font-semibold tracking-tight">
                    {link === undefined ? 'One moment…' : link === null ? 'Nothing to open here' : failed ? 'Sign-in did not finish' : 'Back to SnapWrap Booth'}
                </h1>
                <p className="mt-3 text-[15px] leading-relaxed text-neutral-600">
                    {link === undefined && 'Checking your sign-in.'}
                    {link === null && 'Start signing in from the SnapWrap Booth app, then come back here when it asks you to.'}
                    {link && !failed && 'You are signed in. Opening the app now. If it does not open by itself, use the button below. You can close this tab afterwards.'}
                    {failed && 'Go back to the SnapWrap Booth app and try again.'}
                </p>
                {link && (
                    <a href={link} className="mt-6 inline-flex h-12 items-center justify-center rounded-xl bg-neutral-900 px-6 text-[15px] font-medium text-white">
                        Open SnapWrap Booth
                    </a>
                )}
            </div>
        </main>
    );
}
