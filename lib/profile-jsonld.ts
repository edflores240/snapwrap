import type { Profile } from '@/lib/auth';
import { SITE_URL } from '@/lib/site';

/** Fewer ratings than this are left out of the markup: they are testimonials the owner publishes themselves. */
export const MIN_RATINGS_FOR_MARKUP = 3;

export function businessJsonLd(profile: Profile, fallbackImage: string | null) {
    const name = profile.business_name || profile.username;
    const ratings = (Array.isArray(profile.testimonials) ? profile.testimonials : [])
        .map((t) => Number((t as { rating?: unknown }).rating))
        .filter((r) => Number.isInteger(r) && r >= 1 && r <= 5);
    const logo = /^https:\/\//.test(profile.logo_url ?? '') ? profile.logo_url! : null;
    const image = logo ?? fallbackImage;

    const ld: Record<string, unknown> = {
        '@context': 'https://schema.org',
        '@type': 'LocalBusiness',
        name,
        url: `${SITE_URL}/u/${profile.username}`,
        description: profile.bio || `Photo booth services by ${name}`,
    };
    if (image) ld.image = image;
    if (profile.location) { ld.areaServed = profile.location; ld.address = { '@type': 'PostalAddress', addressLocality: profile.location }; }
    if (profile.website && /^https?:\/\//.test(profile.website)) ld.sameAs = [profile.website];
    if (ratings.length >= MIN_RATINGS_FOR_MARKUP) {
        const avg = ratings.reduce((a, b) => a + b, 0) / ratings.length;
        ld.aggregateRating = { '@type': 'AggregateRating', ratingValue: Math.round(avg * 10) / 10, reviewCount: ratings.length, bestRating: 5, worstRating: 1 };
    }
    return ld;
}
