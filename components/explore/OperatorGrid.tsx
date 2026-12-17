import Link from 'next/link';
import { ArrowUpRight, CalendarCheck, MapPin, Star } from 'lucide-react';
import { serif } from './ExploreShell';

export interface OperatorRow {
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

/** Each business chooses its colour; anything that is not a plain hex colour is ignored */
const accentOf = (c: string | null) => (c && /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(c) ? c : '#D4FF3A');

function Card({ r, wide }: { r: OperatorRow; wide: boolean }) {
    const name = r.business_name || r.username;
    const accent = accentOf(r.accent_color);
    return (
        <Link href={`/u/${r.username}?src=explore`} className="group flex h-full min-w-0 flex-col overflow-hidden rounded-[2rem] bg-white shadow-[0_24px_50px_-35px_rgba(40,32,16,0.55)] transition-[transform,box-shadow] duration-300 hover:-translate-y-1 hover:shadow-[0_34px_60px_-30px_rgba(40,32,16,0.55)]">
            <div className={`relative overflow-hidden bg-[#161618] ${wide ? 'h-56' : 'h-40'}`}>
                <div className="absolute inset-0 opacity-90" style={{ background: `radial-gradient(120% 140% at 85% 0%, ${accent}, transparent 62%)` }} />
                <span aria-hidden className={`${serif.className} absolute -bottom-10 right-5 text-[12rem] italic leading-none text-white/15 transition-transform duration-500 group-hover:-translate-y-2`}>{name.charAt(0).toUpperCase()}</span>
                <span className="absolute bottom-5 left-6 flex h-16 w-16 items-center justify-center overflow-hidden rounded-2xl bg-white text-2xl font-bold text-[#0B0B0C]">
                    {r.logo_url
                        // eslint-disable-next-line @next/next/no-img-element
                        ? <img src={r.logo_url} alt="" className="h-full w-full object-cover" />
                        : name.charAt(0).toUpperCase()}
                </span>
                {r.booking_enabled && <span className="absolute right-4 top-4 flex items-center gap-1 rounded-full bg-[#D4FF3A] px-3 py-1.5 text-xs font-semibold text-[#0B0B0C]"><CalendarCheck className="h-3.5 w-3.5" />Takes date requests</span>}
            </div>
            <div className="flex flex-1 flex-col p-6">
                <h3 className={`${serif.className} break-words text-3xl leading-none`}>{name}</h3>
                {r.location && <p className="mt-2 flex items-center gap-1 text-sm text-[#0B0B0C]/55"><MapPin className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{r.location}</span></p>}
                {r.bio && <p className="mt-4 line-clamp-3 max-w-lg text-sm leading-relaxed text-[#0B0B0C]/65">{r.bio}</p>}
                <div className="mt-auto flex items-center justify-between gap-3 pt-6 text-sm">
                    {r.rating_count > 0 && r.rating_avg != null ? (
                        <span className="flex items-center gap-2"><Stars value={r.rating_avg} /><span className="font-semibold">{r.rating_avg}</span><span className="text-[#0B0B0C]/45">({r.rating_count})</span></span>
                    ) : <span className="text-[#0B0B0C]/45">No reviews yet</span>}
                    <span className="flex items-center gap-1 font-semibold">View page <ArrowUpRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" /></span>
                </div>
            </div>
        </Link>
    );
}

/** Card grid of directory businesses, shared by /explore and the city pages. A short list is filled out with an open spot. */
export default function OperatorGrid({ rows, openSpot = false }: { rows: OperatorRow[]; openSpot?: boolean }) {
    const invite = openSpot && rows.length < 3;
    const wide = rows.length === 1;
    return (
        <ul className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {rows.map((r) => <li key={r.username} className={`min-w-0 ${wide ? 'lg:col-span-2' : ''}`}><Card r={r} wide={wide} /></li>)}
            {invite && (
                <li className="min-w-0">
                    <Link href="/signup" className="flex h-full min-h-64 flex-col justify-end rounded-[2rem] border-2 border-dashed border-black/15 p-7 transition-colors hover:border-black/40 hover:bg-white/60">
                        <span className={`${serif.className} text-3xl leading-none`}>Your booth could be here</span>
                        <span className="mt-3 text-sm leading-relaxed text-[#0B0B0C]/60">Make your page and choose to be listed.</span>
                        <span className="mt-5 flex items-center gap-1 text-sm font-semibold">List your booth <ArrowUpRight className="h-4 w-4" /></span>
                    </Link>
                </li>
            )}
        </ul>
    );
}
