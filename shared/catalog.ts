/**
 * Maps database rows (snake_case, paise) to the exact shapes the storefront components
 * were built against (src/data/catalog.ts: Product, FabricBolt), so no component changes.
 */
import type { FabricBolt, Product } from '../src/data/catalog';
import { paiseToRupees } from './pricing';

export interface ProductRow {
  id: string;
  slug: string;
  name: string;
  short_name: string;
  category: Product['category'];
  category_label: string;
  backdrop_label: string;
  colourway: string;
  edition_line: string;
  garment_color_hex: string;
  prefer_light_stage: boolean | null;
  background_color_override: string | null;
  price_paise: number | null;
  sort_order: number;
  status: 'draft' | 'published' | 'archived';
  available: boolean;
  source_photo: string | null;
  image: string | null;
  responsive_image: Product['responsiveImage'] | null;
  alt_text: string;
  alt_image: string | null;
  artwork_variant: Product['artworkVariant'] | null;
  fabric_id: string;
  fabric_name: string;
  description: string;
  construction_details: string[];
  colourways: Product['colourways'];
  lead_time: string;
  custom_cutout_url: string | null;
  /** Sizes this piece is cut in. */
  sizes: Product['sizes'];
  /** Extra photos, shown after the garment image. */
  gallery: Product['gallery'];
  /** Cloths this piece is offered in (public catalogue only; the admin embeds product_fabrics). */
  fabric_ids?: string[];
  /** Admin only: never part of the public catalogue. */
  price_is_placeholder?: boolean;
}

export interface FabricRow {
  id: string;
  slug: string;
  bolt_number: string;
  name: string;
  composition: string;
  surcharge_paise: number | null;
  /** Admin only: never part of the public catalogue. */
  surcharge_is_placeholder?: boolean;
  surcharge_label: string;
  weight: string;
  weave: string;
  handle: string;
  season: string;
  care: string;
  offered_in: string;
  offered_categories: FabricBolt['offeredCategories'];
  best_for: FabricBolt['bestFor'];
  swatch_image: FabricBolt['swatchImage'];
  image: string | null;
  weave_pattern: FabricBolt['weavePattern'] | null;
  swatches: FabricBolt['swatches'];
  notes: string;
  sort_order: number;
}

export interface PublicSettings {
  pending_payment_minutes: number;
  production_start_hours: number;
  damage_report_hours: number;
  refund_processing_days: number;
  alteration_window_days: number;
  alteration_return_business_days: number;
  delivery_days_min: number;
  delivery_days_max: number;
  monogram_price_paise: number;
  grievance_officer_name: string;
  grievance_officer_email: string;
  grievance_officer_phone: string;
}

export interface CatalogRows {
  products: ProductRow[];
  fabrics: FabricRow[];
  settings: PublicSettings;
}

export interface CatalogPayload {
  products: Product[];
  fabrics: FabricBolt[];
  settings: PublicSettings;
}

const opt = <T>(v: T | null): T | undefined => (v === null ? undefined : v);

export function mapProduct(r: ProductRow): Product {
  const p: Product = {
    id: r.id,
    slug: r.slug,
    name: r.name,
    shortName: r.short_name,
    category: r.category,
    categoryLabel: r.category_label,
    backdropLabel: r.backdrop_label,
    colourway: r.colourway,
    editionLine: r.edition_line,
    garmentColorHex: r.garment_color_hex,
    preferLightStage: opt(r.prefer_light_stage),
    backgroundColorOverride: opt(r.background_color_override),
    price: paiseToRupees(r.price_paise),
    pricePaise: r.price_paise,
    order: r.sort_order,
    published: r.status === 'published',
    sourcePhoto: opt(r.source_photo),
    image: opt(r.image),
    responsiveImage: opt(r.responsive_image),
    altText: r.alt_text,
    altImage: opt(r.alt_image),
    artworkVariant: opt(r.artwork_variant),
    available: r.available,
    fabricId: r.fabric_id,
    fabricName: r.fabric_name,
    description: r.description,
    constructionDetails: r.construction_details,
    colourways: r.colourways,
    leadTime: r.lead_time,
    customCutoutUrl: opt(r.custom_cutout_url),
    // Defaults cover a cached catalogue from before migration 0006.
    sizes: r.sizes ?? ['S', 'M', 'L', 'XL', 'Made-to-Measure'],
    gallery: r.gallery ?? [],
    fabricIds: r.fabric_ids ?? [r.fabric_id],
  };
  // Drop undefined keys so the JSON matches the original literals exactly.
  for (const key of Object.keys(p) as (keyof Product)[]) {
    if (p[key] === undefined) delete p[key];
  }
  return p;
}

export function mapFabric(r: FabricRow): FabricBolt {
  const f: FabricBolt = {
    id: r.id,
    slug: r.slug,
    boltNumber: r.bolt_number,
    name: r.name,
    composition: r.composition,
    surcharge: paiseToRupees(r.surcharge_paise),
    surchargePaise: r.surcharge_paise,
    surchargeLabel: r.surcharge_label,
    weight: r.weight,
    weave: r.weave,
    handle: r.handle,
    season: r.season,
    care: r.care,
    offeredIn: r.offered_in,
    offeredCategories: r.offered_categories,
    bestFor: r.best_for,
    swatchImage: r.swatch_image,
    image: opt(r.image),
    weavePattern: opt(r.weave_pattern),
    swatches: r.swatches,
    notes: r.notes,
  };
  for (const key of Object.keys(f) as (keyof FabricBolt)[]) {
    if (f[key] === undefined) delete f[key];
  }
  return f;
}

export function mapCatalog(rows: CatalogRows): CatalogPayload {
  return {
    products: rows.products.map(mapProduct),
    fabrics: rows.fabrics.map(mapFabric),
    settings: rows.settings,
  };
}
