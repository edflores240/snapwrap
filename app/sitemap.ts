import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/site';
import { citiesWithOperators, listedOperators } from '@/lib/directory-data';

// Rebuilt at most hourly: the list only changes when someone joins or leaves the directory
export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
    const ops = await listedOperators();
    return [
        { url: SITE_URL, changeFrequency: 'weekly', priority: 1 },
        { url: `${SITE_URL}/explore`, changeFrequency: 'daily', priority: 0.8 },
        { url: `${SITE_URL}/download`, changeFrequency: 'monthly', priority: 0.6 },
        { url: `${SITE_URL}/privacy`, changeFrequency: 'yearly', priority: 0.3 },
        ...citiesWithOperators(ops).map(({ city }) => ({ url: `${SITE_URL}/explore/${city.slug}`, changeFrequency: 'daily' as const, priority: 0.7 })),
        // profiles have no updated_at, so the join date is the best honest "last modified"
        ...ops.map((o) => ({ url: `${SITE_URL}/u/${o.username}`, lastModified: new Date(o.created_at), changeFrequency: 'weekly' as const, priority: 0.6 })),
    ];
}
