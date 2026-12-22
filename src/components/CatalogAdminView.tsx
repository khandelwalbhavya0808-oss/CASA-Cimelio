import { useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Eye,
  EyeOff,
  Loader2,
  RefreshCw,
  RotateCcw,
  Upload,
  X,
} from 'lucide-react';
import { formatINR, type Product } from '../data/catalog';
import { runAutoGarmentCutout, type CutoutResult } from '../utils/garmentCutout';
import { buildStagePalette, isValidHex } from '../utils/stagePalette';
import { ProductPicture } from './ProductPicture';

interface CatalogAdminViewProps {
  allProducts: Product[];
  bgOverrides: Record<string, string>;
  statusOverrides: Record<string, boolean>;
  customCutouts: Record<string, string>;
  onChangeBgOverride: (productId: string, hex: string | null) => void;
  onTogglePublished: (productId: string, nextPublished: boolean) => void;
  onSaveCustomCutout: (productId: string, dataUrl: string | null) => void;
  onResetAllOverrides: () => void;
  onBackToCarousel: () => void;
  /** Rendered inside the admin shell (which has its own title and navigation). */
  embedded?: boolean;
}

interface CutoutDraft {
  product: Product;
  originalDataUrl: string;
  tolerance: number;
  processing: boolean;
  result: CutoutResult | null;
  error: string | null;
  previewGround: 'cream' | 'stage' | 'checker';
  applySampledColour: boolean;
}

const CHECKERBOARD_STYLE = {
  backgroundImage:
    'linear-gradient(45deg, #e7dfd5 25%, transparent 25%), linear-gradient(-45deg, #e7dfd5 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #e7dfd5 75%), linear-gradient(-45deg, transparent 75%, #e7dfd5 75%)',
  backgroundSize: '18px 18px',
  backgroundPosition: '0 0, 0 9px, 9px -9px, -9px 0',
  backgroundColor: '#f5efe8',
};

