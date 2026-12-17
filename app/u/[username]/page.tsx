import { cache } from 'react';
import { notFound } from 'next/navigation';
import { createClient } from '@supabase/supabase-js';
import type { Profile } from '@/lib/auth';
import { migrateToCustomLinks } from '@/lib/auth';
import ProfileView from './ProfileView';
import ReferralCapture from './ReferralCapture';
import NotPublic from './NotPublic';
import { SITE_URL } from '@/lib/site';
import { businessJsonLd } from '@/lib/profile-jsonld';

const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

interface Props {
    params: Promise<{ username: string }>;
}

const getData = cache(async (username: string) => {
    const { data: profile } = await supabase
        .from('profiles')
        .select('id, username, business_name, bio, logo_url, location, website, services, social_links, accent_color, dark_mode, custom_colors, testimonials, section_styles, custom_links, created_at')
        .eq('username', username)
        .single();
    if (!profile) return null;

    // Fetch public, active events and their latest published photo thumbnail in a single query.
    // Private ("only me") events never appear in the portfolio.
    const eventsQuery = (onlyPublic: boolean) => {
        let q = supabase
            .from('events')
            .select(`
                id,
                name,
                slug,
                date,
                photos (
                    image_url
                )
            `)
            .eq('user_id', profile.id)
            .eq('is_active', true);
        if (onlyPublic) q = q.eq('visibility', 'public');
        return q
            .eq('photos.is_published', true)
            .order('created_at', { ascending: false, foreignTable: 'photos' })
            .limit(1, { foreignTable: 'photos' })
            .order('date', { ascending: false })
            .limit(6);
    };

    let { data: events, error: eventsError } = await eventsQuery(true);
    // 42703: visibility column not migrated yet, so every event is still public
    if (eventsError?.code === '42703') ({ data: events } = await eventsQuery(false));

    const portfolioItems = (events ?? []).map((event) => {
        const photos = event.photos as { image_url: string }[] | undefined;
        return {
            id: event.id,
            name: event.name,
            slug: event.slug,
            date: event.date,
            thumbnail: photos?.[0]?.image_url ?? null
        };
    });

    return { profile: profile as Profile, portfolioItems };
});

export async function generateMetadata({ params }: Props) {
    const { username } = await params;
    const data = await getData(username);
    if (!data) return { title: 'Not Found' };
    const name = data.profile.business_name || data.profile.username;
    const description = data.profile.bio || `Photo booth services by ${name}`;
    const image = /^https:\/\//.test(data.profile.logo_url ?? '') ? data.profile.logo_url! : data.portfolioItems.find((i) => i.thumbnail)?.thumbnail ?? undefined;
    return {
        title: `${name} — SnapWrap`,
        description,
        alternates: { canonical: `${SITE_URL}/u/${data.profile.username}` },
        openGraph: { title: name, description, url: `${SITE_URL}/u/${data.profile.username}`, type: 'website', ...(image ? { images: [{ url: image }] } : {}) },
        twitter: { card: image ? 'summary_large_image' : 'summary', title: name, description },
    };
}

export default async function PublicProfilePage({ params }: Props) {
    const { username } = await params;
    const data = await getData(username);
    if (!data) notFound();

    // Part of Pro. Before the plans migration is applied the call fails, and the page shows as before.
    const { data: isPublic } = await supabase.rpc('profile_is_public', { p_username: username });
    if (isPublic === false) return <NotPublic />;

    const { profile, portfolioItems } = data;
    const social = profile.social_links ?? {};

    const jsonLd = businessJsonLd(profile, portfolioItems.find((i) => i.thumbnail)?.thumbnail ?? null);

    return (
        <>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
        <ReferralCapture />
        <ProfileView
            data={{
                name: profile.business_name || profile.username,
                username: profile.username,
                bio: profile.bio,
                location: profile.location,
                website: profile.website,
                logoUrl: profile.logo_url,
                services: Array.isArray(profile.services) ? profile.services : [],
                testimonials: Array.isArray(profile.testimonials) ? profile.testimonials : [],
                customLinks: migrateToCustomLinks(social, Array.isArray(profile.custom_links) ? profile.custom_links : []),
                portfolio: portfolioItems,
            }}
            appearance={{
                section_styles: profile.section_styles,
                accent_color: profile.accent_color,
                dark_mode: profile.dark_mode,
                custom_colors: profile.custom_colors,
            }}
        />
        </>
    );
}
