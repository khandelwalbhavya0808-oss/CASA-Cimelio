/**
 * Shared admin building blocks, styled from the existing Catalog Admin view
 * (same pills, cards, inputs and type scale) so the admin grows in its current look.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { api, accessToken } from '../lib/api';
import { requireSupabase } from '../lib/supabase';

export const cls = {
  kicker: 'font-label text-[11px] font-semibold uppercase tracking-[1.2px] text-secondary',
  h1: 'font-display text-[32px] leading-[38px] lg:text-[48px] lg:leading-[52px] font-medium text-on-surface',
  h2: 'font-headline text-[22px] font-semibold text-on-surface',
  h3: 'font-headline text-[18px] font-semibold text-on-surface',
  body: 'font-body text-[13px] leading-[20px] text-on-surface-variant',
  card: 'rounded-md border border-outline-variant bg-surface-container-low p-4',
  label: 'block font-label text-[10px] font-semibold uppercase tracking-[1px] text-on-surface-variant pb-1',
  input:
    'w-full rounded border border-outline-variant bg-surface px-2.5 py-1.5 font-body text-[13px] text-on-surface placeholder:text-outline focus:border-primary focus:outline-none',
  pill:
    'inline-flex items-center gap-1 rounded-full border border-outline-variant px-2.5 py-1 font-label text-[10px] font-semibold uppercase tracking-[0.8px] text-on-surface-variant hover:border-primary hover:text-on-surface cursor-pointer disabled:opacity-50',
  primary:
    'inline-flex items-center gap-2 rounded-full bg-primary text-on-primary px-5 py-2.5 font-label text-[11px] font-semibold uppercase tracking-[1px] hover:bg-secondary cursor-pointer disabled:opacity-50',
  secondary:
    'inline-flex items-center gap-1.5 rounded-full border border-outline-variant bg-surface-container-low px-4 py-2.5 font-label text-[11px] font-semibold uppercase tracking-[1px] text-on-surface hover:border-primary cursor-pointer disabled:opacity-50',
  link: 'font-label text-[10px] font-semibold uppercase tracking-[0.8px] text-secondary hover:text-primary underline underline-offset-2 cursor-pointer',
  error: 'font-body text-[12px] leading-[18px] text-error',
  th: 'py-2.5 px-3 font-label text-[10px] font-semibold uppercase tracking-[1px] text-secondary text-left',
  td: 'py-2.5 px-3 font-body text-[13px] text-on-surface align-top',
};

export function toggleCls(active: boolean): string {
  return `rounded-full px-3 py-1 font-label text-[10px] font-semibold uppercase tracking-[0.9px] cursor-pointer ${
    active ? 'bg-primary text-on-primary' : 'border border-outline-variant text-on-surface-variant hover:border-primary'
  }`;
}

/** Marks temporary prices so they stand out until replaced. */
export function PlaceholderBadge({ children }: { children: ReactNode }) {
  return (
    <span className="inline-block w-fit my-1 rounded-full bg-tertiary text-on-tertiary px-2 py-0.5 font-label text-[10px] font-semibold uppercase tracking-[0.8px]">
      {children}
    </span>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className={cls.label}>{label}</span>
      {children}
      {hint && <span className="block pt-1 font-body text-[11px] text-on-surface-variant">{hint}</span>}
    </label>
  );
}

/* ---------------------------------------------------------------- money (integer paise) */

/** "12,500" or "12500.5" -> 1250050 paise; "" -> null; anything else -> undefined (invalid). */
export function parseRupeesToPaise(input: string): number | null | undefined {
  const s = input.replace(/[,\s₹]/g, '');
  if (s === '') return null;
  const m = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(s);
  if (!m) return undefined;
  return Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0'));
}

export function paiseToInput(paise: number | null | undefined): string {
  if (paise === null || paise === undefined) return '';
  const rupees = Math.floor(paise / 100);
  const rem = paise % 100;
  return rem ? `${rupees}.${String(rem).padStart(2, '0')}` : String(rupees);
}

