'use client';

import { notFound, redirect, useParams } from 'next/navigation';
import WelcomeStudio from '@/components/studio/WelcomeStudio';
import { isStudioKey } from '@/lib/studio-config';

// Until their own studios ship, these open the matching tab of the event page
const OLD_TAB = { guest: 'guest', gallery: 'gallery-config', designs: 'templates' } as const;

export default function StudioPage() {
    const { id, kind } = useParams<{ id: string; kind: string }>();
    if (!isStudioKey(kind)) notFound();
    if (kind === 'welcome') return <WelcomeStudio eventId={id} />;
    redirect(`/admin/events/${id}?tab=${OLD_TAB[kind]}`);
}
