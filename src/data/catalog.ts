export type CategoryId =
  | 'all'
  | 'overcoats'
  | 'turtlenecks'
  | 'polos'
  | 'sweaters'
  | 'shirts'
  | 'trousers'
  | 't-shirts'
  | 'relaxed-trousers'
  | 'tailored-trousers';

export type ActiveCategoryId =
  | 'all'
  | 'overcoats'
  | 'turtlenecks'
  | 'polos'
  | 'sweaters'
  | 'shirts'
  | 'trousers';

export type RouteId =
  | 'home'
  | 'collection'
  | 'fabrics'
  | 'philosophy'
  | 'consultation'
  | 'commissions'
  | 'admin'
  | 'size-guide'
  | 'client-services'
  | 'contact'
  | 'releases'
  | 'craftsmanship'
  | 'journal'
  | 'terms'
  | 'privacy'
  | 'shipping';

/*
 * Catalogue data now lives in Postgres (products, fabrics) and reaches the storefront through
 * the Worker (inlined into the page, then /api/catalog). This module keeps the shapes the
 * components were built against, plus pure helpers. The original data is frozen in
 * scripts/seed-data/catalog-seed.ts and seeded by migration 20261212000004.
 */

export interface ProductColorway {
  name: string;
  hex: string;
}

export interface ResponsiveImageSet {
  desktopWebp: string;
  mobileWebp: string;
  desktopPng: string;
  mobilePng: string;
  width: number;
  height: number;
}

export type GarmentSize = 'S' | 'M' | 'L' | 'XL' | 'Made-to-Measure';

export interface GalleryImage {
  url: string;
  alt: string;
}

export interface Product {
  id: string;
  slug: string;
  name: string;
  shortName: string;
  category: Exclude<CategoryId, 'all'>;
  categoryLabel: string;
  backdropLabel: string;
  colourway: string;
  editionLine: string;
  garmentColorHex: string;
  preferLightStage?: boolean;
  backgroundColorOverride?: string;
  price: number | null; // null renders as "Price to confirm"
  /** Exact price in paise from the server (display maths use this; `price` is rupees). */
  pricePaise?: number | null;
  order: number;
  published: boolean;
  sourcePhoto?: string;
  image?: string;
  responsiveImage?: ResponsiveImageSet;
  altText: string;
  altImage?: string;
  artworkVariant?: 'monogram-tee' | 'terrace-pant' | 'meridian-trouser';
  available: boolean;
  fabricId: string;
  fabricName: string;
  description: string;
  constructionDetails: string[];
  colourways: ProductColorway[];
  leadTime: string;
  /** Approved transparent cutout uploaded from the admin (overrides the default artwork). */
  customCutoutUrl?: string;
  /** Sizes this piece is cut in. */
  sizes: GarmentSize[];
  /** Extra photos uploaded in the admin, shown after the garment image. */
  gallery: GalleryImage[];
  /** Cloths this piece is offered in. */
  fabricIds: string[];
}

export interface FabricSwatch {
  name: string;
  hex: string;
}

export interface FabricSwatchImage {
  desktopWebp: string;
  mobileWebp: string;
  desktopPng: string;
  mobilePng: string;
  macroWebp: string;
  macroJpg: string;
  width: number;
  height: number;
}

export interface FabricCategoryLink {
  label: string;
  categoryId: Exclude<CategoryId, 'all'>;
}

export interface FabricBolt {
  id: string;
  slug: string;
  boltNumber: string;
  name: string;
  composition: string;
  surcharge: number | null;
  /** Exact surcharge in paise from the server. */
  surchargePaise?: number | null;
  surchargeLabel: string;
  weight: string;
  weave: string;
  handle: string;
  season: string;
  care: string;
  offeredIn: string;
  offeredCategories: Exclude<CategoryId, 'all'>[];
  bestFor: FabricCategoryLink[];
  swatchImage: FabricSwatchImage;
  image?: string;
  weavePattern?: 'poplin' | 'wool-silk' | 'interlock';
  swatches: FabricSwatch[];
  notes: string;
}

const CATEGORY_ORDER: { id: Exclude<ActiveCategoryId, 'all'>; label: string; mobileLabel: string }[] = [
  { id: 'overcoats', label: 'Overcoats', mobileLabel: 'Overcoats' },
  { id: 'turtlenecks', label: 'Turtlenecks', mobileLabel: 'Turtlenecks' },
  { id: 'polos', label: 'Polos', mobileLabel: 'Polos' },
  { id: 'sweaters', label: 'Sweaters', mobileLabel: 'Sweaters' },
  { id: 'shirts', label: 'Shirts', mobileLabel: 'Shirts' },
  { id: 'trousers', label: 'Trousers', mobileLabel: 'Trousers' },
];

export interface CategoryFilterItem {
  id: CategoryId;
  label: string;
  mobileLabel: string;
  count: number;
}

/**
 * Dynamically derives filter tabs and counts from the currently published product list,
 * omitting any category that has zero published pieces.
 */
export function buildCategoryFilters(products: Product[]): CategoryFilterItem[] {
  const filters: CategoryFilterItem[] = [
    {
      id: 'all',
      label: `All · ${products.length}`,
      mobileLabel: 'All',
      count: products.length,
    },
  ];
  for (const cat of CATEGORY_ORDER) {
    const count = products.filter((p) => p.category === cat.id).length;
    if (count > 0) {
      filters.push({
        id: cat.id,
        label: `${cat.label} · ${count}`,
        mobileLabel: cat.mobileLabel,
        count,
      });
    }
  }
  return filters;
}

export function formatINR(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || Number.isNaN(amount)) {
    return 'Price to confirm';
  }
  return `₹${amount.toLocaleString('en-IN')}`;
}
