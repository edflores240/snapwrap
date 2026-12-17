// supabase-js drops to "signed out" when it cannot refresh a sign-in for lack of internet, although the sign-in
// is still stored. In the desktop app the stored one keeps counting until there is a connection to check it.
import type { SupabaseClient, Session } from '@supabase/supabase-js';

export function withOfflineSession(client: SupabaseClient) {
    const auth = client.auth;
    const stored = (): Session | null => {
        try {
            const s = JSON.parse(localStorage.getItem((auth as unknown as { storageKey: string }).storageKey) ?? 'null') as Session | null;
            return s?.user ? s : null;
        } catch { return null; }
    };
    const unreachable = (error: { name?: string } | null) => navigator.onLine === false || error?.name === 'AuthRetryableFetchError';

    const getSession = auth.getSession.bind(auth);
    auth.getSession = (async () => {
        const kept = stored();
        // With the network off, do not wait through the refresh retries
        if (kept && navigator.onLine === false) return { data: { session: kept }, error: null };
        const result = await getSession();
        return !result.data.session && kept && unreachable(result.error) ? { data: { session: kept }, error: null } : result;
    }) as typeof auth.getSession;

    const getUser = auth.getUser.bind(auth);
    auth.getUser = (async (jwt?: string) => {
        const kept = stored();
        if (kept && navigator.onLine === false) return { data: { user: kept.user }, error: null };
        const result = await getUser(jwt);
        return !result.data.user && kept && unreachable(result.error) ? { data: { user: kept.user }, error: null } : result;
    }) as typeof auth.getUser;
}
