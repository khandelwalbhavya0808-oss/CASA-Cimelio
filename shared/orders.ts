/**
 * Order stage vocabulary shared by the storefront, admin and emails.
 * The database (order_transition_allowed) is the authority; this mirror exists so the
 * UI only offers actions the server will accept. A test keeps the two in sync.
 */

export const ORDER_STAGES = [
  'pending_payment',
  'placed',
  'awaiting_confirmation',
  'cutting',
  'production',
  'quality_check',
  'dispatched',
  'delivered',
  'cancelled',
] as const;
export type OrderStage = (typeof ORDER_STAGES)[number];

/** Customer-facing journey, in order (pending_payment and cancelled are off the path). */
export const JOURNEY: OrderStage[] = [
  'placed',
  'awaiting_confirmation',
  'cutting',
  'production',
  'quality_check',
  'dispatched',
  'delivered',
];

export const STAGE_LABELS: Record<OrderStage, string> = {
  pending_payment: 'Awaiting payment',
  placed: 'Commission placed',
  awaiting_confirmation: 'Awaiting your confirmation',
  cutting: 'Cutting',
  production: 'In production',
  quality_check: 'Quality check',
  dispatched: 'Dispatched',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};

export const TRANSITIONS: ReadonlyArray<readonly [OrderStage, OrderStage]> = [
  ['pending_payment', 'placed'],
  ['pending_payment', 'cancelled'],
  ['placed', 'awaiting_confirmation'],
  ['placed', 'cancelled'],
  ['awaiting_confirmation', 'cutting'],
  ['awaiting_confirmation', 'cancelled'],
  ['cutting', 'production'],
  ['production', 'quality_check'],
  ['quality_check', 'dispatched'],
  ['dispatched', 'delivered'],
];

export function canTransition(from: OrderStage, to: OrderStage): boolean {
  return TRANSITIONS.some(([f, t]) => f === from && t === to);
}

export function nextStages(from: OrderStage): OrderStage[] {
  return TRANSITIONS.filter(([f]) => f === from).map(([, t]) => t);
}

/** Free cancellation until cutting begins. */
export function canCustomerCancel(stage: OrderStage): boolean {
  return canTransition(stage, 'cancelled');
}

export function canCustomerConfirm(stage: OrderStage): boolean {
  return stage === 'awaiting_confirmation';
}

/** Damage reports are accepted within the window (hours) after delivery. */
export function damageWindowOpen(
  stage: OrderStage,
  deliveredAt: string | null,
  windowHours: number,
  now: Date = new Date()
): boolean {
  if (stage !== 'delivered' || !deliveredAt) return false;
  const deadline = new Date(deliveredAt).getTime() + windowHours * 3_600_000;
  return now.getTime() <= deadline;
}

/** Stable error codes raised by the database, mapped to HTTP statuses by the Worker. */
export const DB_ERROR_CODES = {
  idempotency_conflict: 409,
  invalid_transition: 409,
  price_changed: 409,
  unpriced_item: 422,
  product_unavailable: 422,
  invalid_lines: 422,
  invalid_date: 422,
  amount_mismatch: 409,
  order_not_found: 404,
  not_delivered: 409,
  damage_window_closed: 409,
  damage_report_open: 409,
  damage_report_limit: 409,
  too_many_items: 409,
  refund_exceeds_paid: 422,
  refund_needs_review: 409,
  no_paid_payment: 409,
  note_required: 422,
  tracking_required: 422,
  reason_required: 422,
  forbidden: 403,
  not_authenticated: 401,
} as const;
export type DbErrorCode = keyof typeof DB_ERROR_CODES;
