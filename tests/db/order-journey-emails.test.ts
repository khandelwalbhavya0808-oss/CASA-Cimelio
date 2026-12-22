/**
 * One paid order from checkout to delivery, on the real migrations: every email the outbox
 * queues is rendered with the real templates. Set EMAIL_PREVIEW_DIR to also write the HTML.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { renderEmail } from '../../worker/email/templates';
import { asService, asUser, createDb, createUser, type Db } from './harness';

const ADMIN = 'casacimelio@gmail.com';
const PATRON = 'patron@example.com';
const TRACKING_URL = 'https://track.example.com/AWB123456789';

interface Queued {
  template: string;
  to_email: string;
  payload: Record<string, unknown>;
}

let db: Db;
let reference: string;
let queued: Queued[];

beforeAll(async () => {
  db = await createDb();
  const adminId = await createUser(db, ADMIN);
  const patronId = await createUser(db, PATRON);
  const line = {
    position: 1, bag_line_key: 'journey-1', product_id: '', fabric_id: '', colour: 'Olive', size: 'M', notes: '',
    monogram: { initials: 'AM', placement: 'left-cuff', style: 'classic-serif', thread: 'antique-gold' },
    quantity: 1, unit_base_paise: 0, unit_surcharge_paise: 0, unit_monogram_paise: 0,
  };
  const { rows: [polo] } = await db.query<{ id: string; fabric: string; price: number; surcharge: number }>(
    `select p.id, f.id as fabric, p.price_paise as price, f.surcharge_paise as surcharge
     from public.products p
     join public.product_fabrics pf on pf.product_id = p.id
     join public.fabrics f on f.id = pf.fabric_id
     where p.slug = 'sand-knit-polo' and f.name = 'Wool-Silk-Cashmere'`
  );
  Object.assign(line, {
    product_id: polo.id, fabric_id: polo.fabric,
    unit_base_paise: Number(polo.price), unit_surcharge_paise: Number(polo.surcharge),
  });

  const order = await asService(db, async (tx) => {
    const { rows } = await tx.query<{ r: { order_id: string; reference: string; total_paise: number } }>(
      `select public.create_order($1, $2, $3, $4, 'Aarav Mehta', '+91 98200 00000', '14 Rope Walk Lane, Mumbai 400001', $5::jsonb) as r`,
      [patronId, PATRON, crypto.randomUUID(), 'a'.repeat(64), JSON.stringify([line])]
    );
    const o = rows[0].r;
    await tx.query(`select public.attach_payment($1, 'mock', 'mock_order_journey', $2)`, [o.order_id, o.total_paise]);
    await tx.query(
      `select public.record_payment_captured('mock', 'evt_journey', 'payment.captured', '{}'::jsonb, 'mock_order_journey', 'mock_pay_journey', $1)`,
      [o.total_paise]
    );
    return o;
  });
  reference = order.reference;

  const move = (to: string, carrier: string | null = null, number: string | null = null, url: string | null = null) =>
    asUser(db, adminId, ADMIN, (tx) =>
      tx.query('select public.admin_set_order_stage($1, $2, $3, $4, $5, $6)', [order.order_id, to, 'Confirmed by phone', carrier, number, url])
    );
  await move('awaiting_confirmation');
  await move('cutting');
  await move('production');
  await move('quality_check');
  await expect(move('dispatched')).rejects.toThrow(/tracking_required/);
  await move('dispatched', 'Blue Dart', 'AWB123456789', TRACKING_URL);
  await move('delivered');

  queued = (await db.query<Queued>('select template, to_email, payload from public.email_outbox order by created_at, id')).rows;
});

describe('emails for one commission, checkout to delivery', () => {
  it('queues exactly one patron email per step, plus the atelier copy', () => {
    const steps = queued
      .filter((q) => q.to_email === PATRON)
      .map((q) => (q.template === 'order_placed' ? 'placed' : String(q.payload.stage)));
    expect(steps.sort()).toEqual(
      ['placed', 'awaiting_confirmation', 'cutting', 'production', 'quality_check', 'dispatched', 'delivered'].sort()
    );
    expect(queued.filter((q) => q.template === 'admin_new_order')).toHaveLength(1);
  });

  it('renders every one with the reference; the confirmation carries the choices and price, dispatch the tracking link', () => {
    const dir = process.env.EMAIL_PREVIEW_DIR;
    if (dir) mkdirSync(dir, { recursive: true });
    for (const q of queued) {
      const mail = renderEmail(q.template, q.payload, 'https://casacimelio.com');
      const step = q.template === 'order_stage' ? String(q.payload.stage) : q.template;
      expect(mail.subject).toContain(reference);
      expect(mail.html).not.toMatch(/undefined|\[object|NaN/);
      if (step === 'order_placed') {
        for (const part of ['Olive', 'Wool-Silk-Cashmere', 'AM', '10,700']) expect(mail.html).toContain(part);
      }
      expect(mail.html.includes(TRACKING_URL)).toBe(step === 'dispatched');
      if (dir) writeFileSync(join(dir, `${step}.html`), `<!-- ${mail.subject} -->\n${mail.html}`);
    }
  });
});
