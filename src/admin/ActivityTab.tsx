import { useState } from 'react';
import { api } from '../lib/api';
import { requireSupabase } from '../lib/supabase';
import { adminError, cls, fmtDateTime, inr, rpc, toggleCls, useLoad } from './ui';

interface AuditRow {
  id: number;
  actor_email: string | null;
  action: string;
  table_name: string;
  row_id: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  created_at: string;
}
interface OutboxRow {
  id: string;
  template: string;
  to_email: string;
  status: string;
  attempts: number;
  last_error: string | null;
  created_at: string;
  next_attempt_at: string;
}
interface RefundRow {
  id: string;
  amount_paise: number;
  reason: string;
  status: string;
  last_error: string | null;
  attempts: number;
  created_at: string;
  provider_refund_id: string | null;
  orders: { reference: string } | null;
}

const PAGE = 50;

function changedKeys(a: AuditRow): string {
  if (!a.before || !a.after) return '';
  return Object.keys(a.after)
    .filter((k) => k !== 'updated_at' && JSON.stringify(a.before?.[k]) !== JSON.stringify(a.after?.[k]))
    .join(', ');
}

export function ActivityTab({ onToast }: { onToast: (m: string) => void }) {
  const [view, setView] = useState<'queues' | 'audit'>('queues');
  const [audit, setAudit] = useState<AuditRow[]>([]);
  const [auditMore, setAuditMore] = useState(true);
  const [auditErr, setAuditErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const outbox = useLoad(async () => {
    const { data, error } = await requireSupabase()
      .from('email_outbox')
      .select('id, template, to_email, status, attempts, last_error, created_at, next_attempt_at')
      .in('status', ['pending', 'sending', 'dead'])
      .order('created_at', { ascending: false })
      .limit(100);
    if (error) throw error;
    return data as OutboxRow[];
  }, []);

  const refunds = useLoad(async () => {
    // Refund reasons and provider errors are admin-RPC only.
    return rpc<RefundRow[]>('admin_refunds_attention');
  }, []);

  const loadAudit = async (beforeId: number | null) => {
    let q = requireSupabase()
      .from('audit_log')
      .select('id, actor_email, action, table_name, row_id, before, after, created_at')
      .order('id', { ascending: false })
      .limit(PAGE);
    if (beforeId !== null) q = q.lt('id', beforeId);
    const { data, error } = await q;
    if (error) {
      setAuditErr(adminError(error));
      return;
    }
    const page = data as AuditRow[];
    setAudit((prev) => (beforeId === null ? page : [...prev, ...page]));
    setAuditMore(page.length === PAGE);
  };

  const run = async (fn: () => Promise<unknown>, success: string) => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
      onToast(success);
      await Promise.all([outbox.reload(), refunds.reload()]);
    } catch (err) {
      onToast(adminError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          <button type="button" className={toggleCls(view === 'queues')} onClick={() => setView('queues')}>
            Emails &amp; refunds
          </button>
          <button
            type="button"
            className={toggleCls(view === 'audit')}
            onClick={() => {
              setView('audit');
              if (audit.length === 0) void loadAudit(null);
            }}
          >
            Audit log
          </button>
        </div>
        {view === 'queues' && (
          <button
            type="button"
            disabled={busy}
            className={cls.secondary}
            onClick={() => void run(() => api('/admin/process', { method: 'POST', body: {}, auth: true }), 'Queues processed')}
          >
            Process queues now
          </button>
        )}
      </div>

      {view === 'queues' ? (
        <>
          <section className="flex flex-col gap-3">
            <h2 className={cls.h2}>Refunds in progress</h2>
            {refunds.error && <p className={cls.error}>{refunds.error}</p>}
            {(refunds.data ?? []).length === 0 ? (
              <p className={cls.body}>No refunds waiting.</p>
            ) : (
              (refunds.data ?? []).map((r) => (
                <div key={r.id} className={`${cls.card} flex flex-wrap items-center justify-between gap-3`}>
                  <span className={cls.body}>
                    <strong className="text-on-surface">{r.orders?.reference}</strong> · {inr(r.amount_paise)} · {r.status} ·{' '}
                    {r.attempts} attempts · {r.reason}
                    {r.last_error ? ` · ${r.last_error}` : ''}
                  </span>
                  {r.status === 'failed' && !r.provider_refund_id && (
                    <button
                      type="button"
                      disabled={busy}
                      className={cls.pill}
                      onClick={() => void run(() => rpc('admin_retry_refund', { p_refund_id: r.id }), 'Refund queued for retry')}
                    >
                      Retry
                    </button>
                  )}
                </div>
              ))
            )}
          </section>

          <section className="flex flex-col gap-3">
            <h2 className={cls.h2}>Email queue</h2>
            {outbox.error && <p className={cls.error}>{outbox.error}</p>}
            {(outbox.data ?? []).length === 0 ? (
              <p className={cls.body}>All emails delivered.</p>
            ) : (
              <div className={`${cls.card} p-0 overflow-x-auto`}>
                <table className="w-full border-collapse min-w-[680px]">
                  <thead>
                    <tr className="border-b border-outline-variant">
                      <th className={cls.th}>Email</th>
                      <th className={cls.th}>To</th>
                      <th className={cls.th}>Status</th>
                      <th className={cls.th}>Last error</th>
                      <th className={cls.th}></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline-variant/60">
                    {(outbox.data ?? []).map((m) => (
                      <tr key={m.id}>
                        <td className={cls.td}>
                          {m.template}
                          <span className="block text-[12px] text-on-surface-variant">{fmtDateTime(m.created_at)}</span>
                        </td>
                        <td className={cls.td}>{m.to_email}</td>
                        <td className={cls.td}>
                          {m.status} · {m.attempts}
                        </td>
                        <td className={`${cls.td} text-[12px] max-w-[280px] break-words`}>{m.last_error ?? '—'}</td>
                        <td className={cls.td}>
                          {m.status === 'dead' && (
                            <button
                              type="button"
                              disabled={busy}
                              className={cls.pill}
                              onClick={() => void run(() => rpc('admin_retry_email', { p_id: m.id }), 'Email queued again')}
                            >
                              Retry
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      ) : (
        <section className="flex flex-col gap-3">
          {auditErr && <p className={cls.error}>{auditErr}</p>}
          <div className={`${cls.card} p-0 overflow-x-auto`}>
            <table className="w-full border-collapse min-w-[720px]">
              <thead>
                <tr className="border-b border-outline-variant">
                  <th className={cls.th}>When</th>
                  <th className={cls.th}>Who</th>
                  <th className={cls.th}>What</th>
                  <th className={cls.th}>Changed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/60">
                {audit.map((a) => (
                  <tr key={a.id}>
                    <td className={`${cls.td} text-[12px] whitespace-nowrap`}>{fmtDateTime(a.created_at)}</td>
                    <td className={cls.td}>{a.actor_email ?? 'system'}</td>
                    <td className={cls.td}>
                      {a.action} {a.table_name}
                      <span className="block text-[12px] text-on-surface-variant">{a.row_id}</span>
                    </td>
                    <td className={`${cls.td} text-[12px]`}>{changedKeys(a) || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {auditMore && audit.length > 0 && (
            <button type="button" className={`w-fit ${cls.secondary}`} onClick={() => void loadAudit(audit[audit.length - 1].id)}>
              Load more
            </button>
          )}
        </section>
      )}
    </div>
  );
}
