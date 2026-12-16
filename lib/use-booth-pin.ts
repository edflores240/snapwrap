'use client';

import { useCallback, useEffect, useState } from 'react';
import { getDesktop } from '@/lib/desktop';

/**
 * Whether this computer runs the desktop app and has an operator PIN. The PIN lives on the booth computer, so in a
 * normal browser (`inDesktop` false) nothing can be known about it. `hasPin` is null until it has been read.
 */
export function useBoothPin() {
    const [state, setState] = useState<{ inDesktop: boolean; hasPin: boolean | null }>({ inDesktop: false, hasPin: null });
    const [reads, setReads] = useState(0);
    const refresh = useCallback(() => setReads(n => n + 1), []);
    useEffect(() => {
        const desktop = getDesktop();
        if (!desktop) return;
        let live = true;
        desktop.settings.get()
            .then(s => { if (live) setState({ inDesktop: true, hasPin: s.hasExitPin }); })
            .catch(() => { if (live) setState({ inDesktop: true, hasPin: null }); });
        return () => { live = false; };
    }, [reads]);
    return { ...state, refresh };
}
