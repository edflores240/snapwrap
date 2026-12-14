// Turns the Facebook / Instagram links a business already saved into "open a chat" links.
// Anything that isn't clearly a profile or Page (a post, a group, a share link) gets no button.

export interface MessageLinks {
    messenger?: string;
    instagram?: string;
}

const NAME = /^[A-Za-z0-9._-]{1,80}$/;

function handleFrom(raw: string, hosts: string[]): { parts: string[]; query: URLSearchParams; host: string } | null {
    let v = raw.trim();
    if (!v) return null;
    // A bare handle ("@studio" or "studio.ph"), as older profiles stored it
    const bare = v.replace(/^@/, '');
    if (NAME.test(bare) && !/\.(com|me)$/i.test(bare)) return { parts: [bare], query: new URLSearchParams(), host: '' };
    if (!/^[a-z][a-z0-9+.-]*:/i.test(v)) v = `https://${v}`;
    let url: URL;
    try { url = new URL(v); } catch { return null; }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    const host = url.hostname.toLowerCase().replace(/^(www|m|web)\.(?=[^.]+\.[^.]+$)/, '');
    if (!hosts.includes(host)) return null;
    return { parts: url.pathname.split('/').filter(Boolean), query: url.searchParams, host };
}

function messengerLink(raw: string): string | undefined {
    const p = handleFrom(raw, ['facebook.com', 'fb.com', 'm.me', 'messenger.com']);
    if (!p) return;
    const [a, b, c] = p.parts;
    let id: string | null | undefined = a;
    if (p.host === 'messenger.com') id = a === 't' ? b : undefined;
    else if (a === 'profile.php') id = p.query.get('id');
    else if (a === 'pages' || a === 'people') id = /^\d+$/.test(c ?? '') ? c : undefined;
    else if (a === 'p') id = b?.match(/-(\d{6,})$/)?.[1];
    else if (['share', 'sharer', 'groups', 'events', 'watch', 'reel', 'story.php', 'photo', 'photo.php'].includes(a ?? '')) id = undefined;
    return id && NAME.test(id) && !id.endsWith('.php') ? `https://m.me/${id}` : undefined;
}

function instagramLink(raw: string): string | undefined {
    const p = handleFrom(raw, ['instagram.com', 'instagr.am', 'ig.me']);
    if (!p) return;
    const [a, b] = p.parts;
    let id: string | undefined = a;
    if (p.host === 'ig.me') id = a === 'm' ? b : undefined;
    else if (['p', 'reel', 'reels', 'stories', 'explore', 'tv', 'share'].includes(a ?? '')) id = undefined;
    return id && NAME.test(id) ? `https://ig.me/m/${id}` : undefined;
}

export function messageLinks(links: { icon: string; url: string }[] | null | undefined): MessageLinks {
    const out: MessageLinks = {};
    for (const l of links ?? []) {
        if (typeof l?.url !== 'string') continue;
        if (l.icon === 'facebook') { const m = messengerLink(l.url); if (m) out.messenger ??= m; }
        if (l.icon === 'instagram') { const m = instagramLink(l.url); if (m) out.instagram ??= m; }
    }
    return out;
}
