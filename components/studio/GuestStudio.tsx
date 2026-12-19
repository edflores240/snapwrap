'use client';

import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import GuestCameraAdmin from '@/components/admin/GuestCameraAdmin';
import { guestUrl } from '@/lib/guest-camera';
import { readPrintSetup } from '@/lib/print-sheet';
import StudioFrame from './StudioFrame';
import { useEventConfig } from './useEventConfig';

/** The guest camera studio: its settings on the left, the real guest page on a phone beside them */
export default function GuestStudio({ eventId }: { eventId: string }) {
    const { event, status } = useEventConfig(eventId);
    const [origin, setOrigin] = useState('');
    const [version, setVersion] = useState(0);
    useEffect(() => setOrigin(window.location.origin), []);

    if (status === 'loading') return <p role="status" className="p-8 text-[var(--sw-muted)]">Loading your studio…</p>;
    if (status !== 'ready' || !event) {
        return <p role="alert" className="p-8 text-[var(--sw-ink)]">{status === 'missing' ? 'This event was not found.' : 'Could not open the studio. Check your connection and try again.'}</p>;
    }
    const templates = Array.isArray(event.config?.templates) ? event.config.templates : [];
    const printSetup = { ...readPrintSetup(templates[0]?.print), fit: 'fit' as const };
    const accent = event.config?.boothSettings?.themeColor || event.config?.colorScheme?.primary || '#6366f1';
    const src = origin ? guestUrl(origin, event.slug) : '';

    return (
        <StudioFrame title="Guest camera" backHref={`/admin/events/${eventId}`}>
            <div className="flex h-full flex-col lg:flex-row">
                <div className="min-h-0 flex-1 overflow-y-auto p-4 md:p-6">
                    <GuestCameraAdmin event={{ id: event.id, name: event.name, slug: event.slug, config: event.config }} accent={accent}
                        printSetup={printSetup} onConfigSaved={() => setVersion((v) => v + 1)} />
                </div>
                <aside aria-label="Guest page preview" className="flex shrink-0 flex-col items-center gap-3 border-t border-[var(--sw-line)] bg-[var(--sw-surface2)] p-4 lg:w-[420px] lg:border-l lg:border-t-0">
                    <div className="flex w-full items-center justify-between">
                        <p className="text-sm font-semibold">What guests see</p>
                        <button type="button" onClick={() => setVersion((v) => v + 1)} className="inline-flex h-10 items-center gap-1.5 rounded-full border border-[var(--sw-line2)] px-3 text-sm font-semibold"><RefreshCw size={14} />Refresh</button>
                    </div>
                    {src && (
                        <iframe key={version} title="Guest camera preview" src={src}
                            className="h-[560px] w-full max-w-[320px] rounded-[28px] border-[6px] border-[#111] bg-white shadow-xl lg:h-[640px]" />
                    )}
                    <p className="text-center text-xs text-[var(--sw-muted)]">Updates after you save. The camera itself only works on a phone.</p>
                </aside>
            </div>
        </StudioFrame>
    );
}
