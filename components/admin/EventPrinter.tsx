'use client';

import React, { useEffect, useState } from 'react';
import { Printer, Settings2 } from 'lucide-react';
import { getDesktop, type DesktopPrinter, type DesktopSettings } from '@/lib/desktop';
import { buildPrintHtml, htmlAttr } from '@/lib/print-ready';
import Select from '@/components/ui/Select';

const btn = 'inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-[#ECE8DF] bg-white px-4 text-[12px] font-bold text-[#2A2724] transition-opacity disabled:opacity-50';
const trigger = 'h-10 w-full rounded-lg border border-[#ECE8DF] bg-white px-3 text-[12px]';

function Dot({ color }: { color: string }) {
    return <span aria-hidden className="inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: color }} />;
}

/**
 * This event's own printer (desktop app). An event can print on a different printer than the computer's default, for
 * example when one operator runs several booths with different printers. Empty means "use the computer's printer".
 */
export default function EventPrinter({ value, onChange }: { value: string | null; onChange: (printer: string | null) => void }) {
    const desktop = getDesktop();
    const [printers, setPrinters] = useState<DesktopPrinter[]>([]);
    const [settings, setSettings] = useState<DesktopSettings | null>(null);
    const [pin, setPin] = useState('');
    const [note, setNote] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

    useEffect(() => {
        if (!desktop) return;
        let live = true;
        const refresh = () => { desktop.printers.list().then(list => { if (live) setPrinters(list); }).catch(() => { }); };
        refresh();
        desktop.settings.get().then(s => { if (live) setSettings(s); }).catch(() => { });
        const timer = setInterval(refresh, 8000);
        window.addEventListener('focus', refresh);
        return () => { live = false; clearInterval(timer); window.removeEventListener('focus', refresh); };
    }, [desktop]);

    if (!desktop) {
        return <p className="text-[12px] text-neutral-600 leading-relaxed">The printer belongs to the booth computer. Open this page in the SnapWrap desktop app on that computer to choose it. Set here, it applies to this event only.</p>;
    }

    const computerPrinter = settings?.printer ?? null;
    const effective = value ?? computerPrinter;
    const known = (name: string | null) => !name || printers.some(p => p.name === name);
    const chosen = printers.find(p => p.name === effective);
    const suffix = (p: DesktopPrinter) => p.state === 'offline' ? ' (offline)' : p.state === 'attention' ? ` (${p.note ?? 'needs attention'})` : '';
    const label = (name: string | null) => printers.find(p => p.name === name)?.displayName ?? name ?? '';
    const needPin = !!settings?.hasExitPin && pin.length !== 4;

    async function testPrint() {
        setNote(null);
        const body = `<div class="page" style="display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;font:600 5mm sans-serif;gap:3mm"><div>SnapWrap test print</div><div style="font-weight:400;font-size:3.5mm">${htmlAttr(effective ? label(effective) : 'System default printer')}</div><div style="font-weight:400;font-size:3.5mm">${htmlAttr(new Date().toLocaleString())}</div></div>`;
        const r = await desktop!.print({ html: buildPrintHtml(body, 101.6, 152.4, { autoPrint: false }), widthMm: 101.6, heightMm: 152.4, printer: value })
            .catch(() => ({ ok: false as const, message: 'The test print could not be sent.' }));
        setNote(r.ok ? { kind: 'ok', text: 'Test print sent.' } : { kind: 'error', text: r.message });
    }

    async function openPreferences() {
        setNote(null);
        const r = await desktop!.printers.openPreferences?.({ pin: settings?.hasExitPin ? pin : undefined, printer: effective }).catch(() => ({ ok: false }));
        if (!r?.ok) setNote({ kind: 'error', text: settings?.hasExitPin ? 'Could not open the printer preferences. Check the PIN.' : 'Could not open the printer preferences.' });
    }

    return (
        <div className="space-y-3">
            <p className="text-[11px] text-neutral-500 leading-relaxed">Choose a printer for this event only. Without one, the event prints on the booth computer&apos;s own printer{computerPrinter ? ` (${label(computerPrinter)})` : ' (the system default)'}, which is set in Settings.</p>
            <Select value={value ?? ''} onChange={e => onChange(e.target.value || null)} className={trigger} aria-label="Printer for this event">
                <option value="">Use the computer&apos;s printer</option>
                {value && !known(value) && <option value={value}>{value} (not found)</option>}
                {printers.map(p => <option key={p.name} value={p.name}>{p.displayName}{suffix(p)}</option>)}
            </Select>
            {effective && (
                <p role="status" className="flex items-center gap-2 text-[12px] font-medium text-[#2A2724]">
                    {!known(effective) ? <><Dot color="#ef4444" /> Not found on this computer</>
                        : chosen?.state === 'ready' ? <><Dot color="#10b981" /> Online and ready</>
                        : chosen?.state === 'offline' ? <><Dot color="#ef4444" /> Offline. Check it is switched on and connected.</>
                        : chosen?.state === 'attention' ? <><Dot color="#f59e0b" /> {chosen.note ?? 'Needs attention'}</>
                        : <><Dot color="#a3a3a3" /> Status not available</>}
                </p>
            )}
            {settings?.hasExitPin && (
                <input type="password" inputMode="numeric" maxLength={4} value={pin} onChange={e => setPin(e.target.value.replace(/\D/g, ''))} placeholder="PIN" aria-label="PIN to open the printer preferences" className="h-10 w-28 rounded-lg border border-[#ECE8DF] bg-white px-3 text-[12px] tracking-[0.3em]" />
            )}
            <div className="flex flex-wrap gap-2">
                <button onClick={() => void testPrint()} className={btn}><Printer size={14} /> Test print</button>
                {desktop.printers.openPreferences && <button onClick={() => void openPreferences()} disabled={needPin} className={btn}><Settings2 size={14} /> Printer preferences</button>}
            </div>
            <p className="text-[11px] text-neutral-500 leading-relaxed">Paper type (for example photo paper) and print quality are set in the printer&apos;s own preferences. This opens the printer&apos;s dialog on a sample page: on Windows the settings are saved for the printer; on a Mac, pick them in the dialog&apos;s Paper Type/Quality panel.</p>
            {note && <p role={note.kind === 'error' ? 'alert' : 'status'} className={`text-[12px] ${note.kind === 'error' ? 'text-red-600' : 'text-emerald-700'}`}>{note.text}</p>}
        </div>
    );
}
