/**
 * Outbox relay: claims due rows (SKIP LOCKED), renders, sends through Resend with the
 * outbox id as the Idempotency-Key (a retry after an unknown outcome never double-sends),
 * then completes or schedules a retry. Retries live here and only here.
 */
import type { Env } from '../env';
import type { Logger } from '../lib/log';
import { maskEmail } from '../lib/log';
import { serviceClient } from '../lib/supabase';
import { renderEmail, TemplateError } from './templates';

interface OutboxRow {
  id: string;
  template: string;
  to_email: string;
  payload: Record<string, unknown>;
  attempts: number;
}

const MIN_SEND_INTERVAL_MS = 550;

/** The patron-visible reference (CC-… or AT-…), so one grep reconstructs an order's emails. */
const refOf = (row: OutboxRow) => (typeof row.payload.reference === 'string' ? row.payload.reference : undefined);

type SendResult = { ok: true; id: string } | { ok: false; permanent: boolean; error: string };

export async function sendViaResend(env: Env, row: OutboxRow): Promise<SendResult> {
  let rendered;
  try {
    rendered = renderEmail(row.template, row.payload, env.SITE_URL.replace(/\/$/, ''));
  } catch (err) {
    const permanent = err instanceof TemplateError;
    return { ok: false, permanent, error: `render: ${(err as Error).message}` };
  }
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': row.id,
      },
      body: JSON.stringify({
        from: env.EMAIL_FROM,
        to: [row.to_email],
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
        tags: [{ name: 'template', value: row.template }],
      }),
      signal: AbortSignal.timeout(10_000),
    });
    const body = (await res.json().catch(() => ({}))) as { id?: string; message?: string; name?: string };
    if (res.ok && body.id) return { ok: true, id: body.id };
    // 400/422 are this message's fault (bad address, bad payload) and will not improve.
    // 401/403 are configuration (key rotated, domain unverified): an operator fixes them, then
    // the backoff delivers, so they must not dead-letter every email. 409/429/5xx are transient.
    const permanent = res.status === 400 || res.status === 422;
    return { ok: false, permanent, error: `resend ${res.status}: ${body.name ?? ''} ${body.message ?? ''}`.trim() };
  } catch (err) {
    return { ok: false, permanent: false, error: `resend network: ${(err as Error).message}` };
  }
}

/** Drains due emails until the queue is empty or the time budget is spent. */
export async function drainOutbox(env: Env, log: Logger, budgetMs = 20_000): Promise<{ sent: number; failed: number }> {
  const db = serviceClient(env);
  const started = Date.now();
  let sent = 0;
  let failed = 0;
  let lastSendAt = 0;
  while (Date.now() - started < budgetMs) {
    const { data, error } = await db.rpc('claim_email_batch', { p_limit: 10 });
    if (error) {
      log.error('outbox.claim_failed', { error: error.message });
      break;
    }
    const rows = (data ?? []) as OutboxRow[];
    if (rows.length === 0) break;

    // Sequential and paced: Resend's default API limit is 2 requests/second per team, and a
    // 429 would spend one of the row's six attempts. ~36 emails per 20 s drain is ample here.
    for (const row of rows) {
      const wait = lastSendAt + MIN_SEND_INTERVAL_MS - Date.now();
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      lastSendAt = Date.now();
      const result = await sendViaResend(env, row);
      if (result.ok) {
        sent++;
        const { error: e } = await db.rpc('complete_email', {
          p_id: row.id, p_attempt: row.attempts, p_provider_message_id: result.id,
        });
        if (e) log.error('outbox.complete_failed', { outbox_id: row.id, error: e.message });
        else log.info('email.sent', { outbox_id: row.id, order_ref: refOf(row), template: row.template, to: maskEmail(row.to_email), attempt: row.attempts });
      } else {
        failed++;
        const { error: e } = await db.rpc('fail_email', {
          p_id: row.id, p_attempt: row.attempts, p_error: result.error, p_permanent: result.permanent,
        });
        if (e) log.error('outbox.fail_record_failed', { outbox_id: row.id, error: e.message });
        const final = result.permanent || row.attempts >= 6;
        log[final ? 'error' : 'warn'](final ? 'email.dead_lettered' : 'email.retry_scheduled', {
          outbox_id: row.id, order_ref: refOf(row), template: row.template, attempt: row.attempts, error: result.error,
        });
      }
    }
    if (rows.length < 10) break;
  }
  return { sent, failed };
}
