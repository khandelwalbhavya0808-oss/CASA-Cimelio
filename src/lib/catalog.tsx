/**
 * The live catalogue for every component.
 *
 * Read order (fastest first):
 *   1. JSON the Worker inlined into the page (#cc-catalog): no request at all on first paint;
 *   2. the last copy this browser saw (localStorage), when the page came without it;
 *   3. GET /api/catalog.
 * Revalidated in the background when the tab regains focus, so admin edits reach open tabs.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { CatalogPayload, PublicSettings } from '../../shared/catalog';
import type { FabricBolt, Product } from '../data/catalog';
import { api } from './api';
import { readInlineJson } from './inline';

const SNAPSHOT_KEY = 'cc_catalog_v1';
const REVALIDATE_AFTER_MS = 60_000;

export const DEFAULT_SETTINGS: PublicSettings = {
  pending_payment_minutes: 30,
  production_start_hours: 24,
  damage_report_hours: 48,
  refund_processing_days: 7,
  alteration_window_days: 14,
  alteration_return_business_days: 5,
  delivery_days_min: 10,
  delivery_days_max: 18,
  monogram_price_paise: 0,
  grievance_officer_name: '',
  grievance_officer_email: '',
  grievance_officer_phone: '',
};

export interface CatalogValue {
  /** Published and archived pieces (drafts never reach the storefront). */
  products: Product[];
  /** Published pieces in carousel order. */
  publishedProducts: Product[];
  fabrics: FabricBolt[];
  settings: PublicSettings;
  productById: Map<string, Product>;
  fabricById: Map<string, FabricBolt>;
  /** Approved transparent cutouts, keyed by product id (the shape components already take). */
  customCutouts: Record<string, string>;
  /** Re-fetch now (after an admin save). */
  refresh: () => Promise<void>;
}

const CatalogContext = createContext<CatalogValue | null>(null);

function isPayload(v: unknown): v is CatalogPayload {
  const p = v as CatalogPayload | null;
  return Boolean(p && Array.isArray(p.products) && Array.isArray(p.fabrics) && p.settings);
}

function readSnapshot(): CatalogPayload | null {
  try {
    const raw = localStorage.getItem(SNAPSHOT_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : null;
    return isPayload(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function writeSnapshot(p: CatalogPayload) {
  try {
    localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(p));
  } catch {
    /* storage full or blocked: the snapshot is only a fallback */
  }
}

export function CatalogProvider({ children }: { children: ReactNode }) {
  const [payload, setPayload] = useState<CatalogPayload | null>(() => {
    const inline = readInlineJson<unknown>('cc-catalog');
    if (isPayload(inline)) {
      writeSnapshot(inline);
      return inline;
    }
    return readSnapshot();
  });
  const fetchedAt = useRef<number>(payload ? Date.now() : 0);
  const [loadFailed, setLoadFailed] = useState(false);

  const refresh = useCallback(async () => {
    const next = await api<unknown>('/catalog');
    if (!isPayload(next)) throw new Error('Malformed catalogue');
    fetchedAt.current = Date.now();
    writeSnapshot(next);
    setPayload(next);
  }, []);

  // No inlined copy (e.g. `vite dev` without the Worker): fetch, retrying with backoff.
  useEffect(() => {
    if (payload) return;
    let cancelled = false;
    let delay = 1000;
    let timer: number | undefined;
    const attempt = () => {
      refresh().catch(() => {
        if (cancelled) return;
        setLoadFailed(true);
        timer = window.setTimeout(attempt, delay);
        delay = Math.min(delay * 2, 30_000);
      });
    };
    attempt();
    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - fetchedAt.current < REVALIDATE_AFTER_MS) return;
      refresh().catch(() => undefined);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [refresh]);

  const value = useMemo<CatalogValue | null>(() => {
    if (!payload) return null;
    const products = [...payload.products].sort((a, b) => a.order - b.order);
    const customCutouts: Record<string, string> = {};
    for (const p of products) if (p.customCutoutUrl) customCutouts[p.id] = p.customCutoutUrl;
    return {
      products,
      publishedProducts: products.filter((p) => p.published),
      fabrics: payload.fabrics,
      settings: { ...DEFAULT_SETTINGS, ...payload.settings },
      productById: new Map(products.map((p) => [p.id, p])),
      fabricById: new Map(payload.fabrics.map((f) => [f.id, f])),
      customCutouts,
      refresh,
    };
  }, [payload, refresh]);

  if (!value) {
    // Only reachable when the page arrived without data and the API is unreachable.
    return loadFailed ? (
      <div className="min-h-screen flex items-center justify-center bg-surface text-on-surface-variant font-body text-[14px] px-6 text-center">
        The atelier is momentarily unavailable. Retrying…
      </div>
    ) : null;
  }
  return <CatalogContext.Provider value={value}>{children}</CatalogContext.Provider>;
}

export function useCatalog(): CatalogValue {
  const v = useContext(CatalogContext);
  if (!v) throw new Error('useCatalog must be used inside <CatalogProvider>');
  return v;
}
