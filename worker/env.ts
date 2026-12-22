/** Worker bindings and configuration. Secrets never reach the browser bundle. */
export interface Env {
  ASSETS: Fetcher;

  // Plain vars (wrangler.jsonc "vars" or dashboard)
  ENVIRONMENT: 'production' | 'staging' | 'development';
  SITE_URL: string;
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
  EMAIL_FROM: string;
  PAYMENT_PROVIDER?: 'mock' | 'razorpay';
  RAZORPAY_KEY_ID?: string;

  // Secrets (wrangler secret put / dashboard "Encrypt")
  SUPABASE_SERVICE_ROLE_KEY: string;
  RESEND_API_KEY: string;
  RATE_LIMIT_SALT: string;
  MOCK_WEBHOOK_SECRET?: string;
  RAZORPAY_KEY_SECRET?: string;
  RAZORPAY_WEBHOOK_SECRET?: string;
}

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConfigError';
  }
}

const REQUIRED: (keyof Env)[] = [
  'ENVIRONMENT',
  'SITE_URL',
  'SUPABASE_URL',
  'SUPABASE_ANON_KEY',
  'SUPABASE_SERVICE_ROLE_KEY',
  'EMAIL_FROM',
  'RESEND_API_KEY',
  'RATE_LIMIT_SALT',
];

/** Fail loudly on a misconfigured deploy rather than half-working. */
export function assertConfig(env: Env): void {
  const missing = REQUIRED.filter((k) => !env[k]);
  if (missing.length > 0) {
    throw new ConfigError(`missing configuration: ${missing.join(', ')}`);
  }
  if (!['production', 'staging', 'development'].includes(env.ENVIRONMENT)) {
    throw new ConfigError('ENVIRONMENT must be production, staging or development');
  }
}

export const isProduction = (env: Env): boolean => env.ENVIRONMENT === 'production';
