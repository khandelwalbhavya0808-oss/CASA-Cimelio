/**
 * The money path, against the real migrations (PGlite): idempotent orders, server-side price
 * checks, the payment webhook (mock provider), policy rules (stages, cancellation, damage
 * window, refunds) and who can see or do what (RLS + grants).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { ORDER_STAGES, canTransition } from '../../shared/orders';
import { asAnon, asService, asUser, createDb, createUser, type Db } from './harness';

let db: Db;
let product: { id: string; colour: string; price: number; fabric: string; surcharge: number };
const ADMIN_EMAIL = 'casacimelio@gmail.com';
let adminId: string;

const HASH_A = 'a'.repeat(64);
const HASH_B = 'b'.repeat(64);

function lines(over: Record<string, unknown> = {}, quantity = 1) {
  return [
    {
      position: 1,
      bag_line_key: 'line-1',
      product_id: product.id,
      fabric_id: product.fabric,
      colour: product.colour,
      size: 'M',
      notes: 'Chest 40"',
      monogram: null,
      quantity,
      unit_base_paise: product.price,
      unit_surcharge_paise: product.surcharge,
      unit_monogram_paise: 0,
      ...over,
    },
  ];
}

interface Created {
  order_id: string;
  reference: string;
  total_paise: number;
  stage: string;
  replayed: boolean;
}

async function createOrder(userId: string, email: string, key: string, opts: { hash?: string; lines?: unknown[] } = {}) {
  return asService(db, async (tx) => {
    const { rows } = await tx.query<{ r: Created }>(
      `select public.create_order($1, $2, $3, $4, 'Aarav Mehta', '+91 98200 00000', '14 Rope Walk Lane, Mumbai 400001', $5::jsonb) as r`,
      [userId, email, key, opts.hash ?? HASH_A, JSON.stringify(opts.lines ?? lines())]
    );
    return rows[0].r;
  });
}

async function attach(orderId: string, amount: number, providerOrderId = `mock_order_${crypto.randomUUID().slice(0, 8)}`) {
  await asService(db, (tx) =>
    tx.query(`select public.attach_payment($1, 'mock', $2, $3)`, [orderId, providerOrderId, amount])
  );
  return providerOrderId;
}

async function capture(providerOrderId: string, amount: number, eventId = `evt_${crypto.randomUUID()}`) {
  return asService(db, async (tx) => {
    const { rows } = await tx.query<{ r: { status: string } }>(
      `select public.record_payment_captured('mock', $1, 'payment.captured', '{}'::jsonb, $2, $3, $4) as r`,
      [eventId, providerOrderId, `mock_pay_${crypto.randomUUID().slice(0, 8)}`, amount]
    );
    return rows[0].r.status;
  });
}

/** A fully paid order in stage "placed". */
async function paidOrder(email: string) {
  const userId = await createUser(db, email);
  const o = await createOrder(userId, email, crypto.randomUUID());
  const pid = await attach(o.order_id, o.total_paise);
  expect(await capture(pid, o.total_paise)).toBe('processed');
  return { userId, email, ...o, providerOrderId: pid };
}

async function stageOf(orderId: string) {
  const { rows } = await asService(db, (tx) =>
    tx.query<{ stage: string; payment_status: string; refunded_paise: number }>(
      'select stage, payment_status, refunded_paise from public.orders where id = $1',
      [orderId]
    )
  );
  return rows[0];
}

async function adminStage(orderId: string, to: string, note = '', tracking: [string?, string?, string?] = []) {
  return asUser(db, adminId, ADMIN_EMAIL, (tx) =>
    tx.query('select public.admin_set_order_stage($1, $2, $3, $4, $5, $6)', [
      orderId,
      to,
      note,
      tracking[0] ?? null,
      tracking[1] ?? null,
      tracking[2] ?? null,
    ])
  );
}

async function rejects(p: Promise<unknown>, message: RegExp) {
  await expect(p).rejects.toThrow(message);
}

