/**
 * Input schemas shared by the Worker (enforcement) and the storefront (early feedback).
 * Parse, don't validate: handlers receive these typed values, never raw bodies.
 */
import { z } from 'zod';
import {
  getPlacementsForCategory,
  MONOGRAM_STYLES,
  MONOGRAM_THREADS,
} from '../src/utils/monogram';
import { MAX_QUANTITY } from './pricing';

export const SIZES = ['S', 'M', 'L', 'XL', 'Made-to-Measure'] as const;
export const CATEGORIES = [
  'overcoats', 'turtlenecks', 'polos', 'sweaters', 'shirts', 'trousers',
  't-shirts', 'relaxed-trousers', 'tailored-trousers',
] as const;

const slugId = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(80);
const singleLine = (max: number) =>
  z.string().trim().max(max).refine((s) => !/[\u0000-\u001f\u007f]/.test(s), 'control characters');
const multiLine = (max: number) =>
  z.string().trim().max(max).refine((s) => !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(s), 'control characters');

export const emailSchema = z.string().trim().toLowerCase().pipe(z.email().max(254));

export const monogramSchema = z.object({
  initials: z.string().regex(/^[A-Z]{1,3}$/),
  placement: z.string().max(40),
  style: z.enum(MONOGRAM_STYLES.map((s) => s.id) as [string, ...string[]]),
  thread: z.enum(MONOGRAM_THREADS.map((t) => t.id) as [string, ...string[]]),
});
export type MonogramInput = z.infer<typeof monogramSchema>;

/** Placement must be valid for the garment's category (checked once the product is known). */
export function isPlacementValidForCategory(
  placement: string,
  category: (typeof CATEGORIES)[number]
): boolean {
  return getPlacementsForCategory(category).some((p) => p.id === placement);
}

export const checkoutLineSchema = z.object({
  lineKey: z.string().min(1).max(600),
  productId: slugId,
  fabricId: slugId,
  colour: singleLine(80).min(1),
  size: z.enum(SIZES),
  notes: multiLine(1000).optional().default(''),
  monogram: monogramSchema.nullable().optional(),
  quantity: z.number().int().min(1).max(MAX_QUANTITY),
});
export type CheckoutLine = z.infer<typeof checkoutLineSchema>;

export const checkoutSchema = z.object({
  idempotencyKey: z.uuid(),
  contact: z.object({
    fullName: singleLine(120).min(2),
    phone: z.string().trim().regex(/^\+?[0-9 ()-]{6,24}$/, 'phone'),
    email: emailSchema,
    address: multiLine(1000).min(10),
  }),
  lines: z.array(checkoutLineSchema).min(1).max(30),
});
export type CheckoutInput = z.infer<typeof checkoutSchema>;

/** The Consultation form's options, verbatim. A closed set keeps free text out of patron email. */
export const CONSULTATION_INTERESTS = [
  'Shirts & Tailored Trousers',
  'Complete Warm-Weather Wardrobe',
  'Ceremonial & Evening Linen',
  'Custom Pattern Drafting',
] as const;

export const consultationSchema = z.object({
  idempotencyKey: z.uuid(),
  mode: z.enum(['atelier', 'virtual']),
  name: singleLine(120).min(1),
  email: emailSchema,
  preferredDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  interest: z.enum(CONSULTATION_INTERESTS),
  notes: multiLine(2000).optional().default(''),
});
export type ConsultationInput = z.infer<typeof consultationSchema>;

export const waitlistSchema = z.object({
  productId: slugId,
  email: emailSchema,
});

export const searchSchema = z.object({
  q: z.string().trim().min(2).max(80),
});

export const damageReportSchema = z.object({
  reference: z.string().regex(/^CC-[0-9A-HJKMNP-TV-Z]{6}$/i),
  description: multiLine(4000).min(10),
  evidenceUrl: z.url({ protocol: /^https$/ }).max(1000),
});
