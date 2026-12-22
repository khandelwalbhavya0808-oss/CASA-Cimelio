// Frozen copy of the original hardcoded catalogue (src/data/catalog.ts at commit 68a8044).
// Used only to generate the seed migration. The live catalogue lives in the database.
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

function makeFabricSwatchImage(slug: string): FabricSwatchImage {
  return {
    desktopWebp: `/assets/fabrics/${slug}-900.webp`,
    mobileWebp: `/assets/fabrics/${slug}-520.webp`,
    desktopPng: `/assets/fabrics/${slug}-900.png`,
    mobilePng: `/assets/fabrics/${slug}-520.png`,
    macroWebp: `/assets/fabrics/${slug}-macro.webp`,
    macroJpg: `/assets/fabrics/${slug}-macro.jpg`,
    width: 900,
    height: 360,
  };
}

function makeResponsiveImage(slug: string): ResponsiveImageSet {
  return {
    desktopWebp: `/assets/collection-cutouts/${slug}-800.webp`,
    mobileWebp: `/assets/collection-cutouts/${slug}-440.webp`,
    desktopPng: `/assets/collection-cutouts/${slug}-800.png`,
    mobilePng: `/assets/collection-cutouts/${slug}-440.png`,
    width: 800,
    height: 1000,
  };
}

/**
 * 11 Published Winter Collection Pieces (ordered with alternating categories & colours).
 * Every fabric spec is sourced strictly from Premium_Menswear_Fabrics_Guide_861b4b0d.pdf.
 * Prices are marked null ("Price to confirm") as the PDF contains no pricing.
 */
