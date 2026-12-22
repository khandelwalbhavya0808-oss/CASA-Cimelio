import { useEffect, useState } from 'react';
import { adminError, cls, fmtDateTime, inr, rpc } from './ui';

interface Customer {
  user_id: string;
  email: string;
  full_name: string;
  phone: string;
  created_at: string;
  orders: number;
  spent_paise: number;
  last_order_at: string | null;
}

const PAGE = 25;

export function CustomersTab({ onViewOrders }: { onViewOrders: (email: string) => void }) {
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [rows, setRows] = useState<Customer[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(query.trim()), 250);
    return () => window.clearTimeout(t);
  }, [query]);

  const load = async (after: Customer | null) => {
    try {
      const page = await rpc<Customer[]>('admin_list_customers', {
        p_query: debounced || null,
        p_before_created: after?.created_at ?? null,
        p_before_user: after?.user_id ?? null,
        p_limit: PAGE,
      });
      setRows((prev) => (after ? [...prev, ...page] : page));
      setHasMore(page.length === PAGE);
      setError(null);
    } catch (err) {
      setError(adminError(err));
    }
  };

  useEffect(() => {
    void load(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced]);

  return (
    <div className="flex flex-col gap-5">
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search email, name or phone"
        aria-label="Search customers"
        className={`${cls.input} max-w-xs`}
      />
      {error && <p className={cls.error}>{error}</p>}
      <div className={`${cls.card} p-0 overflow-x-auto`}>
        <table className="w-full border-collapse min-w-[680px]">
          <thead>
            <tr className="border-b border-outline-variant">
              <th className={cls.th}>Patron</th>
              <th className={cls.th}>Phone</th>
              <th className={cls.th}>Commissions</th>
              <th className={cls.th}>Spent (net)</th>
              <th className={cls.th}>Last order</th>
              <th className={cls.th}>Joined</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-outline-variant/60">
            {rows.map((c) => (
              <tr key={c.user_id}>
                <td className={cls.td}>
                  {c.full_name || '—'}
                  <span className="block text-[12px] text-on-surface-variant">{c.email}</span>
                </td>
                <td className={cls.td}>{c.phone || '—'}</td>
                <td className={`${cls.td} tabular-nums`}>
                  {c.orders > 0 ? (
                    <button type="button" className={cls.link} onClick={() => onViewOrders(c.email)}>
                      {c.orders} · view
                    </button>
                  ) : (
                    0
                  )}
                </td>
                <td className={`${cls.td} tabular-nums`}>{inr(c.spent_paise)}</td>
                <td className={cls.td}>{fmtDateTime(c.last_order_at)}</td>
                <td className={cls.td}>{fmtDateTime(c.created_at)}</td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td className={cls.td} colSpan={6}>
                  No patrons yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {hasMore && (
        <button type="button" className={`w-fit ${cls.secondary}`} onClick={() => void load(rows[rows.length - 1] ?? null)}>
          Load more
        </button>
      )}
    </div>
  );
}
