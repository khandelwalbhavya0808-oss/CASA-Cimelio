/**
 * Browser Supabase client. Only public values live here: the project URL and the anon key
 * (designed to be public; Row Level Security decides what any session can read or write).
 * Production gets them from the page the Worker serves; `vite dev` falls back to VITE_* vars.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { readInlineJson } from './inline';

interface PublicConfig {
  supabaseUrl?: string;
  supabaseAnonKey?: string;
}

const inline = readInlineJson<PublicConfig>('cc-config');
const url = inline?.supabaseUrl || import.meta.env.VITE_SUPABASE_URL;
const anonKey = inline?.supabaseAnonKey || import.meta.env.VITE_SUPABASE_ANON_KEY;

export const supabase: SupabaseClient | null =
  url && anonKey
    ? createClient(url, anonKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: false,
          storageKey: 'cc-auth',
        },
      })
    : null;

export function requireSupabase(): SupabaseClient {
  if (!supabase) throw new Error('Supabase is not configured');
  return supabase;
}
