import { notFound } from 'next/navigation';
import { createClient } from '@supabase/supabase-js';
import { deriveTheme, getContrastColor } from '@/lib/color-utils';
import { migrateToCustomLinks, type ServicePackage } from '@/lib/auth';
import { messageLinks } from '@/lib/message-links';
import BookingFlow from './BookingFlow';

const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

interface Props {
    params: Promise<{ username: string }>;
    searchParams: Promise<{ service?: string }>;
}

export async function generateMetadata({ params }: Props) {
    const { username } = await params;
    const { data } = await supabase.from('profiles').select('business_name, username').eq('username', username).single();
    if (!data) return { title: 'Not Found' };
    return { title: `Book ${data.business_name || data.username}` };
}

export default async function BookPage({ params, searchParams }: Props) {
    const { username } = await params;
    const sp = await searchParams;
    const { data: profile } = await supabase
        .from('profiles')
        .select('username, business_name, logo_url, accent_color, dark_mode, custom_colors, services, social_links, custom_links')
        .eq('username', username)
        .single();
    if (!profile) notFound();

    const accent = profile.accent_color || '#171717';
    const darkMode = profile.dark_mode ?? false;
    const t = deriveTheme(accent, darkMode, (profile.custom_colors as Record<string, string> | null) ?? undefined);
    const services: ServicePackage[] = Array.isArray(profile.services) ? profile.services : [];

    return (
        <BookingFlow
            username={profile.username}
            name={profile.business_name || profile.username}
            logoUrl={profile.logo_url}
            accent={accent}
            accentContrast={getContrastColor(accent)}
            t={t}
            services={services}
            messages={messageLinks(migrateToCustomLinks(profile.social_links ?? {}, Array.isArray(profile.custom_links) ? profile.custom_links : []))}
            initialServiceId={sp.service ?? null}
        />
    );
}
