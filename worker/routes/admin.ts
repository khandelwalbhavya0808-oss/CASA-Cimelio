/**
 * Admin-only Worker routes. Most admin work goes straight to Postgres with the admin's own
 * session (RLS + is_admin() inside every function). The Worker adds what the database
 * cannot: CSV streaming, kicking the email/refund relays, and catalogue cache refresh.
 * Every route re-checks admin status live; no route uses the service role for reads.
 */
import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../app';
import { invalidateCatalog } from '../catalog';
import { drainOutbox } from '../email/outbox';
import { processRefunds } from '../jobs/scheduled';
import { requireAdmin } from '../lib/auth';
import { AppError, fromDbError } from '../lib/errors';
import { userClient } from '../lib/supabase';

export const adminRoutes = new Hono<AppEnv>();

/** Neutralise spreadsheet formula injection and quote every cell. */
export function csvCell(value: unknown): string {
  let s = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

const exportSchema = z.object({
  from: z.iso.date(),
  to: z.iso.date(),
});

adminRoutes.get('/orders.csv', async (c) => {
  const admin = await requireAdmin(c);
  const { from, to } = exportSchema.parse({ from: c.req.query('from'), to: c.req.query('to') });
  const fromTs = `${from}T00:00:00+05:30`;
  const toTs = new Date(new Date(`${to}T00:00:00+05:30`).getTime() + 86_400_000).toISOString();
  if (new Date(fromTs) >= new Date(toTs)) throw new AppError('VALIDATION', { detail: 'from after to' });
  const db = userClient(c.env, admin.accessToken);
  const log = c.get('log');

  const header = ['reference', 'created_at', 'placed_at', 'stage', 'payment_status', 'name', 'email', 'phone',
    'address', 'total_inr', 'refunded_inr', 'items', 'carrier', 'tracking'];
  const encoder = new TextEncoder();
  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();

  c.executionCtx.waitUntil((async () => {
    const writer = writable.getWriter();
    let rows = 0;
    try {
      await writer.write(encoder.encode(`﻿${header.map(csvCell).join(',')}\r\n`));
      let after: string | null = null;
      for (;;) {
        const { data, error } = await db.rpc('admin_export_orders', {
          p_from: fromTs, p_to: toTs, p_after_id: after, p_limit: 500,
        });
        if (error) throw fromDbError(error, 'admin_export_orders');
        const page = (data ?? []) as Record<string, string | number | null>[];
        for (const r of page) {
          const line = [r.reference, r.created_at, r.placed_at, r.stage, r.payment_status, r.full_name, r.email,
            r.phone, r.shipping_address, Number(r.total_paise) / 100, Number(r.refunded_paise) / 100, r.items,
            r.tracking_carrier, r.tracking_number].map(csvCell).join(',');
          await writer.write(encoder.encode(`${line}\r\n`));
        }
        rows += page.length;
        if (page.length < 500) break;
        after = String(page[page.length - 1].id);
      }
      log.info('admin.orders_exported', { rows, from, to, admin_id: admin.userId });
    } catch (err) {
      log.error('admin.export_failed', { error: err as Error });
      await writer.abort(err).catch(() => undefined);
      return;
    }
    await writer.close();
  })());

  return new Response(readable, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="casa-cimelio-orders-${from}-to-${to}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
});

adminRoutes.post('/process', async (c) => {
  await requireAdmin(c);
  const log = c.get('log');
  const refunds = await processRefunds(c.env, log);
  const emails = await drainOutbox(c.env, log, 15_000);
  return c.json({ refunds, emails });
});

adminRoutes.post('/catalog/refresh', async (c) => {
  await requireAdmin(c);
  await invalidateCatalog();
  return c.json({ ok: true });
});
