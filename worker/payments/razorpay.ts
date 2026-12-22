/**
 * Razorpay provider (Orders API + Standard Checkout + webhooks).
 * Inactive until RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET / RAZORPAY_WEBHOOK_SECRET are set
 * and PAYMENT_PROVIDER=razorpay. Verify against the Razorpay dashboard in test mode before
 * switching production over.
 *
 * Docs: orders  POST /v1/orders
 *       checkout signature = HMAC_SHA256(order_id + "|" + payment_id, key_secret)
 *       webhook  X-Razorpay-Signature = HMAC_SHA256(raw_body, webhook_secret), X-Razorpay-Event-Id
 *       refunds POST /v1/payments/:id/refund (receipt used as our idempotency marker)
 */
import {
  hmacSha256Hex,
  timingSafeEqualHex,
  type CallbackResult,
  type CapturedPayment,
  type CreatedPaymentOrder,
  type PaymentProvider,
  type RefundResult,
  type WebhookResult,
} from './provider';

const API = 'https://api.razorpay.com/v1';
const TIMEOUT_MS = 10_000;

interface RazorpayPayment {
  id: string;
  order_id: string;
  amount: number;
  currency: string;
  status: 'created' | 'authorized' | 'captured' | 'refunded' | 'failed';
}

export class RazorpayProvider implements PaymentProvider {
  readonly name = 'razorpay' as const;
  constructor(
    private readonly keyId: string,
    private readonly keySecret: string,
    private readonly webhookSecret: string
  ) {}

  private async call<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<{ status: number; data: T }> {
    const res = await fetch(`${API}${path}`, {
      method,
      headers: {
        Authorization: `Basic ${btoa(`${this.keyId}:${this.keySecret}`)}`,
        'Content-Type': 'application/json',
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const data = (await res.json().catch(() => ({}))) as T;
    return { status: res.status, data };
  }

  async createOrder(args: { amountPaise: number; receipt: string; notes: Record<string, string> }): Promise<CreatedPaymentOrder> {
    const { status, data } = await this.call<{ id?: string; error?: { description?: string } }>('POST', '/orders', {
      amount: args.amountPaise,
      currency: 'INR',
      receipt: args.receipt,
      notes: args.notes,
    });
    if (status !== 200 || !data.id) {
      throw new Error(`razorpay create order failed: ${status} ${data.error?.description ?? ''}`.trim());
    }
    return {
      providerOrderId: data.id,
      checkout: {
        provider: 'razorpay',
        key: this.keyId,
        orderId: data.id,
        amount: args.amountPaise,
        currency: 'INR',
        name: 'Casa Cimelio',
        description: `Commission ${args.receipt}`,
      },
    };
  }

  private toCaptured(p: RazorpayPayment, eventId: string, eventType: string, raw: unknown): CapturedPayment {
    return {
      eventId,
      eventType,
      providerOrderId: p.order_id,
      providerPaymentId: p.id,
      amountPaise: p.amount,
      raw,
    };
  }

  async verifyCallback(args: { providerOrderId: string; providerPaymentId: string; signature: string }): Promise<CallbackResult> {
    const expected = await hmacSha256Hex(this.keySecret, `${args.providerOrderId}|${args.providerPaymentId}`);
    if (!timingSafeEqualHex(args.signature, expected)) return { kind: 'invalid' };
    const { status, data } = await this.call<RazorpayPayment>('GET', `/payments/${encodeURIComponent(args.providerPaymentId)}`);
    if (status !== 200 || data.order_id !== args.providerOrderId || data.currency !== 'INR') return { kind: 'invalid' };
    if (data.status !== 'captured') return { kind: 'pending' }; // the payment.captured webhook will follow
    return { kind: 'captured', payment: this.toCaptured(data, `callback:${data.id}`, 'checkout.callback', { id: data.id }) };
  }

  async parseWebhook(rawBody: string, headers: Headers): Promise<WebhookResult> {
    const signature = headers.get('x-razorpay-signature') ?? '';
    const expected = await hmacSha256Hex(this.webhookSecret, rawBody);
    if (!timingSafeEqualHex(signature, expected)) return { kind: 'invalid' };
    let body: { event?: string; payload?: { payment?: { entity?: RazorpayPayment } } };
    try {
      body = JSON.parse(rawBody);
    } catch {
      return { kind: 'invalid' };
    }
    const eventType = body.event ?? 'unknown';
    const payment = body.payload?.payment?.entity;
    if (eventType !== 'payment.captured' && eventType !== 'order.paid') return { kind: 'ignored', eventType };
    if (!payment || payment.currency !== 'INR' || !payment.order_id) return { kind: 'ignored', eventType };
    const eventId = headers.get('x-razorpay-event-id') ?? `${eventType}:${payment.id}`;
    return { kind: 'captured', payment: this.toCaptured(payment, eventId, eventType, body) };
  }

  async refund(args: { providerPaymentId: string; amountPaise: number; refundId: string }): Promise<RefundResult> {
    try {
      // Idempotency: a retry after an unknown outcome first looks for our receipt.
      const existing = await this.call<{ items?: { id: string; receipt?: string | null }[] }>(
        'GET',
        `/payments/${encodeURIComponent(args.providerPaymentId)}/refunds?count=100`
      );
      if (existing.status !== 200 || !Array.isArray(existing.data.items)) {
        // Fail closed: without the list we cannot tell whether an earlier attempt already paid out.
        return { ok: false, permanent: false, error: `razorpay refund lookup ${existing.status}` };
      }
      const match = existing.data.items.find((r) => r.receipt === args.refundId);
      if (match) return { ok: true, providerRefundId: match.id };

      const { status, data } = await this.call<{ id?: string; error?: { description?: string } }>(
        'POST',
        `/payments/${encodeURIComponent(args.providerPaymentId)}/refund`,
        { amount: args.amountPaise, speed: 'normal', receipt: args.refundId }
      );
      if (status === 200 && data.id) return { ok: true, providerRefundId: data.id };
      // Only "no such payment" is hopeless. 400 covers merchant-side states such as low balance,
      // and 401 a rotated key: both recover, and the receipt lookup keeps retries single-payout.
      const permanent = status === 404;
      return { ok: false, permanent, error: `razorpay refund ${status}: ${data.error?.description ?? ''}` };
    } catch (err) {
      return { ok: false, permanent: false, error: `razorpay refund network error: ${(err as Error).message}` };
    }
  }
}
