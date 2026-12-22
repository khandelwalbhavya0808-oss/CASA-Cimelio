/**
 * Fixed-window rate limits stored in Postgres (public.hit_rate_limit). IPs are stored only
 * as salted SHA-256 hashes. If the limiter is unavailable we fail closed: every limited route
 * writes to the same database next, so an open limiter would only let spam through a blip.
 */
import type { Context } from 'hono';
import type { AppEnv } from '../app';
import { AppError } from './errors';
import { serviceClient } from './supabase';

export async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** IPv6 hosts get a whole /64, so the bucket is the /64 prefix, not the full address. */
export function ipPrefix(ip: string): string {
  if (!ip.includes(':')) return ip;
  const [head, tail = ''] = ip.toLowerCase().split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const full = ip.includes('::') ? [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right] : left;
  return `${full.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '')).join(':')}::/64`;
}

export async function clientIpBucket(c: Context<AppEnv>): Promise<string> {
  const ip = c.req.header('cf-connecting-ip') ?? 'unknown';
  return (await sha256Hex(`${c.env.RATE_LIMIT_SALT}:${ipPrefix(ip)}`)).slice(0, 32);
}

/** One inbox, one bucket: drop +tags, and Gmail's ignored dots. */
export function mailboxKey(email: string): string {
  const [local = '', domain = ''] = email.toLowerCase().split('@');
  const base = local.split('+')[0];
  const gmail = domain === 'gmail.com' || domain === 'googlemail.com';
  return `${gmail ? base.replace(/\./g, '') : base}@${gmail ? 'gmail.com' : domain}`;
}

export async function emailBucket(c: Context<AppEnv>, email: string): Promise<string> {
  return (await sha256Hex(`${c.env.RATE_LIMIT_SALT}:${mailboxKey(email)}`)).slice(0, 32);
}

export interface Limit {
  bucket: string;
  max: number;
  windowSeconds: number;
}

export async function enforceRateLimits(c: Context<AppEnv>, limits: Limit[]): Promise<void> {
  const db = serviceClient(c.env);
  const results = await Promise.all(
    limits.map((l) =>
      db.rpc('hit_rate_limit', { p_bucket: l.bucket, p_max: l.max, p_window_seconds: l.windowSeconds })
    )
  );
  const failed = results.findIndex((r) => r.error);
  if (failed >= 0) {
    c.get('log').error('ratelimit.unavailable', { bucket_kind: limits[failed].bucket.split(':')[0], error: results[failed].error!.message });
    throw new AppError('INTERNAL', { detail: 'rate limiter unavailable' });
  }
  const blocked = results.findIndex((r) => r.data === false);
  if (blocked >= 0) {
    c.get('log').info('ratelimit.blocked', { bucket_kind: limits[blocked].bucket.split(':').slice(0, 2).join(':') });
    throw new AppError('RATE_LIMITED');
  }
}
