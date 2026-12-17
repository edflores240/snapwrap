import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/site';

export default function robots(): MetadataRoute.Robots {
    return {
        rules: [{
            userAgent: '*',
            allow: ['/', '/explore', '/u/'],
            // Private or per-visitor pages: admin, guest sessions, client booking links, pairing, the booth itself
            disallow: ['/admin', '/superadmin', '/g/', '/e/', '/book/', '/pair/', '/booth', '/gallery', '/onboarding', '/signup', '/download/'],
        }],
        sitemap: `${SITE_URL}/sitemap.xml`,
    };
}