beforeAll(async () => {
  db = await createDb();
  const { rows } = await db.query<{ id: string; colour: string; fabric: string; surcharge: number }>(
    `select p.id, f.id as fabric, f.surcharge_paise as surcharge, f.swatches -> 0 ->> 'name' as colour
     from public.products p join public.fabrics f on f.id = p.fabric_id
     where p.status = 'published' order by p.sort_order limit 1`
  );
  product = { ...rows[0], surcharge: Number(rows[0].surcharge), price: 1_250_000 };
  await db.query('update public.products set price_paise = $1, price_is_placeholder = false, available = true where id = $2', [product.price, product.id]);
  adminId = await createUser(db, ADMIN_EMAIL);
});

describe('create_order: idempotent, re-verified, snapshotted', () => {
  it('creates one pending order with a real reference and a price snapshot', async () => {
    const userId = await createUser(db, 'snap@example.com');
    const o = await createOrder(userId, 'Snap@Example.com', crypto.randomUUID(), { lines: lines({}, 2) });
    expect(o.reference).toMatch(/^CC-[0-9A-HJKMNP-TV-Z]{6}$/);
    expect(o.stage).toBe('pending_payment');
    expect(Number(o.total_paise)).toBe(2 * product.price);
    const { rows } = await db.query<{ email: string; unit_price_paise: number; line_total_paise: number; notes: string }>(
      `select o.email, i.unit_price_paise, i.line_total_paise, i.notes
       from public.orders o join public.order_items i on i.order_id = o.id where o.id = $1`,
      [o.order_id]
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].email).toBe('snap@example.com');
    expect(Number(rows[0].line_total_paise)).toBe(2 * product.price);
    expect(rows[0].notes).toBe('Chest 40"');
  });

  it('returns the same order when the same request is retried', async () => {
    const userId = await createUser(db, 'retry@example.com');
    const key = crypto.randomUUID();
    const first = await createOrder(userId, 'retry@example.com', key);
    const again = await createOrder(userId, 'retry@example.com', key);
    expect(again.order_id).toBe(first.order_id);
    expect(again.replayed).toBe(true);
    const { rows } = await db.query<{ n: number }>('select count(*)::int as n from public.orders where user_id = $1', [userId]);
    expect(rows[0].n).toBe(1);
  });

  it('refuses a different payload under the same key', async () => {
    const userId = await createUser(db, 'conflict@example.com');
    const key = crypto.randomUUID();
    await createOrder(userId, 'conflict@example.com', key);
    await rejects(createOrder(userId, 'conflict@example.com', key, { hash: HASH_B }), /idempotency_conflict/);
  });

  it('refuses stale prices, unpriced pieces and pieces that are not for sale', async () => {
    const userId = await createUser(db, 'drift@example.com');
    await rejects(createOrder(userId, 'drift@example.com', crypto.randomUUID(), { lines: lines({ unit_base_paise: 100 }) }), /price_changed/);
    await rejects(createOrder(userId, 'drift@example.com', crypto.randomUUID(), { lines: lines({ colour: 'Neon' }) }), /product_unavailable/);
    await rejects(createOrder(userId, 'drift@example.com', crypto.randomUUID(), { lines: [] }), /invalid_lines/);

    await db.query('update public.products set price_paise = null where id = $1', [product.id]);
    try {
      await rejects(createOrder(userId, 'drift@example.com', crypto.randomUUID()), /unpriced_item/);
    } finally {
      await db.query('update public.products set price_paise = $1 where id = $2', [product.price, product.id]);
    }

    const { rows } = await db.query<{ id: string; colour: string }>(
      `select id, colourways -> 0 ->> 'name' as colour from public.products where status = 'archived' limit 1`
    );
    await rejects(
      createOrder(userId, 'drift@example.com', crypto.randomUUID(), {
        lines: lines({ product_id: rows[0].id, colour: rows[0].colour }),
      }),
      /product_unavailable|unpriced_item|price_changed/
    );
  });
});

