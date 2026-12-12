import Link from 'next/link';
import { createClient } from '@supabase/supabase-js';
import { CalendarCheck, MapPin, Search, Star } from 'lucide-react';
import Logo from '@/components/ui/Logo';

export const metadata = {
    title: 'Find a photo booth near you — SnapWrap',
    description: 'Search photo booth businesses by city, compare ratings and book your date.',
};

// Always fresh: search results depend on the query string
export const dynamic = 'force-dynamic';

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);

interface Row {
    username: string; business_name: string | null; logo_url: string | null; location: string | null; bio: string | null;
    accent_color: string | null; rating_avg: number | null; rating_count: number; booking_enabled: boolean;
}

function Stars({ value }: { value: number }) {
    return (
        <span className="inline-flex" aria-hidden="true">
            {[1, 2, 3, 4, 5].map((i) => (
                <Star key={i} className="h-3.5 w-3.5" fill={i <= Math.round(value) ? '#D4A017' : 'none'} stroke={i <= Math.round(value) ? '#D4A017' : '#9CA3AF'} />
            ))}
        </span>
    );
}

export default async function ExplorePage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
    const { q = '' } = await searchParams;
    const query = q.slice(0, 80);
    const { data, error } = await supabase.rpc('directory_search', { p_query: query, p_limit: 36, p_offset: 0 });
    const rows = (error ? [] : (data ?? [])) as Row[];

    return (
        <div className="min-h-screen bg-[#0B0B0C] text-[#F4F2EC]">
            <header className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5">
                <Link href="/" className="flex items-center gap-2.5 text-[17px] font-semibold tracking-tight"><Logo size={28} /> SnapWrap</Link>
                <Link href="/signup" className="rounded-full bg-[#D4FF3A] px-4 py-2 text-sm font-semibold text-[#0B0B0C]">List your booth</Link>
            </header>

            <main className="mx-auto max-w-6xl px-5 pb-24 pt-10">
                <h1 className="max-w-2xl text-4xl font-semibold tracking-tight sm:text-5xl">Find a photo booth for your event</h1>
                <p className="mt-3 max-w-xl text-[#F4F2EC]/60">Search by city or name, read ratings from past clients, and request your date.</p>

                <form action="/explore" className="mt-8 flex max-w-xl gap-2" role="search">
                    <label className="relative flex-1">
                        <span className="sr-only">City or business name</span>
                        <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#F4F2EC]/40" />
                        <input name="q" defaultValue={query} placeholder="City, state or business name"
                            className="h-12 w-full rounded-full border border-white/15 bg-white/5 pl-11 pr-4 text-base outline-none placeholder:text-[#F4F2EC]/35 focus:border-[#D4FF3A]" />
                    </label>
                    <button className="h-12 rounded-full bg-[#D4FF3A] px-6 text-sm font-semibold text-[#0B0B0C] transition-transform active:scale-95">Search</button>
                </form>

                <p className="mt-3 text-xs text-[#F4F2EC]/40">Star ratings come from testimonials each business shows on its own page.</p>
                <p className="mt-8 text-sm text-[#F4F2EC]/50" aria-live="polite">
                    {rows.length === 0 ? '' : `${rows.length} ${rows.length === 1 ? 'business' : 'businesses'}${query ? ` matching “${query}”` : ''}`}
                </p>

                {rows.length === 0 ? (
                    <div className="mt-6 rounded-3xl border border-dashed border-white/15 p-12 text-center">
                        <p className="font-medium">{query ? `No photo booths found for “${query}”.` : 'No businesses are listed yet.'}</p>
                        <p className="mt-1 text-sm text-[#F4F2EC]/50">{query ? 'Try a nearby city or a shorter search.' : 'Be the first — list your booth for free.'}</p>
                        {query && <Link href="/explore" className="mt-4 inline-block text-sm font-semibold text-[#D4FF3A] underline">Clear search</Link>}
                    </div>
                ) : (
                    <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        {rows.map((r) => (
                            <li key={r.username} className="min-w-0">
                                <Link href={`/u/${r.username}`} className="group flex h-full min-w-0 flex-col rounded-3xl border border-white/10 bg-white/[0.03] p-5 transition-[transform,border-color] duration-200 hover:-translate-y-0.5 hover:border-white/25">
                                    <div className="flex items-center gap-3">
                                        {r.logo_url
                                            // eslint-disable-next-line @next/next/no-img-element
                                            ? <img src={r.logo_url} alt="" className="h-12 w-12 rounded-xl object-cover" />
                                            : <span className="flex h-12 w-12 items-center justify-center rounded-xl text-lg font-bold text-[#0B0B0C]" style={{ background: r.accent_color || '#D4FF3A' }}>{(r.business_name || r.username).charAt(0).toUpperCase()}</span>}
                                        <div className="min-w-0">
                                            <p className="truncate font-semibold">{r.business_name || r.username}</p>
                                            {r.location && <p className="flex items-center gap-1 truncate text-sm text-[#F4F2EC]/55"><MapPin className="h-3.5 w-3.5 shrink-0" />{r.location}</p>}
                                        </div>
                                    </div>
                                    {r.bio && <p className="mt-4 line-clamp-3 text-sm text-[#F4F2EC]/60">{r.bio}</p>}
                                    <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-5 text-sm">
                                        {r.rating_count > 0 && r.rating_avg != null ? (
                                            <span className="flex items-center gap-2"><Stars value={r.rating_avg} /><span className="font-semibold">{r.rating_avg}</span><span className="text-[#F4F2EC]/45">({r.rating_count})</span></span>
                                        ) : <span className="text-[#F4F2EC]/40">No reviews yet</span>}
                                        {r.booking_enabled && <span className="flex items-center gap-1 rounded-full bg-[#D4FF3A]/10 px-2.5 py-1 text-xs font-medium text-[#D4FF3A]"><CalendarCheck className="h-3.5 w-3.5" />Booking</span>}
                                    </div>
                                </Link>
                            </li>
                        ))}
                    </ul>
                )}
            </main>
        </div>
    );
}
