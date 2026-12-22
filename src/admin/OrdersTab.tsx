import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { nextStages, ORDER_STAGES, STAGE_LABELS, type OrderStage } from '../../shared/orders';
import { requireSupabase } from '../lib/supabase';
import {
  adminError,
  cls,
  downloadWithAuth,
  Field,
  fmtDateTime,
  inr,
  paiseToInput,
  parseRupeesToPaise,
  rpc,
  toggleCls,
  useLoad,
} from './ui';

interface OrderListRow {
  id: string;
  reference: string;
  created_at: string;
  placed_at: string | null;
  full_name: string;
  email: string;
  phone: string;
  stage: OrderStage;
  payment_status: string;
  total_paise: number;
  refunded_paise: number;
  pieces: number;
}

const PAGE = 25;

export function OrdersTab({
  initialQuery,
  onToast,
}: {
  initialQuery: string;
  onToast: (m: string) => void;
}) {
  const [stage, setStage] = useState<OrderStage | null>(null);
  const [query, setQuery] = useState(initialQuery);
  const [debounced, setDebounced] = useState(initialQuery);
  const [rows, setRows] = useState<OrderListRow[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [exportRange, setExportRange] = useState(() => {
    const to = new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
    const from = `${to.slice(0, 8)}01`;
    return { from, to };
  });

  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(query.trim()), 250);
    return () => window.clearTimeout(t);
  }, [query]);

  const load = async (before: string | null) => {
    try {
      const page = await rpc<OrderListRow[]>('admin_list_orders', {
        p_stage: stage,
        p_query: debounced || null,
        p_before_id: before,
        p_limit: PAGE,
      });
      setRows((prev) => (before ? [...prev, ...page] : page));
      setHasMore(page.length === PAGE);
      setError(null);
    } catch (err) {
      setError(adminError(err));
    }
  };

  useEffect(() => {
    void load(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, debounced]);

  if (selected) {
    return (
      <OrderDetail
        orderId={selected}
        onBack={() => {
          setSelected(null);
          void load(null);
        }}
        onToast={onToast}
      />
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          <button type="button" className={toggleCls(stage === null)} onClick={() => setStage(null)}>
            All
          </button>
          {ORDER_STAGES.map((s) => (
            <button key={s} type="button" className={toggleCls(stage === s)} onClick={() => setStage(s)}>
              {STAGE_LABELS[s]}
            </button>
          ))}
        </div>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search reference, email or name"
          aria-label="Search orders"
          className={`${cls.input} max-w-xs`}
        />
      </div>

      {error && <p className={cls.error}>{error}</p>}

      <div className={`${cls.card} p-0 overflow-x-auto`}>
        <table className="w-full border-collapse min-w-[760px]">
          <thead>
            <tr className="border-b border-outline-variant">
              <th className={cls.th}>Reference</th>
              <th className={cls.th}>Patron</th>
              <th className={cls.th}>Stage</th>
              <th className={cls.th}>Payment</th>
              <th className={cls.th}>Pieces</th>
              <th className={cls.th}>Total</th>
              <th className={cls.th}>Created</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-outline-variant/60">
            {rows.map((r) => (
              <tr key={r.id} className="hover:bg-surface-container cursor-pointer" onClick={() => setSelected(r.id)}>
                <td className={`${cls.td} font-semibold`}>{r.reference}</td>
                <td className={cls.td}>
                  {r.full_name}
                  <span className="block text-[12px] text-on-surface-variant">{r.email}</span>
                </td>
                <td className={cls.td}>{STAGE_LABELS[r.stage]}</td>
                <td className={cls.td}>{r.payment_status.replace('_', ' ')}</td>
                <td className={`${cls.td} tabular-nums`}>{r.pieces}</td>
                <td className={`${cls.td} tabular-nums`}>
                  {inr(r.total_paise)}
                  {r.refunded_paise > 0 && (
                    <span className="block text-[12px] text-on-surface-variant">−{inr(r.refunded_paise)}</span>
                  )}
                </td>
                <td className={`${cls.td} text-[12px]`}>{fmtDateTime(r.created_at)}</td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td className={cls.td} colSpan={7}>
                  No orders match.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {hasMore && (
        <button type="button" className={`w-fit ${cls.secondary}`} onClick={() => void load(rows[rows.length - 1]?.id ?? null)}>
          Load more
        </button>
      )}

      <section className={`${cls.card} flex flex-wrap items-end gap-3`}>
        <Field label="Export from">
          <input
            type="date"
            value={exportRange.from}
            onChange={(e) => setExportRange((r) => ({ ...r, from: e.target.value }))}
            className={cls.input}
          />
        </Field>
        <Field label="to (inclusive)">
          <input
            type="date"
            value={exportRange.to}
            onChange={(e) => setExportRange((r) => ({ ...r, to: e.target.value }))}
            className={cls.input}
          />
        </Field>
        <button
          type="button"
          className={cls.secondary}
          onClick={() =>
            downloadWithAuth(
              `/admin/orders.csv?from=${exportRange.from}&to=${exportRange.to}`,
              `casa-cimelio-orders-${exportRange.from}-to-${exportRange.to}.csv`
            ).catch((err) => onToast(adminError(err)))
          }
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export CSV</span>
        </button>
      </section>
    </div>
  );
}

/* ------------------------------------------------------------------ detail */

interface OrderDetailRow {
  id: string;
  reference: string;
  email: string;
  full_name: string;
  phone: string;
  shipping_address: string;
  stage: OrderStage;
  payment_status: string;
  total_paise: number;
  refunded_paise: number;
  admin_note: string;
  cancel_reason: string | null;
  tracking_carrier: string | null;
  tracking_number: string | null;
  tracking_url: string | null;
  created_at: string;
  placed_at: string | null;
  delivered_at: string | null;
  policy_snapshot: Record<string, unknown>;
  order_items: {
    position: number;
    product_name: string;
    fabric_name: string;
    colour: string;
    size: string;
    notes: string;
    monogram: { initials: string; placement: string; style: string; thread: string } | null;
    quantity: number;
    unit_base_paise: number;
    unit_surcharge_paise: number;
    unit_monogram_paise: number;
    line_total_paise: number;
  }[];
  order_events: { id: number; from_stage: string | null; to_stage: OrderStage; actor: string; note: string; created_at: string }[];
  payments: { id: string; provider: string; provider_order_id: string; provider_payment_id: string | null; status: string; amount_paise: number; paid_at: string | null }[];
  refunds: { id: string; amount_paise: number; reason: string; status: string; last_error: string | null; attempts: number; created_at: string; processed_at: string | null; provider_refund_id: string | null }[];
  damage_reports: { id: string; description: string; evidence_url: string; status: string; resolution_note: string; created_at: string }[];
}

function OrderDetail({ orderId, onBack, onToast }: { orderId: string; onBack: () => void; onToast: (m: string) => void }) {
  const { data: o, error, reload } = useLoad(async () => {
    // Internal columns (staff note, refund reasons, provider errors) are admin-RPC only.
    return rpc<OrderDetailRow>('admin_order_detail', { p_order_id: orderId });
  }, [orderId]);

  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [stageTo, setStageTo] = useState<OrderStage | ''>('');
  const [stageNote, setStageNote] = useState('');
  const [tracking, setTracking] = useState({ carrier: '', number: '', url: '' });
  const [note, setNote] = useState<string | null>(null);
  const [refund, setRefund] = useState<{ amount: string; reason: string; key: string } | null>(null);
  const [damageNote, setDamageNote] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!o) return;
    setTracking({ carrier: o.tracking_carrier ?? '', number: o.tracking_number ?? '', url: o.tracking_url ?? '' });
    setNote(o.admin_note);
  }, [o]);

  const act = async (fn: () => Promise<unknown>, success: string) => {
    if (busy) return;
    setBusy(true);
    setActionError(null);
    try {
      await fn();
      onToast(success);
      await reload();
      return true;
    } catch (err) {
      setActionError(adminError(err));
      return false;
    } finally {
      setBusy(false);
    }
  };

  if (error) return <p className={cls.error}>{error}</p>;
  if (!o) return null;

  const options = nextStages(o.stage).filter((s) => s !== 'placed');
  const refundable = o.payments.filter((p) => p.status === 'paid').reduce((s, p) => s + p.amount_paise, 0) -
    o.refunds.filter((r) => r.status !== 'failed').reduce((s, r) => s + r.amount_paise, 0);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button type="button" onClick={onBack} className={cls.pill}>
          ← All orders
        </button>
        <button type="button" onClick={() => void reload()} className={cls.pill}>
          Refresh
        </button>
      </div>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <span className={cls.kicker}>
            Order #{o.reference} · {o.payment_status.replace('_', ' ')}
          </span>
          <h2 className="font-display text-[30px] leading-[36px] font-medium text-on-surface">{STAGE_LABELS[o.stage]}</h2>
        </div>
        <div className="text-right">
          <span className="block font-headline text-[24px] font-semibold text-on-surface tabular-nums">{inr(o.total_paise)}</span>
          {o.refunded_paise > 0 && <span className={cls.body}>Refunded {inr(o.refunded_paise)}</span>}
        </div>
      </div>

      {actionError && <p className={cls.error}>{actionError}</p>}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 flex flex-col gap-5">
          <section className={cls.card}>
            <h3 className={`${cls.h3} pb-2`}>Pieces</h3>
            <div className="flex flex-col divide-y divide-outline-variant/60">
              {o.order_items.map((it) => (
                <div key={it.position} className="py-2.5 flex justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-body text-[14px] font-medium text-on-surface">
                      {it.product_name} × {it.quantity}
                    </p>
                    <p className={cls.body}>
                      {it.colour} · {it.size} · {it.fabric_name}
                      {it.monogram ? ` · Monogram “${it.monogram.initials}” (${it.monogram.placement}, ${it.monogram.style}, ${it.monogram.thread})` : ''}
                    </p>
                    {it.notes && <p className="font-body text-[12px] text-secondary">{it.notes}</p>}
                    <p className="font-body text-[11px] text-on-surface-variant tabular-nums">
                      Unit {inr(it.unit_base_paise)}
                      {it.unit_surcharge_paise ? ` + cloth ${inr(it.unit_surcharge_paise)}` : ''}
                      {it.unit_monogram_paise ? ` + monogram ${inr(it.unit_monogram_paise)}` : ''}
                    </p>
                  </div>
                  <span className="font-body text-[14px] tabular-nums text-on-surface shrink-0">{inr(it.line_total_paise)}</span>
                </div>
              ))}
            </div>
          </section>

          <section className={cls.card}>
            <h3 className={`${cls.h3} pb-2`}>History</h3>
            <ul className="flex flex-col gap-1.5">
              {o.order_events.map((ev) => (
                <li key={ev.id} className={cls.body}>
                  <span className="text-on-surface">{STAGE_LABELS[ev.to_stage]}</span> · {ev.actor} · {fmtDateTime(ev.created_at)}
                  {ev.note ? ` — ${ev.note}` : ''}
                </li>
              ))}
            </ul>
          </section>

          {o.damage_reports.length > 0 && (
            <section className={cls.card}>
              <h3 className={`${cls.h3} pb-2`}>Damage reports</h3>
              {o.damage_reports.map((d) => (
                <div key={d.id} className="flex flex-col gap-2 py-2">
                  <p className={cls.body}>
                    {fmtDateTime(d.created_at)} · <strong className="text-on-surface">{d.status}</strong>
                  </p>
                  <p className="font-body text-[13px] text-on-surface whitespace-pre-wrap">{d.description}</p>
                  <a href={d.evidence_url} target="_blank" rel="noopener noreferrer nofollow" className={cls.link}>
                    Open customer-provided evidence link
                  </a>
                  {d.status === 'open' ? (
                    <div className="flex flex-col gap-2">
                      <textarea
                        rows={2}
                        placeholder="Resolution note (sent to the record)"
                        value={damageNote[d.id] ?? ''}
                        onChange={(e) => setDamageNote((m) => ({ ...m, [d.id]: e.target.value }))}
                        className={cls.input}
                      />
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          className={cls.pill}
                          onClick={() =>
                            void act(
                              () => rpc('admin_resolve_damage', { p_report_id: d.id, p_status: 'approved', p_note: damageNote[d.id] ?? '' }),
                              'Damage report approved'
                            )
                          }
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          className={cls.pill}
                          onClick={() =>
                            void act(
                              () => rpc('admin_resolve_damage', { p_report_id: d.id, p_status: 'rejected', p_note: damageNote[d.id] ?? '' }),
                              'Damage report rejected'
                            )
                          }
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                  ) : (
                    d.resolution_note && <p className={cls.body}>Resolution: {d.resolution_note}</p>
                  )}
                </div>
              ))}
            </section>
          )}

          <section className={cls.card}>
            <h3 className={`${cls.h3} pb-2`}>Payments &amp; refunds</h3>
            {o.payments.map((p) => (
              <p key={p.id} className={cls.body}>
                {p.provider} · {p.status} · {inr(p.amount_paise)} · {p.provider_payment_id ?? p.provider_order_id}
                {p.paid_at ? ` · ${fmtDateTime(p.paid_at)}` : ''}
              </p>
            ))}
            {o.refunds.map((r) => (
              <div key={r.id} className="flex flex-wrap items-center gap-2 pt-1.5">
                <span className={cls.body}>
                  Refund {inr(r.amount_paise)} · {r.status} · {r.reason}
                  {r.last_error ? ` · ${r.last_error}` : ''}
                </span>
                {r.status === 'failed' && !r.provider_refund_id && (
                  <button
                    type="button"
                    disabled={busy}
                    className={cls.pill}
                    onClick={() => void act(() => rpc('admin_retry_refund', { p_refund_id: r.id }), 'Refund queued for retry')}
                  >
                    Retry
                  </button>
                )}
              </div>
            ))}
            {refund ? (
              <form
                className="flex flex-col gap-2 pt-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  const amount = parseRupeesToPaise(refund.amount);
                  if (!amount) {
                    setActionError('Enter a refund amount in rupees.');
                    return;
                  }
                  void act(
                    () =>
                      rpc('admin_create_refund', {
                        p_order_id: o.id,
                        p_amount_paise: amount,
                        p_reason: refund.reason,
                        p_idempotency_key: refund.key,
                      }),
                    'Refund issued to the original payment method'
                  ).then((ok) => ok && setRefund(null));
                }}
              >
                <div className="grid grid-cols-2 gap-2">
                  <Field label={`Amount (₹, max ${inr(refundable)})`}>
                    <input
                      inputMode="decimal"
                      value={refund.amount}
                      onChange={(e) => setRefund({ ...refund, amount: e.target.value })}
                      className={cls.input}
                    />
                  </Field>
                  <Field label="Reason">
                    <input
                      required
                      maxLength={500}
                      value={refund.reason}
                      onChange={(e) => setRefund({ ...refund, reason: e.target.value })}
                      className={cls.input}
                    />
                  </Field>
                </div>
                <div className="flex gap-2">
                  <button type="submit" disabled={busy} className={cls.primary}>
                    Issue refund
                  </button>
                  <button type="button" className={cls.secondary} onClick={() => setRefund(null)}>
                    Cancel
                  </button>
                </div>
              </form>
            ) : (
              refundable > 0 && (
                <button
                  type="button"
                  className={`mt-3 ${cls.pill}`}
                  onClick={() => setRefund({ amount: paiseToInput(refundable), reason: '', key: crypto.randomUUID() })}
                >
                  Refund…
                </button>
              )
            )}
          </section>
        </div>

        <div className="lg:col-span-5 flex flex-col gap-5">
          <section className={cls.card}>
            <h3 className={`${cls.h3} pb-2`}>Patron</h3>
            <p className="font-body text-[14px] text-on-surface">{o.full_name}</p>
            <p className={cls.body}>
              {o.email} · {o.phone}
            </p>
            <p className={`${cls.body} whitespace-pre-wrap pt-1`}>{o.shipping_address}</p>
            {o.cancel_reason && <p className={`${cls.body} pt-1`}>Cancellation: {o.cancel_reason}</p>}
            <p className={`${cls.body} pt-1`}>Created {fmtDateTime(o.created_at)}</p>
          </section>

          {options.length > 0 && (
            <section className={`${cls.card} flex flex-col gap-2.5`}>
              <h3 className={cls.h3}>Move stage</h3>
              <p className={cls.body}>The patron is emailed at every stage change.</p>
              <div className="flex flex-wrap gap-1.5">
                {options.map((s) => (
                  <button key={s} type="button" className={toggleCls(stageTo === s)} onClick={() => setStageTo(s)}>
                    {STAGE_LABELS[s]}
                  </button>
                ))}
              </div>
              {stageTo === 'dispatched' && (
                <div className="grid grid-cols-1 gap-2">
                  <Field label="Carrier">
                    <input value={tracking.carrier} onChange={(e) => setTracking({ ...tracking, carrier: e.target.value })} className={cls.input} />
                  </Field>
                  <Field label="Tracking number">
                    <input required value={tracking.number} onChange={(e) => setTracking({ ...tracking, number: e.target.value })} className={cls.input} />
                  </Field>
                  <Field label="Tracking link (https://)" hint="Required: it goes in the patron’s dispatch email.">
                    <input required type="url" value={tracking.url} onChange={(e) => setTracking({ ...tracking, url: e.target.value })} className={cls.input} />
                  </Field>
                </div>
              )}
              {stageTo && (
                <>
                  <Field
                    label={stageTo === 'cancelled' ? 'Reason (sent to patron)' : 'Note'}
                    hint={
                      stageTo === 'cutting' && o.stage === 'awaiting_confirmation'
                        ? 'Required: the patron has not confirmed online (e.g. “Confirmed by phone”).'
                        : stageTo === 'cancelled' && o.payment_status !== 'pending'
                          ? 'A full refund of the paid balance is issued automatically.'
                          : undefined
                    }
                  >
                    <textarea rows={2} value={stageNote} onChange={(e) => setStageNote(e.target.value)} className={cls.input} />
                  </Field>
                  <button
                    type="button"
                    disabled={busy}
                    className={`w-fit ${cls.primary}`}
                    onClick={() =>
                      void act(
                        () =>
                          rpc('admin_set_order_stage', {
                            p_order_id: o.id,
                            p_to: stageTo,
                            p_note: stageNote,
                            p_tracking_carrier: tracking.carrier || null,
                            p_tracking_number: tracking.number || null,
                            p_tracking_url: tracking.url || null,
                          }),
                        `Moved to ${STAGE_LABELS[stageTo]}`
                      ).then((ok) => {
                        if (ok) {
                          setStageTo('');
                          setStageNote('');
                        }
                      })
                    }
                  >
                    Move to {STAGE_LABELS[stageTo]}
                  </button>
                </>
              )}
            </section>
          )}

          <section className={`${cls.card} flex flex-col gap-2.5`}>
            <h3 className={cls.h3}>Notes &amp; tracking</h3>
            <Field label="Internal note (never shown to the patron)">
              <textarea rows={3} value={note ?? ''} onChange={(e) => setNote(e.target.value)} className={cls.input} />
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Carrier">
                <input value={tracking.carrier} onChange={(e) => setTracking({ ...tracking, carrier: e.target.value })} className={cls.input} />
              </Field>
              <Field label="Tracking number">
                <input value={tracking.number} onChange={(e) => setTracking({ ...tracking, number: e.target.value })} className={cls.input} />
              </Field>
            </div>
            <Field label="Tracking link (https://)">
              <input type="url" value={tracking.url} onChange={(e) => setTracking({ ...tracking, url: e.target.value })} className={cls.input} />
            </Field>
            <button
              type="button"
              disabled={busy}
              className={`w-fit ${cls.secondary}`}
              onClick={() =>
                void act(
                  () =>
                    rpc('admin_update_order', {
                      p_order_id: o.id,
                      p_admin_note: note ?? '',
                      p_tracking_carrier: tracking.carrier,
                      p_tracking_number: tracking.number,
                      p_tracking_url: tracking.url,
                    }),
                  'Order details saved'
                )
              }
            >
              Save
            </button>
          </section>
        </div>
      </div>
    </div>
  );
}
