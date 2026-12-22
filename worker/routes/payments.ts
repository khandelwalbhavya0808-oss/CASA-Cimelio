/**
 * Payment confirmation paths. All of them converge on record_payment_captured, which is
 * idempotent by provider event id and by payment status, so webhook redelivery, the
 * browser callback and a mock completion can arrive in any order, any number of times.
 */
import { Hono, type Context } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../app';
import { drainOutbox } from '../email/outbox';
import { isProduction } from '../env';
import { requireUser } from '../lib/auth';
import { AppError } from '../lib/errors';
import type { Logger } from '../lib/log';
import { serviceClient } from '../lib/supabase';
import { MOCK_SIGNATURE_HEADER, MockProvider } from '../payments/mock';
import { getPaymentProvider, type CapturedPayment, type PaymentProvider } from '../payments/provider';

export const paymentRoutes = new Hono<AppEnv>();

export type CaptureOutcome = 'processed' | 'duplicate' | 'retry' | 'anomaly';

export async function recordCapture(
  c: Context<AppEnv>,
  provider: PaymentProvider,
  payment: CapturedPayment,
  log: Logger
): Promise<CaptureOutcome> {
  const { data, error } = await serviceClient(c.env).rpc('record_payment_captured', {
    p_provider: provider.name,
    p_event_id: payment.eventId,
    p_event_type: payment.eventType,
    p_payload: payment.raw ?? {},
    p_provider_order_id: payment.providerOrderId,
    p_provider_payment_id: payment.providerPaymentId,
    p_amount_paise: payment.amountPaise,
  });
  const ctx = { provider: provider.name, provider_order_id: payment.providerOrderId, event_id: payment.eventId };
  if (error) {
    // Database unreachable or a bug: nothing was recorded, so ask the provider to redeliver.
    log.error('payment.record_failed', { ...ctx, error: error.message });
    return 'retry';
  }
  const status = (data as { status: string; reference?: string }).status;
  if (status === 'unknown_payment' || status === 'amount_mismatch') {
    // Recorded durably in payment_webhook_events (and, for a mismatch, on the order and in the
    // atelier inbox). Acknowledge so the provider stops retrying; a person reconciles it.
    log.error(status === 'unknown_payment' ? 'payment.unknown_order' : 'payment.amount_mismatch', {
      ...ctx, amount_paise: payment.amountPaise, order_ref: (data as { reference?: string }).reference,
    });
    if (status === 'amount_mismatch') {
      c.executionCtx.waitUntil(drainOutbox(c.env, log, 10_000).catch((err) => log.error('outbox.drain_failed', { error: err as Error })));
    }
    return 'anomaly';
  }
  log.info(status === 'processed' ? 'payment.captured' : 'payment.capture_duplicate', {
    ...ctx,
    order_ref: (data as { reference?: string }).reference,
  });
  if (status === 'processed') {
    c.executionCtx.waitUntil(drainOutbox(c.env, log, 10_000).catch((err) => log.error('outbox.drain_failed', { error: err as Error })));
  }
  return status === 'processed' ? 'processed' : 'duplicate';
}

// Provider webhooks (signed). 2xx = handled or permanently ignored; 5xx = please redeliver.
paymentRoutes.post('/payments/webhook/:provider', async (c) => {
  const log = c.get('log');
  const provider = getPaymentProvider(c.env);
  if (c.req.param('provider') !== provider.name) throw new AppError('NOT_FOUND');
  const raw = await c.req.text();
  if (raw.length > 256_000) throw new AppError('VALIDATION', { detail: 'webhook body too large' });

  const parsed = await provider.parseWebhook(raw, c.req.raw.headers);
  if (parsed.kind === 'invalid') {
    log.warn('payment.webhook_rejected', { provider: provider.name });
    throw new AppError('BAD_SIGNATURE');
  }
  if (parsed.kind === 'ignored') {
    log.info('payment.webhook_ignored', { provider: provider.name, event_type: parsed.eventType });
    return c.json({ ok: true });
  }
  const outcome = await recordCapture(c, provider, parsed.payment, log);
  if (outcome === 'retry') return c.json({ ok: false }, 503);
  return c.json({ ok: true });
});

// Browser callback after Razorpay Checkout succeeds. Verified server-side; never trusted alone.
const razorpayConfirmSchema = z.object({
  razorpay_order_id: z.string().min(1).max(120),
  razorpay_payment_id: z.string().min(1).max(120),
  razorpay_signature: z.string().regex(/^[a-f0-9]{64}$/),
});

paymentRoutes.post('/payments/razorpay/confirm', async (c) => {
  await requireUser(c);
  const body = razorpayConfirmSchema.parse(await c.req.json());
  const provider = getPaymentProvider(c.env);
  if (provider.name !== 'razorpay') throw new AppError('NOT_FOUND');
  const result = await provider.verifyCallback({
    providerOrderId: body.razorpay_order_id,
    providerPaymentId: body.razorpay_payment_id,
    signature: body.razorpay_signature,
  });
  if (result.kind === 'invalid') throw new AppError('BAD_SIGNATURE');
  if (result.kind === 'pending') return c.json({ status: 'processing' });
  const outcome = await recordCapture(c, provider, result.payment, c.get('log'));
  return c.json({ status: outcome === 'processed' || outcome === 'duplicate' ? 'paid' : 'processing' });
});

// Development / staging only: simulates the provider capturing the payment, then runs the
// exact production webhook path (signature included). 404 in production, always.
const mockCompleteSchema = z.object({ providerOrderId: z.string().regex(/^mock_order_[a-f0-9]{1,40}$/) });

paymentRoutes.post('/payments/mock/complete', async (c) => {
  if (isProduction(c.env)) throw new AppError('NOT_FOUND');
  const principal = await requireUser(c);
  const { providerOrderId } = mockCompleteSchema.parse(await c.req.json());
  const provider = getPaymentProvider(c.env);
  if (!(provider instanceof MockProvider)) throw new AppError('NOT_FOUND');

  const { data: pay, error } = await serviceClient(c.env)
    .from('payments')
    .select('amount_paise, orders!inner(user_id)')
    .eq('provider_order_id', providerOrderId)
    .eq('orders.user_id', principal.userId)
    .maybeSingle();
  if (error || !pay) throw new AppError('NOT_FOUND');

  const { body, signature } = await provider.buildCapturedWebhook(providerOrderId, Number(pay.amount_paise));
  const parsed = await provider.parseWebhook(body, new Headers({ [MOCK_SIGNATURE_HEADER]: signature }));
  if (parsed.kind !== 'captured') throw new AppError('INTERNAL', { detail: 'mock webhook self-check failed' });
  const outcome = await recordCapture(c, provider, parsed.payment, c.get('log'));
  return c.json({ status: outcome === 'processed' || outcome === 'duplicate' ? 'paid' : 'processing' });
});
