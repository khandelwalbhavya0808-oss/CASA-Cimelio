/**
 * Wishlist and bespoke bag that survive refreshes and follow a signed-in patron across devices.
 *
 *  - Guests: localStorage only.
 *  - Signed in: Supabase tables under RLS (wishlist_items, bag_items). The UI updates first
 *    (optimistic); writes follow per line, serialized so they can't reorder, and are all
 *    set-to-value operations, so a retry or a duplicate write is harmless.
 *  - At sign-in, whatever the guest collected is merged into the account, then cleared locally.
 *  - At sign-out, local copies are wiped (shared computers).
 *
 * The server never trusts these rows for money: checkout re-prices every line.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { MAX_QUANTITY } from '../../shared/pricing';
import type { MonogramSpec } from '../utils/monogram';
import type { CatalogValue } from './catalog';
import type { Patron } from './session';
import { supabase } from './supabase';

export interface BagLine {
  key: string;
  productId: string;
  fabricId: string | null;
  colour: string;
  size: string;
  notes: string;
  monogram: MonogramSpec | null;
  quantity: number;
}

interface Stored {
  wishlist: string[];
  bag: BagLine[];
}

const GUEST_KEY = 'cc_patron_guest_v1';
const userKey = (id: string) => `cc_patron_user_v1_${id}`;
const EMPTY: Stored = { wishlist: [], bag: [] };
const WRITE_DEBOUNCE_MS = 350;
const REFETCH_ON_FOCUS_MS = 30_000;

function read(key: string): Stored {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return EMPTY;
    const v = JSON.parse(raw) as Partial<Stored>;
    return {
      wishlist: Array.isArray(v.wishlist) ? v.wishlist.filter((x): x is string => typeof x === 'string') : [],
      bag: Array.isArray(v.bag) ? v.bag.filter((l): l is BagLine => Boolean(l && typeof l.key === 'string')) : [],
    };
  } catch {
    return EMPTY;
  }
}

function write(key: string, v: Stored) {
  try {
    if (v.wishlist.length === 0 && v.bag.length === 0) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* storage blocked: state still lives in memory for this visit */
  }
}

/** The database stores a monogram only once it has initials (its shape check requires them). */
function monogramForServer(m: MonogramSpec | null): MonogramSpec | null {
  return m && /^[A-Z]{1,3}$/.test(m.initials.trim()) ? { ...m, initials: m.initials.trim() } : null;
}

interface BagRow {
  line_key: string;
  product_id: string;
  fabric_id: string | null;
  colour: string;
  size: string;
  notes: string;
  monogram: MonogramSpec | null;
  quantity: number;
}

const rowToLine = (r: BagRow): BagLine => ({
  key: r.line_key,
  productId: r.product_id,
  fabricId: r.fabric_id,
  colour: r.colour,
  size: r.size,
  notes: r.notes,
  monogram: r.monogram,
  quantity: r.quantity,
});

const lineToRow = (userId: string, l: BagLine) => ({
  user_id: userId,
  line_key: l.key,
  product_id: l.productId,
  fabric_id: l.fabricId,
  colour: l.colour,
  size: l.size,
  notes: l.notes,
  monogram: monogramForServer(l.monogram),
  quantity: Math.min(Math.max(l.quantity, 1), MAX_QUANTITY),
});

export interface PatronState {
  wishlistIds: string[];
  bagLines: BagLine[];
  /** Returns true when the piece is now saved. */
  toggleWishlist: (productId: string) => boolean;
  addToBag: (line: Omit<BagLine, 'quantity'>) => void;
  updateQuantity: (key: string, delta: number) => void;
  setMonogram: (key: string, monogram: MonogramSpec | undefined) => void;
  removeFromBag: (key: string) => void;
  /** Drop lines that became an order (the server also removes them once payment lands). */
  removeOrderedLines: (keys: string[]) => void;
}

