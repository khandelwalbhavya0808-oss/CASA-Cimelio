import { Hono } from 'hono';
import { searchSchema } from '../../shared/validation';
import type { AppEnv } from '../app';
import { getCatalog } from '../catalog';
import { fromDbError } from '../lib/errors';
import { clientIpBucket, enforceRateLimits } from '../lib/ratelimit';
import { anonClient } from '../lib/supabase';

export const catalogRoutes = new Hono<AppEnv>();

catalogRoutes.get('/catalog', async (c) => {
  const snap = await getCatalog(c.env, c.executionCtx as ExecutionContext, c.get('log'));
  return c.body(snap.json, 200, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'public, max-age=30, stale-while-revalidate=300',
  });
});

// Answers are cached at the edge per normalised query, so repeated searches never reach
// Postgres; only cache misses are rate-limited (per IP), which keeps the trigram query from
// being a cheap way to load the database.
catalogRoutes.get('/search', async (c) => {
  const { q } = searchSchema.parse({ q: c.req.query('q') ?? '' });
  const norm = q.toLowerCase().replace(/\s+/g, ' ');
  const cacheKey = new Request(`https://cache.casacimelio.internal/search?q=${encodeURIComponent(norm)}`);
  const hit = await caches.default.match(cacheKey);
  if (hit) return new Response(hit.body, hit);

  await enforceRateLimits(c, [{ bucket: `search:ip:${await clientIpBucket(c)}`, max: 120, windowSeconds: 60 }]);
  const { data, error } = await anonClient(c.env).rpc('search_catalog', { p_query: norm });
  if (error) throw fromDbError(error, 'search_catalog');
  const res = new Response(JSON.stringify(data), {
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=60' },
  });
  c.executionCtx.waitUntil(caches.default.put(cacheKey, res.clone()));
  return res;
});
