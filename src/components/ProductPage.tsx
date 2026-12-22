import { useId, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Check, ChevronDown, Heart, PenTool, Ruler } from 'lucide-react';
import type { PublicSettings } from '../../shared/catalog';
import { priceLine, rupeesToPaise } from '../../shared/pricing';
import {
  formatINR,
  type CategoryId,
  type FabricBolt,
  type GarmentSize,
  type Product,
} from '../data/catalog';
import {
  createDefaultMonogram,
  formatMonogramSummary,
  type MonogramPlacementId,
  type MonogramSpec,
} from '../utils/monogram';
import { GarmentMonogramStage, MonogramControls } from './MonogramPreview';
import { ProductPicture } from './ProductPicture';

interface ProductPageProps {
  product: Product;
  /** Published pieces, for "Related designs". */
  products: Product[];
  fabrics: FabricBolt[];
  settings: PublicSettings;
  customCutouts: Record<string, string>;
  isWishlisted: boolean;
  onToggleWishlist: (id: string) => void;
  onAddToBag: (payload: {
    product: Product;
    fabric: FabricBolt;
    colour: string;
    size: string;
    customMeasurements?: string;
    monogram?: MonogramSpec;
  }) => void;
  /** Archived pieces: ask to be told when it is reissued. Rejects with a patron-safe message. */
  onJoinWaitlist: (productId: string, email: string) => Promise<void>;
  onOpenSizeGuide: (category: CategoryId, onApplySize: (size: string) => void) => void;
  onOpenCollection: (category: CategoryId) => void;
  onOpenFabrics: (fabricId: string | null) => void;
  onOpenShipping: () => void;
  onDiscussDesign: (notes: string) => void;
  onSelectProduct: (product: Product) => void;
}

const LABEL = 'font-label text-[11px] font-semibold uppercase tracking-[1.2px]';
const TEXT_LINK = 'underline underline-offset-4 hover:text-primary cursor-pointer';
const FRAME = 'rounded-md bg-surface-container-low overflow-hidden';
const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tertiary';

function pillCls(active: boolean): string {
  return `rounded-full border px-4 py-2 font-body text-[13px] transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS} ${
    active
      ? 'border-primary bg-primary text-on-primary'
      : 'border-outline-variant bg-surface-container-low text-on-surface hover:border-primary'
  }`;
}

