import { Check } from 'lucide-react';
import type { Product } from '../data/catalog';
import {
  getPlacementMeta,
  getPlacementsForCategory,
  getStyleMeta,
  getThreadMeta,
  isLightHexColor,
  MONOGRAM_STYLES,
  MONOGRAM_THREADS,
  sanitizeMonogramInitials,
  type MonogramPlacementId,
  type MonogramSpec,
} from '../utils/monogram';
import { ProductPicture } from './ProductPicture';

interface GarmentMonogramStageProps {
  product: Product;
  customCutoutUrl?: string;
  colourHex: string;
  monogram: MonogramSpec | null;
  interactive?: boolean;
  compact?: boolean;
  onSelectPlacement?: (placement: MonogramPlacementId) => void;
}

/**
 * Renders the floating garment cutout with interactive clickable monogram placement pins,
 * a live embroidered monogram positioned at the chosen tailoring zone, and a magnified
 * silk-stitch loupe against the chosen garment colourway.
 */
export function GarmentMonogramStage({
  product,
  customCutoutUrl,
  colourHex,
  monogram,
  interactive = true,
  compact = false,
  onSelectPlacement,
}: GarmentMonogramStageProps) {
  const placements = getPlacementsForCategory(product.category);
  const activePlacement = monogram
    ? getPlacementMeta(product.category, monogram.placement)
    : null;
  const activeStyle = monogram ? getStyleMeta(monogram.style) : null;
  const activeThread = monogram ? getThreadMeta(monogram.thread) : null;
  const displayInitials = monogram?.initials || 'CC';
  const swatchBg = colourHex || product.garmentColorHex || '#3A2D28';
  const lightCloth = isLightHexColor(swatchBg);

  return (
    <div className={`w-full flex flex-col items-center ${compact ? 'gap-3' : 'gap-4'}`}>
      {/* Garment Cutout + Interactive Placement Overlay */}
      <div
        className={`relative w-full ${
          compact ? 'max-w-[230px]' : 'max-w-[360px]'
        } aspect-[4/5] flex items-center justify-center bg-transparent select-none`}
      >
        <ProductPicture
          product={product}
          customCutoutUrl={customCutoutUrl}
          eager={!compact}
          shadowTone={compact ? 'subtle' : 'on-light'}
          sizes={compact ? '230px' : '(max-width: 1024px) 90vw, 400px'}
          className="w-full h-full object-contain"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-1 left-1/2 -translate-x-1/2 w-[56%] h-5 rounded-full blur-md"
          style={{
            background:
              'radial-gradient(ellipse at center, rgba(44, 24, 16, 0.22) 0%, transparent 72%)',
          }}
        />

        {/* Placement Pins & Live Embroidered Preview when monogram is active */}
        {monogram && activePlacement && activeStyle && activeThread && (
          <div
            className="absolute inset-0"
            aria-label="Interactive monogram placement preview on garment"
          >
            {/* Inactive clickable placement targets */}
            {interactive &&
              placements.map((spot) => {
                const isSelected = spot.id === activePlacement.id;
                if (isSelected) return null;
                return (
                  <button
                    key={spot.id}
                    type="button"
                    onClick={() => onSelectPlacement?.(spot.id)}
                    title={`Move monogram to ${spot.label}`}
                    aria-label={`Place monogram at ${spot.label}`}
                    style={{ left: `${spot.x}%`, top: `${spot.y}%` }}
                    className="group absolute -translate-x-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tertiary rounded-full transition-transform duration-200 hover:scale-110"
                  >
                    <span className="w-3.5 h-3.5 rounded-full border border-surface/90 bg-primary/65 group-hover:bg-tertiary group-hover:border-primary shadow-sm transition-colors" />
                    <span className="pointer-events-none absolute -top-7 left-1/2 -translate-x-1/2 whitespace-nowrap rounded bg-primary/92 px-2 py-0.5 font-label text-[9.5px] font-semibold uppercase tracking-[0.8px] text-on-primary opacity-0 group-hover:opacity-100 transition-opacity duration-150 shadow-xs">
                      {spot.shortLabel}
                    </span>
                  </button>
                );
              })}

            {/* Active placement zone with live stitched monogram */}
            <div
              style={{
                left: `${activePlacement.x}%`,
                top: `${activePlacement.y}%`,
                transform: `translate(-50%, -50%) rotate(${activePlacement.angle ?? 0}deg)`,
              }}
              className="pointer-events-none absolute transition-[left,top,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
            >
              {/* Delicate tailoring guide ring */}
              <div
                className={`relative flex items-center justify-center rounded-full ${
                  compact ? 'px-2 py-0.5' : 'px-2.5 py-1'
                } ${
                  activePlacement.interior
                    ? 'border border-dashed border-tertiary/90 bg-primary/35 backdrop-blur-[1.5px]'
                    : 'border border-tertiary/80 bg-primary/18 backdrop-blur-[0.5px]'
                }`}
              >
                <span
                  className={`${activeStyle.fontClass} leading-none whitespace-nowrap ${
                    compact ? 'text-[10px]' : 'text-[12px]'
                  }`}
                  style={{
                    color: activeThread.hex,
                    letterSpacing: activeStyle.letterSpacing,
                    textShadow: `0 1px 1px ${activeThread.shadowHex}, 0 -0.5px 0 ${activeThread.highlightHex}`,
                  }}
                >
                  {displayInitials}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Magnified Embroidery Stitch Loupe (visible whenever monogram is active) */}
      {monogram && activePlacement && activeStyle && activeThread && (
        <div
          className={`w-full ${
            compact ? 'max-w-full' : 'max-w-[360px]'
          } rounded-md border border-outline-variant bg-surface-container-low p-3 flex items-center gap-3.5`}
        >
          {/* Woven fabric closeup showing actual thread contrast */}
          <div
            className={`relative shrink-0 rounded border border-outline-variant/80 flex items-center justify-center overflow-hidden ${
              compact ? 'w-20 h-14' : 'w-24 h-16'
            }`}
            style={{
              backgroundColor: swatchBg,
              backgroundImage: lightCloth
                ? 'repeating-linear-gradient(135deg, rgba(49,17,20,0.045) 0px, rgba(49,17,20,0.045) 1px, transparent 1px, transparent 4px)'
                : 'repeating-linear-gradient(135deg, rgba(255,248,240,0.055) 0px, rgba(255,248,240,0.055) 1px, transparent 1px, transparent 4px)',
            }}
          >
            {/* Subtle corner tailor basting marks */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-1.5 border border-dashed rounded-[2px]"
              style={{
                borderColor: lightCloth
                  ? 'rgba(49, 17, 20, 0.16)'
                  : 'rgba(246, 239, 226, 0.18)',
              }}
            />
            <span
              className={`relative ${activeStyle.fontClass} leading-none ${
                compact ? 'text-[19px]' : 'text-[22px]'
              }`}
              style={{
                color: activeThread.hex,
                letterSpacing: activeStyle.letterSpacing,
                textShadow: `0 1px 2px ${activeThread.shadowHex}, 0 -0.5px 0 ${activeThread.highlightHex}`,
              }}
            >
              {displayInitials}
            </span>
          </div>

          <div className="min-w-0 flex-1 flex flex-col gap-0.5">
            <div className="flex items-center gap-1.5 font-label text-[10px] font-semibold uppercase tracking-[1.1px] text-secondary">
              <span className="truncate">{activePlacement.label}</span>
              {activePlacement.interior && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-on-surface-variant shrink-0">Interior</span>
                </>
              )}
            </div>
            <p className="font-body text-[12px] leading-[17px] text-on-surface-variant">
              {activePlacement.tailorNote}
            </p>
            <div className="flex items-center gap-1.5 pt-0.5 font-body text-[11px] text-on-surface">
              <span
                className="w-2.5 h-2.5 rounded-full border border-outline-variant shrink-0"
                style={{ backgroundColor: activeThread.hex }}
              />
              <span className="truncate">
                {activeThread.label} · {activeStyle.label}
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Compact placement marker overlaid on the 64px garment thumbnail in the Bag Summary Drawer.
 */
export function MonogramThumbnailOverlay({
  product,
  monogram,
}: {
  product: Product;
  monogram: MonogramSpec;
}) {
  const spot = getPlacementMeta(product.category, monogram.placement);
  const thread = getThreadMeta(monogram.thread);

  return (
    <span
      aria-hidden="true"
      title={`Monogram "${monogram.initials}" at ${spot.label}`}
      style={{ left: `${spot.x}%`, top: `${spot.y}%` }}
      className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 flex items-center justify-center"
    >
      <span
        className="w-3 h-3 rounded-full border border-surface shadow-xs flex items-center justify-center"
        style={{ backgroundColor: thread.hex }}
      >
        <span className="w-1 h-1 rounded-full bg-surface/80" />
      </span>
    </span>
  );
}

interface MonogramControlsProps {
  category: Product['category'];
  value: MonogramSpec;
  onChange: (next: MonogramSpec) => void;
  compact?: boolean;
}

/**
 * Shared interactive monogram controls (Initials, Placement, Lettering Style, Silk Thread)
 * used in both Garment Detail Modal and inline Bag Summary editing.
 */
export function MonogramControls({
  category,
  value,
  onChange,
  compact = false,
}: MonogramControlsProps) {
  const placements = getPlacementsForCategory(category);

  return (
    <div className={`flex flex-col ${compact ? 'gap-3' : 'gap-4'}`}>
      {/* Initials + Lettering Style */}
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
        <div className="sm:col-span-4">
          <label className="block font-label text-[10px] font-semibold uppercase tracking-[1.1px] text-on-surface-variant pb-1.5">
            Initials (1–3)
          </label>
          <input
            type="text"
            inputMode="text"
            maxLength={3}
            value={value.initials}
            onChange={(e) =>
              onChange({
                ...value,
                initials: sanitizeMonogramInitials(e.target.value),
              })
            }
            placeholder="CC"
            aria-label="Monogram initials"
            className="w-full rounded-md border border-outline-variant bg-surface px-3 py-2 font-display text-[17px] font-semibold uppercase tracking-[0.2em] text-on-surface placeholder:text-outline focus:border-primary focus:outline-none focus:ring-2 focus:ring-tertiary"
          />
        </div>

        <div className="sm:col-span-8">
          <span className="block font-label text-[10px] font-semibold uppercase tracking-[1.1px] text-on-surface-variant pb-1.5">
            Lettering Style
          </span>
          <div className="grid grid-cols-3 gap-1.5">
            {MONOGRAM_STYLES.map((style) => {
              const selected = value.style === style.id;
              return (
                <button
                  key={style.id}
                  type="button"
                  onClick={() => onChange({ ...value, style: style.id })}
                  aria-pressed={selected}
                  className={`rounded-md border px-2 py-2 text-center transition-colors cursor-pointer ${
                    selected
                      ? 'border-primary bg-primary text-on-primary'
                      : 'border-outline-variant bg-surface text-on-surface hover:border-primary'
                  }`}
                >
                  <span
                    className={`block leading-none text-[14px] ${style.fontClass}`}
                    style={{ letterSpacing: style.letterSpacing }}
                  >
                    {value.initials || style.sample}
                  </span>
                  <span
                    className={`block font-label text-[9px] font-semibold uppercase tracking-[0.6px] mt-1 truncate ${
                      selected ? 'text-on-primary/80' : 'text-on-surface-variant'
                    }`}
                  >
                    {style.label.split(' ')[1] || style.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Placement Selection (also clickable directly on garment) */}
      <div>
        <div className="flex items-center justify-between gap-2 pb-1.5">
          <span className="font-label text-[10px] font-semibold uppercase tracking-[1.1px] text-on-surface-variant">
            Placement Position
          </span>
          <span className="font-body text-[11px] text-on-surface-variant">
            Click garment pins or select below
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {placements.map((spot) => {
            const selected = value.placement === spot.id;
            return (
              <button
                key={spot.id}
                type="button"
                onClick={() => onChange({ ...value, placement: spot.id })}
                aria-pressed={selected}
                className={`rounded-full px-3 py-1.5 font-label text-[10.5px] font-semibold uppercase tracking-[0.8px] transition-colors cursor-pointer whitespace-nowrap ${
                  selected
                    ? 'bg-primary text-on-primary'
                    : 'border border-outline-variant bg-surface text-on-surface hover:border-primary'
                }`}
              >
                {spot.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Silk Thread Colour */}
      <div>
        <span className="block font-label text-[10px] font-semibold uppercase tracking-[1.1px] text-on-surface-variant pb-1.5">
          Silk Thread · {getThreadMeta(value.thread).label}
        </span>
        <div className="flex flex-wrap items-center gap-2">
          {MONOGRAM_THREADS.map((thread) => {
            const selected = value.thread === thread.id;
            const lightThread = isLightHexColor(thread.hex);
            return (
              <button
                key={thread.id}
                type="button"
                onClick={() => onChange({ ...value, thread: thread.id })}
                aria-label={`Select ${thread.label} embroidery thread`}
                aria-pressed={selected}
                title={thread.label}
                className={`relative w-8 h-8 rounded-full border flex items-center justify-center transition-transform cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tertiary ${
                  selected
                    ? 'border-primary ring-2 ring-primary/35 scale-105'
                    : 'border-outline-variant hover:scale-105'
                }`}
                style={{ backgroundColor: thread.hex }}
              >
                {selected && (
                  <Check
                    className={`w-3.5 h-3.5 ${
                      lightThread ? 'text-primary' : 'text-on-primary'
                    }`}
                    strokeWidth={2.5}
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
