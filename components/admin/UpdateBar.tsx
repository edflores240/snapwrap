'use client';

import React, { useEffect, useState } from 'react';
import { getDesktop, type DesktopUpdateState } from '@/lib/desktop';

/**
 * Desktop app: says when a newer version of the app is out. On Windows it downloads and installs it from here;
 * on a Mac it opens the installer download. Only on the operator's screens, never on a booth.
 */
export default function UpdateBar() {
    const [state, setState] = useState<DesktopUpdateState>({ kind: 'idle' });
    const [hidden, setHidden] = useState<string | null>(null);

    useEffect(() => {
        const updates = getDesktop()?.updates;
        if (!updates) return;
        let alive = true;
        updates.state().then((s) => { if (alive) setState(s); }).catch(() => { });
        const stop = updates.onState((s) => { if (alive) setState(s); });
        return () => { alive = false; stop(); };
    }, []);

    if (state.kind === 'idle' || (state.kind === 'available' && hidden === state.version)) return null;
    const updates = getDesktop()?.updates;
    if (!updates) return null;

    const button = 'shrink-0 rounded-lg bg-[var(--sw-ink)] px-3 py-1.5 text-xs font-semibold text-[var(--sw-bg)]';
    return (
        <div role="status" className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-[var(--sw-line)] bg-[var(--sw-surface2)] px-4 py-3 text-sm">
            {state.kind === 'available' && (
                <>
                    <span className="min-w-0 flex-1">
                        <b>SnapWrap Booth {state.version}</b> is available.
                        {!state.auto && <span className="text-[var(--sw-muted)]"> Download the installer and open it to replace this app.</span>}
                    </span>
                    <button type="button" className={button} onClick={() => void updates.download().then(setState)}>{state.auto ? 'Update now' : 'Download'}</button>
                    <button type="button" className="shrink-0 text-xs text-[var(--sw-muted)] underline" onClick={() => setHidden(state.version)}>Later</button>
                </>
            )}
            {state.kind === 'downloading' && (
                <span className="flex min-w-0 flex-1 items-center gap-3">
                    <span>Downloading {state.version}…</span>
                    <span className="h-1.5 w-40 max-w-full overflow-hidden rounded-full bg-[var(--sw-line)]" role="progressbar" aria-valuenow={state.percent} aria-valuemin={0} aria-valuemax={100}>
                        <span className="block h-full rounded-full bg-[var(--sw-ink)] transition-[width] duration-300" style={{ width: `${state.percent}%` }} />
                    </span>
                    <span className="tabular-nums text-[var(--sw-muted)]">{state.percent}%</span>
                </span>
            )}
            {state.kind === 'ready' && (
                <>
                    <span className="min-w-0 flex-1">Version {state.version} is ready. The app closes and opens again to finish.</span>
                    <button type="button" className={button} onClick={() => void updates.restart()}>Restart to update</button>
                </>
            )}
            {state.kind === 'error' && (
                <>
                    <span className="min-w-0 flex-1">The update did not finish. Check your internet connection and try again.</span>
                    <button type="button" className={button} onClick={() => void updates.check().then(setState)}>Try again</button>
                </>
            )}
        </div>
    );
}
