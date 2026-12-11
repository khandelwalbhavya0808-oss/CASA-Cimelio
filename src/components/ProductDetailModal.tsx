import { useState } from 'react';
import { ArrowRight, Check, Heart, PenTool, Ruler, X } from 'lucide-react';
import { formatINR, type CategoryId, type Product } from '../data/catalog';
import {
  createDefaultMonogram,
  formatMonogramSummary,
  type MonogramSpec,
} from '../utils/monogram';
import { GarmentMonogramStage, MonogramControls } from './MonogramPreview';

interface ProductDetailModalProps {
  product: Product | null;
  customCutoutUrl?: string;
  isWishlisted: boolean;
  onClose: () => void;
  onToggleWishlist: (id: string) => void;
  onAddToBag: (payload: {
    product: Product;
    colour: string;
    size: string;
    customMeasurements?: string;
    monogram?: MonogramSpec;
  }) => void;
  onInspectFabric: (fabricId: string) => void;
  onOpenSizeGuide: (category: CategoryId, onApplySize: (size: string) => void) => void;
}

const STANDARD_SIZES = ['S', 'M', 'L', 'XL', 'Made-to-Measure'];

export function ProductDetailModal({
  product,
  customCutoutUrl,
  isWishlisted,
  onClose,
  onToggleWishlist,
  onAddToBag,
  onInspectFabric,
  onOpenSizeGuide,
}: ProductDetailModalProps) {
  const [selectedColour, setSelectedColour] = useState<string>('');
  const [selectedSize, setSelectedSize] = useState<string>('M');
  const [customChest, setCustomChest] = useState('');
  const [customWaist, setCustomWaist] = useState('');
  const [customLength, setCustomLength] = useState('');
  const [monogramEnabled, setMonogramEnabled] = useState(false);
  const [monogramConfig, setMonogramConfig] = useState<MonogramSpec>(() =>
    createDefaultMonogram(
      product?.category || 'overcoats',
      product?.garmentColorHex
    )
  );
  const [waitlistEmail, setWaitlistEmail] = useState('');
  const [waitlistSaved, setWaitlistSaved] = useState(false);

  if (!product) return null;

  const activeColourObj =
    product.colourways.find((cw) => cw.name === selectedColour) ||
    product.colourways[0];
  const activeColour = activeColourObj?.name || product.colourway;
  const activeColourHex = activeColourObj?.hex || product.garmentColorHex;
  const activeMonogram =
    monogramEnabled && monogramConfig.initials.trim().length > 0
      ? { ...monogramConfig, initials: monogramConfig.initials.trim() }
      : undefined;

  const handleAdd = () => {
    const customParts = [
      customChest ? `Chest ${customChest}"` : '',
      customWaist ? `Waist ${customWaist}"` : '',
      customLength ? `Length ${customLength}"` : '',
    ].filter(Boolean);
    onAddToBag({
      product,
      colour: activeColour,
      size: selectedSize,
      customMeasurements:
        selectedSize === 'Made-to-Measure' && customParts.length > 0
          ? customParts.join(' · ')
          : undefined,
      monogram: activeMonogram,
    });
    onClose();
  };

  const handleWaitlistSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!waitlistEmail.trim()) return;
    setWaitlistSaved(true);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-primary/40 backdrop-blur-xs flex items-end lg:items-center justify-center p-0 lg:p-8"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl bg-surface border border-outline-variant rounded-t-2xl lg:rounded-md overflow-hidden max-h-[92vh] overflow-y-auto grid grid-cols-1 lg:grid-cols-12"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={product.name}
      >
        {/* Left Gallery Column — Floating Cutout + Interactive Monogram Placement Preview */}
        <div className="lg:col-span-6 bg-surface px-6 pt-8 pb-4 lg:p-10 flex flex-col items-center justify-center gap-3 lg:sticky lg:top-0 lg:self-start">
          <GarmentMonogramStage
            product={product}
            customCutoutUrl={customCutoutUrl}
            colourHex={activeColourHex}
            monogram={monogramEnabled ? monogramConfig : null}
            interactive={monogramEnabled}
            onSelectPlacement={(placement) =>
              setMonogramConfig((prev) => ({ ...prev, placement }))
            }
          />
          {!product.published && (
            <span className="font-label text-[10px] font-semibold uppercase tracking-[1.1px] text-on-surface-variant">
              Archived Season Piece
            </span>
          )}
        </div>

        {/* Right Contiguous Purchase Module */}
        <div className="lg:col-span-6 p-6 lg:p-8 flex flex-col justify-between gap-6">
          <div className="flex flex-col gap-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <span className="font-label text-[11px] font-semibold uppercase tracking-[1.2px] text-secondary">
                  {product.categoryLabel} · {product.editionLine}
                </span>
                <h2 className="font-display text-[32px] leading-[38px] font-medium text-on-surface mt-1">
                  {product.name}
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close product details"
                className="inline-flex items-center justify-center w-9 h-9 rounded-full border border-outline-variant text-on-surface hover:border-primary cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-baseline justify-between gap-4 border-b border-outline-variant pb-4">
              <span className="font-headline text-[22px] font-semibold text-on-surface tabular-nums">
                {formatINR(product.price)}
              </span>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onInspectFabric(product.fabricId);
                }}
                className="text-right font-label text-[11px] font-semibold uppercase tracking-[1px] text-secondary hover:text-primary underline underline-offset-4 cursor-pointer"
              >
                {product.fabricName}
              </button>
            </div>

            <p className="font-body text-[14px] leading-[22px] text-on-surface-variant">
              {product.description}
            </p>

            {/* Colourway Selector */}
            <div>
              <span className="block font-label text-[11px] font-semibold uppercase tracking-[1.2px] text-on-surface-variant pb-2">
                Colourway · {activeColour}
              </span>
              <div className="flex flex-wrap gap-2">
                {product.colourways.map((cw) => {
                  const active = activeColour === cw.name;
                  return (
                    <button
                      key={cw.name}
                      type="button"
                      onClick={() => setSelectedColour(cw.name)}
                      className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 border font-body text-[13px] cursor-pointer transition-colors ${
                        active
                          ? 'border-primary bg-surface-container-low text-on-surface'
                          : 'border-outline-variant bg-surface text-on-surface-variant hover:border-outline'
                      }`}
                    >
                      <span
                        className="w-3.5 h-3.5 rounded-full border border-outline-variant"
                        style={{ backgroundColor: cw.hex }}
                      />
                      <span>{cw.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Size & Made-to-Measure */}
            {product.available && (
              <div>
                <div className="flex items-center justify-between pb-2">
                  <span className="font-label text-[11px] font-semibold uppercase tracking-[1.2px] text-on-surface-variant">
                    Pattern Size
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onOpenSizeGuide(product.category, (size) => setSelectedSize(size))
                    }
                    className="inline-flex items-center gap-1 font-label text-[11px] font-semibold uppercase tracking-[1px] text-secondary hover:text-primary cursor-pointer"
                  >
                    <Ruler className="w-3.5 h-3.5" />
                    <span>Size guide</span>
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {STANDARD_SIZES.map((sz) => {
                    const active = selectedSize === sz;
                    return (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => setSelectedSize(sz)}
                        className={`rounded-full px-4 py-2 font-label text-[11px] font-semibold uppercase tracking-[1px] transition-colors cursor-pointer ${
                          active
                            ? 'bg-primary text-on-primary'
                            : 'border border-outline-variant bg-surface-container-low text-on-surface hover:border-primary'
                        }`}
                      >
                        {sz}
                      </button>
                    );
                  })}
                </div>

                {selectedSize === 'Made-to-Measure' && (
                  <div className="mt-3 p-3.5 rounded-md border border-outline-variant bg-surface-container-low grid grid-cols-3 gap-2.5">
                    <div>
                      <label className="block font-label text-[10px] font-semibold uppercase tracking-[1px] text-on-surface-variant pb-1">
                        Chest (in)
                      </label>
                      <input
                        type="text"
                        value={customChest}
                        onChange={(e) => setCustomChest(e.target.value)}
                        placeholder="40"
                        className="w-full rounded border border-outline-variant bg-surface px-2.5 py-1.5 text-[13px] tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block font-label text-[10px] font-semibold uppercase tracking-[1px] text-on-surface-variant pb-1">
                        Waist (in)
                      </label>
                      <input
                        type="text"
                        value={customWaist}
                        onChange={(e) => setCustomWaist(e.target.value)}
                        placeholder="32"
                        className="w-full rounded border border-outline-variant bg-surface px-2.5 py-1.5 text-[13px] tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block font-label text-[10px] font-semibold uppercase tracking-[1px] text-on-surface-variant pb-1">
                        Length (in)
                      </label>
                      <input
                        type="text"
                        value={customLength}
                        onChange={(e) => setCustomLength(e.target.value)}
                        placeholder="29.5"
                        className="w-full rounded border border-outline-variant bg-surface px-2.5 py-1.5 text-[13px] tabular-nums"
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Complimentary Bespoke Monogram & Live Placement Preview */}
            {product.available && (
              <div className="border-t border-outline-variant pt-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <span className="block font-label text-[11px] font-semibold uppercase tracking-[1.2px] text-on-surface-variant">
                      Personalised Monogram
                    </span>
                    <span className="block font-body text-[12px] text-on-surface-variant mt-0.5">
                      {activeMonogram
                        ? formatMonogramSummary(activeMonogram, product.category)
                        : 'Complimentary hand-embroidered initials'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMonogramEnabled((prev) => !prev)}
                    aria-expanded={monogramEnabled}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 font-label text-[10.5px] font-semibold uppercase tracking-[0.9px] transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      monogramEnabled
                        ? 'border border-outline-variant bg-surface-container-low text-on-surface hover:border-primary'
                        : 'border border-primary/70 text-primary hover:bg-primary hover:text-on-primary'
                    }`}
                  >
                    <PenTool className="w-3 h-3" aria-hidden="true" />
                    <span>{monogramEnabled ? 'Remove' : 'Add Monogram'}</span>
                  </button>
                </div>

                {monogramEnabled && (
                  <div className="mt-4 pt-4 border-t border-outline-variant/65">
                    <MonogramControls
                      category={product.category}
                      value={monogramConfig}
                      onChange={setMonogramConfig}
                    />
                    {monogramConfig.initials.trim().length === 0 && (
                      <p className="font-body text-[11.5px] text-secondary mt-2">
                        Enter 1 to 3 initials above to include embroidery with this commission.
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Fabric & Construction Specifications (from PDF) */}
            <div className="border-t border-outline-variant pt-4">
              <span className="block font-label text-[11px] font-semibold uppercase tracking-[1.2px] text-on-surface-variant pb-2">
                Cloth Specifications
              </span>
              <ul className="grid grid-cols-1 gap-1.5 text-[13px] text-on-surface-variant">
                {product.constructionDetails.map((detail) => (
                  <li key={detail} className="flex items-start gap-2">
                    <span className="text-tertiary mt-0.5">·</span>
                    <span>{detail}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* Primary Commission / Waitlist CTA */}
          <div className="border-t border-outline-variant pt-4">
            {product.available ? (
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => onToggleWishlist(product.id)}
                  aria-label={isWishlisted ? 'Remove from wishlist' : 'Save to wishlist'}
                  className={`inline-flex items-center justify-center w-12 h-12 rounded-full border transition-colors cursor-pointer shrink-0 ${
                    isWishlisted
                      ? 'border-secondary text-secondary bg-surface-container-low'
                      : 'border-outline-variant text-on-surface hover:border-primary'
                  }`}
                >
                  <Heart
                    className="w-5 h-5"
                    fill={isWishlisted ? 'currentColor' : 'none'}
                    strokeWidth={1.7}
                  />
                </button>
                <button
                  type="button"
                  onClick={handleAdd}
                  className="flex-1 inline-flex items-center justify-center gap-2 rounded-full bg-primary text-on-primary px-6 py-3.5 font-label text-[13px] font-semibold uppercase tracking-[0.8px] hover:bg-secondary transition-colors cursor-pointer"
                >
                  <span>
                    {product.price === null ? 'Request Bespoke Commission' : 'Add to bespoke bag'}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            ) : waitlistSaved ? (
              <div className="rounded-md border border-outline-variant bg-surface-container-low p-3.5 flex items-center gap-2.5 text-[13px] text-on-surface">
                <Check className="w-4 h-4 text-secondary shrink-0" />
                <span>
                  We will notify <strong>{waitlistEmail}</strong> if this archived silhouette returns.
                </span>
              </div>
            ) : (
              <form onSubmit={handleWaitlistSubmit} className="flex flex-col gap-2">
                <span className="font-label text-[11px] font-semibold uppercase tracking-[1.2px] text-secondary">
                  Archived piece · Notify on reissue
                </span>
                <div className="flex gap-2">
                  <input
                    type="email"
                    required
                    value={waitlistEmail}
                    onChange={(e) => setWaitlistEmail(e.target.value)}
                    placeholder="Enter your email"
                    className="flex-1 rounded-full border border-outline-variant bg-surface-container-low px-4 py-2.5 text-[13px] text-on-surface placeholder:text-outline focus:border-primary focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="rounded-full bg-primary text-on-primary px-5 py-2.5 font-label text-[11px] font-semibold uppercase tracking-[1px] hover:bg-secondary cursor-pointer whitespace-nowrap"
                  >
                    Notify me
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
