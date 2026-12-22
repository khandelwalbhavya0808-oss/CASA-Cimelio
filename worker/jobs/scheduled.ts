/**
 * Cron (every minute): send due emails, push pending refunds to the provider,
 * expire unpaid orders, and prune old housekeeping rows hourly.
 * Each step is independent: one failing step is logged and does not stop the others.
 */
import { drainOutbox } from '../email/outbox';
import type { Env } from '../env';
import type { Logger } from '../lib/log';
import { serviceClient } from '../lib/supabase';
import { getPaymentProvider } from '../payments/provider';

interface DueRefund {
  refund_id: string;
  order_id: string;
  amount_paise: number;
  provider: 'mock' | 'razorpay';
  provider_payment_id: string;
  attempts: number;
}

export async function processRefunds(env: Env, log: Logger): Promise<number> {
  const db = serviceClient(env);
  const { data, error } = await db.rpc('claim_refund_batch', { p_limit: 10 });
  if (error) {
    log.error('refunds.claim_failed', { error: error.message });
    return 0;
  }
  const due = (data ?? []) as DueRefund[];
  if (due.length === 0) return 0;
  const provider = getPaymentProvider(env);

  for (const r of due) {
    if (r.provider !== provider.name) {
      // A payment taken by a different provider (e.g. mock in staging data) cannot be refunded here.
      const { error: e } = await db.rpc('record_refund_result', {
        p_refund_id: r.refund_id, p_success: false, p_provider_refund_id: null,
        p_error: `provider mismatch: payment via ${r.provider}, active ${provider.name}`, p_permanent: true,
      });
      log.error('refund.provider_mismatch', { refund_id: r.refund_id, order_id: r.order_id, record_error: e?.message });
      continue;
    }
    const result = await provider.refund({
      providerPaymentId: r.provider_payment_id,
      amountPaise: r.amount_paise,
      refundId: r.refund_id,
    });
    const { error: e } = await db.rpc('record_refund_result', {
      p_refund_id: r.refund_id,
      p_success: result.ok,
      p_provider_refund_id: result.ok ? result.providerRefundId : null,
      p_error: result.ok ? null : result.error,
      p_permanent: result.ok ? false : result.permanent,
    });
    if (e) {
      // Provider outcome known but not recorded: the lease expires and the provider lookup by
      // receipt makes the retry safe. Loud, because money moved.
      log.error('refund.record_failed', { refund_id: r.refund_id, order_id: r.order_id, ok: result.ok, error: e.message });
    } else if (result.ok) {
      log.info('refund.succeeded', { refund_id: r.refund_id, order_id: r.order_id, amount_paise: r.amount_paise });
    } else {
      log[result.permanent ? 'error' : 'warn']('refund.failed', {
        refund_id: r.refund_id, order_id: r.order_id, attempt: r.attempts, permanent: result.permanent, error: result.error,
      });
    }
  }
  return due.length;
}

export async function runScheduled(env: Env, log: Logger, cron: Date): Promise<void> {
  const started = Date.now();
  const db = serviceClient(env);
  const failedSteps: string[] = [];
  const step = async (name: string, fn: () => Promise<unknown>) => {
    try {
      const result = await fn();
      return result;
    } catch (err) {
      failedSteps.push(name);
      log.error('cron.step_failed', { step: name, error: err as Error });
      return null;
    }
  };

  const expired = await step('expire_orders', async () => {
    const { data, error } = await db.rpc('expire_pending_orders');
    if (error) throw new Error(error.message);
    const result = data as { expired: number; failed: number };
    if (result.failed > 0) log.error('orders.expire_failed', { failed: result.failed });
    return result;
  });
  const refunds = await step('refunds', () => processRefunds(env, log));
  const emails = await step('outbox', () => drainOutbox(env, log, 20_000));
  if (cron.getUTCMinutes() === 0) {
    await step('prune', async () => {
      const { error } = await db.rpc('prune_housekeeping');
      if (error) throw new Error(error.message);
    });
  }
  log[failedSteps.length ? 'error' : 'info']('cron.completed', {
    duration_ms: Date.now() - started, expired, refunds, emails, failed_steps: failedSteps,
  });
}