describe('payment webhook (mock provider)', () => {
  it('places the order once, emails patron and atelier, and clears the ordered bag lines', async () => {
    const userId = await createUser(db, 'pay@example.com');
    await asUser(db, userId, 'pay@example.com', (tx) =>
      tx.query(
        `insert into public.bag_items (user_id, line_key, product_id, colour, size, quantity) values ($1, 'line-1', $2, $3, 'M', 1)`,
        [userId, product.id, product.colour]
      )
    );
    const o = await createOrder(userId, 'pay@example.com', crypto.randomUUID());
    const pid = await attach(o.order_id, o.total_paise);
    const eventId = `evt_${crypto.randomUUID()}`;

    expect(await capture(pid, o.total_paise, eventId)).toBe('processed');
    expect(await capture(pid, o.total_paise, eventId)).toBe('duplicate'); // redelivery
    expect(await capture(pid, o.total_paise)).toBe('duplicate'); // a second event for the same payment

    expect(await stageOf(o.order_id)).toMatchObject({ stage: 'placed', payment_status: 'paid' });
    const { rows: mails } = await db.query<{ template: string }>(
      `select template from public.email_outbox where payload ->> 'reference' = $1 order by template`,
      [o.reference]
    );
    expect(mails.map((m) => m.template)).toEqual(['admin_new_order', 'order_placed']);
    const { rows: bag } = await db.query('select 1 from public.bag_items where user_id = $1', [userId]);
    expect(bag).toHaveLength(0);
  });

  it('never attaches a second live payment to the same order', async () => {
    const userId = await createUser(db, 'twopay@example.com');
    const o = await createOrder(userId, 'twopay@example.com', crypto.randomUUID());
    const first = await attach(o.order_id, o.total_paise, 'mock_order_first');
    await attach(o.order_id, o.total_paise, 'mock_order_second');
    const { rows } = await db.query<{ provider_order_id: string }>('select provider_order_id from public.payments where order_id = $1', [o.order_id]);
    expect(rows.map((r) => r.provider_order_id)).toEqual([first]);
  });

  it('records unknown payments and wrong amounts durably, and alerts the atelier on a mismatch', async () => {
    const unknownEvt = `evt_${crypto.randomUUID()}`;
    expect(await capture('mock_order_unknown', 100, unknownEvt)).toBe('unknown_payment');
    const unknown = await db.query<{ outcome: string }>(
      'select outcome from public.payment_webhook_events where event_id = $1', [unknownEvt]);
    expect(unknown.rows[0].outcome).toBe('unknown_payment');

    const userId = await createUser(db, 'amount@example.com');
    const o = await createOrder(userId, 'amount@example.com', crypto.randomUUID());
    const pid = await attach(o.order_id, o.total_paise);
    const evt = `evt_${crypto.randomUUID()}`;
    expect(await capture(pid, o.total_paise - 1, evt)).toBe('amount_mismatch');
    expect((await stageOf(o.order_id)).stage).toBe('pending_payment');
    const pay = await db.query<{ status: string }>('select status from public.payments where provider_order_id = $1', [pid]);
    expect(pay.rows[0].status).toBe('created');
    const alert = await db.query('select 1 from public.email_outbox where template = $1 and dedupe_key = $2',
      ['admin_payment_alert', `payment_alert:mock:${evt}`]);
    expect(alert.rows).toHaveLength(1);
    const note = await db.query(`select 1 from public.order_events where order_id = $1 and note like 'Payment amount mismatch%'`, [o.order_id]);
    expect(note.rows).toHaveLength(1);
    // Redelivery of the same event is a duplicate, not a second alert.
    expect(await capture(pid, o.total_paise - 1, evt)).toBe('duplicate');
  });

  it('gives an open payment a grace window before expiring the order', async () => {
    const userId = await createUser(db, 'grace@example.com');
    const o = await createOrder(userId, 'grace@example.com', crypto.randomUUID());
    const pid = await attach(o.order_id, o.total_paise);
    await db.query(`update public.orders set payment_expires_at = now() - interval '1 minute' where id = $1`, [o.order_id]);
    await asService(db, (tx) => tx.query('select public.expire_pending_orders()'));
    expect((await stageOf(o.order_id)).stage).toBe('pending_payment');
    expect(await capture(pid, o.total_paise)).toBe('processed');
    expect((await stageOf(o.order_id)).stage).toBe('placed');
  });

  it('refunds in full a payment that lands after the order lapsed', async () => {
    const userId = await createUser(db, 'late@example.com');
    const o = await createOrder(userId, 'late@example.com', crypto.randomUUID());
    const pid = await attach(o.order_id, o.total_paise);
    await db.query(`update public.orders set payment_expires_at = now() - interval '20 minutes' where id = $1`, [o.order_id]);
    await asService(db, (tx) => tx.query('select public.expire_pending_orders()'));
    expect((await stageOf(o.order_id)).stage).toBe('cancelled');

    expect(await capture(pid, o.total_paise)).toBe('processed');
    const { rows } = await db.query<{ amount_paise: number; status: string }>('select amount_paise, status from public.refunds where order_id = $1', [o.order_id]);
    expect(rows).toHaveLength(1);
    expect(Number(rows[0].amount_paise)).toBe(Number(o.total_paise));
    expect((await stageOf(o.order_id)).stage).toBe('cancelled');
  });

  it('refuses mock payments unless the database opted in (production never does)', async () => {
    const userId = await createUser(db, 'guard@example.com');
    const o = await createOrder(userId, 'guard@example.com', crypto.randomUUID());
    await db.exec('reset app.allow_mock_payments');
    try {
      await rejects(attach(o.order_id, o.total_paise), /mock_payments_disabled/);
    } finally {
      await db.exec(`set app.allow_mock_payments = 'on'`);
    }
  });
});

