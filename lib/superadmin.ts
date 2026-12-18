// Everything the superadmin pages ask the database. Each function checks on the database side that the
// caller is a superadmin (supabase/migrations/20261218000000_superadmin.sql); the page is not the protection.
import { supabase } from './supabase';
import type { Billing, PlanName } from './plans';

export interface Overview {
    accounts: number; new_accounts: number; paid: number; suspended: number;
    events: number; active_events: number; photos: number; new_photos: number; bookings: number;
}
export interface AccountRow {
    id: string; email: string; username: string; business_name: string | null; plan: PlanName; plan_until: string | null;
    created_at: string; last_sign_in_at: string | null; events: number; photos: number;
    suspended: boolean; is_admin: boolean; total: number;
}
export interface AccountEvent { id: string; name: string; slug: string; date: string | null; is_active: boolean; locked: boolean; lock_reason: string | null; photos: number }
export interface AccountPhoto { id: string; image_url: string; thumb_url: string | null; event: string; created_at: string }
export interface Account extends Omit<AccountRow, 'events' | 'photos' | 'total'> {
    suspended_reason: string | null; suspended_at: string | null;
    events: AccountEvent[]; photos: AccountPhoto[]; photo_total: number;
}
export interface Activity { at: string; admin_email: string | null; action: string; target: string; detail: string | null }

export const PAGE_SIZE = 50;

async function call<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
    const { data, error } = await supabase.rpc(fn, args);
    if (error) throw error;
    return data as T;
}

/** The migration has not been applied to this database yet */
export const notSetUp = (error: unknown) => (error as { code?: string } | null)?.code === 'PGRST202';
export const message = (error: unknown) => (error as { message?: string } | null)?.message || 'Something went wrong. Try again.';

export const isPlatformAdmin = () => call<boolean>('is_platform_admin');
export const overview = () => call<Overview>('admin_overview');
export const accounts = (search: string, offset: number) => call<AccountRow[]>('admin_accounts', { p_search: search, p_limit: PAGE_SIZE, p_offset: offset });
export const account = (id: string, photoOffset = 0) => call<Account | null>('admin_account', { p_user: id, p_photo_offset: photoOffset });
export const activity = () => call<Activity[]>('admin_activity', { p_limit: 200 });
export const setPlan = (id: string, plan: PlanName, until: string | null) => call<void>('admin_set_plan', { p_user: id, p_plan: plan, p_until: until });
export const setSuspended = (id: string, suspended: boolean, reason: string) => call<void>('admin_set_suspended', { p_user: id, p_suspended: suspended, p_reason: reason || null });
export const setEventLocked = (id: string, locked: boolean, reason: string) => call<void>('admin_set_event_locked', { p_event: id, p_locked: locked, p_reason: reason || null });

/** Removes the photo, then its files. Returns false if the photo went but its files could not be deleted. */
export async function removePhoto(id: string, reason: string): Promise<boolean> {
    const paths = await call<string[]>('admin_remove_photo', { p_photo: id, p_reason: reason || null });
    if (!paths.length) return true;
    const { data, error } = await supabase.storage.from('booth-photos').remove(paths);
    return !error && (data?.length ?? 0) > 0;
}

export interface Promo { code: string; kind: 'pro_days' | 'event_pass' | 'discount'; amount: number; max_uses: number | null; uses: number; used_by: string | null; expires_at: string | null; active: boolean }
export interface Referral { referrer: string; referred: string; at: string; rewarded: boolean }

export const billing = (id: string) => call<Billing>('admin_billing', { p_user: id });
export const recordPayment = (id: string, kind: 'pro' | 'pro_year' | 'pass' | 'lifetime', quantity: number) => call<number>('admin_record_payment', { p_user: id, p_kind: kind, p_quantity: quantity });
export const promos = () => call<Promo[]>('admin_promos');
export const createPromo = (p: { code: string; kind: Promo['kind']; amount: number; maxUses: number | null; expires: string | null }) =>
    call<void>('admin_promo_create', { p_code: p.code, p_kind: p.kind, p_amount: p.amount, p_max_uses: p.maxUses, p_expires: p.expires });
export const setPromoActive = (code: string, active: boolean) => call<void>('admin_promo_set_active', { p_code: code, p_active: active });
export const referrals = () => call<Referral[]>('admin_referrals');
