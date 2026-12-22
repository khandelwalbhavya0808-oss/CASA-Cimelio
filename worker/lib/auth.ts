/**
 * Authentication for Worker routes. The caller's Supabase access token arrives as a
 * Bearer header (never a URL). getClaims() verifies the signature (locally via JWKS
 * with asymmetric keys, or against Auth for legacy keys), expiry and issuer.
 * Authorization is decided by the database (RLS, is_admin()), not by token claims.
 */
import type { Context } from 'hono';
import type { AppEnv } from '../app';
import { AppError } from './errors';
import { anonClient, userClient } from './supabase';

export interface Principal {
  userId: string;
  email: string;
  accessToken: string;
}

export function bearerToken(c: Context<AppEnv>): string | null {
  const header = c.req.header('authorization') ?? '';
  const match = /^Bearer\s+([A-Za-z0-9._~+/=-]+)$/.exec(header);
  return match ? match[1] : null;
}

export async function requireUser(c: Context<AppEnv>): Promise<Principal> {
  const token = bearerToken(c);
  if (!token) throw new AppError('UNAUTHENTICATED');
  const { data, error } = await anonClient(c.env).auth.getClaims(token);
  const claims = data?.claims as { sub?: string; email?: string; is_anonymous?: boolean; role?: string } | undefined;
  if (error || !claims?.sub || claims.role !== 'authenticated' || claims.is_anonymous) {
    throw new AppError('UNAUTHENTICATED', { detail: `jwt rejected: ${error?.message ?? 'claims'}` });
  }
  if (!claims.email) throw new AppError('EMAIL_NOT_VERIFIED');
  return { userId: claims.sub, email: claims.email.toLowerCase(), accessToken: token };
}

/** Admin = verified user whose confirmed email is on the allow-list, checked live in Postgres. */
export async function requireAdmin(c: Context<AppEnv>): Promise<Principal> {
  const principal = await requireUser(c);
  const { data, error } = await userClient(c.env, principal.accessToken).rpc('is_admin');
  if (error) throw new AppError('INTERNAL', { detail: `is_admin failed: ${error.message}`, cause: error });
  if (data !== true) {
    c.get('log').warn('admin.access_denied', { user_id: principal.userId });
    throw new AppError('FORBIDDEN');
  }
  return principal;
}
