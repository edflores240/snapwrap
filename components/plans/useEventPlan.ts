'use client';

import { useEffect, useState } from 'react';
import { eventPlan, type EventPlan } from '@/lib/plans';

/** What this event may still do. Asked again whenever `refresh` changes. */
export function useEventPlan(eventId: string | undefined, refresh: unknown = null): EventPlan | null {
    const [plan, setPlan] = useState<EventPlan | null>(null);
    useEffect(() => {
        if (!eventId) return;
        let stale = false;
        eventPlan(eventId).then((p) => { if (!stale && p) setPlan(p); });
        return () => { stale = true; };
    }, [eventId, refresh]);
    return plan;
}
