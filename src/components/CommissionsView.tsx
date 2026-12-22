import { useCallback, useEffect, useState } from 'react';
import { ArrowRight, Check } from 'lucide-react';
import {
  canCustomerCancel,
  canCustomerConfirm,
  damageWindowOpen,
  JOURNEY,
  STAGE_LABELS,
  type OrderStage,
} from '../../shared/orders';
import { formatINR, type RouteId } from '../data/catalog';
import { friendlyDbMessage } from '../lib/api';
import { useCatalog } from '../lib/catalog';
import { useSession } from '../lib/session';
import { supabase } from '../lib/supabase';
import { EmailCodeSignIn } from './EmailCodeSignIn';

interface OrderItemRow {
  position: number;
  product_name: string;
  fabric_name: string;
  colour: string;
  size: string;
  notes: string;
  monogram: { initials: string } | null;
  quantity: number;
  line_total_paise: number;
}

interface OrderRow {
  id: string;
  reference: string;
  stage: OrderStage;
  payment_status: string;
  total_paise: number;
  refunded_paise: number;
  placed_at: string | null;
  delivered_at: string | null;
  tracking_carrier: string | null;
  tracking_number: string | null;
  tracking_url: string | null;
  policy_snapshot: { damage_report_hours?: number } | null;
  order_items: OrderItemRow[];
  order_events: { id: number; to_stage: OrderStage; note: string; actor: string; created_at: string }[];
  damage_reports: { id: string; status: string; created_at: string }[];
}

// One request (embedded relations), newest first; RLS returns only this patron's rows.
const ORDER_SELECT =
  'id, reference, stage, payment_status, total_paise, refunded_paise, placed_at, delivered_at, ' +
  'tracking_carrier, tracking_number, tracking_url, policy_snapshot, ' +
  'order_items(position, product_name, fabric_name, colour, size, notes, monogram, quantity, line_total_paise), ' +
  'order_events(id, to_stage, note, actor, created_at), ' +
  'damage_reports(id, status, created_at)';

const fmtDate = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
    : '';

const inr = (paise: number) => formatINR(paise / 100);

type Action =
  | { kind: 'cancel'; reason: string }
  | { kind: 'damage'; description: string; evidenceUrl: string };

