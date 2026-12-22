/**
 * Worker logic that has no I/O: checkout pricing/validation, CSV safety, email escaping,
 * and the payment-provider guard rails (the mock can never run in production).
 */
import { describe, expect, it } from 'vitest';
import type { CheckoutLine } from '../../shared/validation';
import { checkoutSchema, consultationSchema } from '../../shared/validation';
import { ipPrefix, mailboxKey } from '../../worker/lib/ratelimit';
import { sendViaResend } from '../../worker/email/outbox';
import { renderEmail } from '../../worker/email/templates';
import { contentSecurityPolicy } from '../../worker/html';
import type { Env } from '../../worker/env';
import { AppError } from '../../worker/lib/errors';
import { MOCK_SIGNATURE_HEADER, MockProvider } from '../../worker/payments/mock';
import { getPaymentProvider } from '../../worker/payments/provider';
import { csvCell } from '../../worker/routes/admin';
import { assertChargeable, priceCheckoutLines } from '../../worker/routes/checkout';

const product = {
  id: 'vine-placket-shirt',
  name: 'Vine Placket Shirt',
  category: 'shirts' as const,
  status: 'published',
  available: true,
  price_paise: 1_250_000,
  price_is_placeholder: false,
  sizes: ['S', 'M', 'Made-to-Measure'],
  product_fabrics: [{ fabric_id: 'atelier-poplin' }, { fabric_id: 'flax-linen' }],
};
const fabric = {
  id: 'flax-linen',
  surcharge_paise: 150_000,
  surcharge_is_placeholder: false,
  swatches: [{ name: 'Umber', hex: '#6B4A33' }],
};
const poplin = {
  id: 'atelier-poplin',
  surcharge_paise: 0,
  surcharge_is_placeholder: false,
  swatches: [{ name: 'Undyed Ivory', hex: '#F2EDE4' }],
};
const flannel = { ...poplin, id: 'worsted-flannel' };
const line = (over: Partial<CheckoutLine> = {}): CheckoutLine => ({
  lineKey: 'k1',
  productId: product.id,
  fabricId: poplin.id,
  colour: 'Undyed Ivory',
  size: 'M',
  notes: '',
  monogram: null,
  quantity: 1,
  ...over,
});
const products = new Map([[product.id, product]]);
const fabrics = new Map([fabric, poplin, flannel].map((f) => [f.id, f]));
const code = (fn: () => unknown) => {
  try {
    fn();
  } catch (err) {
    return (err as AppError).code;
  }
  return 'none';
};