export function ProductPage({
  product,
  products,
  fabrics,
  settings,
  customCutouts,
  isWishlisted,
  onToggleWishlist,
  onAddToBag,
  onJoinWaitlist,
  onOpenSizeGuide,
  onOpenCollection,
  onOpenFabrics,
  onOpenShipping,
  onDiscussDesign,
  onSelectProduct,
}: ProductPageProps) {
  const offered = useMemo(
    () => fabrics.filter((f) => product.fabricIds.includes(f.id)),
    [fabrics, product.fabricIds]
  );

  const [slide, setSlide] = useState(0);
  const [size, setSize] = useState<GarmentSize | null>(null);
  const [fabricId, setFabricId] = useState<string | null>(() => (offered.length === 1 ? offered[0].id : null));
  const [chosenColour, setChosenColour] = useState<string | null>(null);
  const [chest, setChest] = useState('');
  const [waist, setWaist] = useState('');
  const [length, setLength] = useState('');
  const [monogramEnabled, setMonogramEnabled] = useState(false);
  const [monogram, setMonogram] = useState<MonogramSpec>(() => ({
    ...createDefaultMonogram(product.category, product.garmentColorHex),
    initials: '', // never the sample "CC": it would be embroidered on a real garment
  }));
  const [warn, setWarn] = useState(false);
  const mobileGallery = useRef<HTMLDivElement | null>(null);

  const orderable = product.published && product.available;
  const fabric = offered.find((f) => f.id === fabricId) ?? null;
  // Every colour the chosen cloth comes in; a cloth with a single colour needs no choice.
  const colours = fabric?.swatches ?? [];
  const colour = colours.find((c) => c.name === chosenColour) ?? (colours.length === 1 ? colours[0] : null);
  const activeMonogram =
    monogramEnabled && monogram.initials.trim() ? { ...monogram, initials: monogram.initials.trim() } : undefined;

  // Display only: the server prices every order again from the database.
  const priced = priceLine({
    basePaise: product.pricePaise ?? rupeesToPaise(product.price),
    surchargePaise: fabric ? (fabric.surchargePaise ?? rupeesToPaise(fabric.surcharge)) : undefined,
    hasMonogram: Boolean(activeMonogram),
    monogramPaise: settings.monogram_price_paise,
    quantity: 1,
  });
  const price = formatINR(priced ? priced.unitPricePaise / 100 : null);

  const selection = [
    size && (size === 'Made-to-Measure' ? size : `Size ${size}`),
    fabric?.name,
    colour?.name,
    activeMonogram && `Monogram ${activeMonogram.initials}`,
  ]
    .filter(Boolean)
    .join(' · ');
  const missing = !size || !fabric || !colour;

  // Garment first, then photos added in the admin, then close-ups of the cloth in view.
  const shownFabric = fabric ?? fabrics.find((f) => f.id === product.fabricId) ?? null;
  const slides: { key: string; alt: string; thumb: ReactNode; full: ReactNode }[] = [
    {
      key: 'garment',
      alt: product.altText,
      thumb: (
        <ProductPicture
          product={product}
          customCutoutUrl={customCutouts[product.id]}
          sizes="80px"
          shadowTone="none"
          className="w-full h-full object-contain p-1"
        />
      ),
      full: (
        <GarmentSlide
          product={product}
          customCutoutUrl={customCutouts[product.id]}
          colourHex={colour?.hex ?? product.garmentColorHex}
          monogram={monogramEnabled ? monogram : null}
          onSelectPlacement={(placement) => setMonogram((m) => ({ ...m, placement }))}
        />
      ),
    },
    ...product.gallery.map((image) => ({
      key: image.url,
      alt: image.alt,
      thumb: <img src={image.url} alt="" loading="lazy" className="w-full h-full object-cover" />,
      full: <img src={image.url} alt={image.alt} loading="lazy" className="w-full h-full object-cover" />,
    })),
    ...(shownFabric
      ? [
          {
            key: 'weave',
            alt: `${shownFabric.name}, close-up of the cloth`,
            thumb: <img src={shownFabric.swatchImage.macroWebp} alt="" loading="lazy" className="w-full h-full object-cover" />,
            full: (
              <img
                src={shownFabric.swatchImage.macroWebp}
                alt={`${shownFabric.name}, close-up of the cloth`}
                loading="lazy"
                className="w-full h-full object-cover"
              />
            ),
          },
          {
            key: 'drape',
            alt: `${shownFabric.name}, how the cloth drapes`,
            thumb: <img src={shownFabric.swatchImage.mobileWebp} alt="" loading="lazy" className="w-full h-full object-contain p-1" />,
            full: (
              <img
                src={shownFabric.swatchImage.desktopWebp}
                alt={`${shownFabric.name}, how the cloth drapes`}
                loading="lazy"
                className="w-full h-full object-contain p-6"
              />
            ),
          },
        ]
      : []),
  ];
  const activeSlide = Math.min(slide, slides.length - 1);

  const related = products
    .filter((p) => p.category === product.category && p.id !== product.id && p.published)
    .slice(0, 3);

  const toggleMonogram = () => {
    setMonogramEnabled((on) => !on);
    // Bring the garment into view so the placement preview is visible.
    setSlide(0);
    mobileGallery.current?.scrollTo({ left: 0 });
  };

  const preorder = () => {
    if (!size || !fabric || !colour) {
      setWarn(true);
      return;
    }
    const measurements = [
      chest.trim() && `Chest ${chest.trim()}"`,
      waist.trim() && `Waist ${waist.trim()}"`,
      length.trim() && `Length ${length.trim()}"`,
    ].filter(Boolean);
    onAddToBag({
      product,
      fabric,
      colour: colour.name,
      size,
      customMeasurements:
        size === 'Made-to-Measure' && measurements.length > 0 ? measurements.join(' · ') : undefined,
      monogram: activeMonogram,
    });
  };

  const discuss = () =>
    onDiscussDesign([`Based on “${product.name}”`, selection].filter(Boolean).join(' · '));

  const openSizeGuide = () =>
    onOpenSizeGuide(product.category, (s) => {
      const match = product.sizes.find((x) => x === s);
      if (match) setSize(match);
    });

  const standardSizes = product.sizes.filter((s) => s !== 'Made-to-Measure');
  const fit = [
    standardSizes.length > 0 ? `Cut in ${standardSizes.join(', ')}` : '',
    product.sizes.includes('Made-to-Measure') ? 'Made-to-Measure from your own measurements' : '',
  ]
    .filter(Boolean)
    .join(', or ');

  const sections: [string, ReactNode][] = [
    ['The Design', product.description],
    ['The Details', product.constructionDetails.join(' · ')],
    [
      'Fabric & Material',
      offered.map((f) => (
        <span key={f.id} className="block">
          {f.name} — {f.composition}
        </span>
      )),
    ],
    [
      'Fit & Proportion',
      <>
        {fit}. The{' '}
        <button type="button" onClick={openSizeGuide} className={TEXT_LINK}>
          size guide
        </button>{' '}
        shows the measurements of every size.
      </>,
    ],
    [
      'Colour Options',
      offered.map((f) => (
        <span key={f.id} className="block">
          {f.name} — {f.swatches.map((s) => s.name).join(', ')}
        </span>
      )),
    ],
    [
      'Preorder Information',
      `${product.leadTime}. We send you a summary of your order to confirm, and no cloth is cut until you confirm it. You can cancel free of charge until cutting begins.`,
    ],
    [
      'Care Instructions',
      offered.map((f) => (
        <span key={f.id} className="block">
          {f.name} — {f.care}
        </span>
      )),
    ],
    [
      'Shipping and Returns',
      <>
        <span className="block">
          Insured delivery within India is complimentary, {settings.delivery_days_min} to {settings.delivery_days_max}{' '}
          atelier days from pattern cutting, with a tracking link when your piece is dispatched.
        </span>
        <span className="mt-2 block">
          If a piece arrives damaged, report it within {settings.damage_report_hours} hours of delivery with an unboxing
          video.{' '}
          <button type="button" onClick={onOpenShipping} className={TEXT_LINK}>
            More about shipping, cancellation and refunds
          </button>
          .
        </span>
      </>,
    ],
  ];

  return (
    <div className="w-full bg-surface">
      <nav
        aria-label="Breadcrumb"
        className="w-full max-w-[1440px] mx-auto px-4 lg:px-12 pt-6 lg:pt-10 pb-5 font-body text-[12px] text-on-surface-variant"
      >
        <button type="button" onClick={() => onOpenCollection('all')} className="hover:text-primary cursor-pointer">
          Collection
        </button>{' '}
        /{' '}
        <button
          type="button"
          onClick={() => onOpenCollection(product.published ? product.category : 'all')}
          className="hover:text-primary cursor-pointer"
        >
          {product.categoryLabel}
        </button>{' '}
        /{' '}
        <span aria-current="page" className="text-on-surface">
          {product.name}
        </span>
      </nav>

      <div className="w-full max-w-[1440px] mx-auto px-4 lg:px-12 pb-16 lg:pb-24 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-14">
        {/* Gallery */}
        <div className="min-w-0 lg:col-span-7">
          <div className="lg:sticky lg:top-28">
            <div
              ref={mobileGallery}
              className="flex md:hidden items-start gap-3 overflow-x-auto snap-x snap-mandatory pb-2 -mx-4 px-4"
            >
              {slides.map((s) => (
                <div
                  key={s.key}
                  className={`w-[88%] shrink-0 snap-center ${FRAME} ${
                    s.key === 'garment' && monogramEnabled ? '' : 'aspect-[4/5]'
                  }`}
                >
                  {s.full}
                </div>
              ))}
            </div>

            <div className="hidden md:grid md:grid-cols-[80px_1fr] gap-4 items-start">
              <div className="flex flex-col gap-3">
                {slides.map((s, i) => (
                  <button
                    key={s.key}
                    type="button"
                    onClick={() => setSlide(i)}
                    aria-label={`View image ${i + 1}: ${s.alt}`}
                    aria-pressed={i === activeSlide}
                    className={`aspect-[4/5] w-full border transition cursor-pointer ${FRAME} ${FOCUS} ${
                      i === activeSlide ? 'border-primary' : 'border-outline-variant opacity-70 hover:opacity-100'
                    }`}
                  >
                    {s.thumb}
                  </button>
                ))}
              </div>
              <div
                className={`w-full ${FRAME} ${
                  slides[activeSlide].key === 'garment' && monogramEnabled ? '' : 'aspect-[4/5] lg:max-h-[78vh]'
                }`}
              >
                {slides[activeSlide].full}
              </div>
            </div>
          </div>
        </div>

        {/* Purchase module */}
        <div className="min-w-0 lg:col-span-5 flex flex-col gap-6">
          <div>
            <span className={`${LABEL} text-secondary`}>{product.categoryLabel}</span>
            <h1 className="font-display text-[36px] leading-[42px] lg:text-[52px] lg:leading-[56px] tracking-[-0.5px] font-medium text-on-surface text-balance mt-2">
              {product.name}
            </h1>
            <div className="mt-4 flex items-center justify-between gap-4">
              <p aria-live="polite" className="font-headline text-[24px] font-semibold text-on-surface tabular-nums">
                {price}
              </p>
              <button
                type="button"
                onClick={() => onToggleWishlist(product.id)}
                aria-pressed={isWishlisted}
                className={`inline-flex items-center gap-2 py-1 font-body text-[13px] transition-colors cursor-pointer ${
                  isWishlisted ? 'text-secondary' : 'text-on-surface-variant hover:text-primary'
                }`}
              >
                <Heart className="w-4 h-4" fill={isWishlisted ? 'currentColor' : 'none'} strokeWidth={1.7} aria-hidden="true" />
                <span>{isWishlisted ? 'Saved' : 'Save'}</span>
              </button>
            </div>
            <p
              className={`mt-3 inline-flex items-center gap-2 ${LABEL} ${
                orderable ? 'text-secondary' : 'text-on-surface-variant'
              }`}
            >
              <span aria-hidden="true" className={`w-1.5 h-1.5 rounded-full ${orderable ? 'bg-tertiary' : 'bg-outline'}`} />
              {orderable ? 'Available for preorder' : product.published ? 'Temporarily unavailable' : 'Archived season piece'}
            </p>
            {product.published && (
              <p className="mt-1.5 font-body text-[13px] text-on-surface-variant">Production: {product.leadTime}</p>
            )}
            <p className="mt-5 font-body text-[15px] leading-[24px] text-on-surface-variant text-pretty">
              {product.description}
            </p>
          </div>

          {product.published ? (
            <>
              {/* Size */}
              <div role="group" aria-label="Size">
                <div className="flex items-center justify-between gap-3 pb-2.5">
                  <span className={`${LABEL} text-on-surface-variant`}>Size{size && ` · ${size}`}</span>
                  <button
                    type="button"
                    onClick={openSizeGuide}
                    className="inline-flex items-center gap-1 font-label text-[11px] font-semibold uppercase tracking-[1px] text-secondary hover:text-primary cursor-pointer"
                  >
                    <Ruler className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Size guide</span>
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {product.sizes.map((s) => (
                    <button key={s} type="button" aria-pressed={size === s} onClick={() => setSize(s)} className={pillCls(size === s)}>
                      {s}
                    </button>
                  ))}
                </div>
                {size === 'Made-to-Measure' && (
                  <div className="mt-3 p-3.5 rounded-md border border-outline-variant bg-surface-container-low grid grid-cols-3 gap-2.5">
                    <Measurement label="Chest (in)" placeholder="40" value={chest} onChange={setChest} />
                    <Measurement label="Waist (in)" placeholder="32" value={waist} onChange={setWaist} />
                    <Measurement label="Length (in)" placeholder="29.5" value={length} onChange={setLength} />
                  </div>
                )}
              </div>

              {/* Fabric */}
              <div role="group" aria-label="Fabric">
                <span className={`block pb-2.5 ${LABEL} text-on-surface-variant`}>Fabric{fabric && ` · ${fabric.name}`}</span>
                <div className="flex flex-wrap gap-2">
                  {offered.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      aria-pressed={fabricId === f.id}
                      onClick={() => setFabricId(f.id)}
                      className={pillCls(fabricId === f.id)}
                    >
                      {f.name}
                      {f.surcharge ? ` +${formatINR(f.surcharge)}` : ''}
                    </button>
                  ))}
                </div>
              </div>

              {/* Colour */}
              <div role="group" aria-label="Colour">
                <span className={`block pb-3 ${LABEL} text-on-surface-variant`}>Colour{colour && ` · ${colour.name}`}</span>
                {fabric ? (
                  <div className="flex flex-wrap gap-4">
                    {colours.map((c) => {
                      const active = colour?.name === c.name;
                      return (
                        <button
                          key={c.name}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setChosenColour(c.name)}
                          className={`group flex flex-col items-center gap-2 rounded cursor-pointer ${FOCUS}`}
                        >
                          <span
                            className={`block w-11 h-11 rounded-full border p-0.5 transition-colors ${
                              active ? 'border-primary' : 'border-transparent group-hover:border-outline'
                            }`}
                          >
                            <span
                              className="block w-full h-full rounded-full border border-outline-variant"
                              style={{ backgroundColor: c.hex }}
                            />
                          </span>
                          <span
                            className={`font-label text-[10px] font-semibold uppercase tracking-[1px] ${
                              active ? 'text-on-surface' : 'text-on-surface-variant'
                            }`}
                          >
                            {c.name}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="font-body text-[13px] text-on-surface-variant">Choose a fabric to see its colours.</p>
                )}
              </div>

              {/* Monogram */}
              {orderable && (
                <div className="border-t border-outline-variant pt-5">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <span className={`block ${LABEL} text-on-surface-variant`}>Personalised Monogram</span>
                      <span className="block font-body text-[12px] text-on-surface-variant mt-0.5">
                        {activeMonogram
                          ? formatMonogramSummary(activeMonogram, product.category)
                          : settings.monogram_price_paise > 0
                            ? `Hand-embroidered initials, +${formatINR(settings.monogram_price_paise / 100)}`
                            : 'Complimentary hand-embroidered initials'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={toggleMonogram}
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
                      <MonogramControls category={product.category} value={monogram} onChange={setMonogram} />
                      {!monogram.initials.trim() && (
                        <p className="font-body text-[11.5px] text-secondary mt-2">
                          Enter 1 to 3 initials above to include embroidery with this commission.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Your selection */}
              <div className="border-t border-outline-variant pt-5">
                <span className={`block pb-2 ${LABEL} text-on-surface-variant`}>Your selection</span>
                <div className="flex items-baseline justify-between gap-4 font-body text-[14px] leading-[22px] text-on-surface">
                  <p aria-live="polite">{selection || 'Nothing selected yet'}</p>
                  {selection && <span className="shrink-0 tabular-nums">{price}</span>}
                </div>
                {warn && missing && (
                  <p role="alert" className="mt-2 font-body text-[12px] text-error">
                    Please choose a size, fabric and colour to continue.
                  </p>
                )}
              </div>
            </>
          ) : (
            <WaitlistForm productId={product.id} onJoin={onJoinWaitlist} />
          )}

          <div className="flex flex-col gap-3">
            {product.published && (
              <button
                type="button"
                onClick={preorder}
                disabled={!orderable}
                className={`w-full rounded-full bg-primary text-on-primary px-6 py-4 font-label text-[13px] font-semibold uppercase tracking-[0.8px] hover:bg-secondary transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS}`}
              >
                {orderable ? 'Preorder this design' : 'Temporarily unavailable'}
              </button>
            )}
            <button
              type="button"
              onClick={discuss}
              className={`w-full rounded-full border border-primary/60 text-primary px-6 py-4 font-label text-[13px] font-semibold uppercase tracking-[0.8px] hover:bg-primary hover:text-on-primary transition-colors cursor-pointer ${FOCUS}`}
            >
              Discuss a custom design
            </button>
            <button
              type="button"
              onClick={() => onOpenFabrics(fabric?.id ?? null)}
              className={`self-center mt-1 ${LABEL} text-secondary ${TEXT_LINK}`}
            >
              Choose fabric &amp; colour
            </button>
          </div>

          <div className="border-t border-outline-variant">
            {sections.map(([title, body]) => (
              <AccordionItem key={title} title={title}>
                {body}
              </AccordionItem>
            ))}
          </div>
        </div>
      </div>

      {related.length > 0 && (
        <section className="w-full max-w-[1440px] mx-auto px-4 lg:px-12 pb-16 lg:pb-24">
          <div className="border-t border-outline-variant pt-10 lg:pt-14">
            <h2 className="font-display text-[32px] leading-[38px] lg:text-[44px] lg:leading-[50px] font-medium text-on-surface">
              Related designs
            </h2>
            <div className="grid grid-cols-2 lg:grid-cols-3 gap-x-5 gap-y-10 lg:gap-x-10 pt-8">
              {related.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onSelectProduct(p)}
                  className={`group text-left rounded-md cursor-pointer ${FOCUS}`}
                >
                  <span className="block aspect-[4/5]">
                    <ProductPicture
                      product={p}
                      customCutoutUrl={customCutouts[p.id]}
                      sizes="(max-width: 1024px) 46vw, 30vw"
                      className="w-full h-full object-contain transition-transform duration-[420ms] ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:-translate-y-1"
                    />
                  </span>
                  <span className="flex flex-col lg:flex-row lg:items-baseline lg:justify-between gap-0.5 lg:gap-3 pt-3">
                    <span className="font-headline text-[18px] leading-[24px] lg:text-[22px] lg:leading-[28px] font-semibold text-on-surface group-hover:text-secondary">
                      {p.name}
                    </span>
                    <span className="font-body text-[13px] lg:text-[14px] text-on-surface-variant tabular-nums shrink-0">
                      {formatINR(p.price)}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

function GarmentSlide({
  product,
  customCutoutUrl,
  colourHex,
  monogram,
  onSelectPlacement,
}: {
  product: Product;
  customCutoutUrl?: string;
  colourHex: string;
  monogram: MonogramSpec | null;
  onSelectPlacement: (placement: MonogramPlacementId) => void;
}) {
  if (monogram) {
    return (
      <div className="p-4 lg:p-8">
        <GarmentMonogramStage
          product={product}
          customCutoutUrl={customCutoutUrl}
          colourHex={colourHex}
          monogram={monogram}
          interactive
          onSelectPlacement={onSelectPlacement}
        />
      </div>
    );
  }
  return (
    <ProductPicture
      product={product}
      customCutoutUrl={customCutoutUrl}
      eager
      sizes="(min-width: 1024px) 50vw, 88vw"
      className="w-full h-full object-contain p-6 lg:p-10"
    />
  );
}

function Measurement({
  label,
  placeholder,
  value,
  onChange,
}: {
  label: string;
  placeholder: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className="block">
      <span className="block font-label text-[10px] font-semibold uppercase tracking-[1px] text-on-surface-variant pb-1">
        {label}
      </span>
      <input
        type="text"
        inputMode="decimal"
        maxLength={12}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full rounded border border-outline-variant bg-surface px-2.5 py-1.5 text-[13px] tabular-nums focus:border-primary focus:outline-none"
      />
    </label>
  );
}

function AccordionItem({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className="border-b border-outline-variant">
      <h2>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen((o) => !o)}
          className={`w-full flex items-center justify-between gap-4 py-4 text-left text-on-surface hover:text-secondary transition-colors cursor-pointer ${LABEL} ${FOCUS}`}
        >
          <span>{title}</span>
          <ChevronDown
            aria-hidden="true"
            className={`w-4 h-4 shrink-0 text-secondary transition-transform duration-200 motion-reduce:transition-none ${open ? 'rotate-180' : ''}`}
          />
        </button>
      </h2>
      <div
        id={id}
        inert={!open}
        className={`grid transition-[grid-template-rows] duration-200 motion-reduce:transition-none ${open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}
      >
        <div className="overflow-hidden">
          <div className="pb-5 font-body text-[14px] leading-[22px] text-on-surface-variant">{children}</div>
        </div>
      </div>
    </div>
  );
}

function WaitlistForm({
  productId,
  onJoin,
}: {
  productId: string;
  onJoin: (productId: string, email: string) => Promise<void>;
}) {
  const [email, setEmail] = useState('');
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onJoin(productId, email.trim());
      setSaved(true);
    } catch (err) {
      setError(
        err instanceof Error && err.message ? err.message : 'We could not save your request. Please try again.'
      );
    } finally {
      setBusy(false);
    }
  };

  if (saved) {
    return (
      <div role="status" className="rounded-md border border-outline-variant bg-surface-container-low p-3.5 flex items-center gap-2.5 text-[13px] text-on-surface">
        <Check className="w-4 h-4 text-secondary shrink-0" aria-hidden="true" />
        <span>
          We will notify <strong>{email}</strong> if this archived silhouette returns.
        </span>
      </div>
    );
  }
  return (
    <form onSubmit={submit} className="flex flex-col gap-2">
      <span className={`${LABEL} text-secondary`}>Archived piece · Notify on reissue</span>
      <div className="flex gap-2">
        <input
          type="email"
          required
          aria-label="Your email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Enter your email"
          className="flex-1 min-w-0 rounded-full border border-outline-variant bg-surface-container-low px-4 py-2.5 text-[13px] text-on-surface placeholder:text-outline focus:border-primary focus:outline-none"
        />
        <button
          type="submit"
          disabled={busy}
          aria-busy={busy}
          className="rounded-full bg-primary text-on-primary px-5 py-2.5 font-label text-[11px] font-semibold uppercase tracking-[1px] hover:bg-secondary cursor-pointer whitespace-nowrap"
        >
          Notify me
        </button>
      </div>
      {error && (
        <p role="alert" className="font-body text-[12px] text-error">
          {error}
        </p>
      )}
    </form>
  );
}
