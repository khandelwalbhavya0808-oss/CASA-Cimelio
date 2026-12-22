/**
 * Public forms: Design Consultation and the archived-piece waitlist.
 * Validated, rate-limited per IP and per email, idempotent (consultation key), and
 * acknowledged by email through the outbox.
 */
import { Hono } from 'hono';
import { consultationSchema, waitlistSchema } from '../../shared/validation';
import type { AppEnv } from '../app';
import { drainOutbox } from '../email/outbox';
import { bearerToken, requireUser } from '../lib/auth';
import { fromDbError } from '../lib/errors';
import { maskEmail } from '../lib/log';
import { clientIpBucket, emailBucket, enforceRateLimits } from '../lib/ratelimit';
import { serviceClient } from '../lib/supabase';

export const formRoutes = new Hono<AppEnv>();

formRoutes.post('/consultations', async (c) => {
  const input = consultationSchema.parse(await c.req.json());
  const ip = await clientIpBucket(c);
  const emailHash = await emailBucket(c, input.email);
  await enforceRateLimits(c, [
    { bucket: `consult:ip:${ip}`, max: 5, windowSeconds: 3600 },
    { bucket: `consult:email:${emailHash}`, max: 3, windowSeconds: 3600 },
  ]);

  // Link to the account when the visitor happens to be signed in; never required.
  let userId: string | null = null;
  if (bearerToken(c)) {
    userId = await requireUser(c).then((p) => p.userId).catch(() => null);
  }

  const { data, error } = await serviceClient(c.env).rpc('submit_consultation', {
    p_idempotency_key: input.idempotencyKey,
    p_mode: input.mode,
    p_name: input.name,
    p_email: input.email,
    p_preferred_date: input.preferredDate,
    p_interest: input.interest,
    p_notes: input.notes,
    p_user_id: userId,
  });
  if (error) throw fromDbError(error, 'submit_consultation');

  const log = c.get('log');
  log.info('consultation.requested', { reference: data, mode: input.mode, email: maskEmail(input.email) });
  c.executionCtx.waitUntil(drainOutbox(c.env, log, 10_000).catch((err) => log.error('outbox.drain_failed', { error: err as Error })));
  return c.json({ reference: data as string });
});

formRoutes.post('/waitlist', async (c) => {
  const input = waitlistSchema.parse(await c.req.json());
  const ip = await clientIpBucket(c);
  await enforceRateLimits(c, [
    { bucket: `waitlist:ip:${ip}`, max: 10, windowSeconds: 3600 },
    { bucket: `waitlist:email:${await emailBucket(c, input.email)}`, max: 5, windowSeconds: 86_400 },
  ]);
  const { error } = await serviceClient(c.env).rpc('submit_waitlist', {
    p_product_id: input.productId,
    p_email: input.email,
  });
  if (error) throw fromDbError(error, 'submit_waitlist');
  c.get('log').info('waitlist.joined', { product_id: input.productId, email: maskEmail(input.email) });
  return c.json({ ok: true });
});
