import Link from 'next/link';
import { createClient } from '@supabase/supabase-js';
import { Search } from 'lucide-react';
import Logo from '@/components/ui/Logo';
import { citiesWithOperators, listedOperators } from '@/lib/directory-data';
import { SITE_URL } from '@/lib/site';
import OperatorGrid, { type OperatorRow } from '@/components/explore/OperatorGrid';

export async function generateMetadata({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
    const { q = '' } = await searchParams;
    return {
        title: 'Find a photo booth near you — SnapWrap',
        description: 'Search photo booth businesses by city, compare ratings and book your date.',
        alternates: { canonical: `${SITE_URL}/explore` },
        // Search-result variants stay out of the index so they do not compete with the main page and city pages
        ...(q.trim() ? { robots: { index: false, follow: true } } : {}),
    };
}

// Always fresh: search results depend on the query string
export const dynamic = 'force-dynamic';

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);

export default async function ExplorePage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
    const { q = '' } = await searchParams;
    const query = q.slice(0, 80);
    const { data, error } = await supabase.rpc('directory_search', { p_query: query, p_limit: 36, p_offset: 0 });
    const rows = (error ? [] : (data ?? [])) as OperatorRow[];
    const cities = query ? [] : citiesWithOperators(await listedOperators());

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

                {cities.length > 0 && (
                    <nav aria-label="Browse by city" className="mt-6 flex flex-wrap gap-2">
                        {cities.map(({ city, count }) => (
                            <Link key={city.slug} href={`/explore/${city.slug}`} className="rounded-full border border-white/15 px-3.5 py-1.5 text-sm text-[#F4F2EC]/80 transition-colors hover:border-white/35">
                                {city.name} <span className="text-[#F4F2EC]/40">{count}</span>
                            </Link>
                        ))}
                    </nav>
                )}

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
                    <OperatorGrid rows={rows} />
                )}
            </main>
        </div>
    );
}