export const PUBLISHED_WINTER_PRODUCTS: Product[] = [
  {
    id: 'camel-tailored-overcoat',
    slug: 'camel-tailored-overcoat',
    name: 'Camel Tailored Overcoat',
    shortName: 'Camel Overcoat',
    category: 'overcoats',
    categoryLabel: 'Overcoats',
    backdropLabel: 'OVERCOATS',
    colourway: 'Tobacco',
    editionLine: 'Tobacco Edition',
    garmentColorHex: '#A07851',
    price: null,
    order: 1,
    published: true,
    sourcePhoto: 'image_5e1e0d4b.png',
    image: '/assets/collection-cutouts/camel-tailored-overcoat-800.webp',
    responsiveImage: makeResponsiveImage('camel-tailored-overcoat'),
    altText: 'Camel Tailored Overcoat in tobacco, structured notch lapel silhouette',
    available: true,
    fabricId: 'wool-cashmere-overcoat',
    fabricName: 'Wool-Cashmere Blend · 500–600 GSM',
    description:
      'A single-breasted overcoat cut with sharp shoulders and structured lapels in a windproof wool-cashmere nap.',
    constructionDetails: [
      '90% Wool / 10% Cashmere (500–600 GSM)',
      'Holds sharp shoulders and lapels',
      'Velvety, windproof nap',
      'Care & price: to confirm',
    ],
    colourways: [{ name: 'Tobacco', hex: '#A07851' }],
    leadTime: 'Made to order · timeline to confirm',
  },
  {
    id: 'espresso-knit-turtleneck',
    slug: 'espresso-knit-turtleneck',
    name: 'Alpine Knit Turtleneck',
    shortName: 'Alpine Turtleneck',
    category: 'turtlenecks',
    categoryLabel: 'Turtlenecks',
    backdropLabel: 'TURTLENECKS',
    colourway: 'Umber Brown',
    editionLine: 'Umber Brown Edition',
    garmentColorHex: '#442E21',
    price: null,
    order: 2,
    published: true,
    sourcePhoto: 'image_120a3ba6.png',
    image: '/assets/collection-cutouts/espresso-knit-turtleneck-800.webp',
    responsiveImage: makeResponsiveImage('espresso-knit-turtleneck'),
    altText: 'Alpine Knit Turtleneck in umber brown, ribbed fold-over collar',
    available: true,
    fabricId: 'wool-silk-cashmere',
    fabricName: 'Wool-Silk-Cashmere',
    description:
      'A fine-gauge ribbed turtleneck with zero itch at the neck and enough spring to keep the collar upright.',
    constructionDetails: [
      '70–75% Merino / 15–20% Silk / 5–10% Cashmere',
      'Zero itch on the neck',
      'Natural spring keeps the collar upright',
      'Weight & care: to confirm',
    ],
    colourways: [
      { name: 'Umber Brown', hex: '#442E21' },
      { name: 'Olive', hex: '#34311E' },
    ],
    leadTime: 'Made to order · timeline to confirm',
  },
  {
    id: 'charcoal-flannel-trouser',
    slug: 'charcoal-flannel-trouser',
    name: 'Savile Flannel Trouser',
    shortName: 'Savile Flannel',
    category: 'trousers',
    categoryLabel: 'Trousers',
    backdropLabel: 'TROUSERS',
    colourway: 'Charcoal',
    editionLine: 'Charcoal Edition',
    garmentColorHex: '#5E5C57',
    price: null,
    order: 3,
    published: true,
    sourcePhoto: 'image_68a18aba.png',
    image: '/assets/collection-cutouts/charcoal-flannel-trouser-800.webp',
    responsiveImage: makeResponsiveImage('charcoal-flannel-trouser'),
    altText: 'Savile Flannel Trouser in charcoal, extended waist tab and sharp front crease',
    available: true,
    fabricId: 'worsted-wool-flannel',
    fabricName: '100% Worsted Wool Flannel · 320–380 GSM',
    description:
      'A flat-front winter trouser in brushed worsted wool flannel that traps warmth while holding a razor-sharp front crease.',
    constructionDetails: [
      '100% Worsted Wool Flannel (320–380 GSM)',
      'Brushed surface traps winter warmth',
      'Holds a razor-sharp front crease',
      'Care & price: to confirm',
    ],
    colourways: [{ name: 'Charcoal', hex: '#5E5C57' }],
    leadTime: 'Made to order · timeline to confirm',
  },
  {
    id: 'sand-knit-polo',
    slug: 'sand-knit-polo',
    name: 'Atelier Knit Polo',
    shortName: 'Atelier Knit Polo',
    category: 'polos',
    categoryLabel: 'Polos',
    backdropLabel: 'POLOS',
    colourway: 'Sand',
    editionLine: 'Sand Edition',
    garmentColorHex: '#A48E79',
    preferLightStage: true,
    price: null,
    order: 4,
    published: true,
    sourcePhoto: 'image_3c428ba5.png',
    image: '/assets/collection-cutouts/sand-knit-polo-800.webp',
    responsiveImage: makeResponsiveImage('sand-knit-polo'),
    altText: 'Atelier Knit Polo in sand, three-button ribbed winter knit placket',
    available: true,
    fabricId: 'merino-cashmere',
    fabricName: 'Merino-Cashmere',
    description:
      'A plush long-sleeve winter knit polo with enough body in the yarn to hold a crisp, structured collar.',
    constructionDetails: [
      '85–90% Merino / 10–15% Cashmere',
      'Plush, warm winter knit',
      'Structured body keeps the collar crisp',
      'Weight & care: to confirm',
    ],
    colourways: [
      { name: 'Sand', hex: '#A48E79' },
      { name: 'Navy', hex: '#191D2D' },
    ],
    leadTime: 'Made to order · timeline to confirm',
  },
  {
    id: 'burgundy-vneck-sweater',
    slug: 'burgundy-vneck-sweater',
    name: 'Bordeaux V-Neck Sweater',
    shortName: 'Bordeaux V-Neck',
    category: 'sweaters',
    categoryLabel: 'Sweaters',
    backdropLabel: 'SWEATERS',
    colourway: 'Burgundy',
    editionLine: 'Burgundy Edition',
    garmentColorHex: '#512127',
    price: null,
    order: 5,
    published: true,
    sourcePhoto: 'image_ef6986bd.png',
    image: '/assets/collection-cutouts/burgundy-vneck-sweater-800.webp',
    responsiveImage: makeResponsiveImage('burgundy-vneck-sweater'),
    altText: 'Bordeaux V-Neck Sweater in burgundy, clean ribbed V-neckline',
    available: true,
    fabricId: 'wool-silk-cashmere',
    fabricName: 'Wool-Silk-Cashmere',
    description:
      'A classic V-neck sweater knit for deep colour richness, low pilling, and effortless layering without bulk.',
    constructionDetails: [
      '70–75% Merino / 15–20% Silk / 5–10% Cashmere',
      'Deep colour richness and low pilling',
      'Layers cleanly without bulk',
      'Weight & care: to confirm',
    ],
    colourways: [{ name: 'Burgundy', hex: '#512127' }],
    leadTime: 'Made to order · timeline to confirm',
  },
  {
    id: 'sky-twill-shirt',
    slug: 'sky-twill-shirt',
    name: 'Riviera Twill Shirt',
    shortName: 'Riviera Twill Shirt',
    category: 'shirts',
    categoryLabel: 'Shirts',
    backdropLabel: 'SHIRTS',
    colourway: 'Sky Blue',
    editionLine: 'Sky Blue Edition',
    garmentColorHex: '#C0D0DD',
    preferLightStage: false,
    price: null,
    order: 6,
    published: true,
    sourcePhoto: 'image_c7fc3a11.png',
    image: '/assets/collection-cutouts/sky-twill-shirt-800.webp',
    responsiveImage: makeResponsiveImage('sky-twill-shirt'),
    altText: 'Riviera Twill Shirt in sky blue, spread collar and single chest pocket',
    available: true,
    fabricId: 'giza-sea-island-twill',
    fabricName: '2-Ply Giza / Sea Island Twill',
    description:
      'An all-year dress shirt in extra-long staple diagonal cotton twill that resists wrinkles and drapes with a subtle sheen.',
    constructionDetails: [
      '100% Extra-Long Staple Cotton (2-Ply Giza / Sea Island Twill)',
      'Diagonal weave resists wrinkles',
      'Drapes smoothly with a subtle sheen',
      'Weight & care: to confirm',
    ],
    colourways: [{ name: 'Sky Blue', hex: '#C0D0DD' }],
    leadTime: 'Made to order · timeline to confirm',
  },
  {
    id: 'olive-knit-turtleneck',
    slug: 'olive-knit-turtleneck',
    name: 'Highland Knit Turtleneck',
    shortName: 'Highland Turtleneck',
    category: 'turtlenecks',
    categoryLabel: 'Turtlenecks',
    backdropLabel: 'TURTLENECKS',
    colourway: 'Olive',
    editionLine: 'Olive Edition',
    garmentColorHex: '#34311E',
    price: null,
    order: 7,
    published: true,
    sourcePhoto: 'image_44a430c1.png',
    image: '/assets/collection-cutouts/olive-knit-turtleneck-800.webp',
    responsiveImage: makeResponsiveImage('olive-knit-turtleneck'),
    altText: 'Highland Knit Turtleneck in olive, structured roll-neck knit',
    available: true,
    fabricId: 'wool-silk-cashmere',
    fabricName: 'Wool-Silk-Cashmere',
    description:
      'A rich olive wool-silk-cashmere turtleneck crafted for zero itch and an upright collar that holds its poise.',
    constructionDetails: [
      '70–75% Merino / 15–20% Silk / 5–10% Cashmere',
      'Zero itch on the neck',
      'Natural spring keeps the collar upright',
      'Weight & care: to confirm',
    ],
    colourways: [
      { name: 'Olive', hex: '#34311E' },
      { name: 'Umber Brown', hex: '#442E21' },
    ],
    leadTime: 'Made to order · timeline to confirm',
  },
  {
    id: 'navy-knit-polo',
    slug: 'navy-knit-polo',
    name: 'Mariner Knit Polo',
    shortName: 'Mariner Knit Polo',
    category: 'polos',
    categoryLabel: 'Polos',
    backdropLabel: 'POLOS',
    colourway: 'Navy',
    editionLine: 'Navy Edition',
    garmentColorHex: '#191D2D',
    price: null,
    order: 8,
    published: true,
    sourcePhoto: 'image_a2de2108.png',
    image: '/assets/collection-cutouts/navy-knit-polo-800.webp',
    responsiveImage: makeResponsiveImage('navy-knit-polo'),
    altText: 'Mariner Knit Polo in navy, three-button collar and ribbed cuffs',
    available: true,
    fabricId: 'merino-cashmere',
    fabricName: 'Merino-Cashmere',
    description:
      'A deep midnight navy winter polo knit in plush merino-cashmere that keeps its collar sharp under tailoring.',
    constructionDetails: [
      '85–90% Merino / 10–15% Cashmere',
      'Plush, warm winter knit',
      'Enough body to keep the collar crisp',
      'Weight & care: to confirm',
    ],
    colourways: [
      { name: 'Navy', hex: '#191D2D' },
      { name: 'Sand', hex: '#A48E79' },
    ],
    leadTime: 'Made to order · timeline to confirm',
  },
  {
    id: 'moss-crewneck-sweater',
    slug: 'moss-crewneck-sweater',
    name: 'Meadow Crewneck Sweater',
    shortName: 'Meadow Crewneck',
    category: 'sweaters',
    categoryLabel: 'Sweaters',
    backdropLabel: 'SWEATERS',
    colourway: 'Olive',
    editionLine: 'Olive Edition',
    garmentColorHex: '#8F883F',
    price: null,
    order: 9,
    published: true,
    sourcePhoto: 'image_c705b194.png',
    image: '/assets/collection-cutouts/moss-crewneck-sweater-800.webp',
    responsiveImage: makeResponsiveImage('moss-crewneck-sweater'),
    altText: 'Meadow Crewneck Sweater in olive, neat ribbed crewneck and cuffs',
    available: true,
    fabricId: 'wool-silk-cashmere',
    fabricName: 'Wool-Silk-Cashmere',
    description:
      'A fine crewneck in wool-silk-cashmere with deep colour saturation, low pilling, and clean layering weight.',
    constructionDetails: [
      '70–75% Merino / 15–20% Silk / 5–10% Cashmere',
      'Deep colour richness and low pilling',
      'Layers smoothly without bulk',
      'Weight & care: to confirm',
    ],
    colourways: [{ name: 'Olive', hex: '#8F883F' }],
    leadTime: 'Made to order · timeline to confirm',
  },
  {
    id: 'bone-open-collar-polo',
    slug: 'bone-open-collar-polo',
    name: 'Open-Collar Knit Polo',
    shortName: 'Open-Collar Polo',
    category: 'polos',
    categoryLabel: 'Polos',
    backdropLabel: 'POLOS',
    colourway: 'Bone',
    editionLine: 'Bone Edition',
    garmentColorHex: '#A48F79',
    preferLightStage: true,
    price: null,
    order: 10,
    published: true,
    sourcePhoto: 'image_53bdf6bc.png',
    image: '/assets/collection-cutouts/bone-open-collar-polo-800.webp',
    responsiveImage: makeResponsiveImage('bone-open-collar-polo'),
    altText: 'Open-Collar Knit Polo in bone, buttonless Johnny collar neckline',
    available: true,
    fabricId: 'wool-silk-cashmere',
    fabricName: 'Wool-Silk-Cashmere',
    description:
      'A sleek, lustrous buttonless knit polo designed to layer effortlessly beneath tailored winter jackets.',
    constructionDetails: [
      '70–75% Merino / 15–20% Silk / 5–10% Cashmere',
      'Sleek, lustrous finish',
      'Layers smoothly under tailored jackets',
      'Weight & care: to confirm',
    ],
    colourways: [{ name: 'Bone', hex: '#A48F79' }],
    leadTime: 'Made to order · timeline to confirm',
  },
  {
    id: 'navy-quarter-zip-sweater',
    slug: 'navy-quarter-zip-sweater',
    name: 'Quarter-Zip Merino Sweater',
    shortName: 'Quarter-Zip Sweater',
    category: 'sweaters',
    categoryLabel: 'Sweaters',
    backdropLabel: 'SWEATERS',
    colourway: 'Navy',
    editionLine: 'Navy Edition',
    garmentColorHex: '#232130',
    price: null,
    order: 11,
    published: true,
    sourcePhoto: 'image_5d7d4d88.png',
    image: '/assets/collection-cutouts/navy-quarter-zip-sweater-800.webp',
    responsiveImage: makeResponsiveImage('navy-quarter-zip-sweater'),
    altText: 'Quarter-Zip Merino Sweater in navy, standing ribbed zip collar',
    available: true,
    fabricId: 'merino-cashmere',
    fabricName: 'Merino-Cashmere',
    description:
      'A relaxed quarter-zip knit in merino-cashmere with a cosy matte finish and a soft, understated halo.',
    constructionDetails: [
      '85–90% Merino / 10–15% Cashmere',
      'Cosy, matte finish with a soft halo',
      'Ideal for relaxed quarter-zips',
      'Weight & care: to confirm',
    ],
    colourways: [{ name: 'Navy', hex: '#232130' }],
    leadTime: 'Made to order · timeline to confirm',
  },
];

