/**
 * Transactional email templates in the house style (ivory ground, espresso type, serif display).
 * Every interpolated value is HTML-escaped; payloads are data, never markup.
 */
import { STAGE_LABELS, type OrderStage } from '../../shared/orders';

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

export class TemplateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TemplateError';
  }
}

interface OrderItem {
  name: string;
  category: string;
  fabric: string;
  colour: string;
  size: string;
  quantity: number;
  notes: string;
  monogram: { initials: string; placement: string } | null;
  line_total_paise: number;
}

interface OrderPayload {
  reference: string;
  full_name: string;
  stage: OrderStage;
  total_paise: number;
  refunded_paise: number;
  shipping_address: string;
  tracking_carrier: string | null;
  tracking_number: string | null;
  tracking_url: string | null;
  cancel_reason: string | null;
  policy: Record<string, number | string>;
  items: OrderItem[];
  refund_paise?: number;
  event?: string;
  description?: string;
  evidence_url?: string;
  captured_paise?: number;
  expected_paise?: number;
  provider_payment_id?: string;
}

const esc = (v: unknown): string =>
  String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

export const inr = (paise: number): string =>
  `₹${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: paise % 100 === 0 ? 0 : 2, maximumFractionDigits: 2 })}`;

// Mail to an address nobody has verified (the consultation acknowledgement) must not carry
// attacker-chosen text: only a plausible personal name is echoed, otherwise a neutral greeting.
const firstName = (full: string) => {
  const first = full.trim().split(/\s+/)[0] ?? '';
  return /^[\p{L}][\p{L}\p{M}'’-]{0,29}$/u.test(first) ? first : 'Patron';
};

function layout(siteUrl: string, heading: string, bodyHtml: string): string {
  return `<!doctype html><html><body style="margin:0;background:#FBF7F2;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#FBF7F2;">
<tr><td align="center" style="padding:40px 16px;">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;">
<tr><td style="font-family:Georgia,'Times New Roman',serif;font-size:13px;letter-spacing:4px;text-transform:uppercase;color:#7A5A4A;padding-bottom:28px;">Casa Cimelio</td></tr>
<tr><td style="font-family:Georgia,'Times New Roman',serif;font-size:28px;line-height:36px;color:#311114;padding-bottom:20px;">${esc(heading)}</td></tr>
<tr><td style="font-family:Helvetica,Arial,sans-serif;font-size:15px;line-height:24px;color:#4A3B36;">${bodyHtml}</td></tr>
<tr><td style="font-family:Helvetica,Arial,sans-serif;font-size:12px;line-height:19px;color:#8C7B74;padding-top:36px;border-top:1px solid #E5DACE;">
Made to order in our Indian atelier · <a href="${esc(siteUrl)}" style="color:#7A5A4A;">casacimelio.com</a>
</td></tr></table></td></tr></table></body></html>`;
}

const p = (html: string) => `<p style="margin:0 0 16px;">${html}</p>`;
const button = (href: string, label: string) =>
  `<p style="margin:24px 0;"><a href="${esc(href)}" style="display:inline-block;background:#311114;color:#FBF7F2;text-decoration:none;font-family:Helvetica,Arial,sans-serif;font-size:12px;letter-spacing:1px;text-transform:uppercase;padding:14px 24px;border-radius:999px;">${esc(label)}</a></p>`;

function itemsTable(items: OrderItem[]): string {
  const rows = items
    .map(
      (i) => `<tr><td style="padding:10px 0;border-bottom:1px solid #E5DACE;">
<strong style="color:#311114;">${esc(i.quantity)} × ${esc(i.name)}</strong><br/>
<span style="font-size:13px;color:#7A6A63;">${esc(i.colour)} · ${esc(i.size)} · ${esc(i.fabric)}${
        i.monogram ? ` · Monogram “${esc(i.monogram.initials)}”` : ''
      }${i.notes ? `<br/>${esc(i.notes)}` : ''}</span></td>
<td align="right" style="padding:10px 0;border-bottom:1px solid #E5DACE;white-space:nowrap;">${esc(inr(i.line_total_paise))}</td></tr>`
    )
    .join('');
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 20px;">${rows}</table>`;
}

const itemsText = (items: OrderItem[]) =>
  items
    .map((i) => `- ${i.quantity} × ${i.name} (${i.colour}, ${i.size}, ${i.fabric})${i.monogram ? ` · Monogram "${i.monogram.initials}"` : ''} — ${inr(i.line_total_paise)}`)
    .join('\n');

/** "Alpine Knit Turtleneck" for a single piece, "commission" when there are several. */
const pieceName = (items: OrderItem[]) =>
  items.length === 1 && items[0].quantity === 1 ? items[0].name : 'commission';

/** One email per stage change. "placed" is the order confirmation (order_placed). */
const STAGE_COPY: Partial<Record<OrderStage, { subject: string; line: (piece: string) => string }>> = {
  awaiting_confirmation: {
    subject: 'Please review and confirm your commission',
    line: () =>
      'Before we begin, please review the summary of your commission below. We start only after you confirm it, and what you confirm is exactly what we make. You can cancel free of charge until we begin cutting your cloth.',
  },
  cutting: {
    subject: 'Thank you — your commission is confirmed',
    line: (piece) => `Your ${piece} is confirmed and your cloth is now being cut. We make exactly what you confirmed.`,
  },
  production: {
    subject: 'Your piece is in production',
    line: (piece) => `Work has begun on your ${piece}. Each piece is made to order and takes the time it needs.`,
  },
  quality_check: {
    subject: 'Your piece is in its final check',
    line: (piece) => `Your ${piece} is complete and now in its final quality check before it leaves the atelier.`,
  },
  dispatched: {
    subject: 'Your commission is on its way',
    line: (piece) =>
      `Your ${piece} has left the atelier and is on its way to you. When it arrives, please film the opening of the sealed package in one continuous video, with the shipping label visible.`,
  },
  delivered: {
    subject: 'Your commission has been delivered',
    line: (piece) => `Your ${piece} has been delivered. We hope it becomes a favourite.`,
  },
};

function orderEmail(template: string, d: OrderPayload, siteUrl: string): RenderedEmail {
  const link = `${siteUrl}/commissions/${encodeURIComponent(d.reference)}`;
  const name = esc(firstName(d.full_name));
  const policy = d.policy ?? {};
  switch (template) {
    case 'order_placed': {
      const html = layout(siteUrl, `Commission ${d.reference} received`,
        p(`Dear ${name}, thank you. Your payment of <strong>${esc(inr(d.total_paise))}</strong> has been received and your commission is with our atelier.`) +
        itemsTable(d.items) +
        p(`Before any cloth is cut we will send you a summary to confirm. You may cancel free of charge until cutting begins.`) +
        button(link, 'View commission'));
      return {
        subject: `Your Casa Cimelio commission ${d.reference}`,
        html,
        text: `Dear ${firstName(d.full_name)}, thank you. Payment of ${inr(d.total_paise)} received for commission ${d.reference}.\n\n${itemsText(d.items)}\n\nWe will send a summary to confirm before any cloth is cut. Free cancellation until cutting begins.\n\n${link}`,
      };
    }
    case 'order_stage': {
      const label = STAGE_LABELS[d.stage] ?? d.stage;
      const stage = STAGE_COPY[d.stage];
      const copy = stage?.line(pieceName(d.items)) ?? `Your commission is now: ${label}.`;
      let extra = '';
      let extraText = '';
      if (d.stage === 'awaiting_confirmation') {
        extra = itemsTable(d.items) + button(link, 'Review & confirm');
        extraText = `\n\n${itemsText(d.items)}\n\nReview and confirm: ${link}`;
      } else if (d.stage === 'dispatched' && d.tracking_number) {
        const parcel = [d.tracking_carrier, d.tracking_number].filter(Boolean).join(' · ');
        extra =
          p(`Tracking: <strong>${esc(parcel)}</strong>`) +
          (d.tracking_url ? button(d.tracking_url, 'Track your parcel') : '') +
          p(`<a href="${esc(link)}" style="color:#7A5A4A;">View commission</a>`);
        extraText = `\n\nTracking: ${parcel}${d.tracking_url ? `\nTrack your parcel: ${d.tracking_url}` : ''}\n\nView commission: ${link}`;
      } else if (d.stage === 'delivered') {
        const hours = Number(policy.damage_report_hours ?? 48);
        extra = p(`If anything arrived damaged, please report it within ${esc(hours)} hours with your unboxing video or a link to it.`) + button(link, 'View commission');
        extraText = `\n\nIf anything arrived damaged, please report it within ${hours} hours with your unboxing video or link: ${link}`;
      } else {
        extra = button(link, 'View commission');
        extraText = `\n\n${link}`;
      }
      return {
        subject: `${stage?.subject ?? label} · ${d.reference}`,
        html: layout(siteUrl, label, p(`Dear ${name},`) + p(esc(copy)) + extra),
        text: `Dear ${firstName(d.full_name)},\n\n${copy}${extraText}`,
      };
    }
    case 'order_cancelled': {
      const refund = d.total_paise - d.refunded_paise;
      const days = Number(policy.refund_processing_days ?? 7);
      return {
        subject: `Commission ${d.reference} cancelled`,
        html: layout(siteUrl, 'Commission cancelled',
          p(`Dear ${name}, your commission ${esc(d.reference)} has been cancelled.`) +
          p(`A refund of <strong>${esc(inr(refund))}</strong> will be returned to your original payment method within ${esc(days)} working days.`)),
        text: `Dear ${firstName(d.full_name)}, commission ${d.reference} has been cancelled. A refund of ${inr(refund)} will be returned to your original payment method within ${days} working days.`,
      };
    }
    case 'refund_issued': {
      const amount = d.refund_paise ?? 0;
      return {
        subject: `Refund issued · Commission ${d.reference}`,
        html: layout(siteUrl, 'Refund issued',
          p(`Dear ${name}, we have issued a refund of <strong>${esc(inr(amount))}</strong> for commission ${esc(d.reference)} to your original payment method.`) +
          p('Your bank may take a few working days to show it.')),
        text: `Dear ${firstName(d.full_name)}, we have issued a refund of ${inr(amount)} for commission ${d.reference} to your original payment method.`,
      };
    }
    case 'damage_report_received':
      return {
        subject: `We have your report · Commission ${d.reference}`,
        html: layout(siteUrl, 'We have your report',
          p(`Dear ${name}, thank you for letting us know. Our client concierge will review your report for ${esc(d.reference)} and reply personally.`)),
        text: `Dear ${firstName(d.full_name)}, thank you. Our client concierge will review your report for ${d.reference} and reply personally.`,
      };
    case 'admin_new_order':
      return {
        subject: `New commission ${d.reference} · ${inr(d.total_paise)}`,
        html: layout(siteUrl, `New commission ${d.reference}`,
          p(`${esc(d.full_name)} · ${esc(inr(d.total_paise))} paid.`) + itemsTable(d.items) +
          p(`Ship to: ${esc(d.shipping_address)}`) + button(`${siteUrl}/admin`, 'Open admin')),
        text: `New commission ${d.reference} from ${d.full_name}, ${inr(d.total_paise)} paid.\n\n${itemsText(d.items)}\n\nShip to: ${d.shipping_address}`,
      };
    case 'admin_order_update': {
      const what = d.event === 'cutting' ? 'confirmed the summary — ready to cut' : d.event === 'cancelled' ? 'cancelled the commission' : `moved it to ${d.event}`;
      return {
        subject: `${d.reference}: patron ${what}`,
        html: layout(siteUrl, `${d.reference} updated`, p(`${esc(d.full_name)} ${esc(what)}.`) + button(`${siteUrl}/admin`, 'Open admin')),
        text: `${d.full_name} ${what} (${d.reference}).`,
      };
    }
    case 'admin_damage_report':
      return {
        subject: `Damage report · ${d.reference}`,
        html: layout(siteUrl, `Damage report · ${d.reference}`,
          p(`${esc(d.full_name)} reported:`) + p(esc(d.description)) +
          p(`Evidence link (provided by the customer — open with care): ${esc(d.evidence_url)}`) + button(`${siteUrl}/admin`, 'Open admin')),
        text: `${d.full_name} reported damage on ${d.reference}:\n\n${d.description}\n\nEvidence (customer-provided link): ${d.evidence_url}`,
      };
    case 'admin_payment_alert': {
      const captured = inr(Number(d.captured_paise));
      const expected = inr(Number(d.expected_paise));
      return {
        subject: `Action needed: payment mismatch on ${d.reference}`,
        html: layout(siteUrl, `Payment mismatch · ${d.reference}`,
          p(`A payment of ${esc(captured)} was captured, but the commission total is ${esc(expected)}. It was not accepted.`) +
          p(`Refund it from the Razorpay dashboard (payment ${esc(d.provider_payment_id)}), then contact ${esc(d.full_name)}.`) +
          button(`${siteUrl}/admin`, 'Open admin')),
        text: `Payment mismatch on ${d.reference}: captured ${captured}, expected ${expected}. Not accepted. Refund payment ${d.provider_payment_id} from the Razorpay dashboard and contact ${d.full_name}.`,
      };
    }
    default:
      throw new TemplateError(`unknown order template ${template}`);
  }
}

interface ConsultationPayload {
  reference: string;
  name: string;
  email: string;
  mode: 'atelier' | 'virtual';
  preferred_date: string;
  interest: string;
  notes: string;
}

function consultationEmail(template: string, d: ConsultationPayload, siteUrl: string): RenderedEmail {
  const format = d.mode === 'atelier' ? 'Mumbai Atelier fitting' : 'Virtual Measurement session';
  if (template === 'consultation_received') {
    return {
      subject: `Your consultation request · Ref ${d.reference}`,
      html: layout(siteUrl, 'We look forward to welcoming you',
        p(`Dear ${esc(firstName(d.name))}, thank you for requesting a ${esc(format)} (${esc(d.interest)}) on ${esc(d.preferred_date)}.`) +
        p(`Your reference is <strong>${esc(d.reference)}</strong>. Our head pattern cutter's studio will confirm the appointment with you personally.`)),
      text: `Dear ${firstName(d.name)}, thank you for requesting a ${format} (${d.interest}) on ${d.preferred_date}. Reference ${d.reference}. We will confirm personally.`,
    };
  }
  if (template === 'admin_consultation') {
    return {
      subject: `Consultation request ${d.reference} · ${d.preferred_date}`,
      html: layout(siteUrl, `Consultation ${d.reference}`,
        p(`${esc(d.name)} &lt;${esc(d.email)}&gt;`) + p(`${esc(format)} · ${esc(d.interest)} · ${esc(d.preferred_date)}`) +
        (d.notes ? p(esc(d.notes)) : '') + button(`${siteUrl}/admin`, 'Open admin')),
      text: `${d.name} <${d.email}>\n${format} · ${d.interest} · ${d.preferred_date}\n\n${d.notes}`,
    };
  }
  throw new TemplateError(`unknown consultation template ${template}`);
}

export function renderEmail(template: string, payload: Record<string, unknown>, siteUrl: string): RenderedEmail {
  switch (template) {
    case 'order_placed':
    case 'order_stage':
    case 'order_cancelled':
    case 'refund_issued':
    case 'damage_report_received':
    case 'admin_new_order':
    case 'admin_order_update':
    case 'admin_damage_report':
    case 'admin_payment_alert':
      if (typeof payload.reference !== 'string' || !Array.isArray(payload.items)) {
        throw new TemplateError(`malformed payload for ${template}`);
      }
      return orderEmail(template, payload as unknown as OrderPayload, siteUrl);
    case 'consultation_received':
    case 'admin_consultation':
      if (typeof payload.reference !== 'string') throw new TemplateError(`malformed payload for ${template}`);
      return consultationEmail(template, payload as unknown as ConsultationPayload, siteUrl);
    case 'waitlist_reissued': {
      const name = String(payload.product_name ?? 'A piece you saved');
      const link = `${siteUrl}/piece/${encodeURIComponent(String(payload.product_slug ?? ''))}`;
      return {
        subject: `${name} has returned`,
        html: layout(siteUrl, `${name} has returned`,
          p('A silhouette you asked us to watch is available to commission again.') + button(link, 'View the piece')),
        text: `${name} is available to commission again: ${link}`,
      };
    }
    default:
      throw new TemplateError(`unknown template ${template}`);
  }
}
