'use client';

import Image from 'next/image';
import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { externalHref, resolveCustomLinkHref, type CustomLink, type ServicePackage, type Testimonial } from '@/lib/auth';
import type { Layouts, SectionId } from '@/lib/themes';
import s from './profile.module.css';

export interface PortfolioItem {
    id: string;
    name: string;
    slug: string;
    date: string;
    thumbnail: string | null;
}

export interface PageData {
    name: string;
    username: string;
    bio: string | null;
    location: string | null;
    website: string | null;
    logoUrl: string | null;
    services: ServicePackage[];
    testimonials: Testimonial[];
    customLinks: CustomLink[];
    portfolio: PortfolioItem[];
}

export interface SectionProps {
    data: PageData;
    layouts: Layouts;
    bookingOpen: boolean;
}

export function BrandMark({ name, logoUrl }: { name: string; logoUrl: string | null }) {
    // eslint-disable-next-line @next/next/no-img-element
    return logoUrl ? <img src={logoUrl} alt="" className={s.logo} /> : <span className={s.logo}>{name.charAt(0).toUpperCase()}</span>;
}

/** The main button: book online when the business takes bookings, otherwise jump to contact. */
function BookButton({ username, bookingOpen, serviceId, label }: { username: string; bookingOpen: boolean; serviceId?: string; label: string }) {
    if (!bookingOpen) return <a href="#contact" className={s.btn}>{label}</a>;
    const query = serviceId ? `?service=${encodeURIComponent(serviceId)}` : '';
    return <Link href={`/u/${username}/book${query}`} className={s.btn}>{label}</Link>;
}

function Strip({ photos }: { photos: string[] }) {
    return (
        <div className={s.strip}>
            {[0, 1, 2].map((i) => (
                <span key={i} className={s.frame}>
                    {photos.length > 0 && <Image src={photos[i % photos.length]} alt="" fill sizes="190px" />}
                </span>
            ))}
        </div>
    );
}

function Hero({ data, layouts, bookingOpen }: SectionProps) {
    const { name, bio, location, portfolio, services, username } = data;
    const photos = portfolio.flatMap((p) => (p.thumbnail ? [p.thumbnail] : []));
    const words = name.trim().split(/\s+/);
    const split = Math.ceil(words.length / 2);
    const titleClass = name.length > 22 ? s.titleLong : s.title;

    const copy = (
        <div>
            <span className={s.kicker}>Photo booth{location ? ` · ${location}` : ''}</span>
            <h1 className={titleClass}>
                {words.slice(0, split).join(' ')}
                {words.length > 1 && <> <em>{words.slice(split).join(' ')}</em></>}
            </h1>
            {bio && <p className={s.lead}>{bio}</p>}
            <div className={s.actions}>
                <BookButton username={username} bookingOpen={bookingOpen} label={bookingOpen ? 'Check my date' : 'Get in touch'} />
                {services.length > 0 && <a href="#packages" className={`${s.btn} ${s.ghost}`}>See packages</a>}
            </div>
        </div>
    );

    if (layouts.hero === 'full') {
        return (
            <header className={s.wrap} id="hero">
                <div className={`${s.hero} ${s.full}`}>
                    {photos[0] && <Image src={photos[0]} alt="" fill priority sizes="(max-width: 1180px) 100vw, 1180px" />}
                    {copy}
                </div>
            </header>
        );
    }
    return (
        <header className={`${s.wrap} ${s.hero} ${layouts.hero === 'center' ? s.center : s.split}`} id="hero">
            {copy}
            <div className={s.strips} aria-hidden="true">
                <Strip photos={photos.slice(0, 3)} />
                <Strip photos={photos.length > 3 ? photos.slice(3) : [...photos].reverse()} />
            </div>
        </header>
    );
}

const EVENT_DATE_FMT = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

function formatEventDate(value: string): string {
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
    if (!match) return '';
    const d = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
    return Number.isNaN(d.getTime()) ? '' : EVENT_DATE_FMT.format(d);
}

function Gallery({ data, layouts }: SectionProps) {
    const items = data.portfolio.filter((p) => p.thumbnail);
    if (items.length === 0) return null;
    const layout = layouts.gallery === 'grid' ? s.grid3 : layouts.gallery === 'reel' ? s.reel : s.mosaic;
    return (
        <section className={s.section} id="gallery">
            <div className={s.wrap}>
                <div className={s.head}><h2>Recent events</h2></div>
                <div className={layout}>
                    {items.map((item) => {
                        const dateLabel = item.date ? formatEventDate(item.date) : '';
                        return (
                            <Link key={item.id} href={`/e/${item.slug}/gallery`} className={s.tile}>
                                <div className={s.tileMedia}>
                                    <Image src={item.thumbnail!} alt={item.name} fill sizes="(max-width: 560px) 50vw, 33vw" />
                                </div>
                                <div className={s.tileBody}>
                                    <div className={s.tileInfo}>
                                        <span className={s.tileTitle}>{item.name}</span>
                                        {dateLabel && <span className={s.tileDate}>{dateLabel}</span>}
                                    </div>
                                    <span className={s.tileGo} aria-hidden="true"><ArrowUpRight size={15} /></span>
                                </div>
                            </Link>
                        );
                    })}
                </div>
            </div>
        </section>
    );
}