export function usePatronState({
  patron,
  ready,
  catalog,
  onSyncError,
}: {
  patron: Patron | null;
  ready: boolean;
  catalog: Pick<CatalogValue, 'productById' | 'fabricById'>;
  onSyncError: (message: string) => void;
}): PatronState {
  const [state, setState] = useState<Stored>(() => read(GUEST_KEY));
  const stateRef = useRef(state);
  stateRef.current = state;
  const userId = patron?.id ?? null;
  const userRef = useRef<string | null>(null);
  const syncedRef = useRef(false);
  const chains = useRef(new Map<string, Promise<void>>());
  const timers = useRef(new Map<string, number>());
  const lastFetch = useRef(0);
  const catalogRef = useRef(catalog);
  catalogRef.current = catalog;
  const onErrorRef = useRef(onSyncError);
  onErrorRef.current = onSyncError;

  /** Run server writes for one key strictly in order. */
  const enqueue = useCallback((key: string, op: () => PromiseLike<{ error: unknown }>) => {
    const prev = chains.current.get(key) ?? Promise.resolve();
    const next = prev
      .then(async () => {
        const { error } = await op();
        if (error) throw error;
      })
      .catch((err: unknown) => {
        console.warn('patron sync write failed', err);
        onErrorRef.current('We could not save that change. Please try again.');
        void refetch();
      });
    chains.current.set(key, next);
    void next.finally(() => {
      if (chains.current.get(key) === next) chains.current.delete(key);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const refetch = useCallback(async () => {
    const uid = userRef.current;
    if (!supabase || !uid) return;
    lastFetch.current = Date.now();
    const [w, b] = await Promise.all([
      supabase.from('wishlist_items').select('product_id').order('created_at', { ascending: true }),
      supabase
        .from('bag_items')
        .select('line_key, product_id, fabric_id, colour, size, notes, monogram, quantity')
        .order('created_at', { ascending: true }),
    ]);
    if (userRef.current !== uid) return; // signed out meanwhile
    if (w.error || b.error) {
      console.warn('patron refetch failed', w.error ?? b.error);
      return;
    }
    // Keep a local monogram draft (initials not typed yet) the server can't store.
    const local = new Map(stateRef.current.bag.map((l) => [l.key, l]));
    const bag = (b.data as BagRow[]).map((r) => {
      const line = rowToLine(r);
      const mine = local.get(line.key);
      return !line.monogram && mine?.monogram ? { ...line, monogram: mine.monogram } : line;
    });
    setState({ wishlist: (w.data as { product_id: string }[]).map((r) => r.product_id), bag });
  }, []);

  /** Push guest items into the account (summing quantities on matching lines). */
  const mergeGuest = useCallback(async (uid: string) => {
    if (!supabase) return;
    const guest = read(GUEST_KEY);
    if (guest.wishlist.length === 0 && guest.bag.length === 0) return;
    const { productById, fabricById } = catalogRef.current;
    const wish = guest.wishlist.filter((id) => productById.has(id));
    const bag = guest.bag.filter(
      (l) => productById.has(l.productId) && (!l.fabricId || fabricById.has(l.fabricId))
    );

    if (wish.length) {
      const { error } = await supabase
        .from('wishlist_items')
        .upsert(wish.map((product_id) => ({ user_id: uid, product_id })), {
          onConflict: 'user_id,product_id',
          ignoreDuplicates: true,
        });
      if (error) throw error;
    }
    if (bag.length) {
      const existing = await supabase.from('bag_items').select('line_key, quantity');
      if (existing.error) throw existing.error;
      const have = new Map((existing.data as { line_key: string; quantity: number }[]).map((r) => [r.line_key, r.quantity]));
      const fresh = bag.filter((l) => !have.has(l.key));
      if (fresh.length) {
        const { error } = await supabase
          .from('bag_items')
          .upsert(fresh.map((l) => lineToRow(uid, l)), { onConflict: 'user_id,line_key', ignoreDuplicates: true });
        if (error) throw error;
      }
      for (const l of bag.filter((x) => have.has(x.key))) {
        const quantity = Math.min((have.get(l.key) ?? 0) + l.quantity, MAX_QUANTITY);
        const { error } = await supabase.from('bag_items').update({ quantity }).eq('line_key', l.key);
        if (error) throw error;
      }
    }
    write(GUEST_KEY, EMPTY);
  }, []);

  // Identity changes: sign-in (merge + load), sign-out (wipe), restored session (load).
  useEffect(() => {
    if (!ready) return;
    const prev = userRef.current;
    if (prev === userId) return;
    userRef.current = userId;
    syncedRef.current = false;
    for (const t of timers.current.values()) window.clearTimeout(t);
    timers.current.clear();

    if (!userId) {
      if (prev) {
        localStorage.removeItem(userKey(prev));
        write(GUEST_KEY, EMPTY);
        setState(EMPTY);
      }
      return;
    }

    // Show the last known account copy instantly (plus anything collected as a guest).
    const cached = read(userKey(userId));
    const guest = read(GUEST_KEY);
    setState({
      wishlist: [...new Set([...cached.wishlist, ...guest.wishlist])],
      bag: [...cached.bag, ...guest.bag.filter((g) => !cached.bag.some((c) => c.key === g.key))],
    });

    let cancelled = false;
    (async () => {
      try {
        await mergeGuest(userId);
      } catch (err) {
        console.warn('guest merge failed', err);
        if (!cancelled) onErrorRef.current('Some saved pieces could not be added to your account.');
      }
      if (cancelled) return;
      await Promise.all(chains.current.values());
      await refetch();
      syncedRef.current = true;
    })();
    return () => {
      cancelled = true;
    };
  }, [ready, userId, mergeGuest, refetch]);

  // Persist locally: the guest copy, or a per-account cache for instant paint next visit.
  useEffect(() => {
    if (!ready) return;
    write(userId ? userKey(userId) : GUEST_KEY, state);
  }, [state, userId, ready]);

  // Another device may have changed things: refetch when the tab comes back.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== 'visible' || !userRef.current || !syncedRef.current) return;
      if (Date.now() - lastFetch.current < REFETCH_ON_FOCUS_MS) return;
      if (chains.current.size > 0 || timers.current.size > 0) return;
      void refetch();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [refetch]);

  const pushLine = useCallback(
    (key: string, immediate = false) => {
      const uid = userRef.current;
      if (!supabase || !uid) return;
      const sb = supabase;
      const fire = () => {
        timers.current.delete(key);
        const line = stateRef.current.bag.find((l) => l.key === key);
        if (!line || userRef.current !== uid) return;
        const row = lineToRow(uid, line);
        enqueue(key, () =>
          sb.from('bag_items').upsert(row, { onConflict: 'user_id,line_key', ignoreDuplicates: true })
        );
        enqueue(key, () =>
          sb.from('bag_items').update({ quantity: row.quantity, monogram: row.monogram }).eq('line_key', key)
        );
      };
      const t = timers.current.get(key);
      if (t) window.clearTimeout(t);
      if (immediate) fire();
      else timers.current.set(key, window.setTimeout(fire, WRITE_DEBOUNCE_MS));
    },
    [enqueue]
  );

  const deleteLines = useCallback(
    (keys: string[]) => {
      const uid = userRef.current;
      if (!supabase || !uid || keys.length === 0) return;
      const sb = supabase;
      for (const key of keys) {
        const t = timers.current.get(key);
        if (t) window.clearTimeout(t);
        timers.current.delete(key);
        enqueue(key, () => sb.from('bag_items').delete().eq('line_key', key));
      }
    },
    [enqueue]
  );

  const toggleWishlist = useCallback(
    (productId: string) => {
      const exists = stateRef.current.wishlist.includes(productId);
      const next = {
        ...stateRef.current,
        wishlist: exists
          ? stateRef.current.wishlist.filter((id) => id !== productId)
          : [...stateRef.current.wishlist, productId],
      };
      stateRef.current = next;
      setState(next);
      const uid = userRef.current;
      if (supabase && uid) {
        const sb = supabase;
        enqueue(`wish:${productId}`, () =>
          exists
            ? sb.from('wishlist_items').delete().eq('product_id', productId)
            : sb
                .from('wishlist_items')
                .upsert({ user_id: uid, product_id: productId }, { onConflict: 'user_id,product_id', ignoreDuplicates: true })
        );
      }
      return !exists;
    },
    [enqueue]
  );

  const mutateBag = useCallback((fn: (bag: BagLine[]) => BagLine[]) => {
    const next = { ...stateRef.current, bag: fn(stateRef.current.bag) };
    stateRef.current = next;
    setState(next);
  }, []);

  const addToBag = useCallback(
    (line: Omit<BagLine, 'quantity'>) => {
      mutateBag((bag) =>
        bag.some((l) => l.key === line.key)
          ? bag.map((l) => (l.key === line.key ? { ...l, quantity: Math.min(l.quantity + 1, MAX_QUANTITY) } : l))
          : [...bag, { ...line, quantity: 1 }]
      );
      pushLine(line.key, true);
    },
    [mutateBag, pushLine]
  );

  const updateQuantity = useCallback(
    (key: string, delta: number) => {
      const current = stateRef.current.bag.find((l) => l.key === key);
      if (!current) return;
      const quantity = Math.min(current.quantity + delta, MAX_QUANTITY);
      if (quantity <= 0) {
        mutateBag((bag) => bag.filter((l) => l.key !== key));
        deleteLines([key]);
        return;
      }
      mutateBag((bag) => bag.map((l) => (l.key === key ? { ...l, quantity } : l)));
      pushLine(key);
    },
    [mutateBag, pushLine, deleteLines]
  );

  const setMonogram = useCallback(
    (key: string, monogram: MonogramSpec | undefined) => {
      mutateBag((bag) => bag.map((l) => (l.key === key ? { ...l, monogram: monogram ?? null } : l)));
      pushLine(key);
    },
    [mutateBag, pushLine]
  );

  const removeFromBag = useCallback(
    (key: string) => {
      mutateBag((bag) => bag.filter((l) => l.key !== key));
      deleteLines([key]);
    },
    [mutateBag, deleteLines]
  );

  const removeOrderedLines = useCallback(
    (keys: string[]) => {
      const set = new Set(keys);
      mutateBag((bag) => bag.filter((l) => !set.has(l.key)));
      deleteLines(keys);
    },
    [mutateBag, deleteLines]
  );

  return {
    wishlistIds: state.wishlist,
    bagLines: state.bag,
    toggleWishlist,
    addToBag,
    updateQuantity,
    setMonogram,
    removeFromBag,
    removeOrderedLines,
  };
}
