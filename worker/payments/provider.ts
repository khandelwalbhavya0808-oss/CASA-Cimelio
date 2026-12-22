/**
 * Payment provider interface. The rest of the system speaks only this interface, so
 * connecting Razorpay is a configuration change, not a rewrite.
 *
 * Safety rule: the mock provider can never run in production. getPaymentProvider()
 * throws if ENVIRONMENT=production and the mock is selected (or Razorpay is unconfigured).
 */
import { ConfigError, isProduction, type Env } from '../env';
import { MockProvider } from './mock';
import { RazorpayProvider } from './razorpay';

export interface CreatedPaymentOrder {
  providerOrderId: string;
  /** Data the browser needs to open the provider's checkout (never secrets). */
  checkout: Record<string, unknown>;
}

/** A verified "payment captured" fact from the provider. */
export interface CapturedPayment {
  eventId: string;
  eventType: string;
  providerOrderId: string;
  providerPaymentId: string;
  amountPaise: number;
  raw: unknown;
}

export type WebhookResult =
  | { kind: 'captured'; payment: CapturedPayment }
  | { kind: 'ignored'; eventType: string }
  | { kind: 'invalid' };

export type RefundResult =
  | { ok: true; providerRefundId: string }
  | { ok: false; permanent: boolean; error: string };

export type CallbackResult =
  | { kind: 'captured'; payment: CapturedPayment }
  | { kind: 'pending' }
  | { kind: 'invalid' };

export interface PaymentProvider {
  readonly name: 'mock' | 'razorpay';
  createOrder(args: { amountPaise: number; receipt: string; notes: Record<string, string> }): Promise<CreatedPaymentOrder>;
  /** Verify the browser's post-checkout callback (signature + provider state). */
  verifyCallback(args: { providerOrderId: string; providerPaymentId: string; signature: string }): Promise<CallbackResult>;
  /** Verify and parse a webhook. Signature failures return { kind: 'invalid' }. */
  parseWebhook(rawBody: string, headers: Headers): Promise<WebhookResult>;
  refund(args: { providerPaymentId: string; amountPaise: number; refundId: string }): Promise<RefundResult>;
}

export function getPaymentProvider(env: Env): PaymentProvider {
  const selected = env.PAYMENT_PROVIDER ?? (isProduction(env) ? 'razorpay' : 'mock');
  if (selected === 'mock') {
    if (isProduction(env)) {
      throw new ConfigError('mock payment provider is disabled in production');
    }
    if (!env.MOCK_WEBHOOK_SECRET) throw new ConfigError('MOCK_WEBHOOK_SECRET is required for the mock provider');
    return new MockProvider(env.MOCK_WEBHOOK_SECRET);
  }
  if (selected === 'razorpay') {
    if (!env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET || !env.RAZORPAY_WEBHOOK_SECRET) {
      throw new ConfigError('Razorpay keys are not configured');
    }
    return new RazorpayProvider(env.RAZORPAY_KEY_ID, env.RAZORPAY_KEY_SECRET, env.RAZORPAY_WEBHOOK_SECRET);
  }
  throw new ConfigError(`unknown PAYMENT_PROVIDER: ${String(selected)}`);
}

// ---------------------------------------------------------------------------
// Shared crypto helpers
// ---------------------------------------------------------------------------

export async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Constant-time comparison of two hex strings. */
export function timingSafeEqualHex(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
