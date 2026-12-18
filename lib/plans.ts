// Free, event pass and Pro. The limits are enforced by the database
// (supabase/migrations/20261219000000_plans_promos_referrals.sql); the numbers here are for showing them.
import { supabase } from './supabase';
import { PRICE, peso } from './pricing';

export { PRICE, peso };
export type PlanName = 'free' | 'pro' | 'business';

/** How someone pays today: they message, pay by GCash, and the plan is recorded in superadmin */
export const UPGRADE_CONTACT = { email: 'edflores240@gmail.com', phone: '09480285798', instagram: 'eddyjayflores' };

export const PLANS = [
    { id: 'free' as PlanName, name: 'Free', price: peso(0), priceMonthly: 0, description: 'Try it out', cta: 'Get started free', stripePriceId: null,
      features: ['2 events in total', '30 photos per event', 'Booth, QR downloads, gallery and phone camera', 'Your public page'] },
    { id: 'pro' as PlanName, name: 'Pro', price: peso(PRICE.pro), priceMonthly: PRICE.pro, description: 'For active operators', cta: 'Get Pro', stripePriceId: null,
      features: ['Unlimited events', '1,000 photos per event', 'Guest camera', 'Bookings and a place in Explore', 'No SnapWrap branding'] },
];

export const getPlanLabel = (status: string) => ({ free: 'Free', pro: 'Pro', business: 'Business' } as Record<string, string>)[status] || 'Free';

export interface Payment { at: string; kind: 'pro' | 'pro_year' | 'pass' | 'lifetime'; quantity: number; amount: number; discount: number }
export interface Billing {
    plan: PlanName; plan_until: string | null;
    /** null when there is no limit */
    events_left: number | null;
    passes_unused: number; discount: number; payments: Payment[];
}
export interface EventPlan { paid: boolean; limit: number | null; used: number; left: number | null; pass_until: string | null }

async function call<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
    const { data, error } = await supabase.rpc(fn, args);
    if (error) throw error;
    return data as T;
}
/** These answer null when offline or before the migration is applied: then nothing is limited or shown */
const quietly = <T,>(p: Promise<T>) => p.catch(() => null);

export const myPlan = () => quietly(call<Billing>('my_plan'));
export const eventPlan = (eventId: string) => quietly(call<EventPlan>('event_plan', { p_event: eventId }));
export const startEventPass = (eventId: string) => call<string>('use_event_pass', { p_event: eventId });
export const redeemPromo = (code: string) => call<{ kind: 'pro_days' | 'event_pass' | 'discount'; amount: number }>('redeem_promo', { p_code: code });
/** Founders Lifetime places left; null when offline or before the migration */
export const foundersLeft = () => quietly(call<number>('founders_left'));
export const myReferral = () => quietly(call<{ code: string; joined: number; rewarded: number }>('my_referral'));
export const claimReferral = (code: string) => call<boolean>('claim_referral', { p_code: code });

export const REFERRAL_CODE_KEY = 'sw-invited-by';

export function planError(error: unknown): string | null {
    const message = (error as { message?: string } | null)?.message ?? '';
    if (message.includes('plan_event_limit')) return 'You have used both free events. Get an event pass or Pro to make another.';
    if (message.includes('plan_photo_limit')) return 'This event has reached its photo limit.';
    return null;
}
