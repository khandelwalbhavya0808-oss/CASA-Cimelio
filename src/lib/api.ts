/**
 * Calls the Worker's /api. Errors arrive as {error:{code,message}}; the message is already
 * written for patrons (internals stay in the Worker logs), so the UI can show it as-is.
 */
import { supabase } from './supabase';

export class ApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status: number
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

const NETWORK_MESSAGE = 'We could not reach the atelier. Please check your connection and try again.';

export async function accessToken(): Promise<string | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

export async function api<T>(
  path: string,
  init: { method?: 'GET' | 'POST'; body?: unknown; auth?: boolean; signal?: AbortSignal } = {}
): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (init.body !== undefined) headers['Content-Type'] = 'application/json';
  if (init.auth) {
    const token = await accessToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method: init.method ?? (init.body !== undefined ? 'POST' : 'GET'),
      headers,
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      credentials: 'same-origin',
      signal: init.signal,
    });
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err;
    throw new ApiError('NETWORK', NETWORK_MESSAGE, 0);
  }
  const text = await res.text();
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    /* non-JSON (e.g. an HTML error page from a proxy) */
  }
  if (!res.ok) {
    const e = (json as { error?: { code?: string; message?: string } } | null)?.error;
    throw new ApiError(e?.code ?? 'INTERNAL', e?.message ?? NETWORK_MESSAGE, res.status);
  }
  return json as T;
}

/** Maps a Postgres/PostgREST error raised by our functions to a patron-safe message. */
export function friendlyDbMessage(err: { message?: string } | null | undefined, fallback: string): string {
  const m = err?.message ?? '';
  if (m.includes('order_not_found')) return 'We could not find that commission on your account.';
  if (m.includes('invalid_transition')) return 'This commission has moved on, so that action is no longer available.';
  if (m.includes('not_delivered')) return 'Damage can be reported once your commission has been delivered.';
  if (m.includes('damage_window_closed')) return 'The window for reporting damage on this commission has closed. Please contact Client Services.';
  if (m.includes('damage_report_open')) return 'A report for this commission is already open. Our atelier will be in touch.';
  if (m.includes('damage_report_limit')) return 'We have already received several reports for this commission. Please write to the atelier and we will help you directly.';
  if (m.includes('reason_required')) return 'Please add a short note so our atelier understands the request.';
  return fallback;
}
