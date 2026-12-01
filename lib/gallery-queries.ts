// Shared by the server pages and their client components. These must not live in a 'use client'
// file: the server only sees a reference to a client module's exports, not the values.
export const GALLERY_PAGE_SIZE = 24;
export const GALLERY_PHOTO_COLUMNS = 'id, image_url, thumb_url, created_at';

export const CAROUSEL_MAX_PHOTOS = 60;
export const CAROUSEL_PHOTO_COLUMNS = 'id, image_url, thumb_url, created_at, is_published';

/**
 * Public pages only need a few event settings. The full config holds every template and can be 1-2 MB,
 * so pick out the parts the gallery reads and rebuild a small config from them.
 */
export const PUBLIC_EVENT_COLUMNS =
    'id, name, slug, date, description, publicPage:config->publicPage, guestCamera:config->guestCamera, ' +
    'colorScheme:config->colorScheme, themeColor:config->boothSettings->themeColor';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function toPublicEvent(row: any) {
    if (!row) return row;
    const { publicPage, guestCamera, colorScheme, themeColor, ...rest } = row;
    return {
        ...rest,
        config: {
            ...(publicPage ? { publicPage } : {}),
            ...(guestCamera ? { guestCamera } : {}),
            ...(colorScheme ? { colorScheme } : {}),
            ...(themeColor ? { boothSettings: { themeColor } } : {}),
        },
    };
}

/** "2026-06-15" is a calendar day, not a UTC instant: read it as local so it doesn't show a day early */
export function formatEventDate(date: string | null | undefined, options: Intl.DateTimeFormatOptions = { year: 'numeric', month: 'long', day: 'numeric' }) {
    if (!date) return '';
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
    const d = m ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date(date);
    return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', options);
}

/** Page title and link preview for an event's public gallery: its name and its latest photo */
export async function galleryMetadata(slug: string) {
    const { supabase } = await import('./supabase');
    const [{ data: event }, { data: photo }] = await Promise.all([
        supabase.from('events').select('name, description').eq('slug', slug).maybeSingle(),
        supabase.from('photos').select('thumb_url, image_url, events!inner(slug)').eq('events.slug', slug)
            .eq('is_published', true).order('created_at', { ascending: false }).limit(1).maybeSingle(),
    ]);
    if (!event) return { title: 'Gallery not found' };
    const title = `${event.name} · Photos`;
    const description = event.description || `Photos from ${event.name}`;
    const image = photo?.image_url || photo?.thumb_url;
    return {
        title,
        description,
        openGraph: { title, description, ...(image ? { images: [{ url: image }] } : {}) },
        twitter: { card: image ? 'summary_large_image' as const : 'summary' as const, title, description },
    };
}
