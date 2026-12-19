'use client';

import { useState } from 'react';
import GalleryEditor, { type GallerySettings } from '@/components/admin/GalleryEditor';
import { readGallerySettings } from '@/lib/gallery-defaults';
import StudioFrame from './StudioFrame';
import { useEventConfig } from './useEventConfig';

/** The gallery page studio: the gallery editor and its live preview, full screen */
export default function GalleryStudio({ eventId }: { eventId: string }) {
    const { event, status, save } = useEventConfig(eventId);
    const [draft, setDraft] = useState<GallerySettings | null>(null);
    const [saving, setSaving] = useState(false);

    const back = `/admin/events/${eventId}`;
    if (status === 'loading') return <p role="status" className="p-8 text-[var(--sw-muted)]">Loading your studio…</p>;
    if (status !== 'ready' || !event) {
        return <p role="alert" className="p-8 text-[var(--sw-ink)]">{status === 'missing' ? 'This event was not found.' : 'Could not open the studio. Check your connection and try again.'}</p>;
    }
    const settings = (draft ?? readGallerySettings(event.config)) as GallerySettings;

    const onSave = async () => {
        setSaving(true);
        try {
            await save({ publicPage: settings });
        } catch (e) {
            window.alert(`The gallery page was not saved. ${e instanceof Error ? e.message : ''}`.trim());
        } finally {
            setSaving(false);
        }
    };

    return (
        <StudioFrame title="Gallery page" backHref={back}>
            <div className="sw-keep contents">
                <GalleryEditor fill slug={event.slug} eventName={event.name} settings={settings}
                    onChange={(patch) => setDraft({ ...settings, ...patch })} onSave={onSave} saving={saving} />
            </div>
        </StudioFrame>
    );
}
