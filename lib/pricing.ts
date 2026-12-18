// What each plan costs and what it includes. No database or browser code here, so a test can read it.
// The same prices are in supabase/migrations/20261220000000_pricing_ladder_founders.sql (a test keeps them equal).

export const PRICE = { pass: 299, pro: 799, proYear: 7990, lifetime: 14999 } as const;
/** How many Founders Lifetime places there are in all */
export const FOUNDERS_CAP = 50;

export const peso = (n: number) => `\u20b1${n.toLocaleString('en-PH')}`;

/** What paying for a year saves against twelve single months */
export const YEAR_SAVING = PRICE.pro * 12 - PRICE.proYear;

/** What can be bought. 'pro' is a month, 'pro_year' a year. */
export type PaidKind = 'pro' | 'pro_year' | 'pass' | 'lifetime';
export const KIND_LABEL: Record<PaidKind, string> = { pro: 'month of Pro', pro_year: 'year of Pro', pass: 'event pass', lifetime: 'Founders Lifetime' };

export type LadderId = 'free' | 'pass' | 'pro' | 'lifetime';
export interface Tier { id: LadderId; name: string; price: string; per: string; note?: string; features: string[]; highlight?: boolean }

// Only things that exist today. Add a line here when its feature ships, not before.
export const LADDER: Tier[] = [
    { id: 'free', name: 'Free', price: peso(0), per: '', note: 'To try SnapWrap and run a small event',
      features: ['2 events in total', '30 photos per event', 'Booth, QR downloads, gallery and phone camera', 'Your public page', 'SnapWrap branding on the booth'] },
    { id: 'pass', name: 'Event pass', price: peso(PRICE.pass), per: ' per event', note: 'One event, no subscription',
      features: ['One more event', '500 photos and the guest camera for 3 days', 'No SnapWrap branding'] },
    { id: 'pro', name: 'Pro', price: peso(PRICE.pro), per: ' a month', note: `Or ${peso(PRICE.proYear)} a year (save ${peso(YEAR_SAVING)})`, highlight: true,
      features: ['Unlimited events', '1,000 photos per event', 'Guest camera', 'Bookings and a place in Explore', 'No SnapWrap branding'] },
    { id: 'lifetime', name: 'Founders Lifetime', price: peso(PRICE.lifetime), per: ' once', note: `First ${FOUNDERS_CAP} accounts only`,
      features: ['Everything in Pro, with no monthly payment', 'For as long as SnapWrap is offered', 'One payment, no renewal'] },
];

/** The rules of the free plan, in plain words: shown next to the plans so nobody is surprised */
export const FREE_RULES = [
    'You get 2 events for the life of your account. Deleting an event does not give the place back.',
    'Each event keeps up to 30 photos. A photo that would be number 31 is not saved.',
    'The guest camera comes with an event pass or Pro. Bookings come with Pro.',
    'One free allowance per person or business. Extra accounts made to get more free events may be closed.',
    'Your public page stays free. It shows a small "Made with SnapWrap" note and is not listed in Explore until you are on Pro.',
];
