import { ORDER_STAGES, STAGE_LABELS, type OrderStage } from '../../shared/orders';
import { cls, inr, rpc, useLoad } from './ui';

interface Dashboard {
  stage_counts: Partial<Record<OrderStage, number>>;
  revenue_month_paise: number;
  orders_month: number;
  pending_confirmations: number;
  awaiting_review: number;
  open_consultations: number;
  open_damage_reports: number;
  refunds_due: { count: number; amount_paise: number; failed: number };
  top_pieces: { product_id: string; name: string; quantity: number; revenue_paise: number }[];
  outbox: { pending: number; dead: number; oldest_pending_seconds: number };
}

function Stat({ label, value, sub, onClick }: { label: string; value: string; sub?: string; onClick?: () => void }) {
  const inner = (
    <>
      <span className={cls.label}>{label}</span>
      <span className="block font-headline text-[28px] font-semibold text-on-surface tabular-nums">{value}</span>
      {sub && <span className="block font-body text-[12px] text-on-surface-variant">{sub}</span>}
    </>
  );
  return onClick ? (
    <button type="button" onClick={onClick} className={`${cls.card} text-left hover:border-primary cursor-pointer`}>
      {inner}
    </button>
  ) : (
    <div className={cls.card}>{inner}</div>
  );
}

export function DashboardTab({ onOpenTab }: { onOpenTab: (tab: string) => void }) {
  const { data, error, reload } = useLoad(() => rpc<Dashboard>('admin_dashboard'), []);

  if (error) return <p className={cls.error}>{error}</p>;
  if (!data) return null;
  const d = data;

  return (
    <div className="flex flex-col gap-8">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="Revenue this month" value={inr(d.revenue_month_paise)} sub={`${d.orders_month} commissions · net of refunds`} />
        <Stat
          label="Awaiting patron confirmation"
          value={String(d.pending_confirmations)}
          sub={`${d.awaiting_review} new to review`}
          onClick={() => onOpenTab('orders')}
        />
        <Stat
          label="Open consultations"
          value={String(d.open_consultations)}
          onClick={() => onOpenTab('inbox')}
        />
        <Stat
          label="Refunds due"
          value={String(d.refunds_due.count)}
          sub={`${inr(d.refunds_due.amount_paise)}${d.refunds_due.failed ? ` · ${d.refunds_due.failed} failed` : ''}`}
          onClick={() => onOpenTab('activity')}
        />
      </div>

      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 className={cls.h2}>Orders by stage</h2>
          <button type="button" onClick={() => void reload()} className={cls.pill}>
            Refresh
          </button>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {ORDER_STAGES.map((s) => (
            <div key={s} className={cls.card}>
              <span className={cls.label}>{STAGE_LABELS[s]}</span>
              <span className="font-headline text-[22px] font-semibold text-on-surface tabular-nums">
                {d.stage_counts[s] ?? 0}
              </span>
            </div>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="flex flex-col gap-3">
          <h2 className={cls.h2}>Top pieces · last 90 days</h2>
          {d.top_pieces.length === 0 ? (
            <p className={cls.body}>No commissions yet.</p>
          ) : (
            <div className={`${cls.card} p-0 overflow-x-auto`}>
              <table className="w-full border-collapse">
                <thead>
                  <tr className="border-b border-outline-variant">
                    <th className={cls.th}>Piece</th>
                    <th className={cls.th}>Pieces</th>
                    <th className={cls.th}>Revenue</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/60">
                  {d.top_pieces.map((t) => (
                    <tr key={t.product_id}>
                      <td className={cls.td}>{t.name}</td>
                      <td className={`${cls.td} tabular-nums`}>{t.quantity}</td>
                      <td className={`${cls.td} tabular-nums`}>{inr(t.revenue_paise)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="flex flex-col gap-3">
          <h2 className={cls.h2}>Health</h2>
          <div className="grid grid-cols-2 gap-3">
            <Stat
              label="Open damage reports"
              value={String(d.open_damage_reports)}
              onClick={() => onOpenTab('orders')}
            />
            <Stat
              label="Email queue"
              value={String(d.outbox.pending)}
              sub={`${d.outbox.dead} undeliverable${
                d.outbox.oldest_pending_seconds > 300 ? ` · oldest ${Math.round(d.outbox.oldest_pending_seconds / 60)} min` : ''
              }`}
              onClick={() => onOpenTab('activity')}
            />
          </div>
        </section>
      </div>
    </div>
  );
}