export function CommissionsView({
  focusReference,
  onSelectReference,
  onNavigate,
}: {
  focusReference: string | null;
  onSelectReference: (reference: string | null) => void;
  onNavigate: (route: RouteId) => void;
}) {
  const { patron, ready, signOut } = useSession();
  const { settings } = useCatalog();
  const [orders, setOrders] = useState<OrderRow[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [openAction, setOpenAction] = useState<{ ref: string; action: Action } | null>(null);
  const [busyRef, setBusyRef] = useState<string | null>(null);
  const [actionError, setActionError] = useState<{ ref: string; message: string } | null>(null);

  const load = useCallback(async () => {
    if (!supabase || !patron) return;
    const { data, error } = await supabase
      .from('orders')
      .select(ORDER_SELECT)
      // Unpaid checkouts that lapsed are not commissions.
      .not('placed_at', 'is', null)
      .order('created_at', { ascending: false })
      .order('position', { referencedTable: 'order_items', ascending: true })
      .order('id', { referencedTable: 'order_events', ascending: true })
      .limit(50);
    if (error) {
      console.warn('orders load failed', error);
      setLoadError('We could not load your commissions just now. Please refresh to try again.');
      return;
    }
    setLoadError(null);
    setOrders(data as unknown as OrderRow[]);
  }, [patron]);

  useEffect(() => {
    setOrders(null);
    void load();
  }, [load]);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') void load();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [load]);

  useEffect(() => {
    if (!focusReference || !orders) return;
    document.getElementById(`commission-${focusReference}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }, [focusReference, orders]);

  const runAction = async (ref: string, fn: () => PromiseLike<{ error: { message?: string } | null }>, fallback: string) => {
    setBusyRef(ref);
    setActionError(null);
    try {
      const { error } = await fn();
      if (error) {
        setActionError({ ref, message: friendlyDbMessage(error, fallback) });
        return;
      }
      setOpenAction(null);
      await load();
    } finally {
      setBusyRef(null);
    }
  };

  const confirmOrder = (ref: string) =>
    supabase &&
    runAction(ref, () => supabase!.rpc('customer_confirm_order', { p_reference: ref }), 'We could not confirm this commission. Please try again.');

  const cancelOrder = (ref: string, reason: string) =>
    supabase &&
    runAction(
      ref,
      () => supabase!.rpc('customer_cancel_order', { p_reference: ref, p_reason: reason }),
      'We could not cancel this commission. Please contact Client Services.'
    );

  const reportDamage = (ref: string, description: string, evidenceUrl: string) =>
    supabase &&
    runAction(
      ref,
      () =>
        supabase!.rpc('customer_report_damage', {
          p_reference: ref,
          p_description: description,
          p_evidence_url: evidenceUrl,
        }),
      'We could not file your report. Please check the link starts with https:// and try again.'
    );

  const labelCls = 'block font-label text-[11px] font-semibold uppercase tracking-[1.2px] text-on-surface-variant pb-1.5';
  const inputCls = 'w-full rounded-md border border-outline-variant bg-surface px-3.5 py-2.5 text-[14px]';
  const primaryBtn =
    'inline-flex items-center justify-center gap-2 rounded-full bg-primary text-on-primary px-5 py-2.5 font-label text-[11px] font-semibold uppercase tracking-[1px] hover:bg-secondary transition-colors cursor-pointer';
  const secondaryBtn =
    'inline-flex items-center justify-center rounded-full border border-outline-variant px-5 py-2.5 font-label text-[11px] font-semibold uppercase tracking-[1px] text-on-surface hover:border-primary cursor-pointer';

  const visible = orders
    ? focusReference
      ? [...orders].sort((a, b) => Number(b.reference === focusReference) - Number(a.reference === focusReference))
      : orders
    : null;

  return (
    <section id="main" className="w-full max-w-[1440px] mx-auto px-4 lg:px-12 py-12 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
      <div className="lg:col-span-5 flex flex-col gap-4">
        <span className="font-label text-[11px] font-semibold uppercase tracking-[1.2px] text-secondary">
          Patron Archive · Order Status
        </span>
        <h1 className="font-display text-[36px] leading-[42px] lg:text-[56px] lg:leading-[62px] tracking-[-1px] font-medium text-on-surface text-balance">
          Your Commissions
        </h1>
        <p className="font-body text-[15px] leading-[24px] text-on-surface-variant text-pretty">
          Follow each piece from pattern to doorstep. Before we cut, we send you a summary of your specifications to confirm; until cutting begins you may cancel free of charge.
        </p>

        <div className="border-t border-outline-variant pt-5 mt-2 flex flex-col gap-3 text-[14px] text-on-surface-variant">
          <div>
            <span className="block font-label text-[11px] font-semibold uppercase tracking-[1.2px] text-secondary">
              Delivery
            </span>
            <span>
              {settings.delivery_days_min} to {settings.delivery_days_max} atelier days from cutting to insured delivery
            </span>
          </div>
          <div>
            <span className="block font-label text-[11px] font-semibold uppercase tracking-[1.2px] text-secondary">
              Damage in transit
            </span>
            <span>
              Report within {settings.damage_report_hours} hours of delivery, with an unboxing video or link
            </span>
          </div>
          {patron && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>Signed in as {patron.email}</span>
              <button
                type="button"
                onClick={() => {
                  onSelectReference(null);
                  void signOut();
                }}
                className="font-label text-[11px] font-semibold uppercase tracking-[1px] text-secondary hover:text-primary underline underline-offset-4 cursor-pointer"
              >
                Sign out
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="lg:col-span-7 flex flex-col gap-5">
        {!ready ? null : !patron ? (
          <div className="rounded-md border border-outline-variant bg-surface-container-low p-6 lg:p-8">
            <EmailCodeSignIn intro="Enter the email you used for your commission. We will send a 6-digit code to sign you in — no password needed." />
          </div>
        ) : loadError ? (
          <div className="rounded-md border border-outline-variant bg-surface-container-low p-6 lg:p-8">
            <p className="font-body text-[14px] text-on-surface-variant">{loadError}</p>
          </div>
        ) : !visible ? null : visible.length === 0 ? (
          <div className="rounded-md border border-outline-variant bg-surface-container-low p-6 lg:p-8 flex flex-col gap-4">
            <p className="font-headline text-[20px] text-on-surface">No commissions yet.</p>
            <p className="font-body text-[14px] text-on-surface-variant">
              Pieces you commission with {patron.email} will appear here.
            </p>
            <button type="button" onClick={() => onNavigate('collection')} className={`w-fit ${primaryBtn}`}>
              <span>Explore The Collection</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        ) : (
          visible.map((o) => {
            const reachedIdx = JOURNEY.indexOf(o.stage);
            const windowHours = o.policy_snapshot?.damage_report_hours ?? settings.damage_report_hours;
            const openReport = o.damage_reports.some((d) => d.status === 'open');
            const canReport = damageWindowOpen(o.stage, o.delivered_at, windowHours) && !openReport;
            const action = openAction?.ref === o.reference ? openAction.action : null;
            const busy = busyRef === o.reference;
            const err = actionError?.ref === o.reference ? actionError.message : null;

            return (
              <article
                key={o.id}
                id={`commission-${o.reference}`}
                className="rounded-md border border-outline-variant bg-surface-container-low p-6 lg:p-8 flex flex-col gap-5 scroll-mt-28"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <span className="font-label text-[11px] font-semibold uppercase tracking-[1.2px] text-secondary">
                      Order #{o.reference} · {fmtDate(o.placed_at)}
                    </span>
                    <h2 className="font-display text-[28px] leading-[34px] font-medium text-on-surface">
                      {STAGE_LABELS[o.stage]}
                    </h2>
                  </div>
                  <span className="font-headline text-[22px] font-semibold text-on-surface tabular-nums">
                    {inr(o.total_paise)}
                  </span>
                </div>

                {o.stage !== 'cancelled' && (
                  <ol className="grid grid-cols-7 gap-1.5" aria-label="Commission progress">
                    {JOURNEY.map((stage, i) => (
                      <li key={stage} className="flex flex-col gap-1.5">
                        <span
                          className={`h-1 rounded-full ${i <= reachedIdx ? 'bg-secondary' : 'bg-outline-variant'}`}
                        />
                        <span
                          className={`hidden sm:block font-label text-[9.5px] font-semibold uppercase tracking-[0.8px] leading-[13px] ${
                            i <= reachedIdx ? 'text-on-surface' : 'text-on-surface-variant'
                          }`}
                        >
                          {STAGE_LABELS[stage]}
                        </span>
                      </li>
                    ))}
                  </ol>
                )}

                <div className="flex flex-col gap-2 border-t border-outline-variant/75 pt-4">
                  {o.order_items.map((it) => (
                    <div key={it.position} className="flex items-start justify-between gap-3 font-body text-[13px]">
                      <div className="min-w-0">
                        <p className="text-on-surface font-medium">
                          {it.product_name}
                          {it.quantity > 1 ? ` × ${it.quantity}` : ''}
                        </p>
                        <p className="text-on-surface-variant text-[12px]">
                          {it.colour} · {it.size} · {it.fabric_name}
                          {it.monogram?.initials ? ` · Monogram “${it.monogram.initials}”` : ''}
                        </p>
                        {it.notes && <p className="text-secondary text-[11px]">{it.notes}</p>}
                      </div>
                      <span className="tabular-nums text-on-surface shrink-0">{inr(it.line_total_paise)}</span>
                    </div>
                  ))}
                </div>

                {o.tracking_number && (
                  <p className="font-body text-[13px] text-on-surface-variant">
                    Dispatched via {o.tracking_carrier || 'insured courier'} · {o.tracking_number}
                    {o.tracking_url && (
                      <>
                        {' · '}
                        <a
                          href={o.tracking_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-secondary hover:text-primary underline underline-offset-4"
                        >
                          Track parcel
                        </a>
                      </>
                    )}
                  </p>
                )}

                {o.refunded_paise > 0 && (
                  <p className="font-body text-[13px] text-on-surface-variant">
                    {inr(o.refunded_paise)} refunded to your original payment method.
                  </p>
                )}

                {openReport && (
                  <p className="font-body text-[13px] text-on-surface-variant">
                    Your damage report is with our atelier. We will be in touch shortly.
                  </p>
                )}

                {o.stage === 'awaiting_confirmation' && (
                  <p className="font-body text-[13px] leading-[20px] text-on-surface">
                    Please review the specifications above. Once you confirm, our pattern cutter begins and the commission can no longer be cancelled.
                  </p>
                )}

                <details className="group">
                  <summary className="font-label text-[10.5px] font-semibold uppercase tracking-[1px] text-on-surface-variant hover:text-primary cursor-pointer list-none">
                    Commission history
                  </summary>
                  <ul className="pt-3 flex flex-col gap-2">
                    {o.order_events.map((ev) => (
                      <li key={ev.id} className="flex gap-3 font-body text-[12px] text-on-surface-variant">
                        <Check className="w-3.5 h-3.5 text-secondary shrink-0 mt-0.5" />
                        <span>
                          <span className="text-on-surface">{STAGE_LABELS[ev.to_stage]}</span> ·{' '}
                          {new Date(ev.created_at).toLocaleString('en-IN', {
                            day: '2-digit',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                          {ev.note ? ` — ${ev.note}` : ''}
                        </span>
                      </li>
                    ))}
                  </ul>
                </details>

                {action?.kind === 'cancel' && (
                  <form
                    className="flex flex-col gap-3 border-t border-outline-variant/75 pt-4"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void cancelOrder(o.reference, action.reason.trim());
                    }}
                  >
                    <label className={labelCls} htmlFor={`cancel-${o.id}`}>
                      Reason (optional)
                    </label>
                    <textarea
                      id={`cancel-${o.id}`}
                      rows={2}
                      maxLength={500}
                      value={action.reason}
                      onChange={(e) =>
                        setOpenAction({ ref: o.reference, action: { kind: 'cancel', reason: e.target.value } })
                      }
                      className={inputCls}
                    />
                    <p className="font-body text-[12px] text-on-surface-variant">
                      Your payment of {inr(o.total_paise)} is refunded in full to your original payment method within {settings.refund_processing_days} business days.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button type="submit" disabled={busy} aria-busy={busy} className={primaryBtn}>
                        Confirm cancellation
                      </button>
                      <button type="button" onClick={() => setOpenAction(null)} className={secondaryBtn}>
                        Keep commission
                      </button>
                    </div>
                  </form>
                )}

                {action?.kind === 'damage' && (
                  <form
                    className="flex flex-col gap-3 border-t border-outline-variant/75 pt-4"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void reportDamage(o.reference, action.description.trim(), action.evidenceUrl.trim());
                    }}
                  >
                    <div>
                      <label className={labelCls} htmlFor={`damage-${o.id}`}>
                        What arrived damaged?
                      </label>
                      <textarea
                        id={`damage-${o.id}`}
                        rows={3}
                        required
                        minLength={10}
                        maxLength={4000}
                        value={action.description}
                        onChange={(e) =>
                          setOpenAction({ ref: o.reference, action: { ...action, description: e.target.value } })
                        }
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className={labelCls} htmlFor={`evidence-${o.id}`}>
                        Unboxing video link
                      </label>
                      <input
                        id={`evidence-${o.id}`}
                        type="url"
                        required
                        pattern="https://.*"
                        maxLength={1000}
                        placeholder="https://drive.google.com/..."
                        value={action.evidenceUrl}
                        onChange={(e) =>
                          setOpenAction({ ref: o.reference, action: { ...action, evidenceUrl: e.target.value } })
                        }
                        className={inputCls}
                      />
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button type="submit" disabled={busy} aria-busy={busy} className={primaryBtn}>
                        Submit report
                      </button>
                      <button type="button" onClick={() => setOpenAction(null)} className={secondaryBtn}>
                        Back
                      </button>
                    </div>
                  </form>
                )}

                {err && (
                  <p role="alert" className="font-body text-[12px] leading-[18px] text-error">
                    {err}
                  </p>
                )}

                {!action && (canCustomerConfirm(o.stage) || canCustomerCancel(o.stage) || canReport) && (
                  <div className="flex flex-wrap gap-2 border-t border-outline-variant/75 pt-4">
                    {canCustomerConfirm(o.stage) && (
                      <button
                        type="button"
                        disabled={busy}
                        aria-busy={busy}
                        onClick={() => void confirmOrder(o.reference)}
                        className={primaryBtn}
                      >
                        <span>Confirm &amp; begin cutting</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {canCustomerCancel(o.stage) && (
                      <button
                        type="button"
                        onClick={() => {
                          setActionError(null);
                          setOpenAction({ ref: o.reference, action: { kind: 'cancel', reason: '' } });
                        }}
                        className={secondaryBtn}
                      >
                        Cancel commission
                      </button>
                    )}
                    {canReport && (
                      <button
                        type="button"
                        onClick={() => {
                          setActionError(null);
                          setOpenAction({
                            ref: o.reference,
                            action: { kind: 'damage', description: '', evidenceUrl: '' },
                          });
                        }}
                        className={secondaryBtn}
                      >
                        Report damage
                      </button>
                    )}
                  </div>
                )}
              </article>
            );
          })
        )}
      </div>
    </section>
  );
}
