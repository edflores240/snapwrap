'use client';

import React, { useCallback, useEffect, useState } from 'react';

export type ThemePref = 'light' | 'dark' | 'system';
const KEY = 'sw-theme';

const SCRIPT = `(function(){try{var p=localStorage.getItem('${KEY}')||'system';var d=p==='dark'||(p==='system'&&matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.dataset.swTheme=d?'dark':'light'}catch(e){document.documentElement.dataset.swTheme='light'}})()`;

/** Sets the theme before the page paints, so dark mode never flashes light first. */
export function ThemeScript() {
    return <script dangerouslySetInnerHTML={{ __html: SCRIPT }} />;
}

function readPref(): ThemePref {
    try {
        const v = localStorage.getItem(KEY);
        return v === 'light' || v === 'dark' ? v : 'system';
    } catch { return 'system'; }
}

function apply(pref: ThemePref) {
    const dark = pref === 'dark' || (pref === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.dataset.swTheme = dark ? 'dark' : 'light';
}

/** The admin/auth theme: the saved choice (light, dark or follow the device) and a setter. */
export function useSwTheme() {
    const [pref, setPref] = useState<ThemePref>('system');

    useEffect(() => {
        const p = readPref();
        setPref(p);
        apply(p);
        const mq = window.matchMedia('(prefers-color-scheme: dark)');
        const onChange = () => { if (readPref() === 'system') apply('system'); };
        mq.addEventListener('change', onChange);
        return () => mq.removeEventListener('change', onChange);
    }, []);

    const set = useCallback((next: ThemePref) => {
        setPref(next);
        try { localStorage.setItem(KEY, next); } catch { /* private mode: still applies for this visit */ }
        apply(next);
    }, []);

    return { pref, set };
}