export function inr(paise: number | null | undefined): string {
  if (paise === null || paise === undefined) return '—';
  const rupees = Math.floor(paise / 100);
  const rem = paise % 100;
  return `₹${rupees.toLocaleString('en-IN')}${rem ? `.${String(rem).padStart(2, '0')}` : ''}`;
}

export const fmtDateTime = (iso: string | null | undefined) =>
  iso
    ? new Date(iso).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    : '—';

/* ---------------------------------------------------------------- data helpers */

/** Readable message for an admin (they see the code; patrons never see these). */
export function adminError(err: unknown): string {
  const e = err as { message?: string; details?: string; code?: string } | null;
  const m = e?.message ?? String(err);
  const known: Record<string, string> = {
    note_required: 'Add a note: cutting without the patron’s confirmation needs a recorded reason.',
    tracking_required: 'Add the tracking number and the courier’s tracking link (https://) before marking as dispatched.',
    invalid_transition: 'That stage change is not allowed from the current stage.',
    refund_exceeds_paid: 'That refund is more than the remaining paid balance.',
    refund_needs_review: 'Razorpay already paid this refund out. Check the Razorpay dashboard and reconcile by hand; do not retry.',
    reason_required: 'A reason is required.',
    report_not_open: 'This report has already been resolved.',
    no_paid_payment: 'This order has no captured payment to refund.',
    forbidden: 'This account does not have atelier access.',
    immutable_row: 'This record appears on past commissions and cannot be removed.',
  };
  for (const [code, text] of Object.entries(known)) if (m.includes(code)) return text;
  if (e?.code === '23505') return 'That value is already used by another record (must be unique).';
  if (e?.code === '23514') return `A value is outside what the database accepts (${e.details ?? m}).`;
  if (e?.code === '23503') return 'This record is still referenced elsewhere and cannot be changed that way.';
  return m;
}

export async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await requireSupabase().rpc(fn, args);
  if (error) throw error;
  return data as T;
}

/** Ask the Worker to drop its cached catalogue so the storefront shows the change now. */
export async function refreshStorefront(): Promise<void> {
  await api('/admin/catalog/refresh', { method: 'POST', body: {}, auth: true }).catch(() => undefined);
}

export async function downloadWithAuth(path: string, filename: string): Promise<void> {
  const token = await accessToken();
  const res = await fetch(`/api${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!res.ok) throw new Error(`Download failed (${res.status})`);
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

const EXT: Record<string, string> = { 'image/webp': 'webp', 'image/png': 'png', 'image/jpeg': 'jpg', 'image/avif': 'avif' };

/** Uploads to the public `catalog` bucket (admin-only writes) and returns its https URL. */
export async function uploadCatalogImage(folder: string, file: Blob): Promise<string> {
  const ext = EXT[file.type];
  if (!ext) throw new Error('Use a WebP, PNG, JPEG or AVIF image.');
  if (file.size > 8 * 1024 * 1024) throw new Error('Images must be under 8 MB.');
  const path = `${folder}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
  const sb = requireSupabase();
  const { error } = await sb.storage.from('catalog').upload(path, file, {
    contentType: file.type,
    cacheControl: '31536000',
    upsert: false,
  });
  if (error) throw error;
  return sb.storage.from('catalog').getPublicUrl(path).data.publicUrl;
}

export async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  return (await fetch(dataUrl)).blob();
}

export function imageSize(file: Blob): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({ width: img.naturalWidth, height: img.naturalHeight });
      URL.revokeObjectURL(url);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not read that image.'));
    };
    img.src = url;
  });
}

/** Load-on-mount with reload; keeps the last good data while reloading. */
export function useLoad<T>(loader: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const seq = useRef(0);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(loader, deps);
  const reload = useCallback(async () => {
    const id = ++seq.current;
    setLoading(true);
    try {
      const v = await run();
      if (id === seq.current) {
        setData(v);
        setError(null);
      }
    } catch (err) {
      if (id === seq.current) setError(adminError(err));
    } finally {
      if (id === seq.current) setLoading(false);
    }
  }, [run]);
  useEffect(() => {
    void reload();
  }, [reload]);
  return { data, error, loading, reload, setData };
}

export function slugify(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}
