/**
 * One error shape for every response: { error: { code, message } }.
 * Visitors see a stable code and generic, polite copy; operators see the full cause in logs.
 */
import { DB_ERROR_CODES, type DbErrorCode } from '../../shared/orders';

export type ErrorCode =
  | 'VALIDATION'
  | 'UNAUTHENTICATED'
  | 'EMAIL_NOT_VERIFIED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'RATE_LIMITED'
  | 'CONFLICT'
  | 'IDEMPOTENCY_CONFLICT'
  | 'PRICE_CHANGED'
  | 'UNPRICED_ITEM'
  | 'PRODUCT_UNAVAILABLE'
  | 'INVALID_TRANSITION'
  | 'PAYMENT_UNAVAILABLE'
  | 'BAD_SIGNATURE'
  | 'INTERNAL';

const PUBLIC_MESSAGES: Record<ErrorCode, string> = {
  VALIDATION: 'Please check the details and try again.',
  UNAUTHENTICATED: 'Please verify your email to continue.',
  EMAIL_NOT_VERIFIED: 'Please verify this email address to continue.',
  FORBIDDEN: 'This action is not available.',
  NOT_FOUND: 'We could not find that.',
  RATE_LIMITED: 'Too many attempts. Please wait a few minutes and try again.',
  CONFLICT: 'This has already been updated. Please refresh and try again.',
  IDEMPOTENCY_CONFLICT: 'Your bag changed while placing the commission. Please try again.',
  PRICE_CHANGED: 'A price was updated by the atelier. Please review your bag and try again.',
  UNPRICED_ITEM:
    'One or more pieces are still being priced by the atelier. Please book a Design Consultation and we will prepare your commission personally.',
  PRODUCT_UNAVAILABLE: 'One of these pieces is no longer available in the size, fabric or colour chosen. Please choose again.',
  INVALID_TRANSITION: 'This commission can no longer be changed in that way.',
  PAYMENT_UNAVAILABLE: 'Payment is temporarily unavailable. Please try again shortly.',
  BAD_SIGNATURE: 'Invalid request.',
  INTERNAL: 'Something went wrong on our side. Please try again in a moment.',
};

export const STATUS: Record<ErrorCode, number> = {
  VALIDATION: 400,
  UNAUTHENTICATED: 401,
  EMAIL_NOT_VERIFIED: 403,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  RATE_LIMITED: 429,
  CONFLICT: 409,
  IDEMPOTENCY_CONFLICT: 409,
  PRICE_CHANGED: 409,
  UNPRICED_ITEM: 422,
  PRODUCT_UNAVAILABLE: 422,
  INVALID_TRANSITION: 409,
  PAYMENT_UNAVAILABLE: 503,
  BAD_SIGNATURE: 400,
  INTERNAL: 500,
};

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly publicMessage: string;
  constructor(code: ErrorCode, options?: { cause?: unknown; detail?: string; message?: string }) {
    super(options?.detail ?? code, { cause: options?.cause });
    this.name = 'AppError';
    this.code = code;
    this.status = STATUS[code];
    this.publicMessage = options?.message ?? PUBLIC_MESSAGES[code];
  }
  /** Caller-fault errors are logged at info, system faults at error. */
  get isClientError(): boolean {
    return this.status < 500;
  }
}

const DB_TO_APP: Partial<Record<DbErrorCode, ErrorCode>> = {
  idempotency_conflict: 'IDEMPOTENCY_CONFLICT',
  price_changed: 'PRICE_CHANGED',
  unpriced_item: 'UNPRICED_ITEM',
  product_unavailable: 'PRODUCT_UNAVAILABLE',
  invalid_transition: 'INVALID_TRANSITION',
  order_not_found: 'NOT_FOUND',
  forbidden: 'FORBIDDEN',
  not_authenticated: 'UNAUTHENTICATED',
};

/** Translate a PostgREST error carrying one of our stable codes; otherwise INTERNAL. */
export function fromDbError(err: { message?: string; code?: string } | null | undefined, context: string): AppError {
  const message = err?.message ?? '';
  if (message in DB_ERROR_CODES) {
    const mapped = DB_TO_APP[message as DbErrorCode];
    if (mapped) return new AppError(mapped, { detail: `${context}: ${message}` });
    const status = DB_ERROR_CODES[message as DbErrorCode];
    return new AppError(status === 404 ? 'NOT_FOUND' : status === 403 ? 'FORBIDDEN' : status >= 500 ? 'INTERNAL' : status === 409 ? 'CONFLICT' : 'VALIDATION', {
      detail: `${context}: ${message}`,
    });
  }
  return new AppError('INTERNAL', { detail: `${context}: ${err?.code ?? '?'} ${message}`.slice(0, 500), cause: err });
}

export function errorBody(err: AppError) {
  return { error: { code: err.code, message: err.publicMessage } };
}
