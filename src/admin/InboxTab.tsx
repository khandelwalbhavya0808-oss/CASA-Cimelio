import { useState } from 'react';
import { requireSupabase } from '../lib/supabase';
import { adminError, cls, fmtDateTime, toggleCls, useLoad } from './ui';

type ConsultStatus = 'new' | 'contacted' | 'scheduled' | 'closed';
interface Consultation {
  id: string;
  reference: string;
  mode: 'atelier' | 'virtual';
  name: string;
  email: string;
  preferred_date: string;
  interest: string;
  notes: string;
  status: ConsultStatus;
  admin_note: string;
  created_at: string;
}
interface Waitlist {
  id: string;
  product_id: string;
  email: string;
  notified_at: string | null;
  created_at: string;
  products: { name: string } | null;
}

const STATUSES: ConsultStatus[] = ['new', 'contacted', 'scheduled', 'closed'];
const PAGE = 50;

export function InboxTab({ onToast }: { onToast: (m: string) => void }) {
  const [view, setView] = useState<'consultations' | 'waitlist'>('consultations');
  const [filter, setFilter] = useState<ConsultStatus | 'open'>('open');
  const [limit, setLimit] = useState(PAGE);

  const consults = useLoad(async () => {
    let q = requireSupabase()
      .from('consultations')
      .select('id, reference, mode, name, email, preferred_date, interest, notes, status, admin_note, created_at')
      .order('id', { ascending: false })
      .limit(limit);
    q = filter === 'open' ? q.in('status', ['new', 'contacted', 'scheduled']) : q.eq('status', filter);
    const { data, error } = await q;
    if (error) throw error;
    return data as Consultation[];
  }, [filter, limit]);

  const waitlist = useLoad(async () => {
    const { data, error } = await requireSupabase()
      .from('waitlist_requests')
      .select('id, product_id, email, notified_at, created_at, products(name)')
      .order('id', { ascending: false })
      .limit(200);
    if (error) throw error;
    return data as unknown as Waitlist[];
  }, []);

  const [notes, setNotes] = useState<Record<string, string>>({});

  const save = async (c: Consultation, patch: Partial<Pick<Consultation, 'status' | 'admin_note'>>) => {
    try {
      const { error } = await requireSupabase().from('consultations').update(patch).eq('id', c.id);
      if (error) throw error;
      consults.setData((d) => d?.map((x) => (x.id === c.id ? { ...x, ...patch } : x)) ?? d);
      onToast('Consultation updated');
    } catch (err) {
      onToast(adminError(err));
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap gap-1.5">
        <button type="button" className={toggleCls(view === 'consultations')} onClick={() => setView('consultations')}>
          Consultations
        </button>
        <button type="button" className={toggleCls(view === 'waitlist')} onClick={() => setView('waitlist')}>
          Reissue waitlist
        </button>
      </div>

      {view === 'consultations' ? (
        <>
          <div className="flex flex-wrap gap-1.5">
            {(['open', ...STATUSES] as const).map((s) => (
              <button key={s} type="button" className={toggleCls(filter === s)} onClick={() => setFilter(s)}>
                {s}
              </button>
            ))}
          </div>
          {consults.error && <p className={cls.error}>{consults.error}</p>}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {(consults.data ?? []).map((c) => (
              <div key={c.id} className={`${cls.card} flex flex-col gap-2`}>
                <span className={cls.kicker}>
                  {c.reference} · {c.mode === 'atelier' ? 'Mumbai Atelier' : 'Virtual'} · {c.preferred_date}
                </span>
                <h3 className={cls.h3}>{c.name}</h3>
                <p className={cls.body}>
                  <a href={`mailto:${c.email}`} className="underline underline-offset-2">
                    {c.email}
                  </a>{' '}
                  · {c.interest} · received {fmtDateTime(c.created_at)}
                </p>
                {c.notes && <p className="font-body text-[13px] text-on-surface whitespace-pre-wrap">{c.notes}</p>}
                <div className="flex flex-wrap gap-1.5">
                  {STATUSES.map((s) => (
                    <button key={s} type="button" className={toggleCls(c.status === s)} onClick={() => void save(c, { status: s })}>
                      {s}
                    </button>
                  ))}
                </div>
                <textarea
                  rows={2}
                  placeholder="Internal note"
                  value={notes[c.id] ?? c.admin_note}
                  onChange={(e) => setNotes((m) => ({ ...m, [c.id]: e.target.value }))}
                  className={cls.input}
                />
                {notes[c.id] !== undefined && notes[c.id] !== c.admin_note && (
                  <button type="button" className={`w-fit ${cls.pill}`} onClick={() => void save(c, { admin_note: notes[c.id] })}>
                    Save note
                  </button>
                )}
              </div>
            ))}
          </div>
          {consults.data?.length === 0 && <p className={cls.body}>Nothing here.</p>}
          {consults.data && consults.data.length >= limit && (
            <button type="button" className={`w-fit ${cls.secondary}`} onClick={() => setLimit((l) => l + PAGE)}>
              Show more
            </button>
          )}
        </>
      ) : (
        <div className={`${cls.card} p-0 overflow-x-auto`}>
          {waitlist.error && <p className={`${cls.error} p-3`}>{waitlist.error}</p>}
          <table className="w-full border-collapse">
            <thead>
              <tr className="border-b border-outline-variant">
                <th className={cls.th}>Piece</th>
                <th className={cls.th}>Email</th>
                <th className={cls.th}>Requested</th>
                <th className={cls.th}>Notified</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant/60">
              {(waitlist.data ?? []).map((w) => (
                <tr key={w.id}>
                  <td className={cls.td}>{w.products?.name ?? w.product_id}</td>
                  <td className={cls.td}>{w.email}</td>
                  <td className={cls.td}>{fmtDateTime(w.created_at)}</td>
                  <td className={cls.td}>{w.notified_at ? fmtDateTime(w.notified_at) : 'On republish'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
