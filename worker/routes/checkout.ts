/**
 * POST /api/checkout — the money path.
 *
 *  1. Verified session required; the contact email must be the verified account email.
 *  2. Every input parsed (zod) and every line re-priced on the server from live rows.
 *     The browser's total is display-only and is never read.
 *  3. create_order (one transaction, idempotent on (user, Idempotency key), request hash
 *     checked, prices re-verified against the catalogue inside the transaction).
 *  4. A payment order is opened with the provider and attached (one live payment per order).
 *
 * Replays (double-click, refresh, network retry) return the same order and payment.
 */
import { Hono } from 'hono';
import { priceLine, type PricedLine } from '../../shared/pricing';
import { checkoutSchema, isPlacementValidForCategory, type CheckoutLine } from '../../shared/validation';
import type { AppEnv } from '../app';
import { drainOutbox } from '../email/outbox';
import { requireUser } from '../lib/auth';
import { AppError, fromDbError } from '../lib/errors';
import { maskEmail } from '../lib/log';
import { clientIpBucket, enforceRateLimits, sha256Hex } from '../lib/ratelimit';
import { serviceClient } from '../lib/supabase';
import { getPaymentProvider, type PaymentProvider } from '../payments/provider';

export const checkoutRoutes = new Hono<AppEnv>();

interface ProductPricingRow {
  id: string;
  name: string;
  category: Parameters<typeof isPlacementValidForCategory>[1];
  status: string;
  available: boolean;
  price_paise: number | null;
  price_is_placeholder: boolean;
  sizes: string[];
  product_fabrics: { fabric_id: string }[];
}
interface FabricPricingRow {
  id: string;
  surcharge_paise: number | null;
  surcharge_is_placeholder: boolean;
  swatches: { name: string; hex: string }[];
}

export interface PricedCheckoutLine extends PricedLine {
  line: CheckoutLine;
}

/**
 * Pure: validates each line against live rows and prices it. Throws AppError on the first
 * problem. Exported for tests.
 */
export function priceCheckoutLines(
  lines: CheckoutLine[],
  products: Map<string, ProductPricingRow>,
  fabrics: Map<string, FabricPricingRow>,
  monogramPaise: number
): PricedCheckoutLine[] {
  return lines.map((line) => {
    const product = products.get(line.productId);
    if (!product || product.status !== 'published' || !product.available) {
      throw new AppError('PRODUCT_UNAVAILABLE', { detail: `product ${line.productId} not orderable` });
    }
    // The size, cloth and colour must be a combination this piece is really offered in.
    if (!product.sizes.includes(line.size)) {
      throw new AppError('PRODUCT_UNAVAILABLE', { detail: `size ${line.size} not offered: ${line.productId}` });
    }
    const fabric = fabrics.get(line.fabricId);
    if (!fabric || !product.product_fabrics.some((pf) => pf.fabric_id === fabric.id)) {
      throw new AppError('PRODUCT_UNAVAILABLE', { detail: `fabric ${line.fabricId} not offered: ${line.productId}` });
    }
    if (!fabric.swatches.some((s) => s.name === line.colour)) {
      throw new AppError('PRODUCT_UNAVAILABLE', { detail: `colour not offered in ${fabric.id}: ${line.productId}` });
    }
    if (line.monogram && !isPlacementValidForCategory(line.monogram.placement, product.category)) {
      throw new AppError('VALIDATION', { detail: `monogram placement invalid for ${product.category}` });
    }
    const priced = priceLine({
      basePaise: product.price_paise,
      surchargePaise: fabric.surcharge_paise,
      hasMonogram: Boolean(line.monogram),
      monogramPaise,
      quantity: line.quantity,
    });
    if (!priced) throw new AppError('UNPRICED_ITEM', { detail: `unpriced line ${line.productId}` });
    return { ...priced, line };
  });
}

/** Placeholder prices are for building and testing: they can never be charged for real. */
export function assertChargeable(
  providerName: PaymentProvider['name'],
  products: Iterable<Pick<ProductPricingRow, 'id' | 'price_is_placeholder'>>,
  fabrics: Iterable<Pick<FabricPricingRow, 'id' | 'surcharge_is_placeholder'>>
): void {
  if (providerName === 'mock') return;
  const flagged = [
    ...[...products].filter((p) => p.price_is_placeholder).map((p) => p.id),
    ...[...fabrics].filter((f) => f.surcharge_is_placeholder).map((f) => f.id),
  ];
  if (flagged.length > 0) {
    throw new AppError('UNPRICED_ITEM', { detail: `placeholder price: ${flagged.join(', ')}` });
  }
}

function providerOrThrow(c: { env: AppEnv['Bindings'] }): PaymentProvider {
  try {
    return getPaymentProvider(c.env);
  } catch (err) {
    throw new AppError('PAYMENT_UNAVAILABLE', { detail: (err as Error).message, cause: err });
  }
}

