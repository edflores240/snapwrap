'use client';

import { notFound, redirect, useParams } from 'next/navigation';
import GalleryStudio from '@/components/studio/GalleryStudio';
import GuestStudio from '@/components/studio/GuestStudio';
import WelcomeStudio from '@/components/studio/WelcomeStudio';
import { isStudioKey } from '@/lib/studio-config';

export default function StudioPage() {
    const { id, kind } = useParams<{ id: string; kind: string }>();
    if (!isStudioKey(kind)) notFound();
    if (kind === 'welcome') return <WelcomeStudio eventId={id} />;
    if (kind === 'guest') return <GuestStudio eventId={id} />;
    if (kind === 'gallery') return <GalleryStudio eventId={id} />;
    // Print designs already has the full-screen designer, opened from the Designs tab
    redirect(`/admin/events/${id}?tab=templates`);
}