/**
 * Archived previous season pieces — preserved (unpublished) so any saved wishlist or order
 * reference continues to resolve safely without appearing in the active carousel or storefront.
 */
export const ARCHIVED_PRODUCTS: Product[] = [
  {
    id: 'verdant-crest-tee',
    slug: 'verdant-crest-tee',
    name: 'Verdant Crest Tee',
    shortName: 'Verdant Crest Tee',
    category: 't-shirts',
    categoryLabel: 'T-Shirts',
    backdropLabel: 'T-SHIRTS',
    colourway: 'Deep Espresso',
    editionLine: 'Deep Espresso Edition',
    garmentColorHex: '#3B5C4B',
    price: 3900,
    order: 101,
    published: false,
    image: '/src/assets/images/tee_verdant_crest_1796644722333.jpg',
    altText: 'Verdant Crest Tee in deep espresso, tonal chest crest',
    artworkVariant: 'monogram-tee',
    available: false,
    fabricId: 'wool-silk-cashmere',
    fabricName: 'Archived · Heavy Interlock Jersey',
    description: 'Archived summer silhouette.',
    constructionDetails: ['Archived piece'],
    colourways: [{ name: 'Deep Espresso', hex: '#311114' }],
    leadTime: 'Archived',
  },
  {
    id: 'monogram-ground-tee',
    slug: 'monogram-ground-tee',
    name: 'Monogram Ground Tee',
    shortName: 'Monogram Ground Tee',
    category: 't-shirts',
    categoryLabel: 'T-Shirts',
    backdropLabel: 'T-SHIRTS',
    colourway: 'Warm Ivory',
    editionLine: 'Warm Ivory Edition',
    garmentColorHex: '#ECE2D4',
    preferLightStage: true,
    price: 3600,
    order: 102,
    published: false,
    altImage: '/src/assets/images/tee_verdant_crest_1796644722333.jpg',
    altText: 'Monogram Ground Tee in warm ivory',
    artworkVariant: 'monogram-tee',
    available: false,
    fabricId: 'wool-silk-cashmere',
    fabricName: 'Archived · Heavy Interlock Jersey',
    description: 'Archived summer silhouette.',
    constructionDetails: ['Archived piece'],
    colourways: [{ name: 'Warm Ivory', hex: '#FBF7F2' }],
    leadTime: 'Archived',
  },
  {
    id: 'vine-placket-shirt',
    slug: 'vine-placket-shirt',
    name: 'Vine Placket Shirt',
    shortName: 'Vine Placket Shirt',
    category: 'shirts',
    categoryLabel: 'Shirts',
    backdropLabel: 'SHIRTS',
    colourway: 'Undyed Ivory',
    editionLine: 'Undyed Ivory Edition',
    garmentColorHex: '#F4ECE1',
    preferLightStage: true,
    price: 7900,
    order: 103,
    published: false,
    image: '/src/assets/images/shirt_vine_placket_1796644721272.jpg',
    altText: 'Vine Placket Shirt in undyed ivory',
    available: false,
    fabricId: 'giza-sea-island-twill',
    fabricName: 'Archived · Atelier Flax Linen',
    description: 'Archived summer silhouette.',
    constructionDetails: ['Archived piece'],
    colourways: [{ name: 'Undyed Ivory', hex: '#FBF7F2' }],
    leadTime: 'Archived',
  },
  {
    id: 'atelier-collar-shirt',
    slug: 'atelier-collar-shirt',
    name: 'Atelier Collar Shirt',
    shortName: 'Atelier Collar Shirt',
    category: 'shirts',
    categoryLabel: 'Shirts',
    backdropLabel: 'SHIRTS',
    colourway: 'Deep Espresso',
    editionLine: 'Deep Espresso Edition',
    garmentColorHex: '#3E1B1E',
    price: 7200,
    order: 104,
    published: false,
    image: '/src/assets/images/shirt_atelier_collar_1796644721741.jpg',
    altText: 'Atelier Collar Shirt in deep espresso',
    available: false,
    fabricId: 'giza-sea-island-twill',
    fabricName: 'Archived · Long-Staple Poplin',
    description: 'Archived summer silhouette.',
    constructionDetails: ['Archived piece'],
    colourways: [{ name: 'Deep Espresso', hex: '#311114' }],
    leadTime: 'Archived',
  },
  {
    id: 'palm-drawstring-pant',
    slug: 'palm-drawstring-pant',
    name: 'Palm Drawstring Pant',
    shortName: 'Palm Drawstring Pant',
    category: 'relaxed-trousers',
    categoryLabel: 'Relaxed Trousers',
    backdropLabel: 'RELAXED',
    colourway: 'Warm Sand',
    editionLine: 'Warm Sand Edition',
    garmentColorHex: '#CBB192',
    preferLightStage: true,
    price: 5900,
    order: 105,
    published: false,
    image: '/src/assets/images/trouser_palm_drawstring_1796644722862.jpg',
    altText: 'Palm Drawstring Pant in warm sand',
    artworkVariant: 'terrace-pant',
    available: false,
    fabricId: 'worsted-wool-flannel',
    fabricName: 'Archived · Atelier Flax Linen',
    description: 'Archived summer silhouette.',
    constructionDetails: ['Archived piece'],
    colourways: [{ name: 'Warm Sand', hex: '#D8C7B2' }],
    leadTime: 'Archived',
  },
  {
    id: 'terrace-easy-pant',
    slug: 'terrace-easy-pant',
    name: 'Terrace Easy Pant',
    shortName: 'Terrace Easy Pant',
    category: 'relaxed-trousers',
    categoryLabel: 'Relaxed Trousers',
    backdropLabel: 'RELAXED',
    colourway: 'Umber Brown',
    editionLine: 'Umber Brown Edition',
    garmentColorHex: '#7D3B1D',
    price: 5400,
    order: 106,
    published: false,
    altImage: '/src/assets/images/trouser_palm_drawstring_1796644722862.jpg',
    altText: 'Terrace Easy Pant in umber brown',
    artworkVariant: 'terrace-pant',
    available: false,
    fabricId: 'worsted-wool-flannel',
    fabricName: 'Archived · Atelier Flax Linen',
    description: 'Archived summer silhouette.',
    constructionDetails: ['Archived piece'],
    colourways: [{ name: 'Umber Brown', hex: '#673A1E' }],
    leadTime: 'Archived',
  },
  {
    id: 'colonnade-pleated-trouser',
    slug: 'colonnade-pleated-trouser',
    name: 'Colonnade Pleated Trouser',
    shortName: 'Colonnade Pleated',
    category: 'tailored-trousers',
    categoryLabel: 'Tailored Trousers',
    backdropLabel: 'TAILORED',
    colourway: 'Espresso Charcoal',
    editionLine: 'Espresso Charcoal Edition',
    garmentColorHex: '#332927',
    price: 8900,
    order: 107,
    published: false,
    image: '/src/assets/images/trouser_colonnade_pleated_1796644722264.jpg',
    altText: 'Colonnade Pleated Trouser in espresso charcoal',
    artworkVariant: 'meridian-trouser',
    available: false,
    fabricId: 'worsted-wool-flannel',
    fabricName: 'Archived · Tropical Wool-Silk',
    description: 'Archived summer silhouette.',
    constructionDetails: ['Archived piece'],
    colourways: [{ name: 'Espresso Charcoal', hex: '#311114' }],
    leadTime: 'Archived',
  },
  {
    id: 'meridian-flat-trouser',
    slug: 'meridian-flat-trouser',
    name: 'Meridian Flat Trouser',
    shortName: 'Meridian Flat Trouser',
    category: 'tailored-trousers',
    categoryLabel: 'Tailored Trousers',
    backdropLabel: 'TAILORED',
    colourway: 'Walnut Taupe',
    editionLine: 'Walnut Taupe Edition',
    garmentColorHex: '#584B43',
    price: 8200,
    order: 108,
    published: false,
    altImage: '/src/assets/images/trouser_colonnade_pleated_1796644722264.jpg',
    altText: 'Meridian Flat Trouser in walnut taupe',
    artworkVariant: 'meridian-trouser',
    available: false,
    fabricId: 'worsted-wool-flannel',
    fabricName: 'Archived · Tropical Wool-Silk',
    description: 'Archived summer silhouette.',
    constructionDetails: ['Archived piece'],
    colourways: [{ name: 'Walnut Taupe', hex: '#7C5D46' }],
    leadTime: 'Archived',
  },
];

