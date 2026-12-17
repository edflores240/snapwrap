/**
 * Sign-in with Google and Facebook: the parts with no page or server in them.
 * No imports, so the tests can load this file as it is.
 */
export type OAuthProvider = 'google' | 'facebook';

export const PROVIDER_NAMES: Record<OAuthProvider, string> = { google: 'Google', facebook: 'Facebook' };

/** Which buttons to show, read from Supabase's public /auth/v1/settings answer */
export function enabledProviders(settings: unknown): OAuthProvider[] {
    const external = (settings as { external?: Record<string, unknown> } | null)?.external;
    return (['google', 'facebook'] as const).filter((p) => external?.[p] === true);
}

/**
 * What to tell someone who came back from Google or Facebook without being signed in, or null.
 * The messages are fixed: anyone can put their own text in the address bar.
 */
export function oauthError(search: string, hash: string): string | null {
    for (const part of [search, hash]) {
        const params = new URLSearchParams(part.replace(/^[?#]/, ''));
        const error = params.get('error');
        if (!error) continue;
        if (error === 'access_denied') return 'Sign-in was cancelled.';
        if (/email from external provider/i.test(params.get('error_description') ?? '')) {
            return 'That account did not share an email address. Please sign up with your email instead.';
        }
        return 'Sign-in did not finish. Please try again, or use your email.';
    }
    return null;
}

/** Whether to ask for the current password before changing it. Accounts made with Google or Facebook start without one. */
export function hasPassword(user: { identities?: { provider: string }[] | null; user_metadata?: Record<string, unknown> | null }): boolean {
    if (user.user_metadata?.has_password === true) return true;
    const identities = user.identities;
    if (!identities?.length) return true;
    return identities.some((i) => i.provider === 'email');
}
