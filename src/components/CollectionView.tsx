import { useMemo, useState } from 'react';
import { ArrowDown, Heart } from 'lucide-react';
import {
  buildCategoryFilters,
  formatINR,
  type CategoryId,
  type Product,
} from '../data/catalog';
import { ProductPicture } from './ProductPicture';

interface CollectionViewProps {
  products: Product[];
  customCutouts: Record<string, string>;
  initialCategory?: CategoryId;
  wishlistIds: string[];
  onToggleWishlist: (id: string) => void;
  onSelectProduct: (product: Product) => void;
}

type SortMode = 'curated' | 'name-asc' | 'category';

export function CollectionView({
  products,
  customCutouts,
  initialCategory = 'all',
  wishlistIds,
  onToggleWishlist,
  onSelectProduct,
}: CollectionViewProps) {
  const [activeCategory, setActiveCategory] = useState<CategoryId>(initialCategory);
  const [sortMode, setSortMode] = useState<SortMode>('curated');

  const categoryFilters = useMemo(() => buildCategoryFilters(products), [products]);

  const leadPiece = products[0];
  const secondaryPiece = products[2] || products[1] || products[0];

  const filteredProducts = useMemo(() => {
    const base =
      activeCategory === 'all'
        ? products
        : products.filter((p) => p.category === activeCategory);

    return [...base].sort((a, b) => {
      if (sortMode === 'name-asc') return a.name.localeCompare(b.name);
      if (sortMode === 'category') return a.categoryLabel.localeCompare(b.categoryLabel);
      return a.order - b.order;
    });
  }, [products, activeCategory, sortMode]);

  const scrollToGrid = () => {
    const el = document.getElementById('collection-grid');
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div id="main" className="w-full bg-surface">
      {/* DESKTOP EDITORIAL INTRO STAGE — FLOATING CUTOUT GARMENTS DIRECTLY ON BEIGE */}
      {leadPiece && (
        <section className="hidden lg:flex relative w-full max-w-[1440px] mx-auto px-12 pt-12 pb-16 flex-col justify-between min-h-[72vh]">
          <div className="flex items-center justify-between">
            <span className="font-label text-[11px] font-semibold uppercase tracking-[1.2px] text-secondary">
              Winter Atelier · Made to Order
            </span>
            <div className="flex items-center gap-4">
              <span className="font-label text-[11px] font-semibold uppercase tracking-[1.2px] text-on-surface-variant tabular-nums">
                01 / {String(products.length).padStart(2, '0')}
              </span>
              <button
                type="button"
                onClick={scrollToGrid}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#C7B6A2] bg-[#F5EFE6]/85 px-4 py-1.5 font-label text-[11px] font-semibold uppercase tracking-[1.2px] text-on-surface transition-colors hover:border-primary cursor-pointer"
              >
                <span>Skip</span>
                <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="py-8 flex flex-col gap-6">
            <h1 className="font-display text-[72px] leading-[76px] tracking-[-1.5px] font-medium text-on-surface text-center uppercase">
              The Collection
            </h1>

            <div className="grid grid-cols-12 gap-6 items-center w-full pt-2">
              <div className="col-span-5 flex flex-col gap-3">
                <span className="font-label text-[11px] font-semibold uppercase tracking-[1.2px] text-secondary">
                  Featured Silhouette
                </span>
                <h2 className="font-display text-[56px] leading-[62px] tracking-[-1px] font-medium text-on-surface text-balance">
                  {leadPiece.name}
                </h2>
                <p className="font-display italic text-[22px] leading-[28px] font-semibold text-secondary">
                  {leadPiece.editionLine}
                </p>
                <p className="font-body text-[14px] leading-[22px] text-on-surface-variant max-w-xs text-pretty">
                  {leadPiece.description}
                </p>
              </div>

              <div className="col-span-4">
                <button
                  type="button"
                  onClick={() => onSelectProduct(leadPiece)}
                  className="group relative w-full text-left block bg-transparent border-0 p-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tertiary rounded-md"
                >
                  <div className="relative aspect-[4/5] flex items-center justify-center">
                    <ProductPicture
                      product={leadPiece}
                      customCutoutUrl={customCutouts[leadPiece.id]}
                      eager
                      shadowTone="on-light"
                      sizes="(min-width: 1024px) 380px, 100vw"
                      className="w-full h-full object-contain transition-transform duration-[420ms] ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-105"
                    />
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute bottom-1 left-1/2 -translate-x-1/2 w-[52%] h-4 rounded-full blur-md"
                      style={{
                        background:
                          'radial-gradient(ellipse at center, rgba(44, 24, 16, 0.2) 0%, transparent 72%)',
                      }}
                    />
                  </div>
                </button>
              </div>

              <div className="col-span-3 flex flex-col items-end justify-end gap-5">
                {secondaryPiece && (
                  <button
                    type="button"
                    onClick={() => onSelectProduct(secondaryPiece)}
                    className="group relative w-44 aspect-[4/5] bg-transparent border-0 p-0 opacity-90 hover:opacity-100 transition-all cursor-pointer"
                    aria-label={`Inspect ${secondaryPiece.name}`}
                  >
                    <ProductPicture
                      product={secondaryPiece}
                      customCutoutUrl={customCutouts[secondaryPiece.id]}
                      shadowTone="on-light"
                      sizes="180px"
                      className="w-full h-full object-contain transition-transform duration-300 group-hover:scale-105"
                    />
                  </button>
                )}
                <button
                  type="button"
                  onClick={scrollToGrid}
                  className="inline-flex items-center gap-2 rounded-full bg-primary text-on-primary px-5 py-3 font-label text-[13px] font-semibold uppercase tracking-[0.8px] transition-colors hover:bg-secondary shrink-0 whitespace-nowrap cursor-pointer"
                >
                  <span>Start to scroll</span>
                  <ArrowDown className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* MOBILE COMPACT EDITORIAL INTRO */}
      <section className="lg:hidden px-4 pt-8 pb-6 flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <span className="font-label text-[11px] font-semibold uppercase tracking-[1.2px] text-secondary">
            Winter Atelier · Made to order
          </span>
          <span className="font-label text-[11px] font-semibold uppercase tracking-[1.2px] text-on-surface-variant tabular-nums">
            {String(products.length).padStart(2, '0')} pieces
          </span>
        </div>
        <h1 className="font-display text-[32px] leading-[38px] tracking-[-0.5px] font-medium text-on-surface">
          The Collection
        </h1>
        <p className="font-body text-[14px] leading-[22px] text-on-surface-variant text-pretty">
          Fine winter knitwear, tailored flannel trousers, extra-long staple shirting, and structured wool-cashmere outerwear.
        </p>
      </section>

      {/* COLLECTION FILTER BAR & GALLERY GRID */}
      <section
        id="collection-grid"
        className="w-full max-w-[1440px] mx-auto px-4 lg:px-12 pb-16"
      >
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 lg:gap-4 pb-6 lg:pb-8 lg:border-b border-[#C7B6A2]">
          <div
            role="tablist"
            aria-label="Garment Categories"
            className="flex items-center gap-2 lg:gap-2.5 overflow-x-auto pb-1 lg:pb-0 lg:flex-wrap"
          >
            {categoryFilters.map((cat) => {
              const active = activeCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveCategory(cat.id)}
                  className={`shrink-0 inline-flex items-center gap-1.5 rounded-full px-4 py-2 font-label text-[11px] font-semibold uppercase tracking-[1.2px] transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tertiary ${
                    active
                      ? 'bg-primary text-on-primary'
                      : 'border border-[#C7B6A2] bg-[#F5EFE6]/85 text-on-surface hover:border-primary'
                  }`}
                >
                  <span className="hidden lg:inline">{cat.label}</span>
                  <span className="lg:hidden">
                    {cat.mobileLabel} · {cat.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between lg:justify-end gap-3 pt-2 lg:pt-0 border-t lg:border-t-0 border-[#C7B6A2]/70">
            <label
              htmlFor="sort-select"
              className="font-label text-[11px] font-semibold uppercase tracking-[1.2px] text-on-surface-variant"
            >
              Sort by
            </label>
            <select
              id="sort-select"
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as SortMode)}
              className="rounded-full border border-[#C7B6A2] bg-[#F5EFE6]/85 px-4 py-1.5 lg:py-2 pr-8 font-label text-[11px] font-semibold uppercase tracking-[1.2px] text-on-surface focus:border-primary focus:outline-none focus:ring-2 focus:ring-tertiary cursor-pointer"
            >
              <option value="curated">Curated Order</option>
              <option value="category">Category</option>
              <option value="name-asc">Name A–Z</option>
            </select>
          </div>
        </div>

        {/* 2-Column Mobile / 3-Column Desktop Grid — Floating Garments directly on Cream Surface */}
        <div
          id="product-grid"
          className="grid grid-cols-2 lg:grid-cols-3 gap-x-5 gap-y-10 lg:gap-x-10 lg:gap-y-16 pt-8 lg:pt-14"
        >
          {filteredProducts.map((product, index) => {
            const isWishlisted = wishlistIds.includes(product.id);
            return (
              <article key={product.id} className="group flex flex-col gap-3">
                <div className="relative aspect-[4/5] bg-transparent">
                  <button
                    type="button"
                    onClick={() => onSelectProduct(product)}
                    className="relative flex items-center justify-center w-full h-full bg-transparent border-0 p-0 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tertiary rounded-md"
                    aria-label={`View ${product.name}`}
                  >
                    <ProductPicture
                      product={product}
                      customCutoutUrl={customCutouts[product.id]}
                      eager={index === 0}
                      shadowTone="on-light"
                      sizes="(max-width: 1024px) 46vw, 30vw"
                      className="w-full h-full object-contain transition-transform duration-[420ms] ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:-translate-y-1 group-hover:scale-[1.03]"
                    />
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute bottom-0 left-1/2 -translate-x-1/2 w-[54%] h-4 rounded-full blur-md transition-opacity duration-300 group-hover:opacity-75"
                      style={{
                        background:
                          'radial-gradient(ellipse at center, rgba(44, 24, 16, 0.18) 0%, transparent 72%)',
                      }}
                    />
                  </button>

                  <button
                    type="button"
                    onClick={() => onToggleWishlist(product.id)}
                    aria-label={
                      isWishlisted
                        ? `Remove ${product.name} from wishlist`
                        : `Save ${product.name} to wishlist`
                    }
                    aria-pressed={isWishlisted}
                    className={`absolute top-1 right-1 lg:top-2 lg:right-2 inline-flex items-center justify-center w-8 h-8 lg:w-9 lg:h-9 rounded-full bg-[#F5EFE6]/85 backdrop-blur-xs border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tertiary ${
                      isWishlisted
                        ? 'border-secondary text-secondary'
                        : 'border-[#C7B6A2] text-on-surface hover:border-primary'
                    }`}
                  >
                    <Heart
                      className="w-4 h-4"
                      strokeWidth={1.7}
                      fill={isWishlisted ? 'currentColor' : 'none'}
                      aria-hidden="true"
                    />
                  </button>
                </div>

                <div className="flex flex-col lg:flex-row lg:items-baseline lg:justify-between gap-0.5 lg:gap-3 pt-1">
                  <div>
                    <h2 className="font-headline text-[18px] leading-[24px] lg:text-[22px] lg:leading-[28px] font-semibold text-on-surface">
                      <button
                        type="button"
                        onClick={() => onSelectProduct(product)}
                        className="text-left hover:text-secondary transition-colors cursor-pointer"
                      >
                        <span className="hidden lg:inline">{product.name}</span>
                        <span className="lg:hidden">{product.shortName}</span>
                      </button>
                    </h2>
                    <p className="font-body text-[14px] leading-[22px] text-on-surface-variant">
                      {product.editionLine}
                    </p>
                  </div>
                  <span className="font-body text-[13px] lg:text-[14px] leading-[22px] text-on-surface-variant tabular-nums shrink-0">
                    {formatINR(product.price)}
                  </span>
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
