import { useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Copy, Eye, EyeOff, Plus, Upload } from 'lucide-react';
import type { GarmentSize } from '../data/catalog';
import { mapProduct, type FabricRow, type ProductRow } from '../../shared/catalog';
import { CATEGORIES, SIZES } from '../../shared/validation';
import { ProductPicture } from '../components/ProductPicture';
import { requireSupabase } from '../lib/supabase';
import {
  adminError,
  cls,
  PlaceholderBadge,
  rpc,
  Field,
  inr,
  paiseToInput,
  parseRupeesToPaise,
  refreshStorefront,
  slugify,
  toggleCls,
  uploadCatalogImage,
  useLoad,
} from './ui';

type Status = ProductRow['status'];
const PRODUCT_COLUMNS =
  'id, slug, name, short_name, category, category_label, backdrop_label, colourway, edition_line, garment_color_hex, ' +
  'prefer_light_stage, background_color_override, price_paise, sort_order, status, available, source_photo, image, ' +
  'responsive_image, alt_text, alt_image, artwork_variant, fabric_id, fabric_name, description, construction_details, ' +
  'colourways, lead_time, custom_cutout_url, sizes, gallery, price_is_placeholder, product_fabrics(fabric_id)';

export async function loadAdminCatalog() {
  const sb = requireSupabase();
  const [p, f] = await Promise.all([
    sb.from('products').select(PRODUCT_COLUMNS).order('sort_order').order('id'),
    sb.from('fabrics').select('*').order('sort_order').order('id'),
  ]);
  if (p.error) throw p.error;
  if (f.error) throw f.error;
  const products = (p.data as unknown as (ProductRow & { product_fabrics: { fabric_id: string }[] })[]).map(
    ({ product_fabrics, ...row }): ProductRow => ({ ...row, fabric_ids: product_fabrics.map((x) => x.fabric_id) })
  );
  return { products, fabrics: f.data as unknown as FabricRow[] };
}

const HEX = /^#[0-9A-Fa-f]{6}$/;

