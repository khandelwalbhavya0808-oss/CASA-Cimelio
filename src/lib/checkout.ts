/**
 * Checkout client: places the commission with the Worker (which re-prices everything), then
 * collects payment through whichever provider the Worker chose (Razorpay in production; the
 * mock in development/staging, which the Worker refuses to run in production).
 *
 * One idempotency key per (bag contents + contact) lives in sessionStorage, so a double
 * click, a retry after a network drop, or a reopened payment modal all land on the same order.
 */
import type { CheckoutInput } from '../../shared/validation';
import { api, ApiError } from './api';

export interface CheckoutPayment {
  provider: 'razorpay' | 'mock' | string;
  providerOrderId: string;
  amountPaise: number;
  keyId?: string;
  prefill: { name: string; email: string; contact: string };
}

export interface CheckoutResponse {
  reference: string;
  totalPaise: number;
  status: 'paid' | 'awaiting_payment';
  payment?: CheckoutPayment;
}

export type PaymentOutcome = 'paid' | 'processing' | 'dismissed';

const IDEM_KEY = 'cc_checkout_idem_v1';

function signature(input: Omit<CheckoutInput, 'idempotencyKey'>): string {
  return JSON.stringify(input);
}

export function idempotencyKeyFor(input: Omit<CheckoutInput, 'idempotencyKey'>): string {
  const sig = signature(input);
  try {
    const saved = JSON.parse(sessionStorage.getItem(IDEM_KEY) ?? 'null') as { sig: string; key: string } | null;
    if (saved?.sig === sig) return saved.key;
  } catch {
    /* fall through to a new key */
  }
  const key = crypto.randomUUID();
  try {
    sessionStorage.setItem(IDEM_KEY, JSON.stringify({ sig, key }));
  } catch {
    /* without storage a retry may create a second pending order; it lapses unpaid */
  }
  return key;
}

export function forgetIdempotencyKey(): void {
  try {
    sessionStorage.removeItem(IDEM_KEY);
  } catch {
    /* ignore */
  }
}

export async function placeCommission(input: Omit<CheckoutInput, 'idempotencyKey'>): Promise<CheckoutResponse> {
  try {
    return await api<CheckoutResponse>('/checkout', {
      body: { ...input, idempotencyKey: idempotencyKeyFor(input) },
      auth: true,
    });
  } catch (err) {
    // An expired or conflicting key can never succeed: the next attempt gets a fresh one.
    if (err instanceof ApiError && (err.code === 'CONFLICT' || err.code === 'IDEMPOTENCY_CONFLICT')) {
      forgetIdempotencyKey();
    }
    throw err;
  }
}

/* ---------------------------------------------------------------- Razorpay */

interface RazorpayHandlerResponse {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

interface RazorpayInstance {
  open: () => void;
  on: (event: string, cb: (resp: unknown) => void) => void;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayInstance;
  }
}

let razorpayScript: Promise<void> | null = null;

function loadRazorpay(): Promise<void> {
  if (window.Razorpay) return Promise.resolve();
  if (!razorpayScript) {
    razorpayScript = new Promise<void>((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://checkout.razorpay.com/v1/checkout.js';
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => {
        razorpayScript = null;
        reject(new ApiError('PAYMENT_UNAVAILABLE', 'Payments are temporarily unavailable. Please try again shortly.', 0));
      };
      document.head.appendChild(s);
    });
  }
  return razorpayScript;
}

async function payWithRazorpay(reference: string, p: CheckoutPayment): Promise<PaymentOutcome> {
  await loadRazorpay();
  const Razorpay = window.Razorpay;
  if (!Razorpay || !p.keyId) {
    throw new ApiError('PAYMENT_UNAVAILABLE', 'Payments are temporarily unavailable. Please try again shortly.', 0);
  }
  const callback = await new Promise<RazorpayHandlerResponse | null>((resolve) => {
    const rzp = new Razorpay({
      key: p.keyId,
      order_id: p.providerOrderId,
      amount: p.amountPaise,
      currency: 'INR',
      name: 'Casa Cimelio',
      description: `Commission ${reference}`,
      prefill: p.prefill,
      notes: { reference },
      theme: { color: '#311114' },
      handler: (resp: RazorpayHandlerResponse) => resolve(resp),
      modal: { ondismiss: () => resolve(null), escape: true, confirm_close: true },
    });
    rzp.open();
  });
  if (!callback) return 'dismissed';
  const res = await api<{ status: 'paid' | 'processing' }>('/payments/razorpay/confirm', {
    body: callback,
    auth: true,
  });
  return res.status;
}

/* ---------------------------------------------------------------- Mock (non-production) */

async function payWithMock(p: CheckoutPayment): Promise<PaymentOutcome> {
  const res = await api<{ status: 'paid' | 'processing' }>('/payments/mock/complete', {
    body: { providerOrderId: p.providerOrderId },
    auth: true,
  });
  return res.status;
}

export async function collectPayment(order: CheckoutResponse): Promise<PaymentOutcome> {
  if (order.status === 'paid' || !order.payment) return 'paid';
  if (order.payment.provider === 'razorpay') return payWithRazorpay(order.reference, order.payment);
  if (order.payment.provider === 'mock') return payWithMock(order.payment);
  throw new ApiError('PAYMENT_UNAVAILABLE', 'Payments are temporarily unavailable. Please try again shortly.', 0);
}
