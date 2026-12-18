'use client';

import React, { useEffect, useRef, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronLeft, Loader2, Monitor, Save, Smartphone } from 'lucide-react';

export interface StudioTool { id: string; label: string; icon: ReactNode; content: ReactNode }
type Device = 'tablet' | 'phone';
const SIZE: Record<Device, { w: number; h: number }> = { tablet: { w: 1024, h: 768 }, phone: { w: 390, h: 844 } };

interface Props {
    title: string;
    backHref: string;
    dirty: boolean;
    saving: boolean;
    error?: string;
    onSave: () => void;
    tools: StudioTool[];
    /** The live preview. It is laid out at a fixed size (a tablet or a phone) and scaled to fit. */
    children: ReactNode;
}

/** The frame every studio shares: back and save on top, tools on the side, a live preview you can switch between tablet and phone */
export default function StudioShell({ title, backHref, dirty, saving, error, onSave, tools, children }: Props) {
    const router = useRouter();
    const [tool, setTool] = useState(tools[0]?.id ?? '');
    const [device, setDevice] = useState<Device>('tablet');
    const stageRef = useRef<HTMLDivElement>(null);
    const [scale, setScale] = useState(0.5);

    // Leaving with unsaved changes asks first, whether through Back or by closing the tab
    useEffect(() => {
        if (!dirty) return;
        const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
        window.addEventListener('beforeunload', warn);
        return () => window.removeEventListener('beforeunload', warn);
    }, [dirty]);

    useEffect(() => {
        const el = stageRef.current;
        if (!el) return;
        const fit = () => {
            const { w, h } = SIZE[device];
            setScale(Math.max(0.1, Math.min((el.clientWidth - 24) / w, (el.clientHeight - 24) / h, 1)));
        };
        fit();
        const ro = new ResizeObserver(fit);
        ro.observe(el);
        return () => ro.disconnect();
    }, [device]);

    const back = () => {
        if (dirty && !window.confirm('Leave without saving your changes?')) return;
        router.push(backHref);
    };
    const active = tools.find((t) => t.id === tool) ?? tools[0];
    const { w, h } = SIZE[device];

    return (
        <div className="fixed inset-0 z-[70] flex flex-col bg-[var(--sw-bg)] text-[var(--sw-ink)]">
            <header className="flex items-center gap-2 border-b border-[var(--sw-line)] bg-[var(--sw-surface)] px-3 py-2 md:px-4">
                <button type="button" onClick={back} aria-label="Back to the event" className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-[var(--sw-line)]"><ChevronLeft size={20} /></button>
                <h1 className="min-w-0 flex-1 truncate text-sm font-semibold sm:text-base md:text-lg">{title}</h1>
                <div className="flex rounded-full border border-[var(--sw-line)] p-0.5" role="group" aria-label="Preview size">
                    {([['tablet', Monitor, 'Tablet'], ['phone', Smartphone, 'Phone']] as const).map(([id, Icon, label]) => (
                        <button key={id} type="button" aria-pressed={device === id} onClick={() => setDevice(id)}
                            className={`inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-sm font-semibold ${device === id ? 'bg-[var(--sw-primary)] text-[var(--sw-primary-ink)]' : 'text-[var(--sw-muted)]'}`}>
                            <Icon size={15} /><span className="hidden sm:inline">{label}</span>
                        </button>
                    ))}
                </div>
                <button type="button" onClick={onSave} disabled={!dirty || saving}
                    className="inline-flex h-11 items-center gap-2 rounded-xl bg-[var(--sw-primary)] px-3 text-sm sm:px-4 font-semibold text-[var(--sw-primary-ink)] disabled:opacity-40">
                    {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}{saving ? 'Saving' : dirty ? 'Save' : 'Saved'}
                </button>
            </header>
            {error && <p role="alert" className="border-b border-red-500/30 bg-red-500/10 px-4 py-2 text-sm text-red-600">{error}</p>}

            <div className="flex min-h-0 flex-1 flex-col md:flex-row">
                <div ref={stageRef} className="relative flex h-[40vh] shrink-0 items-center justify-center overflow-hidden bg-[var(--sw-surface2)] md:order-2 md:h-auto md:flex-1">
                    <div style={{ width: w * scale, height: h * scale }} className="shrink-0 overflow-hidden rounded-2xl shadow-2xl ring-1 ring-black/20">
                        <div style={{ width: w, height: h, transform: `scale(${scale})`, transformOrigin: 'top left' }}>{children}</div>
                    </div>
                </div>
                <nav aria-label="Tools" className="flex shrink-0 gap-1 overflow-x-auto border-t border-[var(--sw-line)] bg-[var(--sw-surface)] p-2 md:order-1 md:w-[84px] md:flex-col md:overflow-y-auto md:border-r md:border-t-0">
                    {tools.map((t) => (
                        <button key={t.id} type="button" aria-current={t.id === active?.id ? 'true' : undefined} onClick={() => setTool(t.id)}
                            className={`flex min-h-12 min-w-[72px] flex-col items-center justify-center gap-1 rounded-xl px-2 py-2 text-[11px] font-semibold md:w-full ${t.id === active?.id ? 'bg-[var(--sw-primary)] text-[var(--sw-primary-ink)]' : 'text-[var(--sw-muted)]'}`}>
                            {t.icon}{t.label}
                        </button>
                    ))}
                </nav>
                <section aria-label={active?.label} className="min-h-0 flex-1 overflow-y-auto bg-[var(--sw-surface)] p-4 md:order-1 md:w-[340px] md:flex-none md:border-r md:border-[var(--sw-line)]">
                    {active?.content}
                </section>
            </div>
        </div>
    );
}
