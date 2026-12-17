import Link from 'next/link';
import { createClient } from '@supabase/supabase-js';
import { Search } from 'lucide-react';
import { citiesWithOperators, listedOperators } from '@/lib/directory-data';
import { SITE_URL } from '@/lib/site';
import OperatorGrid, { type OperatorRow } from '@/components/explore/OperatorGrid';
import ExploreShell, { serif } from '@/components/explore/ExploreShell';
import PrintWall from '@/components/explore/PrintWall';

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

    const hero = (
        <>
            <div className="relative mx-auto max-w-6xl px-5 pb-10 pt-10 lg:pb-32 lg:pt-20">
                <div className="lg:max-w-xl">
                    <p className="text-xs uppercase tracking-[0.35em] text-[#F4F2EC]/55">Find a booth</p>
                    <h1 className={`${serif.className} mt-4 text-6xl leading-[0.95] sm:text-8xl`}>The photo booth for your <span className="italic text-[#D4FF3A]">big day.</span></h1>
                    <p className="mt-6 max-w-md text-base leading-relaxed text-[#F4F2EC]/65">Search by city or name, look through each booth&rsquo;s page, and request your date.</p>

                    <form action="/explore" className="mt-8 flex max-w-lg items-center gap-2 rounded-full bg-white p-1.5 text-[#0B0B0C] focus-within:ring-4 focus-within:ring-[#D4FF3A]/50" role="search">
                        <label className="relative min-w-0 flex-1">
                            <span className="sr-only">City or business name</span>
                            <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#0B0B0C]/45" />
                            <input name="q" defaultValue={query} placeholder="City or business name"
                                className="h-11 w-full rounded-full bg-transparent pl-11 pr-2 text-base outline-none placeholder:text-[#0B0B0C]/40" />
                        </label>
                        <button className="h-11 shrink-0 rounded-full bg-[#D4FF3A] px-6 text-sm font-semibold transition-transform active:scale-95">Search</button>
                    </form>

                    {cities.length > 0 && (
                        <nav aria-label="Browse by city" className="mt-6 flex flex-wrap gap-2">
                            {cities.map(({ city, count }) => (
                                <Link key={city.slug} href={`/explore/${city.slug}`} className="rounded-full border border-white/20 px-3.5 py-1.5 text-sm text-[#F4F2EC]/80 transition-colors hover:border-white/50">
                                    {city.name} <span className="text-[#F4F2EC]/45">{count}</span>
                                </Link>
                            ))}
                        </nav>
                    )}
                </div>
            </div>
            <PrintWall />
        </>
    );

    return (
        <ExploreShell hero={hero}>
            <div className="flex flex-wrap items-end justify-between gap-3">
                <h2 className={`${serif.className} text-4xl leading-none sm:text-5xl`}>{query ? `Results for “${query}”` : 'Booths you can book'}</h2>
                <p className="text-sm text-[#0B0B0C]/55" aria-live="polite">{rows.length === 0 ? '' : `${rows.length} ${rows.length === 1 ? 'business' : 'businesses'}`}</p>
            </div>
            {query && <Link href="/explore" className="mt-3 inline-block text-sm font-semibold underline">Clear search</Link>}

            {rows.length === 0 && query ? (
                <div className="mt-8 rounded-[2rem] border-2 border-dashed border-black/15 p-12 text-center">
                    <p className="font-medium">No photo booths found for “{query}”.</p>
                    <p className="mt-1 text-sm text-[#0B0B0C]/55">Try a nearby city or a shorter search.</p>
                </div>
            ) : (
                <OperatorGrid rows={rows} openSpot={!query} />
            )}
            {rows.length > 0 && <p className="mt-4 text-xs text-[#0B0B0C]/45">Star ratings come from testimonials each business shows on its own page.</p>}

            <ol className="mt-20 grid gap-8 sm:grid-cols-3">
                {[
                    ['Search', 'Look for your city, or a booth you already have in mind.'],
                    ['Look around', 'Open a booth’s page to see its work, packages and testimonials.'],
                    ['Request your date', 'Booths that take requests online let you ask right from their page.'],
                ].map(([title, text], i) => (
                    <li key={title} className="border-t border-black/15 pt-5">
                        <span className={`${serif.className} text-5xl italic text-[#567300]`}>{i + 1}</span>
                        <h3 className="mt-3 font-semibold">{title}</h3>
                        <p className="mt-2 text-sm leading-relaxed text-[#0B0B0C]/60">{text}</p>
                    </li>
                ))}
            </ol>
        </ExploreShell>
    );
}
