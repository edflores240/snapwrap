import { createClient } from '@supabase/supabase-js';
import { CITIES, MIN_OPERATORS, matchesCity, type City } from '@/lib/cities';

export interface ListedOperator { username: string; location: string | null; created_at: string }

/** Directory-listed businesses (public fields only). An unapplied migration or a network error gives an empty list. */
export async function listedOperators(): Promise<ListedOperator[]> {
    try {
        const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
        const { data, error } = await supabase.rpc('directory_sitemap');
        return error ? [] : ((data ?? []) as ListedOperator[]);
    } catch {
        return [];
    }
}

/** Cities that have enough listed operators to deserve a page, with their counts. */
export function citiesWithOperators(ops: ListedOperator[]): { city: City; count: number }[] {
    return CITIES
        .map((city) => ({ city, count: ops.filter((o) => matchesCity(o.location, city)).length }))
        .filter((x) => x.count >= MIN_OPERATORS);
}
