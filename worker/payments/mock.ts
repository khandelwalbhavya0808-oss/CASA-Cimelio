/**
 * Mock payment provider for development and staging. It behaves like a real provider:
 * orders get ids, payments arrive as HMAC-signed webhooks, refunds return ids.
 * It is refused in production by getPaymentProvider().
 */
import {
  hmacSha256Hex,
  timingSafeEqualHex,
  type CallbackResult,
  type CreatedPaymentOrder,
  type PaymentProvider,
  type RefundResult,
  type WebhookResult,
} from './provider';

export const MOCK_SIGNATURE_HEADER = 'x-mock-signature';

interface MockWebhookBody {
  id: string;
  type: 'payment.captured' | 'payment.failed';
  order_id: string;
  payment_id: string;
  amount: number;
}

export class MockProvider implements PaymentProvider {
  readonly name = 'mock' as const;
  constructor(private readonly secret: string) {}

  async createOrder(args: { amountPaise: number; receipt: string }): Promise<CreatedPaymentOrder> {
    const providerOrderId = `mock_order_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
    return {
      providerOrderId,
      checkout: { provider: 'mock', orderId: providerOrderId, amount: args.amountPaise, currency: 'INR' },
    };
  }

  /** Builds a signed "payment.captured" webhook body, exactly as the provider would send it. */
  async buildCapturedWebhook(providerOrderId: string, amountPaise: number): Promise<{ body: string; signature: string }> {
    const payload: MockWebhookBody = {
      id: `mock_evt_${crypto.randomUUID()}`,
      type: 'payment.captured',
      order_id: providerOrderId,
      payment_id: `mock_pay_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`,
      amount: amountPaise,
    };
    const body = JSON.stringify(payload);
    return { body, signature: await hmacSha256Hex(this.secret, body) };
  }

  async verifyCallback(): Promise<CallbackResult> {
    // The mock has no browser checkout; payments arrive only through the signed webhook.
    return { kind: 'pending' };
  }

  async parseWebhook(rawBody: string, headers: Headers): Promise<WebhookResult> {
    const signature = headers.get(MOCK_SIGNATURE_HEADER) ?? '';
    const expected = await hmacSha256Hex(this.secret, rawBody);
    if (!timingSafeEqualHex(signature, expected)) return { kind: 'invalid' };
    let body: MockWebhookBody;
    try {
      body = JSON.parse(rawBody) as MockWebhookBody;
    } catch {
      return { kind: 'invalid' };
    }
    if (body.type !== 'payment.captured') return { kind: 'ignored', eventType: String(body.type) };
    if (!Number.isSafeInteger(body.amount) || body.amount <= 0) return { kind: 'invalid' };
    return {
      kind: 'captured',
      payment: {
        eventId: body.id,
        eventType: body.type,
        providerOrderId: body.order_id,
        providerPaymentId: body.payment_id,
        amountPaise: body.amount,
        raw: body,
      },
    };
  }

  async refund(args: { refundId: string }): Promise<RefundResult> {
    return { ok: true, providerRefundId: `mock_rfnd_${args.refundId.replace(/-/g, '').slice(0, 20)}` };
  }
}
