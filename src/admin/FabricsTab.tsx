import { useRef, useState } from 'react';
import { Plus, Upload } from 'lucide-react';
import type { FabricRow } from '../../shared/catalog';
import { CATEGORIES } from '../../shared/validation';
import { requireSupabase } from '../lib/supabase';
import { loadAdminCatalog } from './ProductsTab';
import {
  adminError,
  cls,
  Field,
  imageSize,
  inr,
  PlaceholderBadge,
  paiseToInput,
  parseRupeesToPaise,
  refreshStorefront,
  slugify,
  uploadCatalogImage,
  useLoad,
} from './ui';

const HEX = /^#[0-9A-Fa-f]{6}$/;
type Cat = FabricRow['offered_categories'][number];

export function FabricsTab({ onToast }: { onToast: (m: string) => void }) {
  const { data, error, reload } = useLoad(loadAdminCatalog, []);
  const [editing, setEditing] = useState<{ row: FabricRow; isNew: boolean } | null>(null);

  if (error) return <p className={cls.error}>{error}</p>;
  if (!data) return null;

  if (editing) {
    return (
      <FabricEditor
        initial={editing.row}
        isNew={editing.isNew}
        usedBy={data.products.filter((p) => p.fabric_id === editing.row.id).length}
        onCancel={() => setEditing(null)}
        onSaved={async (msg) => {
          setEditing(null);
          await reload();
          await refreshStorefront();
          onToast(msg);
        }}
      />
    );
  }

  const blank: FabricRow = {
    id: '',
    slug: '',
    bolt_number: String(data.fabrics.length + 1).padStart(2, '0'),
    name: '',
    composition: '',
    surcharge_paise: null,
    surcharge_label: 'To confirm',
    surcharge_is_placeholder: false,
    weight: '',
    weave: '',
    handle: '',
    season: '',
    care: '',
    offered_in: '',
    offered_categories: [],
    best_for: [],
    swatch_image: data.fabrics[0]?.swatch_image ?? {
      desktopWebp: '',
      mobileWebp: '',
      desktopPng: '',
      mobilePng: '',
      macroWebp: '',
      macroJpg: '',
      width: 1,
      height: 1,
    },
    image: null,
    weave_pattern: null,
    swatches: [],
    notes: '',
    sort_order: Math.max(0, ...data.fabrics.map((f) => f.sort_order)) + 1,
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex justify-end">
        <button type="button" className={cls.primary} onClick={() => setEditing({ row: blank, isNew: true })}>
          <Plus className="w-3.5 h-3.5" />
          <span>New cloth bolt</span>
        </button>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {data.fabrics.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setEditing({ row: f, isNew: false })}
            className={`${cls.card} flex gap-4 items-start text-left hover:border-primary cursor-pointer`}
          >
            <img src={f.swatch_image.desktopWebp} alt="" loading="lazy" className="w-20 h-20 object-contain shrink-0" />
            <div className="min-w-0">
              <span className="font-label text-[10px] font-semibold uppercase tracking-[1.1px] text-secondary">
                Bolt {f.bolt_number} · {f.surcharge_paise === null ? f.surcharge_label : f.surcharge_paise === 0 ? 'Included' : `+${inr(f.surcharge_paise)}`}
              </span>
              <h3 className="font-headline text-[17px] font-semibold text-on-surface">{f.name}</h3>
              {f.surcharge_is_placeholder && <PlaceholderBadge>Placeholder surcharge</PlaceholderBadge>}
              <p className={cls.body}>
                {f.composition} · {f.weight}
              </p>
              <p className={cls.body}>{f.swatches.length} swatches · {data.products.filter((p) => p.fabric_ids?.includes(f.id)).length} pieces</p>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}

function FabricEditor({
  initial,
  isNew,
  usedBy,
  onCancel,
  onSaved,
}: {
  initial: FabricRow;
  isNew: boolean;
  usedBy: number;
  onCancel: () => void;
  onSaved: (message: string) => Promise<void>;
}) {
  const [row, setRow] = useState<FabricRow>(initial);
  const [surcharge, setSurcharge] = useState(paiseToInput(initial.surcharge_paise));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const set = <K extends keyof FabricRow>(k: K, v: FabricRow[K]) => setRow((r) => ({ ...r, [k]: v }));

  const save = async () => {
    setError(null);
    const surchargePaise = parseRupeesToPaise(surcharge);
    if (surchargePaise === undefined) return setError('Surcharge must be in rupees (blank = to confirm).');
    const slug = row.slug || slugify(row.name);
    if (!slug) return setError('Name is required.');
    if (!row.swatch_image.desktopWebp) return setError('Upload a swatch image.');
    const swatches = row.swatches.filter((s) => s.name.trim());
    if (swatches.some((s) => !HEX.test(s.hex))) return setError('Every swatch needs a hex colour.');
    const payload: FabricRow = {
      ...row,
      id: isNew ? row.id || slug : row.id,
      slug,
      surcharge_paise: surchargePaise,
      surcharge_is_placeholder: surchargePaise !== null && Boolean(row.surcharge_is_placeholder),
      surcharge_label: surchargePaise === null ? row.surcharge_label || 'To confirm' : surchargePaise === 0 ? 'Included' : `+${inr(surchargePaise)}`,
      swatches: swatches.map((s) => ({ name: s.name.trim(), hex: s.hex.toUpperCase() })),
      best_for: row.best_for.filter((b) => b.label.trim()),
    };
    setBusy(true);
    try {
      const sb = requireSupabase();
      const { error } = isNew ? await sb.from('fabrics').insert(payload) : await sb.from('fabrics').update(payload).eq('id', row.id);
      if (error) throw error;
      await onSaved(isNew ? 'Cloth bolt created' : 'Cloth bolt saved');
    } catch (err) {
      setError(adminError(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!window.confirm(`Delete ${row.name}? This cannot be undone.`)) return;
    setBusy(true);
    try {
      const { error } = await requireSupabase().from('fabrics').delete().eq('id', row.id);
      if (error) throw error;
      await onSaved('Cloth bolt deleted');
    } catch (err) {
      setError(adminError(err));
    } finally {
      setBusy(false);
    }
  };

  const upload = async (file: File) => {
    setBusy(true);
    setError(null);
    try {
      const [{ width, height }, url] = await Promise.all([
        imageSize(file),
        uploadCatalogImage(`fabrics/${row.id || slugify(row.name) || 'new'}`, file),
      ]);
      set('swatch_image', {
        desktopWebp: url,
        mobileWebp: url,
        desktopPng: url,
        mobilePng: url,
        macroWebp: url,
        macroJpg: url,
        width,
        height,
      });
    } catch (err) {
      setError(adminError(err));
    } finally {
      setBusy(false);
    }
  };

  const text = (k: keyof FabricRow, label: string, max: number, required = false) => (
    <Field label={label}>
      <input
        required={required}
        maxLength={max}
        value={(row[k] as string) ?? ''}
        onChange={(e) => set(k, e.target.value as never)}
        className={cls.input}
      />
    </Field>
  );

  return (
    <form
      className="grid grid-cols-1 lg:grid-cols-12 gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <div className="lg:col-span-4 flex flex-col gap-3">
        <div className={`${cls.card} aspect-square flex items-center justify-center`}>
          {row.swatch_image.desktopWebp && <img src={row.swatch_image.desktopWebp} alt="" className="max-w-full max-h-full object-contain" />}
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="image/webp,image/png,image/jpeg,image/avif"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void upload(f);
            e.target.value = '';
          }}
        />
        <button type="button" disabled={busy} className={`w-fit ${cls.secondary}`} onClick={() => fileRef.current?.click()}>
          <Upload className="w-3.5 h-3.5" />
          <span>Upload swatch image</span>
        </button>
      </div>

      <div className="lg:col-span-8 flex flex-col gap-4">
        <h2 className={cls.h2}>{isNew ? 'New cloth bolt' : `Edit · ${initial.name}`}</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {text('name', 'Name', 120, true)}
          {text('bolt_number', 'Bolt number', 8, true)}
          <Field label="Surcharge per garment (₹)" hint="Blank = to confirm (pieces in this cloth can’t be checked out); 0 = included.">
            <input
              inputMode="decimal"
              value={surcharge}
              onChange={(e) => {
                setSurcharge(e.target.value);
                set('surcharge_is_placeholder', false); // a typed surcharge is a real one unless ticked again
              }}
              className={cls.input}
            />
          </Field>
          <Field label="Placeholder surcharge" hint="Tick while the surcharge is temporary. Razorpay refuses to charge it.">
            <span className="flex items-center gap-1.5 py-1.5 font-body text-[13px] text-on-surface">
              <input
                type="checkbox"
                className="accent-primary"
                checked={Boolean(row.surcharge_is_placeholder)}
                onChange={(e) => set('surcharge_is_placeholder', e.target.checked)}
              />
              To be replaced before launch
            </span>
          </Field>
          <Field label="URL slug">
            <input value={row.slug} placeholder={slugify(row.name)} onChange={(e) => set('slug', slugify(e.target.value))} className={cls.input} />
          </Field>
          {text('composition', 'Composition', 300)}
          {text('weight', 'Weight', 120)}
          {text('weave', 'Weave', 120)}
          {text('season', 'Season', 120)}
          {text('handle', 'Handle', 300)}
          {text('care', 'Care', 300)}
          {text('offered_in', 'Offered in (label)', 200)}
          <Field label="Weave texture">
            <select
              value={row.weave_pattern ?? ''}
              onChange={(e) => set('weave_pattern', (e.target.value || null) as FabricRow['weave_pattern'])}
              className={cls.input}
            >
              <option value="">None</option>
              <option value="poplin">Poplin</option>
              <option value="wool-silk">Wool-silk</option>
              <option value="interlock">Interlock</option>
            </select>
          </Field>
        </div>

        <Field label="Offered for categories (label only: tick this cloth on each piece to sell it)">
          <div className="flex flex-wrap gap-3">
            {CATEGORIES.map((c) => (
              <label key={c} className="inline-flex items-center gap-1.5 font-body text-[13px] text-on-surface cursor-pointer">
                <input
                  type="checkbox"
                  className="accent-primary"
                  checked={row.offered_categories.includes(c as Cat)}
                  onChange={(e) =>
                    set(
                      'offered_categories',
                      e.target.checked ? [...row.offered_categories, c as Cat] : row.offered_categories.filter((x) => x !== c)
                    )
                  }
                />
                {c}
              </label>
            ))}
          </div>
        </Field>

        <Field label="Best for (links shown on the bolt)">
          <div className="flex flex-col gap-2">
            {row.best_for.map((b, i) => (
              <div key={i} className="flex gap-2">
                <input
                  value={b.label}
                  placeholder="Label"
                  onChange={(e) => set('best_for', row.best_for.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))}
                  className={cls.input}
                />
                <select
                  value={b.categoryId}
                  onChange={(e) => set('best_for', row.best_for.map((x, j) => (j === i ? { ...x, categoryId: e.target.value as Cat } : x)))}
                  className={cls.input}
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <button type="button" className={cls.pill} onClick={() => set('best_for', row.best_for.filter((_, j) => j !== i))}>
                  Remove
                </button>
              </div>
            ))}
            <button type="button" className={`w-fit ${cls.pill}`} onClick={() => set('best_for', [...row.best_for, { label: '', categoryId: 'shirts' }])}>
              Add link
            </button>
          </div>
        </Field>

        <Field label="Swatches (colours this cloth is cut in)">
          <div className="flex flex-col gap-2">
            {row.swatches.map((s, i) => (
              <div key={i} className="flex gap-2 items-center">
                <input
                  type="color"
                  value={HEX.test(s.hex) ? s.hex : '#442E21'}
                  onChange={(e) => set('swatches', row.swatches.map((x, j) => (j === i ? { ...x, hex: e.target.value.toUpperCase() } : x)))}
                  className="w-9 h-8 rounded border border-outline-variant bg-transparent p-0.5 cursor-pointer"
                />
                <input
                  value={s.name}
                  placeholder="Swatch name"
                  onChange={(e) => set('swatches', row.swatches.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))}
                  className={cls.input}
                />
                <button type="button" className={cls.pill} onClick={() => set('swatches', row.swatches.filter((_, j) => j !== i))}>
                  Remove
                </button>
              </div>
            ))}
            <button type="button" className={`w-fit ${cls.pill}`} onClick={() => set('swatches', [...row.swatches, { name: '', hex: '#442E21' }])}>
              Add swatch
            </button>
          </div>
        </Field>

        <Field label="Notes">
          <textarea rows={3} maxLength={2000} value={row.notes} onChange={(e) => set('notes', e.target.value)} className={cls.input} />
        </Field>

        {error && <p className={cls.error}>{error}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="submit" disabled={busy} className={cls.primary}>
            {isNew ? 'Create bolt' : 'Save bolt'}
          </button>
          <button type="button" className={cls.secondary} onClick={onCancel}>
            Cancel
          </button>
          {!isNew && (
            <button
              type="button"
              disabled={busy || usedBy > 0}
              title={usedBy > 0 ? `Used as the default cloth by ${usedBy} piece(s)` : undefined}
              className={cls.secondary}
              onClick={() => void remove()}
            >
              Delete
            </button>
          )}
        </div>
      </div>
    </form>
  );
}