describe('priceCheckoutLines (server re-pricing)', () => {
  it('prices from database rows, never from anything the browser sent', () => {
    const [p] = priceCheckoutLines([line({ quantity: 2 })], products, fabrics, 0);
    expect(p.unitPricePaise).toBe(1_250_000);
    expect(p.lineTotalPaise).toBe(2_500_000);
  });

  it('adds the chosen bolt surcharge and accepts its swatch colours', () => {
    const [p] = priceCheckoutLines([line({ fabricId: 'flax-linen', colour: 'Umber' })], products, fabrics, 0);
    expect(p.unitPricePaise).toBe(1_400_000);
  });

  it('adds the monogram price from settings when initials are present', () => {
    const [p] = priceCheckoutLines(
      [line({ monogram: { initials: 'AM', placement: 'left-chest', style: 'classic-serif', thread: 'antique-gold' } })],
      products,
      fabrics,
      50_000
    );
    expect(p.unitMonogramPaise).toBe(50_000);
  });

  it('refuses unpriced, unavailable, mismatched or invalid lines', () => {
    expect(code(() => priceCheckoutLines([line()], new Map([[product.id, { ...product, price_paise: null }]]), fabrics, 0))).toBe('UNPRICED_ITEM');
    expect(code(() => priceCheckoutLines([line()], new Map([[product.id, { ...product, status: 'archived' }]]), fabrics, 0))).toBe('PRODUCT_UNAVAILABLE');
    expect(code(() => priceCheckoutLines([line()], new Map([[product.id, { ...product, available: false }]]), fabrics, 0))).toBe('PRODUCT_UNAVAILABLE');
    expect(code(() => priceCheckoutLines([line({ productId: 'nope' })], products, fabrics, 0))).toBe('PRODUCT_UNAVAILABLE');
    // A size, cloth or colour this piece is not offered in, each on its own.
    expect(code(() => priceCheckoutLines([line({ size: 'XL' })], products, fabrics, 0))).toBe('PRODUCT_UNAVAILABLE');
    expect(code(() => priceCheckoutLines([line({ fabricId: flannel.id })], products, fabrics, 0))).toBe('PRODUCT_UNAVAILABLE');
    expect(code(() => priceCheckoutLines([line({ fabricId: 'no-such-cloth' })], products, fabrics, 0))).toBe('PRODUCT_UNAVAILABLE');
    expect(code(() => priceCheckoutLines([line({ colour: 'Umber' })], products, fabrics, 0))).toBe('PRODUCT_UNAVAILABLE');
    expect(
      code(() =>
        priceCheckoutLines(
          [line({ monogram: { initials: 'AM', placement: 'waistband-inside', style: 'classic-serif', thread: 'antique-gold' } })],
          products,
          fabrics,
          0
        )
      )
    ).toBe('VALIDATION');
    expect(
      code(() => priceCheckoutLines([line({ fabricId: 'flax-linen', colour: 'Umber' })], products, new Map([[fabric.id, { ...fabric, surcharge_paise: null }]]), 0))
    ).toBe('UNPRICED_ITEM');
  });

  it('never charges a placeholder price for real', () => {
    const flaggedProduct = { ...product, price_is_placeholder: true };
    const flaggedCloth = { ...fabric, surcharge_is_placeholder: true };
    expect(code(() => assertChargeable('razorpay', [flaggedProduct], [poplin]))).toBe('UNPRICED_ITEM');
    expect(code(() => assertChargeable('razorpay', [product], [flaggedCloth]))).toBe('UNPRICED_ITEM');
    expect(code(() => assertChargeable('razorpay', [product], [fabric]))).toBe('none');
    expect(code(() => assertChargeable('mock', [flaggedProduct], [flaggedCloth]))).toBe('none');
  });

  it('rejects client-supplied prices and malformed input at the boundary', () => {
    const base = {
      idempotencyKey: crypto.randomUUID(),
      contact: { fullName: 'Aarav Mehta', phone: '+91 98200 00000', email: 'A@Example.com', address: '14 Rope Walk Lane, Mumbai 400001' },
      lines: [line()],
    };
    const parsed = checkoutSchema.parse({ ...base, lines: [{ ...line(), unitPrice: 1 }] });
    expect(parsed.lines[0]).not.toHaveProperty('unitPrice');
    expect(parsed.contact.email).toBe('a@example.com');
    expect(() => checkoutSchema.parse({ ...base, lines: [line({ quantity: 21 })] })).toThrow();
    expect(() => checkoutSchema.parse({ ...base, lines: [] })).toThrow();
    expect(() => checkoutSchema.parse({ ...base, lines: [{ ...line(), fabricId: null }] })).toThrow();
    expect(() => checkoutSchema.parse({ ...base, idempotencyKey: 'not-a-uuid' })).toThrow();
    expect(() => checkoutSchema.parse({ ...base, lines: [line({ productId: '../../etc' })] })).toThrow();
  });
});

