import Link from 'next/link';
import { CalendarCheck, MapPin, Star } from 'lucide-react';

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


/** Card grid of directory businesses, shared by /explore and the city pages. */
export default function OperatorGrid({ rows }: { rows: OperatorRow[] }) {
    return (
        <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        {rows.map((r) => (
                            <li key={r.username} className="min-w-0">
                                <Link href={`/u/${r.username}?src=explore`} className="group flex h-full min-w-0 flex-col rounded-3xl border border-white/10 bg-white/[0.03] p-5 transition-[transform,border-color] duration-200 hover:-translate-y-0.5 hover:border-white/25">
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
    );
}
