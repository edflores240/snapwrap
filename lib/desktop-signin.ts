import { createClient } from '@supabase/supabase-js';
import type { OAuthProvider } from './oauth';
import { getDesktop } from './desktop';

/**
 * Sign in with Google or Facebook from the desktop app. The provider's page opens in the person's browser;
 * this client keeps the secret half of the exchange (PKCE) on this computer, so only this app can finish the sign-in.
 * Both halves use the same storage as the rest of the site, so the session is there once the page reloads.
 */
const client = () => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { flowType: 'pkce', detectSessionInUrl: false, autoRefreshToken: false, persistSession: true },
});

/** Opens the browser. Returns a message to show when it could not, null when it is open. */
export async function startBrowserSignIn(provider: OAuthProvider): Promise<string | null> {
    const signIn = getDesktop()?.signIn;
    if (!signIn) return 'Signing in with this needs the latest SnapWrap Booth app.';
    const { data, error } = await client().auth.signInWithOAuth({
        provider,
        options: { redirectTo: `${window.location.origin}/auth/desktop`, skipBrowserRedirect: true },
    });
    if (error || !data.url) return 'Could not start the sign-in. Please try again.';
    const opened = await signIn.open(data.url);
    return opened.ok ? null : 'Could not open your browser. Please try again.';
}

/** Trades the code from the browser for a session. Returns a message when it did not work, null when signed in. */
export async function finishBrowserSignIn(code: string): Promise<string | null> {
    const { error } = await client().auth.exchangeCodeForSession(code);
    return error ? 'The sign-in could not be completed. Please try again.' : null;
}