export function CatalogAdminView({
  allProducts,
  bgOverrides,
  statusOverrides,
  customCutouts,
  onChangeBgOverride,
  onTogglePublished,
  onSaveCustomCutout,
  onResetAllOverrides,
  onBackToCarousel,
  embedded = false,
}: CatalogAdminViewProps) {
  const [cutoutDraft, setCutoutDraft] = useState<CutoutDraft | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const uploadTargetRef = useRef<Product | null>(null);

  const resolved = allProducts.map((p) => ({
    ...p,
    effectivePublished:
      statusOverrides[p.id] !== undefined ? statusOverrides[p.id] : p.published,
  }));

  const publishedList = resolved
    .filter((p) => p.effectivePublished)
    .sort((a, b) => a.order - b.order);
  const archivedList = resolved
    .filter((p) => !p.effectivePublished)
    .sort((a, b) => a.order - b.order);

  const overrideCount = Object.keys(bgOverrides).length;

  const triggerUploadForProduct = (product: Product) => {
    uploadTargetRef.current = product;
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
      fileInputRef.current.click();
    }
  };

  const processCutout = async (
    product: Product,
    originalDataUrl: string,
    tolerance: number,
    previewGround: CutoutDraft['previewGround'] = 'stage',
    applySampledColour = false
  ) => {
    setCutoutDraft({
      product,
      originalDataUrl,
      tolerance,
      processing: true,
      result: null,
      error: null,
      previewGround,
      applySampledColour,
    });
    try {
      const result = await runAutoGarmentCutout(originalDataUrl, tolerance);
      setCutoutDraft((prev) =>
        prev && prev.product.id === product.id
          ? { ...prev, processing: false, result, error: null }
          : prev
      );
    } catch (err) {
      setCutoutDraft((prev) =>
        prev && prev.product.id === product.id
          ? {
              ...prev,
              processing: false,
              error: err instanceof Error ? err.message : 'Cutout processing failed',
            }
          : prev
      );
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const targetProduct = uploadTargetRef.current;
    if (!file || !targetProduct) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        void processCutout(targetProduct, reader.result, 26, 'stage', false);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleApproveDraft = () => {
    if (!cutoutDraft?.result) return;
    onSaveCustomCutout(cutoutDraft.product.id, cutoutDraft.result.dataUrl);
    if (cutoutDraft.applySampledColour) {
      onChangeBgOverride(cutoutDraft.product.id, cutoutDraft.result.sampledClothHex);
    }
    setCutoutDraft(null);
  };

  return (
    <div
      id={embedded ? undefined : 'main'}
      className={embedded ? 'w-full flex flex-col gap-10' : 'w-full max-w-[1440px] mx-auto px-4 lg:px-12 py-8 lg:py-12 flex flex-col gap-10'}
    >
      {/* Shared hidden file input for per-product automatic cutout upload */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={handleFileChange}
      />

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-outline-variant pb-6">
        <div className="flex flex-col gap-2">
          <span className="font-label text-[11px] font-semibold uppercase tracking-[1.2px] text-secondary">
            Atelier Catalog Admin · Cutouts, Stage &amp; Archive
          </span>
          {!embedded && (
            <h1 className="font-display text-[32px] leading-[38px] lg:text-[48px] lg:leading-[52px] font-medium text-on-surface">
              Catalog &amp; Background Colours
            </h1>
          )}
          <p className="font-body text-[14px] leading-[22px] text-on-surface-variant max-w-2xl">
            Every garment floats directly on transparent cutouts with no photo box. Upload a new studio photo on any piece to cut it out automatically with live preview before approving, or override its radial stage colour below.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {overrideCount > 0 && (
            <button
              type="button"
              onClick={onResetAllOverrides}
              className="inline-flex items-center gap-1.5 rounded-full border border-outline-variant bg-surface-container-low px-4 py-2.5 font-label text-[11px] font-semibold uppercase tracking-[1px] text-on-surface hover:border-primary cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>
                Reset {overrideCount} override{overrideCount > 1 ? 's' : ''}
              </span>
            </button>
          )}
          {!embedded && (
            <button
              type="button"
              onClick={onBackToCarousel}
              className="inline-flex items-center gap-2 rounded-full bg-primary text-on-primary px-5 py-2.5 font-label text-[11px] font-semibold uppercase tracking-[1px] hover:bg-secondary cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Preview Carousel</span>
            </button>
          )}
        </div>
      </div>

      {/* Published Products Section */}
      <section className="flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <h2 className="font-headline text-[22px] font-semibold text-on-surface">
            Published Carousel Pieces ({publishedList.length})
          </h2>
          <span className="font-label text-[11px] font-semibold uppercase tracking-[1.2px] text-on-surface-variant">
            Changes apply immediately to Home &amp; Collection
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {publishedList.map((product) => {
            const overrideHex = bgOverrides[product.id] || '';
            const customUrl = customCutouts[product.id];
            const palette = buildStagePalette(
              product.garmentColorHex,
              product.backdropLabel,
              overrideHex || undefined,
              product.preferLightStage
            );
            const pickerValue = isValidHex(overrideHex)
              ? overrideHex
              : product.garmentColorHex;

            return (
              <div
                key={product.id}
                className="rounded-md border border-outline-variant bg-surface-container-low p-4 flex gap-4 items-start"
              >
                {/* Live Mini Stage Swatch: garment floats directly on radial stage with zero inner box */}
                <div
                  className="w-24 aspect-[4/5] rounded overflow-hidden shrink-0 p-2 flex items-center justify-center relative"
                  style={{ background: palette.radial }}
                >
                  <ProductPicture
                    product={product}
                    customCutoutUrl={customUrl}
                    sizes="110px"
                    shadowTone={palette.isDark ? 'on-dark' : 'on-light'}
                    className="w-full h-full object-contain"
                  />
                </div>

                <div className="flex-1 min-w-0 flex flex-col gap-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-label text-[10px] font-semibold uppercase tracking-[1.1px] text-secondary">
                        #{String(product.order).padStart(2, '0')} · {product.categoryLabel} ·{' '}
                        {formatINR(product.price)}
                      </span>
                      <h3 className="font-headline text-[18px] font-semibold text-on-surface truncate">
                        {product.name}
                      </h3>
                      <p className="font-body text-[12px] text-on-surface-variant">
                        {product.editionLine} · {product.fabricName}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onTogglePublished(product.id, false)}
                      title="Unpublish / Archive piece"
                      className="inline-flex items-center gap-1 rounded-full border border-outline-variant px-2.5 py-1 font-label text-[10px] font-semibold uppercase tracking-[0.8px] text-on-surface-variant hover:border-primary hover:text-on-surface cursor-pointer shrink-0"
                    >
                      <EyeOff className="w-3 h-3" />
                      <span>Archive</span>
                    </button>
                  </div>

                  {/* Manual Background Colour Field */}
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-outline-variant/60">
                    <label className="font-label text-[10px] font-semibold uppercase tracking-[1px] text-on-surface-variant">
                      Background
                    </label>
                    <input
                      type="color"
                      aria-label={`Background colour picker for ${product.name}`}
                      value={pickerValue}
                      onChange={(e) => onChangeBgOverride(product.id, e.target.value.toUpperCase())}
                      className="w-7 h-7 rounded border border-outline-variant cursor-pointer bg-transparent p-0.5"
                    />
                    <input
                      type="text"
                      aria-label={`Background hex colour for ${product.name}`}
                      value={overrideHex}
                      placeholder={`Auto (${product.garmentColorHex})`}
                      onChange={(e) => {
                        const val = e.target.value.trim();
                        onChangeBgOverride(product.id, val === '' ? null : val);
                      }}
                      className="w-28 rounded border border-outline-variant bg-surface px-2 py-1 font-body text-[12px] text-on-surface tabular-nums placeholder:text-outline focus:border-primary focus:outline-none"
                    />
                    {overrideHex && (
                      <button
                        type="button"
                        onClick={() => onChangeBgOverride(product.id, null)}
                        className="font-label text-[10px] font-semibold uppercase tracking-[0.8px] text-secondary hover:text-primary underline underline-offset-2 cursor-pointer"
                      >
                        Auto
                      </button>
                    )}
                    <span className="ml-auto font-label text-[10px] font-semibold uppercase tracking-[0.8px] text-on-surface-variant tabular-nums">
                      {palette.isDark ? 'Ivory' : 'Dark'} {palette.contrastRatio}:1 · Pop{' '}
                      {palette.garmentSeparation}:1
                    </span>
                  </div>

                  {/* Auto-Cutout Photo Upload Controls */}
                  <div className="flex flex-wrap items-center gap-2 pt-1.5 border-t border-outline-variant/40">
                    <button
                      type="button"
                      onClick={() => triggerUploadForProduct(product)}
                      className="inline-flex items-center gap-1.5 rounded-full border border-outline-variant bg-surface px-3 py-1 font-label text-[10px] font-semibold uppercase tracking-[0.9px] text-on-surface hover:border-primary cursor-pointer"
                    >
                      <Upload className="w-3 h-3" />
                      <span>Upload photo (auto-cutout)</span>
                    </button>
                    {customUrl && (
                      <>
                        <span className="font-label text-[10px] font-semibold uppercase tracking-[0.9px] text-secondary">
                          Custom cutout active
                        </span>
                        <button
                          type="button"
                          onClick={() => onSaveCustomCutout(product.id, null)}
                          className="font-label text-[10px] font-semibold uppercase tracking-[0.8px] text-on-surface-variant hover:text-primary underline underline-offset-2 cursor-pointer"
                        >
                          Revert
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Archived Products Section */}
      <section className="flex flex-col gap-4 border-t border-outline-variant pt-8">
        <div>
          <h2 className="font-headline text-[22px] font-semibold text-on-surface">
            Archived / Unpublished Pieces ({archivedList.length})
          </h2>
          <p className="font-body text-[13px] text-on-surface-variant mt-0.5">
            Removed from the homepage carousel and storefront while kept intact for existing orders or wishlist bookmarks.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {archivedList.map((product) => (
            <div
              key={product.id}
              className="rounded-md border border-outline-variant/70 bg-surface-container-low/60 p-3.5 flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <span className="block font-label text-[10px] font-semibold uppercase tracking-[1px] text-on-surface-variant">
                  {product.categoryLabel} · Archived
                </span>
                <p className="font-headline text-[15px] font-semibold text-on-surface truncate">
                  {product.name}
                </p>
                <p className="font-body text-[12px] text-on-surface-variant">
                  {product.colourway}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onTogglePublished(product.id, true)}
                className="inline-flex items-center gap-1 rounded-full border border-outline-variant px-2.5 py-1 font-label text-[10px] font-semibold uppercase tracking-[0.8px] text-on-surface-variant hover:border-primary hover:text-on-surface cursor-pointer shrink-0"
              >
                <Eye className="w-3 h-3" />
                <span>Restore</span>
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* AUTO-CUTOUT PREVIEW & APPROVE MODAL */}
      {cutoutDraft && (
        <div
          className="fixed inset-0 z-50 bg-primary/45 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-6"
          onClick={() => setCutoutDraft(null)}
        >
          <div
            className="w-full max-w-3xl bg-surface border border-outline-variant rounded-t-2xl sm:rounded-md p-6 lg:p-8 max-h-[92vh] overflow-y-auto flex flex-col gap-5"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label={`Review automatic cutout for ${cutoutDraft.product.name}`}
          >
            <div className="flex items-start justify-between gap-4 border-b border-outline-variant pb-4">
              <div>
                <span className="font-label text-[11px] font-semibold uppercase tracking-[1.2px] text-secondary">
                  Automatic Cutout Preview · 4:5 Transparent WebP
                </span>
                <h2 className="font-display text-[26px] leading-[32px] font-medium text-on-surface mt-1">
                  {cutoutDraft.product.name}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setCutoutDraft(null)}
                aria-label="Close cutout preview"
                className="inline-flex items-center justify-center w-9 h-9 rounded-full border border-outline-variant text-on-surface hover:border-primary cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Side-by-side Original vs Cutout */}
            {(() => {
              const previewHex =
                cutoutDraft.applySampledColour && cutoutDraft.result
                  ? cutoutDraft.result.sampledClothHex
                  : bgOverrides[cutoutDraft.product.id] || cutoutDraft.product.garmentColorHex;
              const previewPalette = buildStagePalette(
                previewHex,
                cutoutDraft.product.backdropLabel,
                undefined,
                cutoutDraft.product.preferLightStage
              );
              const stageBgStyle =
                cutoutDraft.previewGround === 'checker'
                  ? CHECKERBOARD_STYLE
                  : cutoutDraft.previewGround === 'stage'
                    ? { background: previewPalette.radial }
                    : { backgroundColor: '#FBF7F2' };

              return (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="flex flex-col gap-2">
                    <span className="font-label text-[10px] font-semibold uppercase tracking-[1.1px] text-on-surface-variant">
                      Original Uploaded Photo
                    </span>
                    <div className="aspect-[4/5] rounded border border-outline-variant bg-surface-container-low overflow-hidden flex items-center justify-center p-2">
                      <img
                        src={cutoutDraft.originalDataUrl}
                        alt="Original uploaded garment"
                        className="w-full h-full object-contain"
                      />
                    </div>
                  </div>

                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-label text-[10px] font-semibold uppercase tracking-[1.1px] text-secondary">
                        Transparent Cutout Result
                      </span>
                      <div className="flex items-center gap-1">
                        {(['stage', 'cream', 'checker'] as const).map((mode) => (
                          <button
                            key={mode}
                            type="button"
                            onClick={() =>
                              setCutoutDraft((prev) =>
                                prev ? { ...prev, previewGround: mode } : prev
                              )
                            }
                            className={`rounded-full px-2 py-0.5 font-label text-[9px] font-semibold uppercase tracking-[0.8px] cursor-pointer ${
                              cutoutDraft.previewGround === mode
                                ? 'bg-primary text-on-primary'
                                : 'border border-outline-variant text-on-surface-variant hover:border-primary'
                            }`}
                          >
                            {mode}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div
                      className="aspect-[4/5] rounded border border-outline-variant overflow-hidden flex items-center justify-center p-4 relative"
                      style={stageBgStyle}
                    >
                      {cutoutDraft.processing ? (
                        <div className="flex flex-col items-center gap-2 text-on-surface-variant bg-surface/90 rounded-md px-4 py-3">
                          <Loader2 className="w-5 h-5 animate-spin text-primary" />
                          <span className="font-label text-[10px] font-semibold uppercase tracking-[1px]">
                            Cutting out garment…
                          </span>
                        </div>
                      ) : cutoutDraft.error ? (
                        <p className="font-body text-[13px] text-on-surface bg-surface/90 rounded px-3 py-2">
                          {cutoutDraft.error}
                        </p>
                      ) : cutoutDraft.result ? (
                        <img
                          src={cutoutDraft.result.dataUrl}
                          alt={`Cutout preview of ${cutoutDraft.product.name}`}
                          className="w-full h-full object-contain"
                          style={{
                            filter:
                              cutoutDraft.previewGround === 'stage' && previewPalette.isDark
                                ? 'drop-shadow(0 20px 24px rgba(8, 3, 4, 0.42))'
                                : 'drop-shadow(0 18px 22px rgba(42, 22, 16, 0.22))',
                          }}
                        />
                      ) : null}
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* Redo / Edge Tolerance Controls */}
            <div className="rounded-md border border-outline-variant bg-surface-container-low p-4 flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 flex-1 min-w-[220px]">
                  <label
                    htmlFor="cutout-tolerance"
                    className="font-label text-[11px] font-semibold uppercase tracking-[1px] text-on-surface-variant whitespace-nowrap"
                  >
                    Edge Tolerance ({cutoutDraft.tolerance})
                  </label>
                  <input
                    id="cutout-tolerance"
                    type="range"
                    min={12}
                    max={46}
                    step={2}
                    value={cutoutDraft.tolerance}
                    onChange={(e) =>
                      setCutoutDraft((prev) =>
                        prev ? { ...prev, tolerance: Number(e.target.value) } : prev
                      )
                    }
                    className="flex-1 accent-primary cursor-pointer"
                  />
                </div>
                <button
                  type="button"
                  disabled={cutoutDraft.processing}
                  onClick={() =>
                    void processCutout(
                      cutoutDraft.product,
                      cutoutDraft.originalDataUrl,
                      cutoutDraft.tolerance,
                      cutoutDraft.previewGround,
                      cutoutDraft.applySampledColour
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-full border border-outline-variant bg-surface px-4 py-2 font-label text-[11px] font-semibold uppercase tracking-[0.9px] text-on-surface hover:border-primary disabled:opacity-50 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Redo Cutout</span>
                </button>
              </div>

              {cutoutDraft.result && (
                <label className="inline-flex items-center gap-2 font-body text-[13px] text-on-surface cursor-pointer">
                  <input
                    type="checkbox"
                    checked={cutoutDraft.applySampledColour}
                    onChange={(e) =>
                      setCutoutDraft((prev) =>
                        prev ? { ...prev, applySampledColour: e.target.checked } : prev
                      )
                    }
                    className="accent-primary"
                  />
                  <span>
                    Also match carousel stage background to sampled cloth colour (
                    <span className="font-semibold tabular-nums">
                      {cutoutDraft.result.sampledClothHex}
                    </span>
                    )
                  </span>
                  <span
                    className="inline-block w-3.5 h-3.5 rounded-full border border-outline-variant"
                    style={{ backgroundColor: cutoutDraft.result.sampledClothHex }}
                  />
                </label>
              )}
            </div>

            <div className="flex items-center justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={() => setCutoutDraft(null)}
                className="rounded-full border border-outline-variant px-5 py-2.5 font-label text-[11px] font-semibold uppercase tracking-[1px] text-on-surface hover:border-primary cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={cutoutDraft.processing || !cutoutDraft.result}
                onClick={handleApproveDraft}
                className="inline-flex items-center gap-2 rounded-full bg-primary text-on-primary px-6 py-2.5 font-label text-[11px] font-semibold uppercase tracking-[1px] hover:bg-secondary disabled:opacity-50 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Approve Cutout</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
