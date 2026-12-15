/**
 * Cities that can get their own /explore/[city] page. A city page is only published when at least
 * MIN_OPERATORS directory-listed businesses match it, so no page is ever empty.
 * Locations are free text, so each city lists the spellings people actually type.
 */
export interface City { slug: string; name: string; aliases: string[] }

export const MIN_OPERATORS = 3;

const c = (name: string, aliases: string[] = [], slug?: string): City => ({
    slug: slug ?? name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
    name,
    aliases: [name.toLowerCase(), ...aliases.map((a) => a.toLowerCase())],
});

export const CITIES: City[] = [
    c('Manila', ['metro manila', 'ncr']),
    c('Quezon City', ['qc']),
    c('Makati'),
    c('Pasig'),
    c('Taguig', ['bgc', 'bonifacio global city']),
    c('Mandaluyong'),
    c('Caloocan'),
    c('Parañaque', ['paranaque']),
    c('Las Piñas', ['las pinas']),
    c('Muntinlupa', ['alabang']),
    c('Marikina'),
    c('Pasay'),
    c('San Juan'),
    c('Valenzuela'),
    c('Antipolo'),
    c('Cavite', ['bacoor', 'dasmariñas', 'dasmarinas', 'imus', 'tagaytay']),
    c('Laguna', ['santa rosa', 'calamba', 'san pedro', 'biñan', 'binan']),
    c('Batangas'),
    c('Bulacan', ['malolos', 'meycauayan']),
    c('Pampanga', ['angeles', 'san fernando']),
    c('Cebu', ['cebu city', 'mandaue', 'lapu-lapu']),
    c('Davao', ['davao city']),
    c('Iloilo', ['iloilo city']),
    c('Bacolod'),
    c('Cagayan de Oro', ['cdo']),
    c('Baguio'),
    c('Zamboanga'),
    c('General Santos', ['gensan']),
    c('Dumaguete'),
    c('Naga'),
];

export function findCity(slug: string): City | undefined {
    return CITIES.find((x) => x.slug === slug);
}

export function matchesCity(location: string | null | undefined, city: City): boolean {
    const loc = (location ?? '').toLowerCase();
    return loc !== '' && city.aliases.some((a) => loc.includes(a));
}