describe('order policy', () => {
  it('the shared stage machine mirrors the database exactly', async () => {
    const { rows } = await db.query<{ a: string; b: string; ok: boolean }>(
      `select a, b, public.order_transition_allowed(a, b) as ok
       from unnest($1::text[]) a cross join unnest($1::text[]) b`,
      [ORDER_STAGES as unknown as string[]]
    );
    for (const r of rows) expect([r.a, r.b, r.ok]).toEqual([r.a, r.b, canTransition(r.a as never, r.b as never)]);
  });

  it('free cancellation before cutting refunds the full amount to the original payment', async () => {
    const o = await paidOrder('cancel@example.com');
    await asUser(db, o.userId, o.email, (tx) => tx.query('select public.customer_cancel_order($1, $2)', [o.reference.toLowerCase(), 'Changed my mind']));
    expect((await stageOf(o.order_id)).stage).toBe('cancelled');
    const { rows } = await db.query<{ amount_paise: number; payment_id: string }>('select amount_paise, payment_id from public.refunds where order_id = $1', [o.order_id]);
    expect(rows).toHaveLength(1);
    expect(Number(rows[0].amount_paise)).toBe(Number(o.total_paise));
  });

  it('the patron confirms the summary before cutting; after that, no cancellation', async () => {
    const o = await paidOrder('confirm@example.com');
    const asPatron = (sql: string, params: unknown[]) => asUser(db, o.userId, o.email, (tx) => tx.query(sql, params));

    await rejects(asPatron('select public.customer_confirm_order($1)', [o.reference]), /invalid_transition/);
    await adminStage(o.order_id, 'awaiting_confirmation');
    await asPatron('select public.customer_confirm_order($1)', [o.reference]);
    expect((await stageOf(o.order_id)).stage).toBe('cutting');
    await rejects(asPatron('select public.customer_cancel_order($1, $2)', [o.reference, '']), /invalid_transition/);
  });

  it('the atelier needs a note to cut without the patron, and tracking to dispatch', async () => {
    const o = await paidOrder('atelier@example.com');
    await adminStage(o.order_id, 'awaiting_confirmation');
    await rejects(adminStage(o.order_id, 'cutting'), /note_required/);
    await adminStage(o.order_id, 'cutting', 'Confirmed by phone');
    await adminStage(o.order_id, 'production');
    await adminStage(o.order_id, 'quality_check');
    await rejects(adminStage(o.order_id, 'dispatched'), /tracking_required/);
    await rejects(adminStage(o.order_id, 'dispatched', '', ['Blue Dart', 'BD123456']), /tracking_required/);
    await adminStage(o.order_id, 'dispatched', '', ['Blue Dart', 'BD123456', 'https://bluedart.com/t/BD123456']);
    await rejects(adminStage(o.order_id, 'cancelled', 'too late'), /invalid_transition/);
    await rejects(adminStage(o.order_id, 'placed'), /invalid_transition/);

    const { rows } = await db.query<{ n: number }>(
      `select count(*)::int as n from public.email_outbox where template = 'order_stage' and payload ->> 'reference' = $1`,
      [o.reference]
    );
    expect(rows[0].n).toBe(5); // awaiting_confirmation, cutting, production, quality_check, dispatched
  });

  it('damage reports: only after delivery, within the window, one open report at a time', async () => {
    const o = await paidOrder('damage@example.com');
    const report = () =>
      asUser(db, o.userId, o.email, (tx) =>
        tx.query('select public.customer_report_damage($1, $2, $3)', [o.reference, 'Torn seam on the left sleeve', 'https://drive.example.com/v/1'])
      );
    await rejects(report(), /not_delivered/);

    await adminStage(o.order_id, 'awaiting_confirmation');
    await adminStage(o.order_id, 'cutting', 'ok');
    for (const s of ['production', 'quality_check']) await adminStage(o.order_id, s);
    await adminStage(o.order_id, 'dispatched', '', ['DTDC', 'D1', 'https://www.dtdc.in/t/D1']);
    await adminStage(o.order_id, 'delivered');

    await report();
    await rejects(report(), /damage_report_open/);

    const bad = () =>
      asUser(db, o.userId, o.email, (tx) =>
        tx.query('select public.customer_report_damage($1, $2, $3)', [o.reference, 'Another issue entirely', 'http://insecure.example.com'])
      );
    await rejects(bad(), /.+/);

    await db.query(`update public.damage_reports set status = 'rejected', resolved_at = now() where order_id = $1`, [o.order_id]);
    await db.query(`update public.orders set delivered_at = now() - interval '49 hours' where id = $1`, [o.order_id]);
    await rejects(report(), /damage_window_closed/);
  });

  it('refunds never exceed what was paid', async () => {
    const o = await paidOrder('refund@example.com');
    const refund = (amount: number) =>
      asUser(db, adminId, ADMIN_EMAIL, (tx) =>
        tx.query('select public.admin_create_refund($1, $2, $3, $4)', [o.order_id, amount, 'Goodwill', crypto.randomUUID()])
      );
    await refund(100_000);
    await rejects(refund(Number(o.total_paise)), /refund_exceeds_paid/);
  });
});