function Packages({ data, layouts, bookingOpen }: SectionProps) {
    const { services, username } = data;
    if (services.length === 0) return null;
    const cards = layouts.packages !== 'list';
    const featured = cards && services.length > 1 ? Math.floor((services.length - 1) / 2) : -1;
    return (
        <section className={s.section} id="packages">
            <div className={s.wrap}>
                <div className={s.head}><h2>Packages</h2></div>
                <div className={cards ? s.cards : s.list}>
                    {services.map((pkg, i) => (
                        <article key={pkg.id ?? i} className={`${s.pack} ${i === featured ? s.featured : ''}`}>
                            <div>
                                <h3>{pkg.title}</h3>
                                {pkg.description && <p className={s.desc}>{pkg.description}</p>}
                            </div>
                            {pkg.price && <p className={s.price}>{pkg.price}</p>}
                            {cards && (pkg.features?.length ?? 0) > 0 && (
                                <ul className={s.features}>{pkg.features.map((f, j) => <li key={j}>{f}</li>)}</ul>
                            )}
                            <BookButton username={username} bookingOpen={bookingOpen} serviceId={pkg.id} label="Book" />
                        </article>
                    ))}
                </div>
            </div>
        </section>
    );
}

function stars(rating: number | undefined) {
    const n = Math.min(5, Math.max(0, Math.round(rating ?? 0)));
    return n ? <span className={s.stars} role="img" aria-label={`${n} out of 5 stars`}>{'★'.repeat(n)}</span> : null;
}

function Reviews({ data, layouts }: SectionProps) {
    const { testimonials, username } = data;
    const [first] = testimonials;
    const byline = (t: Testimonial) => [t.author, t.role, t.company].filter(Boolean).join(' · ');
    return (
        <section className={s.section} id="reviews">
            <div className={s.wrap}>
                <div className={s.head}><h2>Reviews</h2></div>
                {first && (layouts.reviews === 'quote' && testimonials.length === 1 ? (
                    <figure style={{ margin: 0 }}>
                        {stars(first.rating)}
                        <blockquote className={s.quote} style={{ margin: 0 }}>“{first.text}”</blockquote>
                        <figcaption className={s.who}>{byline(first)}</figcaption>
                    </figure>
                ) : (
                    <>
                        {layouts.reviews === 'quote' && (
                            <figure style={{ margin: '0 0 36px' }}>
                                {stars(first.rating)}
                                <blockquote className={s.quote} style={{ margin: 0 }}>“{first.text}”</blockquote>
                                <figcaption className={s.who}>{byline(first)}</figcaption>
                            </figure>
                        )}
                        <div className={s.cards}>
                            {testimonials.slice(layouts.reviews === 'quote' ? 1 : 0).map((t, i) => (
                                <figure key={t.id ?? i} className={s.review} style={{ margin: 0 }}>
                                    {stars(t.rating)}
                                    <blockquote style={{ margin: '8px 0 0' }}>{t.text}</blockquote>
                                    <figcaption className={s.who}>{byline(t)}</figcaption>
                                </figure>
                            ))}
                        </div>
                    </>
                ))}
                <div className={s.reviewRow}>
                    <span>{first ? 'Booked us before?' : 'No reviews yet. Booked us before?'}</span>
                    <Link href={`/u/${username}/review`} className={`${s.btn} ${s.ghost}`}>Leave a review</Link>
                </div>
            </div>
        </section>
    );
}

const STEPS = [
    ['Pick your package', 'Choose what fits your event and send us your date.'],
    ['We set up', 'We arrive early and have the booth ready before your guests.'],
    ['Guests shine', 'Strike a pose, grab a prop and take home the moment.'],
    ['Get your gallery', 'Your photos are shared online to download and keep.'],
];

function HowItWorks() {
    return (
        <section className={s.section} id="how">
            <div className={s.wrap}>
                <div className={s.head}><h2>How it works</h2></div>
                <div className={s.steps}>
                    {STEPS.map(([title, body]) => (
                        <div key={title} className={s.step}><h3>{title}</h3><p>{body}</p></div>
                    ))}
                </div>
            </div>
        </section>
    );
}

function Contact({ data, bookingOpen }: SectionProps) {
    const { customLinks, website, username } = data;
    const links = customLinks
        .filter((l) => l.url?.trim())
        .map((l) => ({ key: l.id, label: l.label || l.icon, href: resolveCustomLinkHref(l.icon, l.url) }));
    if (website && !customLinks.some((l) => l.icon === 'website')) links.push({ key: 'site', label: 'Website', href: externalHref(website) });
    return (
        <section className={`${s.section} ${s.contact}`} id="contact">
            <div className={s.wrap}>
                <h2>Save your date</h2>
                <p>Tell us about your event and we’ll take it from there.</p>
                <div className={s.actions}>
                    {bookingOpen && <BookButton username={username} bookingOpen label="Book now" />}
                    {links.map((l) => (
                        <a key={l.key} href={l.href} target="_blank" rel="noopener noreferrer" className={`${s.btn} ${s.ghost}`}>{l.label}</a>
                    ))}
                </div>
            </div>
        </section>
    );
}

export const SECTION_COMPONENTS: Record<SectionId, (props: SectionProps) => React.ReactNode> = {
    hero: Hero,
    gallery: Gallery,
    packages: Packages,
    reviews: Reviews,
    how: HowItWorks,
    contact: Contact,
};
