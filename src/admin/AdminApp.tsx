/**
 * Atelier admin. Loaded only on /admin (separate bundle).
 * Access: the signed-in email must be on public.admin_emails. That is enforced by the
 * database (is_admin() in every admin function + RLS on every table) and by the Worker's
 * admin routes; this screen only decides what to show.
 */
import { useEffect, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { EmailCodeSignIn } from '../components/EmailCodeSignIn';
import { useSession } from '../lib/session';
import { ActivityTab } from './ActivityTab';
import { CustomersTab } from './CustomersTab';
import { DashboardTab } from './DashboardTab';
import { FabricsTab } from './FabricsTab';
import { InboxTab } from './InboxTab';
import { OrdersTab } from './OrdersTab';
import { ProductsTab } from './ProductsTab';
import { SettingsTab } from './SettingsTab';
import { StageTab } from './StageTab';
import { cls, rpc, toggleCls } from './ui';

const TABS = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'orders', label: 'Orders' },
  { id: 'products', label: 'Products' },
  { id: 'stage', label: 'Cutouts & Stage' },
  { id: 'fabrics', label: 'Fabrics' },
  { id: 'inbox', label: 'Consultations' },
  { id: 'customers', label: 'Customers' },
  { id: 'settings', label: 'Policies' },
  { id: 'activity', label: 'Activity' },
] as const;
type TabId = (typeof TABS)[number]['id'];

export default function AdminApp({
  onBackToCarousel,
  onToast,
}: {
  onBackToCarousel: () => void;
  onToast: (message: string) => void;
}) {
  const { patron, ready, signOut } = useSession();
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [tab, setTab] = useState<TabId>('dashboard');
  const [orderQuery, setOrderQuery] = useState('');

  useEffect(() => {
    setIsAdmin(null);
    if (!patron) return;
    let live = true;
    rpc<boolean>('is_admin')
      .then((v) => live && setIsAdmin(Boolean(v)))
      .catch(() => live && setIsAdmin(false));
    return () => {
      live = false;
    };
  }, [patron]);

  const header = (
    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-outline-variant pb-6">
      <div className="flex flex-col gap-2">
        <span className={cls.kicker}>Atelier Admin · Casa Cimelio</span>
        <h1 className={cls.h1}>{TABS.find((t) => t.id === tab)?.label ?? 'Atelier Admin'}</h1>
        {patron && isAdmin && (
          <p className={cls.body}>
            Signed in as {patron.email} ·{' '}
            <button type="button" onClick={() => void signOut()} className={cls.link}>
              Sign out
            </button>
          </p>
        )}
      </div>
      <button type="button" onClick={onBackToCarousel} className={cls.primary}>
        <ArrowLeft className="w-3.5 h-3.5" />
        <span>Preview Carousel</span>
      </button>
    </div>
  );

  let body;
  if (!ready || (patron && isAdmin === null)) {
    body = null;
  } else if (!patron) {
    body = (
      <div className={`${cls.card} max-w-xl p-6 lg:p-8`}>
        <EmailCodeSignIn intro="Atelier staff only. Enter your admin email and we will send a 6-digit sign-in code." />
      </div>
    );
  } else if (!isAdmin) {
    body = (
      <div className={`${cls.card} max-w-xl p-6 flex flex-col gap-3`}>
        <p className="font-headline text-[18px] text-on-surface">This account does not have atelier access.</p>
        <p className={cls.body}>{patron.email} is not on the admin list.</p>
        <button type="button" onClick={() => void signOut()} className={`w-fit ${cls.secondary}`}>
          Sign out
        </button>
      </div>
    );
  } else {
    const viewOrdersFor = (email: string) => {
      setOrderQuery(email);
      setTab('orders');
      window.scrollTo({ top: 0 });
    };
    body = (
      <>
        <nav className="flex flex-wrap gap-1.5" aria-label="Admin sections">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                if (t.id === 'orders') setOrderQuery('');
                setTab(t.id);
              }}
              className={toggleCls(tab === t.id)}
            >
              {t.label}
            </button>
          ))}
        </nav>
        {tab === 'dashboard' && <DashboardTab onOpenTab={(t) => setTab(t as TabId)} />}
        {tab === 'orders' && <OrdersTab key={orderQuery} initialQuery={orderQuery} onToast={onToast} />}
        {tab === 'products' && <ProductsTab onToast={onToast} />}
        {tab === 'stage' && <StageTab onToast={onToast} />}
        {tab === 'fabrics' && <FabricsTab onToast={onToast} />}
        {tab === 'inbox' && <InboxTab onToast={onToast} />}
        {tab === 'customers' && <CustomersTab onViewOrders={viewOrdersFor} />}
        {tab === 'settings' && <SettingsTab onToast={onToast} />}
        {tab === 'activity' && <ActivityTab onToast={onToast} />}
      </>
    );
  }

  return (
    <div id="main" className="w-full max-w-[1440px] mx-auto px-4 lg:px-12 py-8 lg:py-12 flex flex-col gap-8">
      {header}
      {body}
    </div>
  );
}
