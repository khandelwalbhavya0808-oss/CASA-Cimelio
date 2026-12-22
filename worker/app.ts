/**
 * HTTP surface of the Worker: /api/* JSON routes, and the HTML shell for every page path.
 * Static files (/assets/*, hashed bundles) never reach this code: wrangler serves them first.
 */
import { Hono, type Context } from 'hono';
import { ZodError } from 'zod';
import { getCatalog } from './catalog';
import { assertConfig, ConfigError, type Env } from './env';
import { metaForPath, renderShell, SECURITY_HEADERS } from './html';
import { AppError, errorBody } from './lib/errors';
import { createLogger, type Logger } from './lib/log';
import { serviceClient } from './lib/supabase';
import { adminRoutes } from './routes/admin';
import { catalogRoutes } from './routes/catalog';
import { checkoutRoutes } from './routes/checkout';
import { formRoutes } from './routes/forms';
import { paymentRoutes } from './routes/payments';

export type AppEnv = { Bindings: Env; Variables: { log: Logger; requestId: string } };

export const app = new Hono<AppEnv>();

// Request context: id, structured logger, config check, RED-style access log.
app.use('*', async (c, next) => {
  const requestId = c.req.header('cf-ray') ?? crypto.randomUUID();
  const log = createLogger({
    request_id: requestId,
    environment: c.env.ENVIRONMENT,
    method: c.req.method,
    route: new URL(c.req.url).pathname.replace(/\/(CC|AT)-[0-9A-Z]{6}/gi, '/:ref'),
  });
  c.set('log', log);
  c.set('requestId', requestId);
  const started = Date.now();
  assertConfig(c.env);
  await next();
  c.res.headers.set('X-Request-Id', requestId);
  if (new URL(c.req.url).pathname.startsWith('/api/')) {
    log.info('http.request_completed', { status: c.res.status, duration_ms: Date.now() - started });
  }
});

// Browser POSTs must come from our own origin (webhooks are exempt: they are signed).
app.use('/api/*', async (c, next) => {
  const path = new URL(c.req.url).pathname;
  if (c.req.method !== 'GET' && !path.startsWith('/api/payments/webhook/')) {
    const origin = c.req.header('origin');
    const allowed = new URL(c.env.SITE_URL).origin;
    const devOk = c.env.ENVIRONMENT !== 'production' && origin && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
    if (origin && origin !== allowed && !devOk) {
      throw new AppError('FORBIDDEN', { detail: `cross-origin request from ${origin}` });
    }
  }
  await next();
  if (!c.res.headers.has('Cache-Control')) c.res.headers.set('Cache-Control', 'no-store');
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) c.res.headers.set(k, v);
});

app.get('/api/health', (c) => c.json({ ok: true }));
app.get('/api/health/ready', async (c) => {
  const { error } = await serviceClient(c.env).from('policy_settings').select('id').limit(1);
  if (error) {
    c.get('log').error('health.db_unreachable', { error: error.message });
    return c.json({ ok: false }, 503);
  }
  return c.json({ ok: true });
});

app.route('/api', catalogRoutes);
app.route('/api', checkoutRoutes);
app.route('/api', paymentRoutes);
app.route('/api', formRoutes);
app.route('/api/admin', adminRoutes);

app.all('/api/*', () => {
  throw new AppError('NOT_FOUND');
});

// Every page path: the SPA shell with the live catalogue and per-page meta inlined.
app.get('*', async (c) => {
  const url = new URL(c.req.url);
  const shellReq = new Request(new URL('/', url), { headers: c.req.raw.headers });
  const shell = await c.env.ASSETS.fetch(shellReq);
  if (!(shell.headers.get('content-type') ?? '').includes('text/html')) return shell;

  let catalogJson: string | null = null;
  let catalog = null;
  try {
    const snap = await getCatalog(c.env, c.executionCtx as ExecutionContext, c.get('log'));
    catalogJson = snap.json;
    catalog = snap.payload;
  } catch (err) {
    // The storefront falls back to fetching /api/catalog itself; never fail the page.
    c.get('log').error('catalog.inline_failed', { error: err as Error });
  }
  const siteUrl = c.env.SITE_URL.replace(/\/$/, '');
  const meta = metaForPath(url.pathname, catalog, siteUrl);
  // Public, browser-safe values only (the anon key is designed to be public; RLS guards data).
  const configJson = JSON.stringify({
    supabaseUrl: c.env.SUPABASE_URL,
    supabaseAnonKey: c.env.SUPABASE_ANON_KEY,
  });
  const canonical = `${siteUrl}${url.pathname === '/' ? '/' : url.pathname.replace(/\/$/, '')}`;
  return renderShell(shell, catalogJson, meta, canonical, configJson, c.env.SUPABASE_URL);
});

app.onError((err, c: Context<AppEnv>) => {
  const log = c.get('log') ?? createLogger({ request_id: 'unknown' });
  let appErr: AppError;
  if (err instanceof AppError) appErr = err;
  else if (err instanceof ZodError) {
    appErr = new AppError('VALIDATION', { detail: err.issues.map((i) => `${i.path.join('.')}: ${i.code}`).join('; ') });
  } else if (err instanceof SyntaxError) appErr = new AppError('VALIDATION', { detail: 'malformed JSON' });
  else if (err instanceof ConfigError) appErr = new AppError('PAYMENT_UNAVAILABLE', { detail: err.message, cause: err });
  else appErr = new AppError('INTERNAL', { detail: err.message, cause: err });

  const fields = { code: appErr.code, status: appErr.status, detail: appErr.message, cause: appErr.cause as Error };
  if (appErr.isClientError) log.info('http.request_rejected', fields);
  else log.error('http.request_failed', fields);

  return c.json(errorBody(appErr), appErr.status as 400);
});
