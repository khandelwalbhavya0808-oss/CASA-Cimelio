/**
 * The original Catalog Admin view (cutouts, stage colours, publish/archive), now saving to
 * the database and storage instead of this browser's localStorage, so it controls the live site.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { mapProduct } from '../../shared/catalog';
import { CatalogAdminView } from '../components/CatalogAdminView';
import { isValidHex } from '../utils/stagePalette';
import { requireSupabase } from '../lib/supabase';
import { loadAdminCatalog } from './ProductsTab';
import { adminError, cls, dataUrlToBlob, refreshStorefront, uploadCatalogImage, useLoad } from './ui';

const normalizeHex = (hex: string) => {
  const c = hex.trim().replace(/^#/, '');
  const six = c.length === 3 ? c.split('').map((x) => x + x).join('') : c;
  return `#${six.toUpperCase()}`;
};

export function StageTab({ onToast }: { onToast: (m: string) => void }) {
  const { data, error, reload, setData } = useLoad(loadAdminCatalog, []);
  // What the admin is typing in the hex fields (may be half-typed); persisted once valid.
  const [draftBg, setDraftBg] = useState<Record<string, string>>({});
  const timers = useRef(new Map<string, number>());

  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);

  const products = useMemo(() => (data?.products ?? []).filter((p) => p.status !== 'draft').map(mapProduct), [data]);
  const bgOverrides = useMemo(() => {
    const out: Record<string, string> = {};
    for (const p of data?.products ?? []) if (p.background_color_override) out[p.id] = p.background_color_override;
    return { ...out, ...draftBg };
  }, [data, draftBg]);
  const customCutouts = useMemo(() => {
    const out: Record<string, string> = {};
    for (const p of data?.products ?? []) if (p.custom_cutout_url) out[p.id] = p.custom_cutout_url;
    return out;
  }, [data]);

  const patch = async (id: string, values: Record<string, unknown>, success?: string) => {
    const { error } = await requireSupabase().from('products').update(values).eq('id', id);
    if (error) throw error;
    setData((d) => (d ? { ...d, products: d.products.map((p) => (p.id === id ? { ...p, ...values } : p)) } : d));
    await refreshStorefront();
    if (success) onToast(success);
  };

  const saveBg = (id: string, hex: string | null) => {
    const prev = timers.current.get(id);
    if (prev) window.clearTimeout(prev);
    if (hex === null) {
      setDraftBg((d) => {
        const n = { ...d };
        delete n[id];
        return n;
      });
      void patch(id, { background_color_override: null }, 'Background reset to auto').catch((e) => onToast(adminError(e)));
      return;
    }
    setDraftBg((d) => ({ ...d, [id]: hex }));
    if (!isValidHex(hex)) return;
    timers.current.set(
      id,
      window.setTimeout(() => {
        timers.current.delete(id);
        patch(id, { background_color_override: normalizeHex(hex) })
          .then(() =>
            setDraftBg((d) => {
              const n = { ...d };
              delete n[id];
              return n;
            })
          )
          .catch((e) => onToast(adminError(e)));
      }, 500)
    );
  };

  if (error) return <p className={cls.error}>{error}</p>;
  if (!data) return null;

  return (
    <CatalogAdminView
      allProducts={products}
      bgOverrides={bgOverrides}
      statusOverrides={{}}
      customCutouts={customCutouts}
      embedded
      onChangeBgOverride={saveBg}
      onTogglePublished={(id, published) =>
        void patch(id, { status: published ? 'published' : 'archived' }, published ? 'Piece published to carousel' : 'Piece archived').catch(
          (e) => onToast(adminError(e))
        )
      }
      onSaveCustomCutout={(id, dataUrl) => {
        void (async () => {
          try {
            if (!dataUrl) {
              await patch(id, { custom_cutout_url: null }, 'Reverted to default cutout');
              return;
            }
            const url = await uploadCatalogImage(`cutouts/${id}`, await dataUrlToBlob(dataUrl));
            await patch(id, { custom_cutout_url: url }, 'Approved transparent garment cutout');
          } catch (e) {
            onToast(adminError(e));
          }
        })();
      }}
      onResetAllOverrides={() => {
        void (async () => {
          try {
            const { error } = await requireSupabase()
              .from('products')
              .update({ background_color_override: null })
              .not('background_color_override', 'is', null);
            if (error) throw error;
            setDraftBg({});
            await reload();
            await refreshStorefront();
            onToast('Reset all background colour overrides to auto');
          } catch (e) {
            onToast(adminError(e));
          }
        })();
      }}
      onBackToCarousel={() => undefined}
    />
  );
}
