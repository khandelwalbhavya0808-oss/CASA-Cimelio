/**
 * Structured JSON logs (Workers Logs indexes JSON fields). One line per business event,
 * past-tense event names, request_id on every line. Emails are masked; tokens never logged.
 */
export type Level = 'debug' | 'info' | 'warn' | 'error';

export interface Logger {
  readonly requestId: string;
  child(fields: Record<string, unknown>): Logger;
  debug(event: string, fields?: Record<string, unknown>): void;
  info(event: string, fields?: Record<string, unknown>): void;
  warn(event: string, fields?: Record<string, unknown>): void;
  error(event: string, fields?: Record<string, unknown>): void;
}

const REDACT_KEYS = /(authorization|token|secret|password|signature|api[_-]?key|otp|code_verifier)/i;

export function maskEmail(email: string | null | undefined): string | undefined {
  if (!email) return undefined;
  const [user, domain] = email.split('@');
  if (!domain) return '***';
  return `${user.slice(0, 2)}***@${domain}`;
}

function sanitize(value: unknown, depth = 0): unknown {
  if (depth > 4) return '[depth]';
  if (value instanceof Error) {
    return { name: value.name, message: value.message, stack: value.stack?.split('\n').slice(0, 6).join('\n') };
  }
  if (Array.isArray(value)) return value.slice(0, 20).map((v) => sanitize(v, depth + 1));
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = REDACT_KEYS.test(k) ? '[redacted]' : sanitize(v, depth + 1);
    }
    return out;
  }
  return value;
}

export function createLogger(base: Record<string, unknown> & { request_id: string }): Logger {
  const write = (level: Level, event: string, fields?: Record<string, unknown>) => {
    const line = JSON.stringify({
      level,
      event,
      ts: new Date().toISOString(),
      service: 'casa-cimelio-worker',
      ...base,
      ...(fields ? (sanitize(fields) as Record<string, unknown>) : {}),
    });
    if (level === 'error') console.error(line);
    else if (level === 'warn') console.warn(line);
    else console.log(line);
  };
  return {
    requestId: base.request_id,
    child: (fields) => createLogger({ ...base, ...fields }),
    debug: (e, f) => write('debug', e, f),
    info: (e, f) => write('info', e, f),
    warn: (e, f) => write('warn', e, f),
    error: (e, f) => write('error', e, f),
  };
}
