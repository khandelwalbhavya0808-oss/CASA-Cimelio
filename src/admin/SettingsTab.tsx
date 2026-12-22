import { useEffect, useState } from 'react';
import type { PublicSettings } from '../../shared/catalog';
import { requireSupabase } from '../lib/supabase';
import { adminError, cls, Field, paiseToInput, parseRupeesToPaise, refreshStorefront, useLoad } from './ui';

type Settings = PublicSettings & { inbox_email: string };

const NUMBER_FIELDS: { key: keyof PublicSettings; label: string; hint: string; min: number; max: number }[] = [
  { key: 'production_start_hours', label: 'Production starts (hours after confirmation)', hint: 'Terms page.', min: 1, max: 720 },
  { key: 'damage_report_hours', label: 'Damage report window (hours after delivery)', hint: 'Enforced on every order placed from now on.', min: 1, max: 720 },
  { key: 'refund_processing_days', label: 'Refund processing (business days)', hint: 'Shipping & refunds copy.', min: 1, max: 60 },
  { key: 'alteration_window_days', label: 'Exchange / alteration window (days)', hint: 'Shipping & refunds copy.', min: 0, max: 365 },
  { key: 'alteration_return_business_days', label: 'Alteration turnaround (business days)', hint: 'Client Services copy.', min: 1, max: 60 },
  { key: 'delivery_days_min', label: 'Delivery — fastest (atelier days)', hint: '', min: 1, max: 120 },
  { key: 'delivery_days_max', label: 'Delivery — slowest (atelier days)', hint: '', min: 1, max: 180 },
  { key: 'pending_payment_minutes', label: 'Unpaid checkout held for (minutes)', hint: 'Then the order lapses.', min: 5, max: 1440 },
];

export function SettingsTab({ onToast }: { onToast: (m: string) => void }) {
  const settings = useLoad(async () => {
    const { data, error } = await requireSupabase().from('policy_settings').select('*').single();
    if (error) throw error;
    return data as Settings;
  }, []);
  const admins = useLoad(async () => {
    const { data, error } = await requireSupabase().from('admin_emails').select('email').order('email');
    if (error) throw error;
    return (data as { email: string }[]).map((r) => r.email);
  }, []);

  const [form, setForm] = useState<Settings | null>(null);
  const [monogram, setMonogram] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (settings.data) {
      setForm(settings.data);
      setMonogram(paiseToInput(settings.data.monogram_price_paise));
    }
  }, [settings.data]);

  if (settings.error) return <p className={cls.error}>{settings.error}</p>;
  if (!form) return null;

  const save = async () => {
    setError(null);
    const monogramPaise = parseRupeesToPaise(monogram);
    if (monogramPaise === undefined || monogramPaise === null) return setError('Monogram price must be in rupees (0 = complimentary).');
    if (form.delivery_days_max < form.delivery_days_min) return setError('Slowest delivery must be at least the fastest.');
    const { id: _id, updated_at: _u, ...rest } = form as Settings & { id?: boolean; updated_at?: string };
    setBusy(true);
    try {
      const { error } = await requireSupabase()
        .from('policy_settings')
        .update({ ...rest, monogram_price_paise: monogramPaise })
        .eq('id', true);
      if (error) throw error;
      await refreshStorefront();
      await settings.reload();
      onToast('Policies saved — the live site now shows the new values');
    } catch (err) {
      setError(adminError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="flex flex-col gap-6 max-w-4xl"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <p className={cls.body}>
        These values appear in the policy pages and emails, and each new order keeps a snapshot of them, so a change never
        alters the terms of commissions already placed.
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {NUMBER_FIELDS.map((f) => (
          <Field key={f.key} label={f.label} hint={f.hint || undefined}>
            <input
              type="number"
              min={f.min}
              max={f.max}
              required
              value={form[f.key] as number}
              onChange={(e) => setForm({ ...form, [f.key]: Number(e.target.value) })}
              className={cls.input}
            />
          </Field>
        ))}
        <Field label="Monogram price per piece (₹)" hint="0 = complimentary (current copy says “Complimentary”).">
          <input inputMode="decimal" value={monogram} onChange={(e) => setMonogram(e.target.value)} className={cls.input} />
        </Field>
        <Field label="Atelier inbox (new orders, consultations, damage reports)">
          <input type="email" required value={form.inbox_email} onChange={(e) => setForm({ ...form, inbox_email: e.target.value })} className={cls.input} />
        </Field>
      </div>

      <section className="flex flex-col gap-3">
        <h2 className={cls.h2}>Grievance Officer</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Field label="Name">
            <input maxLength={120} value={form.grievance_officer_name} onChange={(e) => setForm({ ...form, grievance_officer_name: e.target.value })} className={cls.input} />
          </Field>
          <Field label="Email">
            <input type="email" maxLength={254} value={form.grievance_officer_email} onChange={(e) => setForm({ ...form, grievance_officer_email: e.target.value })} className={cls.input} />
          </Field>
          <Field label="Phone">
            <input maxLength={32} value={form.grievance_officer_phone} onChange={(e) => setForm({ ...form, grievance_officer_phone: e.target.value })} className={cls.input} />
          </Field>
        </div>
      </section>

      {error && <p className={cls.error}>{error}</p>}
      <button type="submit" disabled={busy} className={`w-fit ${cls.primary}`}>
        Save policies
      </button>

      <section className={`${cls.card} flex flex-col gap-1`}>
        <h2 className={cls.h3}>Admin access</h2>
        <p className={cls.body}>{(admins.data ?? []).join(', ') || '—'}</p>
        <p className={cls.body}>Admins are added in the database (table admin_emails) by the owner, never from this screen.</p>
      </section>
    </form>
  );
}