checkoutRoutes.post('/checkout', async (c) => {
  const log = c.get('log');
  const principal = await requireUser(c);
  const input = checkoutSchema.parse(await c.req.json());
  if (input.contact.email !== principal.email) {
    throw new AppError('EMAIL_NOT_VERIFIED', { detail: 'contact email differs from verified session email' });
  }

  await enforceRateLimits(c, [
    { bucket: `checkout:user:${principal.userId}`, max: 12, windowSeconds: 600 },
    { bucket: `checkout:ip:${await clientIpBucket(c)}`, max: 40, windowSeconds: 600 },
  ]);

  const provider = providerOrThrow(c);
  const db = serviceClient(c.env);

  // Three reads in parallel; no per-line queries.
  const productIds = [...new Set(input.lines.map((l) => l.productId))];
  const fabricIds = [...new Set(input.lines.map((l) => l.fabricId))];
  const [productsRes, fabricsRes, settingsRes] = await Promise.all([
    db.from('products').select('id, name, category, status, available, price_paise, price_is_placeholder, sizes, product_fabrics(fabric_id)').in('id', productIds),
    db.from('fabrics').select('id, surcharge_paise, surcharge_is_placeholder, swatches').in('id', fabricIds),
    db.from('policy_settings').select('monogram_price_paise').eq('id', true).single(),
  ]);
  if (productsRes.error) throw fromDbError(productsRes.error, 'checkout.products');
  if (fabricsRes.error) throw fromDbError(fabricsRes.error, 'checkout.fabrics');
  if (settingsRes.error) throw fromDbError(settingsRes.error, 'checkout.settings');

  const products = productsRes.data as ProductPricingRow[];
  const fabrics = fabricsRes.data as FabricPricingRow[];
  assertChargeable(provider.name, products, fabrics);
  const priced = priceCheckoutLines(
    input.lines,
    new Map(products.map((p) => [p.id, p])),
    new Map(fabrics.map((f) => [f.id, f])),
    Number(settingsRes.data.monogram_price_paise)
  );

  const requestHash = await sha256Hex(JSON.stringify({ contact: input.contact, lines: input.lines }));
  const { data: created, error: createErr } = await db.rpc('create_order', {
    p_user_id: principal.userId,
    p_email: principal.email,
    p_idempotency_key: input.idempotencyKey,
    p_request_hash: requestHash,
    p_full_name: input.contact.fullName,
    p_phone: input.contact.phone,
    p_shipping_address: input.contact.address,
    p_lines: priced.map((p, i) => ({
      position: i + 1,
      bag_line_key: p.line.lineKey,
      product_id: p.line.productId,
      fabric_id: p.line.fabricId,
      colour: p.line.colour,
      size: p.line.size,
      notes: p.line.notes,
      monogram: p.line.monogram ?? null,
      quantity: p.line.quantity,
      unit_base_paise: p.unitBasePaise,
      unit_surcharge_paise: p.unitSurchargePaise,
      unit_monogram_paise: p.unitMonogramPaise,
    })),
  });
  if (createErr) throw fromDbError(createErr, 'create_order');

  const order = created as {
    order_id: string;
    reference: string;
    total_paise: number;
    stage: string;
    payment_status: string;
    replayed: boolean;
    payment: { provider: string; provider_order_id: string } | null;
  };
  const orderLog = log.child({ order_ref: order.reference, user_id: principal.userId });

  if (order.stage === 'cancelled') {
    // The idempotency key belongs to an order whose payment window lapsed.
    throw new AppError('CONFLICT', { detail: 'order for this key expired', message: 'This checkout expired. Please place your commission again.' });
  }
  if (order.stage !== 'pending_payment') {
    orderLog.info('checkout.replayed_paid', {});
    return c.json({ reference: order.reference, totalPaise: order.total_paise, status: 'paid' });
  }

  let paymentRow = order.payment;
  if (!paymentRow) {
    let providerOrderId: string;
    try {
      const opened = await provider.createOrder({
        amountPaise: order.total_paise,
        receipt: order.reference,
        notes: { reference: order.reference },
      });
      providerOrderId = opened.providerOrderId;
    } catch (err) {
      throw new AppError('PAYMENT_UNAVAILABLE', { detail: 'provider createOrder failed', cause: err });
    }
    const { data: attached, error: attachErr } = await db.rpc('attach_payment', {
      p_order_id: order.order_id,
      p_provider: provider.name,
      p_provider_order_id: providerOrderId,
      p_amount_paise: order.total_paise,
    });
    if (attachErr) throw fromDbError(attachErr, 'attach_payment');
    paymentRow = attached as { provider: string; provider_order_id: string };
  }

  orderLog.info(order.replayed ? 'checkout.replayed' : 'checkout.order_created', {
    total_paise: order.total_paise,
    lines: priced.length,
    provider: paymentRow.provider,
    email: maskEmail(principal.email),
  });

  // Push any queued email (none yet for unpaid orders, but keeps the relay warm).
  c.executionCtx.waitUntil(drainOutbox(c.env, orderLog, 5_000).catch((err) => orderLog.error('outbox.drain_failed', { error: err as Error })));

  return c.json({
    reference: order.reference,
    totalPaise: order.total_paise,
    status: 'awaiting_payment',
    payment: {
      provider: paymentRow.provider,
      providerOrderId: paymentRow.provider_order_id,
      amountPaise: order.total_paise,
      keyId: paymentRow.provider === 'razorpay' ? c.env.RAZORPAY_KEY_ID : undefined,
      prefill: { name: input.contact.fullName, email: principal.email, contact: input.contact.phone },
    },
  });
});
