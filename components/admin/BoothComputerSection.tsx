'use client';

import React, { useEffect, useState } from 'react';
import { Printer, Settings2 } from 'lucide-react';
import { getDesktop, type DesktopPrinter, type DesktopSettings, type DesktopSettingsPatch } from '@/lib/desktop';
import { buildPrintHtml, htmlAttr } from '@/lib/print-ready';
import Select from '@/components/ui/Select';

const field = 'h-11 rounded-xl border border-[var(--sw-line)] bg-[var(--sw-surface)] px-3.5 text-sm text-[var(--sw-ink)] outline-none transition-colors focus:border-[var(--sw-ink)]';
const btn = 'inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-[var(--sw-line2)] px-5 text-sm font-semibold text-[var(--sw-ink)] transition-[transform,opacity] duration-150 ease-out active:scale-[0.98] disabled:opacity-50';

function Dot({ color }: { color: string }) {
    return <span aria-hidden className="inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: color }} />;
}

/**
 * The booth computer's own settings (desktop app only): which printer, a test print and whether the app runs as a
 * fullscreen kiosk. Once an operator PIN is set every change needs it.
 */
export default function BoothComputerSection({ printerOnly = false }: { printerOnly?: boolean } = {}) {
    const desktop = getDesktop();
    const [printers, setPrinters] = useState<DesktopPrinter[]>([]);
    const [settings, setSettings] = useState<DesktopSettings | null>(null);
    const [pin, setPin] = useState('');
    const [note, setNote] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

    useEffect(() => {
        if (!desktop) return;
        let cancelled = false;
        Promise.all([desktop.printers.list(), desktop.settings.get()])
            .then(([list, s]) => { if (!cancelled) { setPrinters(list); setSettings(s); } })
            .catch(() => { if (!cancelled) setNote({ kind: 'error', text: 'Could not read the printers from this computer.' }); });
        return () => { cancelled = true; };
    }, [desktop]);

    // Printers get switched on and off: check again every few seconds and whenever the window comes back into view
    useEffect(() => {
        if (!desktop) return;
        let live = true;
        const refresh = () => { desktop.printers.list().then(list => { if (live) setPrinters(list); }).catch(() => { }); };
        const timer = setInterval(refresh, 8000);
        window.addEventListener('focus', refresh);
        return () => { live = false; clearInterval(timer); window.removeEventListener('focus', refresh); };
    }, [desktop]);

    if (!desktop) {
        return <p className="text-sm text-[var(--sw-muted)]">{printerOnly ? 'The printer belongs to the booth computer. Open this page in the SnapWrap desktop app on that computer to choose it.' : 'The printer and kiosk settings belong to the booth computer. Open this page in the SnapWrap desktop app on that computer.'}</p>;
    }

    const locked = !!settings?.hasExitPin && pin.length !== 4;
    const saved = settings?.printer ?? '';
    const known = printers.some(p => p.name === saved);
    const chosen = printers.find(p => p.name === saved);
    // What the picker and the status line say about a printer
    const suffix = (p: { state?: string; note?: string }) => p.state === 'offline' ? ' (offline)' : p.state === 'attention' ? ` (${p.note ?? 'needs attention'})` : '';

    async function apply(patch: DesktopSettingsPatch) {
        setNote(null);
        try {
            setSettings(await desktop!.settings.set(settings?.hasExitPin ? { ...patch, currentPin: pin } : patch));
            setNote({ kind: 'ok', text: 'Saved.' });
        } catch {
            setNote({ kind: 'error', text: settings?.hasExitPin ? 'Could not save. Check the PIN, then try again.' : 'Could not save that setting. Try again.' });
        }
    }

    async function openPreferences() {
        setNote(null);
        const r = await desktop!.printers.openPreferences?.(settings?.hasExitPin ? pin : undefined).catch(() => ({ ok: false }));
        if (!r?.ok) setNote({ kind: 'error', text: settings?.hasExitPin ? 'Could not open the printer preferences. Check the PIN.' : 'Could not open the printer preferences.' });
    }

    async function testPrint() {
        const chosen = saved ? printers.find(p => p.name === saved)?.displayName ?? saved : 'System default printer';
        const body = `<div class="page" style="display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;font:600 5mm sans-serif;gap:3mm"><div>SnapWrap test print</div><div style="font-weight:400;font-size:3.5mm">${htmlAttr(chosen)}</div><div style="font-weight:400;font-size:3.5mm">${htmlAttr(new Date().toLocaleString())}</div></div>`;
        setNote(null);
        const r = await desktop!.print({ html: buildPrintHtml(body, 101.6, 152.4, { autoPrint: false }), widthMm: 101.6, heightMm: 152.4 })
            .catch(() => ({ ok: false as const, message: 'The test print could not be sent.' }));
        setNote(r.ok ? { kind: 'ok', text: 'Test print sent.' } : { kind: 'error', text: r.message });
    }

    return (
        <div className="space-y-5">
            {!printerOnly && <p className="text-xs text-[var(--sw-muted)]">SnapWrap Booth {desktop.app.version}</p>}

            {settings?.hasExitPin && (
                <label className="block">
                    <span className="mb-1.5 block text-sm font-medium">PIN (needed to change these settings)</span>
                    <input type="password" inputMode="numeric" autoComplete="off" maxLength={4} value={pin} onChange={e => setPin(e.target.value.replace(/\D/g, ''))} placeholder="••••" className={`${field} w-32 tracking-[0.3em]`} />
                </label>
            )}

            <div>
                <label htmlFor="bc-printer" className="mb-1.5 block text-sm font-medium">Printer</label>
                <Select id="bc-printer" value={saved} disabled={locked} onChange={e => void apply({ printer: e.target.value || null })} className={`${field} w-full`}>
                    <option value="">Use system default</option>
                    {saved && !known && <option value={saved}>{saved} (not found)</option>}
                    {printers.map(p => <option key={p.name} value={p.name}>{p.displayName}{suffix(p)}</option>)}
                </Select>
                {saved && (
                    <p role="status" className="mt-2 flex items-center gap-2 text-xs font-medium">
                        {!known ? <><Dot color="#ef4444" /> Not found on this computer</>
                            : chosen?.state === 'ready' ? <><Dot color="#10b981" /> Online and ready</>
                            : chosen?.state === 'offline' ? <><Dot color="#ef4444" /> Offline. Check it is switched on and connected.</>
                            : chosen?.state === 'attention' ? <><Dot color="#f59e0b" /> {chosen.note ?? 'Needs attention'}</>
                            : <><Dot color="#a3a3a3" /> Status not available</>}
                    </p>
                )}
                <p className="mt-1 text-xs text-[var(--sw-muted)]">Photos print straight to this printer, with no print dialog.</p>
                <div className="mt-3 flex flex-wrap gap-3">
                    <button onClick={() => void testPrint()} className={btn}><Printer size={16} /> Test print</button>
                    {desktop.printers.openPreferences && (
                        <button onClick={() => void openPreferences()} disabled={locked} className={btn}><Settings2 size={16} /> Printer preferences</button>
                    )}
                </div>
                <p className="mt-2 text-xs text-[var(--sw-muted)]">Paper type (for example photo paper) and print quality are set in the printer&apos;s own preferences, once. Photos then print with those settings. On a Mac this opens Printers &amp; Scanners: choose the printer, then Options &amp; Supplies.</p>
            </div>

            {!printerOnly && <label className="flex items-center gap-3 text-sm font-medium">
                <input type="checkbox" className="h-5 w-5" checked={settings?.kiosk ?? true} disabled={locked} onChange={e => void apply({ kiosk: e.target.checked })} />
                <span>Run as a fullscreen kiosk<span className="block text-xs font-normal text-[var(--sw-muted)]">Applies the next time the app starts.</span></span>
            </label>}

            {note && <p role={note.kind === 'error' ? 'alert' : 'status'} className={`text-sm ${note.kind === 'error' ? 'text-red-500' : 'text-emerald-600'}`}>{note.text}</p>}
        </div>
    );
}
