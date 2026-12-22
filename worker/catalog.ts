/**
 * Catalogue read path, built for "instant":
 *   1. isolate memory (sub-millisecond), then
 *   2. Cloudflare's edge cache (same colo, ~1 ms), then
 *   3. Postgres via one RPC (get_public_catalog).
 * Fresh for 30 s; served stale while revalidating in the background; if Postgres is down,
 * the last good copy keeps the storefront up (up to 7 days old).
 */
import { mapCatalog, type CatalogPayload, type CatalogRows } from '../shared/catalog';
import type { Env } from './env';
import type { Logger } from './lib/log';
import { anonClient } from './lib/supabase';

const CACHE_URL = 'https://catalog-cache.casacimelio.internal/v1';
export const FRESH_MS = 30_000;
const STALE_MAX_S = 7 * 24 * 3600;

interface Snapshot {
  payload: CatalogPayload;
  json: string;
  fetchedAt: number;
}

let memory: Snapshot | null = null;
let inflight: Promise<Snapshot> | null = null;

async function fetchFromDb(env: Env): Promise<Snapshot> {
  const { data, error } = await anonClient(env).rpc('get_public_catalog');
  if (error || !data) throw new Error(`get_public_catalog failed: ${error?.message ?? 'empty'}`);
  const payload = mapCatalog(data as CatalogRows);
  return { payload, json: JSON.stringify(payload), fetchedAt: Date.now() };
}

async function readEdge(): Promise<Snapshot | null> {
  const hit = await caches.default.match(CACHE_URL);
  if (!hit) return null;
  const fetchedAt = Number(hit.headers.get('x-fetched-at') ?? 0);
  const json = await hit.text();
  return { payload: JSON.parse(json) as CatalogPayload, json, fetchedAt };
}

async function writeEdge(s: Snapshot): Promise<void> {
  await caches.default.put(
    CACHE_URL,
    new Response(s.json, {
      headers: {
        'content-type': 'application/json',
        'cache-control': `public, max-age=${STALE_MAX_S}`,
        'x-fetched-at': String(s.fetchedAt),
      },
    })
  );
}

/** Single-flight refresh: concurrent misses share one DB round trip (no stampede). */
function refresh(env: Env, log: Logger): Promise<Snapshot> {
  if (!inflight) {
    const started = Date.now();
    inflight = fetchFromDb(env)
      .then(async (s) => {
        memory = s;
        await writeEdge(s).catch((err) => log.warn('catalog.edge_write_failed', { error: err as Error }));
        log.info('catalog.refreshed', { duration_ms: Date.now() - started, products: s.payload.products.length });
        return s;
      })
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
}

export async function getCatalog(env: Env, ctx: ExecutionContext, log: Logger): Promise<Snapshot> {
  const now = Date.now();
  if (memory && now - memory.fetchedAt < FRESH_MS) return memory;

  const edge = memory ?? (await readEdge().catch(() => null));
  if (edge) {
    memory = edge;
    if (now - edge.fetchedAt >= FRESH_MS) {
      ctx.waitUntil(refresh(env, log).catch((err) => log.error('catalog.refresh_failed', { error: err as Error })));
    }
    return edge;
  }
  return refresh(env, log);
}

/** Admin saves call this so their own colo shows changes at once (other colos within 30 s). */
export async function invalidateCatalog(): Promise<void> {
  memory = null;
  await caches.default.delete(CACHE_URL);
}
