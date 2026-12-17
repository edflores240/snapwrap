import { createClient } from '@supabase/supabase-js';
import { offlineFetch } from './local/answer';
import { loadCopy, saveCopy } from './local/copy';
import { noteSource } from './local/source';
import { withOfflineSession } from './local/session';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error('Missing Supabase environment variables');
}

// Browser / client-side singleton (uses anon key, respects user session)
// In the desktop app, reads that cannot reach the server are answered from the copy saved on the computer
const desktopFetch = offlineFetch({
  network: (input, init) => fetch(input, init), load: loadCopy, onSource: noteSource,
  save: async (copy) => { await saveCopy(copy); window.dispatchEvent(new Event('sw-pending')); },
});
const isDesktop = () => typeof window !== 'undefined' && !!(window as { snapwrapDesktop?: unknown }).snapwrapDesktop;

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  global: { fetch: (input, init) => (isDesktop() ? desktopFetch(input, init) : fetch(input, init)) },
});
if (isDesktop()) withOfflineSession(supabase);

// Server-side client using the service role key — bypasses RLS.
// Only use in API route handlers (never expose to the browser).
export function createServerClient() {
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceKey) {
    throw new Error('Missing SUPABASE_SERVICE_ROLE_KEY environment variable');
  }
  return createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false },
  });
}

