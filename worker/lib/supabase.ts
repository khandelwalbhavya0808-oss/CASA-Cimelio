/**
 * Supabase clients for the Worker.
 *  - serviceClient: bypasses RLS. Used only for service-only workflows
 *    (create_order, payment capture, outbox, rate limits, forms).
 *  - userClient: carries the caller's own JWT, so RLS and is_admin() apply exactly as they
 *    would for the browser. Admin routes use this, never the service role.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Env } from '../env';

const TIMEOUT_MS = 8000;

/** Every DB call gets a deadline; a hung upstream must not hold the request open. */
const timedFetch: typeof fetch = (input, init) => {
  const signal = init?.signal
    ? AbortSignal.any([init.signal, AbortSignal.timeout(TIMEOUT_MS)])
    : AbortSignal.timeout(TIMEOUT_MS);
  return fetch(input, { ...init, signal });
};

const baseOptions = {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  global: { fetch: timedFetch },
} as const;

let cachedService: { key: string; client: SupabaseClient } | null = null;

export function serviceClient(env: Env): SupabaseClient {
  if (cachedService?.key !== env.SUPABASE_SERVICE_ROLE_KEY) {
    cachedService = {
      key: env.SUPABASE_SERVICE_ROLE_KEY,
      client: createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, baseOptions),
    };
  }
  return cachedService.client;
}

export function anonClient(env: Env): SupabaseClient {
  return createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, baseOptions);
}

export function userClient(env: Env, accessToken: string): SupabaseClient {
  return createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
    ...baseOptions,
    global: { ...baseOptions.global, headers: { Authorization: `Bearer ${accessToken}` } },
  });
}
