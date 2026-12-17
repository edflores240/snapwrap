'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { planError } from '@/lib/plans';



/** Event links double as storage folder names, so they're plain lowercase words and never a shared folder */
const RESERVED_SLUGS = new Set(['logos', 'stickers', 'assets', 'guest', 'thumbs', 'admin', 'api']);
function toSlug(text: string) {
    return text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-+|-+$)/g, '').slice(0, 120);
}

export default function NewEventPage() {
    const router = useRouter();
    const [loading, setLoading] = useState(false);
    const [visibility, setVisibility] = useState<'public' | 'private'>('public');
    const [formData, setFormData] = useState({
        name: '',
        slug: '',
        date: '',
        description: ''
    });

    // Prefill from a booking (?name=&date=&booking=)
    const [bookingId, setBookingId] = useState<string | null>(null);
    useEffect(() => {
        const q = new URLSearchParams(window.location.search);
        const name = q.get('name');
        const date = q.get('date');
        if (name || date) setFormData((p) => ({ ...p, name: name ?? p.name, slug: name ? toSlug(name) : p.slug, date: date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : p.date }));
        const b = q.get('booking');
        if (b && /^[0-9a-f-]{36}$/i.test(b)) setBookingId(b);
    }, []);

    // Start from the defaults saved in Settings
    const [defaults, setDefaults] = useState<Record<string, any> | null>(null);
    useEffect(() => {
        (async () => {
            const { supabase } = await import('@/lib/supabase');
            const { data: { user } } = await supabase.auth.getUser();
            const d = user?.user_metadata?.event_defaults;
            if (d) {
                setDefaults(d);
                if (d.visibility === 'private' || d.visibility === 'public') setVisibility(d.visibility);
            }
        })();
    }, []);

    const handleNameChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const name = e.target.value;
        setFormData(prev => ({ ...prev, name, slug: toSlug(name) }));
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        const slug = toSlug(formData.slug);
        if (!slug) { alert('Give the event a link name (letters and numbers).'); return; }
        if (RESERVED_SLUGS.has(slug)) { alert(`"${slug}" is reserved. Pick another link name.`); return; }
        setLoading(true);

        try {
            const { supabase } = await import('@/lib/supabase');
            const { data: { user } } = await supabase.auth.getUser();
            if (!user) throw new Error('Not authenticated');

            const row = {
                name: formData.name,
                slug,
                date: formData.date,
                description: formData.description,
                is_active: true,
                config: defaults ? { boothSettings: {
                    countdownSeconds: defaults.countdownSeconds, printMode: defaults.printMode, burstMode: defaults.burstMode,
                    skipReview: defaults.skipReview, autoPrint: defaults.autoPrint, idleResetSeconds: defaults.idleResetSeconds,
                    maxPrintsPerSession: defaults.maxPrintsPerSession,
                } } : {},
                user_id: user.id,
            };
            let { error } = await supabase.from('events').insert([{ ...row, visibility }]);
            if (error?.code === '42703' || error?.code === 'PGRST204') {
                // visibility column not migrated yet: public events still work, private ones need the migration
                if (visibility === 'private') throw new Error('Run the latest database migration to enable private events.');
                ({ error } = await supabase.from('events').insert([row]));
            }

            if (error) throw error;

            if (bookingId) {
                const { data: ev } = await supabase.from('events').select('id').eq('user_id', user.id).eq('slug', slug).maybeSingle();
                if (ev) await supabase.from('bookings').update({ event_id: ev.id }).eq('id', bookingId);
            }

            router.push('/admin/events');
        } catch (error: any) {
            console.error('Error creating event:', error);
            alert(planError(error) ?? (error?.code === '23505'
                ? 'That link is already taken. Pick a different event link.'
                : 'Failed to create event: ' + error.message));
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="max-w-2xl mx-auto">
            <div className="mb-6">
                <h1 className="text-3xl md:text-4xl mb-1 sw-heading">New event</h1>
                <p className="text-neutral-500 font-medium">Set up a new photo booth session</p>
            </div>

            <Card className="p-5 md:p-8">
                <form onSubmit={handleSubmit} className="space-y-6">
                    <div>
                        <label className="block text-sm font-bold text-[#2A2724] mb-2">
                            Event Name
                        </label>
                        <input
                            type="text"
                            value={formData.name}
                            onChange={handleNameChange}
                            className="w-full bg-white border border-[#ECE8DF] rounded-xl px-4 py-3 text-[#2A2724] focus:outline-none focus:border-[#2A2724] transition-all"
                            placeholder="e.g. Summer Party 2024"
                            required
                        />
                    </div>

                    <div>
                        <label className="block text-sm font-bold text-[#2A2724] mb-2">
                            Event Date
                        </label>
                        <input
                            type="date"
                            value={formData.date}
                            onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                            className="w-full bg-white border border-[#ECE8DF] rounded-xl px-4 py-3 text-[#2A2724] focus:outline-none focus:border-[#2A2724] transition-all"
                            required
                        />
                    </div>

                    <div>
                        <label className="block text-sm font-bold text-[#2A2724] mb-2">
                            Event URL Slug
                        </label>
                        <div className="flex items-center">
                            <span className="shrink-0 bg-[#FAF8F5] border border-[#ECE8DF] border-r-0 rounded-l-xl px-3 sm:px-4 py-3 text-neutral-400 font-mono text-sm">
                                snapwrap.com/e/
                            </span>
                            <input
                                type="text"
                                value={formData.slug}
                                onChange={(e) => setFormData({ ...formData, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]+/g, '-').slice(0, 120) })}
                                className="flex-1 min-w-0 bg-white border border-[#ECE8DF] rounded-r-xl px-4 py-3 text-[#2A2724] focus:outline-none focus:border-[#2A2724] transition-all font-mono"
                                placeholder="jay-wedding"
                                required
                            />
                        </div>
                        <p className="text-xs text-neutral-400 mt-2">
                            This will be the unique link for your guests.
                        </p>
                    </div>

                    <div>
                        <label className="block text-sm font-bold text-[#2A2724] mb-2">
                            Description (Optional)
                        </label>
                        <textarea
                            value={formData.description}
                            onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                            className="w-full bg-white border border-[#ECE8DF] rounded-xl px-4 py-3 text-[#2A2724] focus:outline-none focus:border-[#2A2724] transition-all h-32 resize-none"
                            placeholder="Internal notes about this event..."
                        />
                    </div>

                    <div>
                        <label className="block text-sm font-bold text-[#2A2724] mb-2">
                            Privacy
                        </label>
                        <div className="grid grid-cols-2 gap-3">
                            {([
                                ['public', 'Public', 'Shown in your portfolio on your public profile.'],
                                ['private', 'Only me', 'Hidden from your portfolio. Guests with the booth or gallery link can still open it.'],
                            ] as const).map(([value, title, hint]) => (
                                <button
                                    key={value}
                                    type="button"
                                    onClick={() => setVisibility(value)}
                                    className={`text-left p-4 rounded-xl border-2 transition-all ${
                                        visibility === value ? 'border-[#2A2724] bg-[#FAF8F5]' : 'border-[#ECE8DF] hover:border-neutral-300'
                                    }`}
                                >
                                    <p className="text-sm font-black text-[#2A2724]">{title}</p>
                                    <p className="text-xs text-neutral-500 mt-1 leading-snug">{hint}</p>
                                </button>
                            ))}
                        </div>
                    </div>

                    <div className="flex gap-4 pt-4">
                        <Button
                            type="button"
                            variant="secondary"
                            onClick={() => router.back()}
                            className="flex-1 rounded-full font-semibold"
                        >
                            Cancel
                        </Button>
                        <Button
                            type="submit"
                            className="flex-1 bg-[#2A2724] hover:bg-[#3D3935] text-white rounded-full font-bold shadow-sm"
                            disabled={loading}
                        >
                            {loading ? 'Creating...' : 'Create Event'}
                        </Button>
                    </div>
                </form>
            </Card>
        </div>
    );
}
