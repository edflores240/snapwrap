'use client';

import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { saveEventConfig, type ConfigClient } from '@/lib/studio-config';

export type Config = Record<string, any> | null; // eslint-disable-line @typescript-eslint/no-explicit-any

export interface StudioEvent { id: string; name: string; slug: string; date: string; description: string | null; config: Config }

/** Loads one of the signed-in user's events for a studio, and saves a patch to its config without touching the rest of it */
export function useEventConfig(eventId: string) {
    const [event, setEvent] = useState<StudioEvent | null>(null);
    const [status, setStatus] = useState<'loading' | 'ready' | 'missing' | 'error'>('loading');

    useEffect(() => {
        let stale = false;
        (async () => {
            try {
                const { data: { user } } = await supabase.auth.getUser();
                if (!user) { if (!stale) setStatus('error'); return; }
                const { data, error } = await supabase.from('events').select('id, name, slug, date, description, config').eq('id', eventId).eq('user_id', user.id).maybeSingle();
                if (stale) return;
                if (error) { setStatus('error'); return; }
                if (!data) { setStatus('missing'); return; }
                setEvent(data as unknown as StudioEvent);
                setStatus('ready');
            } catch { if (!stale) setStatus('error'); }
        })();
        return () => { stale = true; };
    }, [eventId]);

    const save = useCallback(async (patch: Record<string, unknown>) => {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) throw new Error('You may have been signed out. Sign in again and retry.');
        const config = await saveEventConfig(supabase as unknown as ConfigClient, eventId, user.id, patch);
        setEvent((prev) => (prev ? { ...prev, config } : prev));
    }, [eventId]);

    return { event, status, save };
}