export const ALL_PRODUCTS: Product[] = [...PUBLISHED_WINTER_PRODUCTS, ...ARCHIVED_PRODUCTS];
export const PRODUCTS: Product[] = PUBLISHED_WINTER_PRODUCTS;

/**
 * All 7 Mill Cloth Specifications sourced strictly from Premium_Menswear_Fabrics_Guide_861b4b0d.pdf.
 * Any detail not stated in the PDF is marked "To confirm".
 */
export const FABRIC_BOLTS: FabricBolt[] = [
  {
    id: 'wool-silk-cashmere',
    slug: 'wool-silk-cashmere',
    boltNumber: '01',
    name: 'Wool-Silk-Cashmere',
    composition: '70–75% Merino / 15–20% Silk / 5–10% Cashmere',
    surcharge: null,
    surchargeLabel: 'To confirm',
    weight: 'To confirm',
    weave: 'Fine winter knit',
    handle: 'Zero itch, sleek lustrous finish, low pilling',
    season: 'Winter · Layers without bulk',
    care: 'To confirm',
    offeredIn: 'Turtlenecks & Mock Necks · Sweaters · Polos',
    offeredCategories: ['turtlenecks', 'sweaters', 'polos'],
    bestFor: [
      { label: 'Turtlenecks & Mock Necks', categoryId: 'turtlenecks' },
      { label: 'Sweaters', categoryId: 'sweaters' },
      { label: 'Polos', categoryId: 'polos' },
    ],
    swatchImage: makeFabricSwatchImage('wool-silk-cashmere'),
    weavePattern: 'wool-silk',
    swatches: [
      { name: 'Umber Brown', hex: '#442E21' },
      { name: 'Olive', hex: '#34311E' },
      { name: 'Burgundy', hex: '#512127' },
      { name: 'Bone', hex: '#A48F79' },
    ],
    notes:
      'Zero itch on the neck with enough spring to keep a collar upright. Deep colour richness, low pilling, and a sleek finish that layers cleanly without bulk.',
  },
  {
    id: 'merino-silk',
    slug: 'merino-silk',
    boltNumber: '02',
    name: 'Merino-Silk',
    composition: '70–80% Extra-Fine Merino / 20–30% Silk',
    surcharge: null,
    surchargeLabel: 'To confirm',
    weight: 'To confirm',
    weave: 'Fine-gauge lustrous knit',
    handle: 'Sleek, liquid lustre with zero fuzz',
    season: 'Year-round · Under tailored suits',
    care: 'To confirm',
    offeredIn: 'Turtlenecks · Polos',
    offeredCategories: ['turtlenecks', 'polos'],
    bestFor: [
      { label: 'Turtlenecks', categoryId: 'turtlenecks' },
      { label: 'Polos', categoryId: 'polos' },
    ],
    swatchImage: makeFabricSwatchImage('merino-silk'),
    weavePattern: 'wool-silk',
    swatches: [
      { name: 'Olive', hex: '#686D4A' },
      { name: 'Umber Brown', hex: '#442E21' },
      { name: 'Navy', hex: '#191D2D' },
    ],
    notes:
      'Sleek, liquid lustre with zero fuzz. Regulates body temperature, resists odour, drapes cleanly, and sits smoothly under tailored jackets.',
  },
  {
    id: 'extra-fine-merino',
    slug: 'extra-fine-merino',
    boltNumber: '03',
    name: 'Extra-Fine Merino',
    composition: '100% Extra-Fine Merino (17.5–19.5 Micron)',
    surcharge: null,
    surchargeLabel: 'To confirm',
    weight: 'To confirm (17.5–19.5 Micron)',
    weave: 'Fine-gauge merino knit',
    handle: 'Breathable, itch-free, snaps back into shape',
    season: 'To confirm',
    care: 'Snaps back into shape after washing (full care to confirm)',
    offeredIn: 'Turtlenecks · Sweaters · Polos',
    offeredCategories: ['turtlenecks', 'sweaters', 'polos'],
    bestFor: [
      { label: 'Turtlenecks', categoryId: 'turtlenecks' },
      { label: 'Sweaters', categoryId: 'sweaters' },
      { label: 'Polos', categoryId: 'polos' },
    ],
    swatchImage: makeFabricSwatchImage('extra-fine-merino'),
    weavePattern: 'interlock',
    swatches: [
      { name: 'Navy', hex: '#1D263E' },
      { name: 'Umber Brown', hex: '#442E21' },
      { name: 'Olive', hex: '#34311E' },
    ],
    notes:
      'Pure 17.5–19.5 micron extra-fine merino wool that feels breathable and itch-free against the skin and snaps cleanly back into shape after washing.',
  },
  {
    id: 'merino-cashmere',
    slug: 'merino-cashmere',
    boltNumber: '04',
    name: 'Merino-Cashmere',
    composition: '85–90% Merino / 10–15% Cashmere',
    surcharge: null,
    surchargeLabel: 'To confirm',
    weight: 'To confirm',
    weave: 'Plush winter knit',
    handle: 'Plush, cosy matte finish with a soft halo',
    season: 'Winter',
    care: 'To confirm',
    offeredIn: 'Winter Polos · Sweaters',
    offeredCategories: ['polos', 'sweaters'],
    bestFor: [
      { label: 'Winter Polos', categoryId: 'polos' },
      { label: 'Sweaters', categoryId: 'sweaters' },
    ],
    swatchImage: makeFabricSwatchImage('merino-cashmere'),
    weavePattern: 'interlock',
    swatches: [
      { name: 'Sand', hex: '#A48E79' },
      { name: 'Navy', hex: '#191D2D' },
    ],
    notes:
      'Plush, warm winter knit with enough body to keep polo collars crisp, paired with a cosy matte finish and soft halo ideal for relaxed quarter-zips.',
  },
  {
    id: 'giza-sea-island-twill',
    slug: 'giza-sea-island-twill',
    boltNumber: '05',
    name: '2-Ply Giza / Sea Island Cotton Twill',
    composition: '100% Extra-Long Staple Cotton (2-Ply)',
    surcharge: null,
    surchargeLabel: 'To confirm',
    weight: 'To confirm',
    weave: 'Diagonal twill weave',
    handle: 'Smooth drape with a subtle sheen',
    season: 'All-year-round',
    care: 'To confirm',
    offeredIn: 'Shirts',
    offeredCategories: ['shirts'],
    bestFor: [{ label: 'Shirts', categoryId: 'shirts' }],
    swatchImage: makeFabricSwatchImage('giza-sea-island-twill'),
    weavePattern: 'poplin',
    swatches: [{ name: 'Sky Blue', hex: '#C0D0DD' }],
    notes:
      'Diagonal 2-ply twill woven from 100% extra-long staple cotton that resists wrinkles, drapes smoothly, and carries a subtle natural sheen.',
  },
  {
    id: 'worsted-wool-flannel',
    slug: 'worsted-wool-flannel',
    boltNumber: '06',
    name: 'Worsted Wool Flannel',
    composition: '100% Worsted Wool',
    surcharge: null,
    surchargeLabel: 'To confirm',
    weight: '320–380 GSM',
    weave: 'Brushed worsted flannel',
    handle: 'Brushed surface, holds a razor-sharp front crease',
    season: 'Winter',
    care: 'To confirm',
    offeredIn: 'Trousers',
    offeredCategories: ['trousers'],
    bestFor: [{ label: 'Trousers', categoryId: 'trousers' }],
    swatchImage: makeFabricSwatchImage('worsted-wool-flannel'),
    weavePattern: 'wool-silk',
    swatches: [{ name: 'Charcoal', hex: '#5E5C57' }],
    notes:
      'Brushed 100% worsted wool flannel (320–380 GSM) whose dense surface traps warmth while holding a razor-sharp front trouser crease.',
  },
  {
    id: 'wool-cashmere-overcoat',
    slug: 'wool-cashmere-overcoat',
    boltNumber: '07',
    name: 'Wool-Cashmere Coating',
    composition: '90% Wool / 10% Cashmere',
    surcharge: null,
    surchargeLabel: 'To confirm',
    weight: '500–600 GSM',
    weave: 'Heavy overcoat cloth',
    handle: 'Velvety, windproof nap',
    season: 'Winter',
    care: 'To confirm',
    offeredIn: 'Overcoats',
    offeredCategories: ['overcoats'],
    bestFor: [{ label: 'Overcoats', categoryId: 'overcoats' }],
    swatchImage: makeFabricSwatchImage('wool-cashmere-overcoat'),
    image: '/src/assets/images/fabric_linen_ivory_1796644722692.jpg',
    swatches: [{ name: 'Tobacco', hex: '#A07851' }],
    notes:
      'Heavy 500–600 GSM wool-cashmere coating cloth that holds sharp tailored shoulders and structured lapels with a velvety, windproof nap.',
  },
];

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

export const CATEGORY_FILTERS: CategoryFilterItem[] = buildCategoryFilters(PRODUCTS);

export function formatINR(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || Number.isNaN(amount)) {
    return 'Price to confirm';
  }
  return `₹${amount.toLocaleString('en-IN')}`;
}