export function ProductsTab({ onToast }: { onToast: (m: string) => void }) {
  const { data, error, reload, setData } = useLoad(loadAdminCatalog, []);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<Status | 'all'>('all');
  const [category, setCategory] = useState<string>('all');
  const [editing, setEditing] = useState<{ row: ProductRow; isNew: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (data?.products ?? []).filter(
      (p) =>
        (status === 'all' || p.status === status) &&
        (category === 'all' || p.category === category) &&
        (!q || `${p.name} ${p.colourway} ${p.id} ${p.category_label}`.toLowerCase().includes(q))
    );
  }, [data, query, status, category]);

  const update = async (id: string, patch: Partial<ProductRow>, success: string) => {
    setBusy(true);
    try {
      const { error } = await requireSupabase().from('products').update(patch).eq('id', id);
      if (error) throw error;
      setData((d) => (d ? { ...d, products: d.products.map((p) => (p.id === id ? { ...p, ...patch } : p)) } : d));
      await refreshStorefront();
      onToast(success);
    } catch (err) {
      onToast(adminError(err));
    } finally {
      setBusy(false);
    }
  };

  const move = async (row: ProductRow, dir: -1 | 1) => {
    const all = data?.products ?? [];
    const idx = all.findIndex((p) => p.id === row.id);
    const other = all[idx + dir];
    if (!other || busy) return;
    setBusy(true);
    try {
      const sb = requireSupabase();
      const a = await sb.from('products').update({ sort_order: other.sort_order }).eq('id', row.id);
      if (a.error) throw a.error;
      const b = await sb.from('products').update({ sort_order: row.sort_order }).eq('id', other.id);
      if (b.error) throw b.error;
      await reload();
      await refreshStorefront();
    } catch (err) {
      onToast(adminError(err));
    } finally {
      setBusy(false);
    }
  };

  const nextSort = () => Math.max(0, ...(data?.products ?? []).map((p) => p.sort_order)) + 1;

  if (error) return <p className={cls.error}>{error}</p>;
  if (!data) return null;

  if (editing) {
    return (
      <ProductEditor
        initial={editing.row}
        isNew={editing.isNew}
        fabrics={data.fabrics}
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

  const blank = (): ProductRow => {
    const fabric = data.fabrics[0];
    return {
      id: '',
      slug: '',
      name: '',
      short_name: '',
      category: 'shirts',
      category_label: 'Shirts',
      backdrop_label: 'CIMELIO',
      colourway: '',
      edition_line: '',
      garment_color_hex: '#442E21',
      prefer_light_stage: null,
      background_color_override: null,
      price_paise: null,
      sort_order: nextSort(),
      status: 'draft',
      available: true,
      source_photo: null,
      image: null,
      responsive_image: null,
      alt_text: '',
      alt_image: null,
      artwork_variant: null,
      fabric_id: fabric?.id ?? '',
      fabric_name: fabric?.name ?? '',
      description: '',
      construction_details: [],
      colourways: [{ name: '', hex: '#442E21' }],
      lead_time: 'Made to order · ships in 10–18 atelier days',
      custom_cutout_url: null,
      sizes: [...SIZES],
      gallery: [],
      fabric_ids: fabric ? [fabric.id] : [],
      price_is_placeholder: false,
    };
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {(['all', 'published', 'draft', 'archived'] as const).map((s) => (
            <button key={s} type="button" className={toggleCls(status === s)} onClick={() => setStatus(s)}>
              {s}
            </button>
          ))}
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            aria-label="Filter by category"
            className={`${cls.input} w-auto py-1`}
          >
            <option value="all">All categories</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search pieces"
            aria-label="Search pieces"
            className={`${cls.input} w-56`}
          />
          <button type="button" className={cls.primary} onClick={() => setEditing({ row: blank(), isNew: true })}>
            <Plus className="w-3.5 h-3.5" />
            <span>New piece</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {list.map((row) => {
          const product = mapProduct(row);
          return (
            <div key={row.id} className={`${cls.card} flex gap-4 items-start`}>
              <div className="w-20 aspect-[4/5] shrink-0 flex items-center justify-center">
                <ProductPicture product={product} customCutoutUrl={product.customCutoutUrl} sizes="80px" shadowTone="subtle" />
              </div>
              <div className="flex-1 min-w-0 flex flex-col gap-2">
                <div>
                  <span className="font-label text-[10px] font-semibold uppercase tracking-[1.1px] text-secondary">
                    #{String(row.sort_order).padStart(2, '0')} · {row.category_label} · {row.price_paise === null ? 'Price to confirm' : inr(row.price_paise)} ·{' '}
                    {row.status}
                  </span>
                  <h3 className="font-headline text-[17px] font-semibold text-on-surface truncate">{row.name}</h3>
                  {row.price_is_placeholder && <PlaceholderBadge>Placeholder price</PlaceholderBadge>}
                  <p className={cls.body}>
                    {row.colourway} · {row.fabric_name}
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button type="button" className={cls.pill} onClick={() => setEditing({ row, isNew: false })}>
                    Edit
                  </button>
                  <button
                    type="button"
                    className={cls.pill}
                    onClick={() =>
                      setEditing({
                        isNew: true,
                        row: {
                          ...row,
                          id: '',
                          slug: '',
                          name: `${row.name} (Copy)`,
                          status: 'draft',
                          sort_order: nextSort(),
                          custom_cutout_url: null,
                        },
                      })
                    }
                  >
                    <Copy className="w-3 h-3" />
                    <span>Duplicate</span>
                  </button>
                  {row.status === 'published' ? (
                    <button type="button" disabled={busy} className={cls.pill} onClick={() => void update(row.id, { status: 'archived' }, 'Piece archived')}>
                      <EyeOff className="w-3 h-3" />
                      <span>Archive</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      className={cls.pill}
                      onClick={() => void update(row.id, { status: 'published' }, 'Piece published to carousel')}
                    >
                      <Eye className="w-3 h-3" />
                      <span>Publish</span>
                    </button>
                  )}
                  <button type="button" disabled={busy} className={cls.pill} aria-label="Move earlier" onClick={() => void move(row, -1)}>
                    <ArrowUp className="w-3 h-3" />
                  </button>
                  <button type="button" disabled={busy} className={cls.pill} aria-label="Move later" onClick={() => void move(row, 1)}>
                    <ArrowDown className="w-3 h-3" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
      {list.length === 0 && <p className={cls.body}>No pieces match.</p>}
    </div>
  );
}

/* ------------------------------------------------------------------ editor */

function ProductEditor({
  initial,
  isNew,
  fabrics,
  onCancel,
  onSaved,
}: {
  initial: ProductRow;
  isNew: boolean;
  fabrics: FabricRow[];
  onCancel: () => void;
  onSaved: (message: string) => Promise<void>;
}) {
  const [row, setRow] = useState<ProductRow>(initial);
  const [price, setPrice] = useState(paiseToInput(initial.price_paise));
  const [details, setDetails] = useState(initial.construction_details.join('\n'));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const galleryRef = useRef<HTMLInputElement | null>(null);
  const set = <K extends keyof ProductRow>(k: K, v: ProductRow[K]) => setRow((r) => ({ ...r, [k]: v }));

  const save = async () => {
    setError(null);
    const pricePaise = parseRupeesToPaise(price);
    if (pricePaise === undefined) return setError('Price must be in rupees, e.g. 12500 or 12500.50 (leave blank for “Price to confirm”).');
    const slug = row.slug || slugify(row.name);
    if (!slug) return setError('Name is required.');
    if (!HEX.test(row.garment_color_hex)) return setError('Garment colour must be a hex like #442E21.');
    if (row.background_color_override && !HEX.test(row.background_color_override)) return setError('Background colour must be a hex like #442E21.');
    const colourways = row.colourways.filter((c) => c.name.trim());
    if (colourways.length === 0) return setError('Add at least one colourway.');
    if (colourways.some((c) => !HEX.test(c.hex))) return setError('Every colourway needs a hex colour.');

    if (row.sizes.length === 0) return setError('Tick at least one size.');
    const gallery = row.gallery.map((g) => ({ url: g.url, alt: g.alt.trim() }));
    if (gallery.some((g) => !g.alt)) return setError('Describe every gallery photo (used by screen readers).');

    const { fabric_ids: fabricIds, ...columns } = row;
    const payload: Partial<ProductRow> = {
      ...columns,
      sizes: SIZES.filter((s) => row.sizes.includes(s)),
      gallery,
      price_is_placeholder: pricePaise !== null && Boolean(row.price_is_placeholder),
      id: isNew ? row.id || slug : row.id,
      slug,
      price_paise: pricePaise,
      construction_details: details.split('\n').map((s) => s.trim()).filter(Boolean),
      colourways: colourways.map((c) => ({ name: c.name.trim(), hex: c.hex.toUpperCase() })),
      short_name: row.short_name || row.name,
      alt_text: row.alt_text || row.name,
      colourway: row.colourway || colourways[0].name.trim(),
      edition_line: row.edition_line || row.category_label,
    };
    setBusy(true);
    try {
      const sb = requireSupabase();
      const { error } = isNew
        ? await sb.from('products').insert(payload)
        : await sb.from('products').update(payload).eq('id', row.id);
      if (error) throw error;
      await rpc('admin_set_product_fabrics', { p_product_id: payload.id, p_fabric_ids: fabricIds ?? [] });
      await onSaved(isNew ? 'Piece created' : 'Piece saved');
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
      const url = await uploadCatalogImage(`products/${row.id || slugify(row.name) || 'new'}`, file);
      // A single uploaded photo replaces the responsive set (ProductPicture falls back to `image`).
      setRow((r) => ({ ...r, image: url, responsive_image: null, source_photo: null }));
    } catch (err) {
      setError(adminError(err));
    } finally {
      setBusy(false);
    }
  };

  const addGalleryPhoto = async (file: File) => {
    setBusy(true);
    setError(null);
    try {
      const url = await uploadCatalogImage(`products/${row.id || slugify(row.name) || 'new'}`, file);
      setRow((r) => ({ ...r, gallery: [...r.gallery, { url, alt: `${r.name}, detail` }] }));
    } catch (err) {
      setError(adminError(err));
    } finally {
      setBusy(false);
    }
  };

  const preview = mapProduct({ ...row, price_paise: parseRupeesToPaise(price) ?? null });

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <div className="lg:col-span-4 flex flex-col gap-3">
        <div className={`${cls.card} aspect-[4/5] flex items-center justify-center`}>
          <ProductPicture product={preview} customCutoutUrl={preview.customCutoutUrl} sizes="360px" shadowTone="subtle" />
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
          <span>Upload product image</span>
        </button>
        <div className="flex flex-col gap-2 border-t border-outline-variant pt-3">
          <span className={cls.label}>Gallery photos ({row.gallery.length} of 8)</span>
          {row.gallery.map((g, i) => (
            <div key={g.url} className="flex gap-2 items-center">
              <img src={g.url} alt="" className="w-12 aspect-[4/5] object-cover rounded shrink-0" />
              <input
                aria-label={`Description of gallery photo ${i + 1}`}
                maxLength={300}
                value={g.alt}
                onChange={(e) => set('gallery', row.gallery.map((x, j) => (j === i ? { ...x, alt: e.target.value } : x)))}
                className={cls.input}
              />
              <button type="button" className={cls.pill} onClick={() => set('gallery', row.gallery.filter((_, j) => j !== i))}>
                Remove
              </button>
            </div>
          ))}
          <input
            ref={galleryRef}
            type="file"
            accept="image/webp,image/png,image/jpeg,image/avif"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void addGalleryPhoto(f);
              e.target.value = '';
            }}
          />
          {row.gallery.length < 8 && (
            <button type="button" disabled={busy} className={`w-fit ${cls.pill}`} onClick={() => galleryRef.current?.click()}>
              Add gallery photo
            </button>
          )}
          <p className={cls.body}>Shown on the piece’s page after the main image. Save the piece to keep changes.</p>
        </div>
        <p className={cls.body}>For a floating transparent cutout, use “Cutouts &amp; Stage” after saving.</p>
      </div>

      <form
        className="lg:col-span-8 flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <h2 className={cls.h2}>{isNew ? 'New piece' : `Edit · ${initial.name}`}</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="Name">
            <input required maxLength={120} value={row.name} onChange={(e) => set('name', e.target.value)} className={cls.input} />
          </Field>
          <Field label="Short name">
            <input maxLength={80} value={row.short_name} onChange={(e) => set('short_name', e.target.value)} className={cls.input} />
          </Field>
          <Field label="URL slug" hint={isNew ? 'Leave blank to derive from the name.' : 'Changing this changes the piece’s link.'}>
            <input
              value={row.slug}
              placeholder={slugify(row.name)}
              onChange={(e) => set('slug', slugify(e.target.value))}
              className={cls.input}
            />
          </Field>
          <Field label="Price (₹)" hint="Blank = “Price to confirm” (checkout asks for a consultation).">
            <input
              inputMode="decimal"
              value={price}
              onChange={(e) => {
                setPrice(e.target.value);
                set('price_is_placeholder', false); // a typed price is a real one unless ticked again
              }}
              className={cls.input}
            />
          </Field>
          <Field label="Placeholder price" hint="Tick while the price is temporary. Razorpay refuses to charge it.">
            <span className="flex items-center gap-1.5 py-1.5 font-body text-[13px] text-on-surface">
              <input
                type="checkbox"
                className="accent-primary"
                checked={Boolean(row.price_is_placeholder)}
                onChange={(e) => set('price_is_placeholder', e.target.checked)}
              />
              To be replaced before launch
            </span>
          </Field>
          <Field label="Category">
            <select value={row.category} onChange={(e) => set('category', e.target.value as ProductRow['category'])} className={cls.input}>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Category label">
            <input required maxLength={60} value={row.category_label} onChange={(e) => set('category_label', e.target.value)} className={cls.input} />
          </Field>
          <Field label="Edition line">
            <input maxLength={120} value={row.edition_line} onChange={(e) => set('edition_line', e.target.value)} className={cls.input} />
          </Field>
          <Field label="Stage backdrop word">
            <input required maxLength={40} value={row.backdrop_label} onChange={(e) => set('backdrop_label', e.target.value)} className={cls.input} />
          </Field>
          <Field label="Status">
            <select value={row.status} onChange={(e) => set('status', e.target.value as Status)} className={cls.input}>
              <option value="draft">Draft (hidden)</option>
              <option value="published">Published</option>
              <option value="archived">Archived (notify-me)</option>
            </select>
          </Field>
          <Field label="Available to order">
            <select value={row.available ? 'yes' : 'no'} onChange={(e) => set('available', e.target.value === 'yes')} className={cls.input}>
              <option value="yes">Yes</option>
              <option value="no">No</option>
            </select>
          </Field>
          <Field label="Default cloth">
            <select
              value={row.fabric_id}
              onChange={(e) => {
                const f = fabrics.find((x) => x.id === e.target.value);
                setRow((r) => ({ ...r, fabric_id: e.target.value, fabric_name: f?.name ?? r.fabric_name }));
              }}
              className={cls.input}
            >
              {fabrics.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Cloth name shown">
            <input required maxLength={160} value={row.fabric_name} onChange={(e) => set('fabric_name', e.target.value)} className={cls.input} />
          </Field>
          <Field label="Garment colour">
            <div className="flex gap-2">
              <input type="color" value={HEX.test(row.garment_color_hex) ? row.garment_color_hex : '#442E21'} onChange={(e) => set('garment_color_hex', e.target.value.toUpperCase())} className="w-9 h-8 rounded border border-outline-variant bg-transparent p-0.5 cursor-pointer" />
              <input value={row.garment_color_hex} onChange={(e) => set('garment_color_hex', e.target.value.trim())} className={cls.input} />
            </div>
          </Field>
          <Field label="Stage background (blank = auto)">
            <div className="flex gap-2">
              <input
                type="color"
                value={row.background_color_override && HEX.test(row.background_color_override) ? row.background_color_override : row.garment_color_hex}
                onChange={(e) => set('background_color_override', e.target.value.toUpperCase())}
                className="w-9 h-8 rounded border border-outline-variant bg-transparent p-0.5 cursor-pointer"
              />
              <input
                value={row.background_color_override ?? ''}
                placeholder="Auto"
                onChange={(e) => set('background_color_override', e.target.value.trim() || null)}
                className={cls.input}
              />
            </div>
          </Field>
          <Field label="Stage tone">
            <select
              value={row.prefer_light_stage === null ? 'auto' : row.prefer_light_stage ? 'light' : 'dark'}
              onChange={(e) => set('prefer_light_stage', e.target.value === 'auto' ? null : e.target.value === 'light')}
              className={cls.input}
            >
              <option value="auto">Auto</option>
              <option value="light">Prefer light</option>
              <option value="dark">Prefer dark</option>
            </select>
          </Field>
          <Field label="Lead time">
            <input maxLength={120} value={row.lead_time} onChange={(e) => set('lead_time', e.target.value)} className={cls.input} />
          </Field>
        </div>

        <fieldset>
          <legend className={cls.label}>Sizes offered</legend>
          <div className="flex flex-wrap gap-3">
            {SIZES.map((s: GarmentSize) => (
              <label key={s} className="inline-flex items-center gap-1.5 font-body text-[13px] text-on-surface cursor-pointer">
                <input
                  type="checkbox"
                  className="accent-primary"
                  checked={row.sizes.includes(s)}
                  onChange={(e) => set('sizes', e.target.checked ? [...row.sizes, s] : row.sizes.filter((x) => x !== s))}
                />
                {s}
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend className={cls.label}>Cloths offered (patrons choose from these, in each cloth’s own colours)</legend>
          <div className="flex flex-wrap gap-3">
            {fabrics.map((f) => {
              const isDefault = f.id === row.fabric_id;
              const ids = row.fabric_ids ?? [];
              return (
                <label key={f.id} className="inline-flex items-center gap-1.5 font-body text-[13px] text-on-surface cursor-pointer">
                  <input
                    type="checkbox"
                    className="accent-primary"
                    disabled={isDefault}
                    checked={isDefault || ids.includes(f.id)}
                    onChange={(e) => set('fabric_ids', e.target.checked ? [...ids, f.id] : ids.filter((x) => x !== f.id))}
                  />
                  {f.name}
                  {isDefault && ' (default)'}
                </label>
              );
            })}
          </div>
        </fieldset>

        <Field label="Colourways (stage and labels)">
          <div className="flex flex-col gap-2">
            {row.colourways.map((c, i) => (
              <div key={i} className="flex gap-2 items-center">
                <input
                  type="color"
                  value={HEX.test(c.hex) ? c.hex : '#442E21'}
                  onChange={(e) =>
                    set('colourways', row.colourways.map((x, j) => (j === i ? { ...x, hex: e.target.value.toUpperCase() } : x)))
                  }
                  className="w-9 h-8 rounded border border-outline-variant bg-transparent p-0.5 cursor-pointer"
                />
                <input
                  value={c.name}
                  placeholder="Colourway name"
                  maxLength={80}
                  onChange={(e) => set('colourways', row.colourways.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))}
                  className={cls.input}
                />
                <button
                  type="button"
                  className={cls.pill}
                  onClick={() => set('colourways', row.colourways.filter((_, j) => j !== i))}
                  disabled={row.colourways.length <= 1}
                >
                  Remove
                </button>
              </div>
            ))}
            {row.colourways.length < 12 && (
              <button
                type="button"
                className={`w-fit ${cls.pill}`}
                onClick={() => set('colourways', [...row.colourways, { name: '', hex: row.garment_color_hex }])}
              >
                Add colourway
              </button>
            )}
          </div>
        </Field>

        <Field label="Headline colourway">
          <input maxLength={80} value={row.colourway} onChange={(e) => set('colourway', e.target.value)} className={cls.input} />
        </Field>
        <Field label="Description">
          <textarea rows={4} maxLength={2000} value={row.description} onChange={(e) => set('description', e.target.value)} className={cls.input} />
        </Field>
        <Field label="Construction details (one per line)">
          <textarea rows={4} value={details} onChange={(e) => setDetails(e.target.value)} className={cls.input} />
        </Field>
        <Field label="Image alt text">
          <input maxLength={300} value={row.alt_text} onChange={(e) => set('alt_text', e.target.value)} className={cls.input} />
        </Field>

        {error && <p className={cls.error}>{error}</p>}
        <div className="flex gap-2">
          <button type="submit" disabled={busy} className={cls.primary}>
            {isNew ? 'Create piece' : 'Save piece'}
          </button>
          <button type="button" className={cls.secondary} onClick={onCancel}>
            Cancel
          </button>
        </div>
      </form>
    </div>
  );
}
