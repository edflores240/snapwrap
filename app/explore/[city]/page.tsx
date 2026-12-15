import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createClient } from '@supabase/supabase-js';
import Logo from '@/components/ui/Logo';
import OperatorGrid, { type OperatorRow } from '@/components/explore/OperatorGrid';
import { MIN_OPERATORS, findCity, matchesCity } from '@/lib/cities';
import { SITE_URL } from '@/lib/site';

// Rebuilt hourly; the sitemap lists a city only when this page would have enough businesses
export const revalidate = 3600;

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);

async function operatorsIn(slug: string) {
    const city = findCity(slug);
    if (!city) return null;
    const { data, error } = await supabase.rpc('directory_search', { p_query: city.name, p_limit: 48, p_offset: 0 });
    const rows = ((error ? [] : (data ?? [])) as OperatorRow[]).filter((r) => matchesCity(r.location, city));
    return { city, rows };
}

export async function generateMetadata({ params }: { params: Promise<{ city: string }> }) {
    const { city: slug } = await params;
    const found = await operatorsIn(slug);
    if (!found || found.rows.length < MIN_OPERATORS) return { title: 'Not found', robots: { index: false } };
    const { city } = found;
    return {
        title: `Photo booth rental in ${city.name} — SnapWrap`,
        description: `Compare ${found.rows.length} photo booth businesses in ${city.name}, read ratings and request your date.`,
        alternates: { canonical: `${SITE_URL}/explore/${city.slug}` },
    };
}

export default async function CityPage({ params }: { params: Promise<{ city: string }> }) {
    const { city: slug } = await params;
    const found = await operatorsIn(slug);
    // Thin pages hurt ranking: with too few businesses the page does not exist
    if (!found || found.rows.length < MIN_OPERATORS) notFound();
    const { city, rows } = found;

    return (
        <div className="min-h-screen bg-[#0B0B0C] text-[#F4F2EC]">
            <header className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5">
                <Link href="/" className="flex items-center gap-2.5 text-[17px] font-semibold tracking-tight"><Logo size={28} /> SnapWrap</Link>
                <Link href="/signup" className="rounded-full bg-[#D4FF3A] px-4 py-2 text-sm font-semibold text-[#0B0B0C]">List your booth</Link>
            </header>
            <main className="mx-auto max-w-6xl px-5 pb-24 pt-10">
                <nav className="text-sm text-[#F4F2EC]/50"><Link href="/explore" className="underline">All photo booths</Link> / {city.name}</nav>
                <h1 className="mt-3 max-w-2xl text-4xl font-semibold tracking-tight sm:text-5xl">Photo booth rental in {city.name}</h1>
                <p className="mt-3 max-w-xl text-[#F4F2EC]/60">
                    {rows.length} photo booth businesses serve {city.name}. Open a profile to see their work and packages, then request your date.
                </p>
                <p className="mt-3 text-xs text-[#F4F2EC]/40">Star ratings come from testimonials each business shows on its own page.</p>
                <OperatorGrid rows={rows} />

                <section className="mt-16 max-w-2xl">
                    <h2 className="text-xl font-semibold">Before you book</h2>
                    <ul className="mt-3 list-disc space-y-2 pl-5 text-[#F4F2EC]/65">
                        <li>Ask for the hours included, the prints per guest, and whether there is a travel fee outside {city.name}.</li>
                        <li>Check recent event photos on the profile to see print quality and backdrops.</li>
                        <li>Confirm the date early. Weekends and December fill up first.</li>
                    </ul>
                </section>
            </main>
        </div>
    );
}