describe('access rules', () => {
  it('visitors read the published catalogue but nothing private', async () => {
    const catalog = await asAnon(db, (tx) => tx.query<{ c: { products: { status: string }[] } }>('select public.get_public_catalog() as c'));
    expect(catalog.rows[0].c.products.every((p) => p.status !== 'draft')).toBe(true);
    await rejects(asAnon(db, (tx) => tx.query('select * from public.orders')), /permission denied/);
    await rejects(asAnon(db, (tx) => tx.query('select * from public.email_outbox')), /permission denied/);
    await rejects(
      asAnon(db, (tx) => tx.query(`select public.create_order(gen_random_uuid(), 'x@y.z', gen_random_uuid(), $1, 'a', '123456', '1234567890', '[]')`, [HASH_A])),
      /permission denied/
    );
  });

  it('patrons see only their own commissions and cannot act on anyone else’s', async () => {
    const a = await paidOrder('alice@example.com');
    const bobId = await createUser(db, 'bob@example.com');
    const seen = await asUser(db, bobId, 'bob@example.com', (tx) => tx.query('select id from public.orders'));
    expect(seen.rows).toHaveLength(0);
    const items = await asUser(db, bobId, 'bob@example.com', (tx) => tx.query('select id from public.order_items'));
    expect(items.rows).toHaveLength(0);
    await rejects(
      asUser(db, bobId, 'bob@example.com', (tx) => tx.query('select public.customer_cancel_order($1, $2)', [a.reference, 'x'])),
      /order_not_found/
    );
    const own = await asUser(db, a.userId, a.email, (tx) => tx.query('select id from public.orders'));
    expect(own.rows).toHaveLength(1);
  });

  it('patrons cannot write orders or another patron’s bag directly', async () => {
    const a = await paidOrder('carol@example.com');
    await rejects(
      asUser(db, a.userId, a.email, (tx) => tx.query(`update public.orders set total_paise = 1 where id = $1`, [a.order_id])),
      /permission denied/
    );
    const daveId = await createUser(db, 'dave@example.com');
    await rejects(
      asUser(db, daveId, 'dave@example.com', (tx) =>
        tx.query(
          `insert into public.bag_items (user_id, line_key, product_id, colour, size, quantity) values ($1, 'x', $2, $3, 'M', 1)`,
          [a.userId, product.id, product.colour]
        )
      ),
      /row-level security/
    );
  });

  it('admin functions and admin tables are for the allow-listed, verified admin only', async () => {
    const eveId = await createUser(db, 'eve@example.com');
    await rejects(asUser(db, eveId, 'eve@example.com', (tx) => tx.query('select public.admin_dashboard()')), /forbidden/);
    const eveSees = await asUser(db, eveId, 'eve@example.com', (tx) => tx.query('select * from public.consultations'));
    expect(eveSees.rows).toHaveLength(0);

    const dash = await asUser(db, adminId, ADMIN_EMAIL, (tx) => tx.query<{ d: { stage_counts: object } }>('select public.admin_dashboard() as d'));
    expect(dash.rows[0].d.stage_counts).toBeTruthy();

    // Same email, but not verified: no access.
    const imposter = await createUser(db, 'Casacimelio@gmail.com'.toUpperCase(), false);
    await rejects(asUser(db, imposter, ADMIN_EMAIL, (tx) => tx.query('select public.admin_dashboard()')), /forbidden/);
  });

  it('patrons cannot read staff-only columns of their own commissions; admins read them via RPC', async () => {
    const a = await paidOrder('frank@example.com');
    await asService(db, (tx) => tx.query(`update public.orders set admin_note = 'internal' where id = $1`, [a.order_id]));
    for (const sql of [
      'select admin_note from public.orders',
      'select request_hash from public.orders',
      'select * from public.orders',
      'select actor_user_id from public.order_events',
      'select reason from public.refunds',
      'select resolved_by from public.damage_reports',
    ]) {
      await rejects(asUser(db, a.userId, a.email, (tx) => tx.query(sql)), /permission denied/);
    }
    const safe = await asUser(db, a.userId, a.email, (tx) =>
      tx.query('select reference, stage, total_paise, policy_snapshot from public.orders'));
    expect(safe.rows).toHaveLength(1);

    await rejects(asUser(db, a.userId, a.email, (tx) => tx.query('select public.admin_order_detail($1)', [a.order_id])), /forbidden/);
    const detail = await asUser(db, adminId, ADMIN_EMAIL, (tx) =>
      tx.query<{ d: { admin_note: string; request_hash?: string; order_items: unknown[]; payments: unknown[] } }>(
        'select public.admin_order_detail($1) as d', [a.order_id]));
    expect(detail.rows[0].d.admin_note).toBe('internal');
    expect(detail.rows[0].d.request_hash).toBeUndefined();
    expect(detail.rows[0].d.order_items.length).toBeGreaterThan(0);
    expect(detail.rows[0].d.payments).toHaveLength(1);
  });

  it('caps the bag a patron can write directly', async () => {
    const id = await createUser(db, 'grace-bag@example.com');
    await asService(db, (tx) => tx.query(
      `insert into public.bag_items (user_id, line_key, product_id, colour, size, quantity)
       select $1, 'k' || g, $2, $3, 'M', 1 from generate_series(1, 50) g`, [id, product.id, product.colour]));
    await rejects(
      asUser(db, id, 'grace-bag@example.com', (tx) => tx.query(
        `insert into public.bag_items (user_id, line_key, product_id, colour, size, quantity) values ($1, 'k51', $2, $3, 'M', 1)`,
        [id, product.id, product.colour])),
      /too_many_items/
    );
  });

  it('never re-sends a refund the provider already paid out', async () => {
    const o = await paidOrder('payout@example.com');
    const { rows } = await asService(db, (tx) => tx.query<{ id: string }>(
      `select (public._create_refund($1, 100, 'test', null, null)).id as id`, [o.order_id]));
    await asService(db, (tx) => tx.query(
      `update public.refunds set status = 'failed', provider_refund_id = 'rfnd_x', last_error = 'needs_review' where id = $1`, [rows[0].id]));
    await rejects(asUser(db, adminId, ADMIN_EMAIL, (tx) => tx.query('select public.admin_retry_refund($1)', [rows[0].id])), /refund_needs_review/);
  });

  it('the audit log is append-only and order lines are immutable, even for the service role', async () => {
    const o = await paidOrder('audit@example.com');
    await rejects(asService(db, (tx) => tx.query('delete from public.audit_log')), /immutable_row/);
    await rejects(asService(db, (tx) => tx.query('update public.order_items set quantity = 5 where order_id = $1', [o.order_id])), /immutable_row/);
    await rejects(asService(db, (tx) => tx.query('update public.orders set total_paise = 1 where id = $1', [o.order_id])), /immutable_column|check/);
  });
});