describe('csvCell', () => {
  it('quotes values and neutralises spreadsheet formulas', () => {
    expect(csvCell('plain')).toBe('"plain"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell('+1')).toBe(`"'+1"`);
    expect(csvCell('-2')).toBe(`"'-2"`);
    expect(csvCell('@cmd')).toBe(`"'@cmd"`);
    expect(csvCell(null)).toBe('""');
  });
});

describe('email templates', () => {
  it('escapes patron-supplied text in HTML', () => {
    const email = renderEmail(
      'consultation_received',
      {
        reference: 'AT-7K3M9P',
        name: '<img src=x onerror=alert(1)>',
        mode: 'atelier',
        preferred_date: '2027-01-15',
        interest: 'Shirts & Tailored Trousers',
        notes: '<script>alert(1)</script>',
      },
      'https://casacimelio.com'
    );
    expect(email.html).not.toContain('<script>');
    expect(email.html).not.toContain('<img src=x');
    expect(email.html).toContain('Shirts &amp; Tailored Trousers');
    const admin = renderEmail('admin_consultation', {
      reference: 'AT-7K3M9P', name: '<b>x</b>', email: 'a@b.co', mode: 'atelier',
      preferred_date: '2027-01-15', interest: 'Custom Pattern Drafting', notes: '<script>alert(1)</script>',
    }, 'https://casacimelio.com');
    expect(admin.html).not.toContain('<script>');
    expect(admin.html).toContain('&lt;script&gt;');
  });

  it('sends one worded email per stage, with the tracking link at dispatch', () => {
    const payload = {
      reference: 'CC-7K3M9P', full_name: 'Aarav Mehta', total_paise: 950_000, refunded_paise: 0, shipping_address: 'x',
      tracking_carrier: 'Blue Dart', tracking_number: 'BD123456', tracking_url: 'https://bluedart.com/t/BD123456',
      cancel_reason: null, policy: { damage_report_hours: 48 },
      items: [{ name: 'Alpine Knit Turtleneck', category: 'turtlenecks', fabric: 'Merino-Silk', colour: 'Olive', size: 'M', quantity: 1, notes: '', monogram: null, line_total_paise: 950_000 }],
    };
    const send = (stage: string) => renderEmail('order_stage', { ...payload, stage }, 'https://casacimelio.com');
    const subjects = ['awaiting_confirmation', 'cutting', 'production', 'quality_check', 'dispatched', 'delivered'].map((s) => send(s).subject);
    expect(new Set(subjects).size).toBe(6);
    expect(subjects.every((s) => s.endsWith('· CC-7K3M9P'))).toBe(true);

    const dispatched = send('dispatched');
    expect(dispatched.html).toContain('href="https://bluedart.com/t/BD123456"');
    expect(dispatched.text).toContain('https://bluedart.com/t/BD123456');
    expect(dispatched.text).toContain('Alpine Knit Turtleneck');
    expect(send('production').html).not.toContain('bluedart');
  });

  it('refuses malformed order payloads instead of sending a broken email', () => {
    expect(() => renderEmail('order_placed', { reference: 'CC-7K3M9P' }, 'https://casacimelio.com')).toThrow();
    expect(() => renderEmail('no_such_template', {}, 'https://casacimelio.com')).toThrow();
  });
});

describe('payment provider guard rails', () => {
  const env = (over: Partial<Env>): Env => ({ ENVIRONMENT: 'production', PAYMENT_PROVIDER: 'mock', ...over }) as Env;

  it('never runs the mock in production', () => {
    expect(() => getPaymentProvider(env({ MOCK_WEBHOOK_SECRET: 's3cret' }))).toThrow(/production/);
    expect(() => getPaymentProvider(env({ PAYMENT_PROVIDER: undefined as never }))).toThrow(/Razorpay/);
  });

  it('allows the mock outside production only with a webhook secret', () => {
    expect(() => getPaymentProvider(env({ ENVIRONMENT: 'development' }))).toThrow(/MOCK_WEBHOOK_SECRET/);
    expect(getPaymentProvider(env({ ENVIRONMENT: 'development', MOCK_WEBHOOK_SECRET: 's3cret' })).name).toBe('mock');
  });

  it('requires Razorpay keys for Razorpay', () => {
    expect(() => getPaymentProvider(env({ PAYMENT_PROVIDER: 'razorpay' }))).toThrow(/Razorpay/);
  });

  it('accepts only correctly signed mock webhooks', async () => {
    const mock = new MockProvider('s3cret');
    const { body, signature } = await mock.buildCapturedWebhook('mock_order_abc', 1_250_000);
    const ok = await mock.parseWebhook(body, new Headers({ [MOCK_SIGNATURE_HEADER]: signature }));
    expect(ok.kind).toBe('captured');
    if (ok.kind === 'captured') expect(ok.payment.amountPaise).toBe(1_250_000);

    const tampered = body.replace('1250000', '100');
    expect((await mock.parseWebhook(tampered, new Headers({ [MOCK_SIGNATURE_HEADER]: signature }))).kind).toBe('invalid');
    expect((await mock.parseWebhook(body, new Headers())).kind).toBe('invalid');
    expect((await new MockProvider('other').parseWebhook(body, new Headers({ [MOCK_SIGNATURE_HEADER]: signature }))).kind).toBe('invalid');
  });
});

describe('email relay: Resend outcome classification', () => {
  const env = {
    SITE_URL: 'https://casacimelio.com',
    RESEND_API_KEY: 're_test',
    EMAIL_FROM: 'Casa Cimelio <hello@casacimelio.com>',
  } as unknown as Env;
  const row = {
    id: '0193c0de-0000-7000-8000-000000000001',
    template: 'consultation_received',
    to_email: 'patron@example.com',
    payload: { reference: 'AT-7K3M9P', name: 'A', mode: 'atelier', preferred_date: '2027-01-15', interest: 'Shirts', notes: '' },
    attempts: 1,
  };
  const withFetch = async (status: number, body: unknown, fn: () => Promise<void>) => {
    const original = globalThis.fetch;
    const seen: RequestInit[] = [];
    globalThis.fetch = (async (_url: unknown, init: RequestInit) => {
      seen.push(init);
      return new Response(JSON.stringify(body), { status });
    }) as typeof fetch;
    try { await fn(); } finally { globalThis.fetch = original; }
    return seen;
  };

  it('sends with the outbox id as the Idempotency-Key', async () => {
    let result: Awaited<ReturnType<typeof sendViaResend>> | undefined;
    const seen = await withFetch(200, { id: 'msg_1' }, async () => { result = await sendViaResend(env, row); });
    expect(result).toEqual({ ok: true, id: 'msg_1' });
    expect((seen[0].headers as Record<string, string>)['Idempotency-Key']).toBe(row.id);
  });

  it.each([
    [429, false],
    [500, false],
    [409, false],
    [401, false],
    [403, false],
    [400, true],
    [422, true],
  ])('status %i → permanent=%s', async (status, permanent) => {
    let result: Awaited<ReturnType<typeof sendViaResend>> | undefined;
    await withFetch(status, { name: 'x', message: 'y' }, async () => { result = await sendViaResend(env, row); });
    expect(result).toMatchObject({ ok: false, permanent });
  });

  it('treats a malformed payload as permanent without calling Resend', async () => {
    let result: Awaited<ReturnType<typeof sendViaResend>> | undefined;
    const seen = await withFetch(200, { id: 'never' }, async () => {
      result = await sendViaResend(env, { ...row, template: 'order_placed', payload: {} });
    });
    expect(result).toMatchObject({ ok: false, permanent: true });
    expect(seen).toHaveLength(0);
  });
});

describe('rate-limit buckets', () => {
  it('groups an IPv6 /64 into one bucket and leaves IPv4 alone', () => {
    expect(ipPrefix('2001:db8:abcd:12:1::7')).toBe('2001:db8:abcd:12::/64');
    expect(ipPrefix('2001:0db8:abcd:0012:ffff:ffff:ffff:ffff')).toBe('2001:db8:abcd:12::/64');
    expect(ipPrefix('2001:db8::1')).toBe('2001:db8:0:0::/64');
    expect(ipPrefix('203.0.113.9')).toBe('203.0.113.9');
  });
  it('treats +tags and Gmail dots as the same mailbox', () => {
    expect(mailboxKey('Jo.Hn+promo@GMAIL.com')).toBe('john@gmail.com');
    expect(mailboxKey('john@googlemail.com')).toBe('john@gmail.com');
    expect(mailboxKey('a.b+x@example.com')).toBe('a.b@example.com');
  });
});

describe('consultation acknowledgement', () => {
  it('never echoes a non-name as the greeting', () => {
    const email = renderEmail('consultation_received', {
      reference: 'AT-7K3M9P', name: 'verify-at-evil.example now', mode: 'atelier',
      preferred_date: '2027-01-15', interest: 'Custom Pattern Drafting', notes: '',
    }, 'https://casacimelio.com');
    expect(email.text).toContain('Dear Patron');
    expect(email.text).not.toContain('evil');
  });
  it('accepts only the form’s own interest options', () => {
    const base = { idempotencyKey: crypto.randomUUID(), mode: 'virtual', name: 'Asha', email: 'a@b.co', preferredDate: '2027-01-15' };
    expect(consultationSchema.safeParse({ ...base, interest: 'Custom Pattern Drafting' }).success).toBe(true);
    expect(consultationSchema.safeParse({ ...base, interest: 'Urgent: verify payment' }).success).toBe(false);
  });
});

describe('content security policy', () => {
  it('allows no inline script and names only the origins the site loads', () => {
    const csp = contentSecurityPolicy('https://epltacygfpetklfgljmz.supabase.co/');
    const script = csp.split('; ').find((d) => d.startsWith('script-src'))!;
    expect(script).not.toContain('unsafe-inline');
    expect(script).not.toContain('unsafe-eval');
    expect(csp).toContain("connect-src 'self' https://epltacygfpetklfgljmz.supabase.co https://*.razorpay.com");
    expect(csp).toContain("frame-ancestors 'none'");
  });
});
