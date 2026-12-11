import type { CategoryId } from '../data/catalog';

export type MonogramPlacementId =
  | 'left-cuff'
  | 'left-chest'
  | 'inside-breast'
  | 'collar-nape'
  | 'hem-side'
  | 'waistband-inside'
  | 'pocket-flap';

export type MonogramStyleId =
  | 'classic-serif'
  | 'italic-script'
  | 'architectural-block';

export type MonogramThreadId =
  | 'antique-gold'
  | 'ivory-silk'
  | 'espresso-thread'
  | 'burgundy-wine'
  | 'champagne-sand'
  | 'tonal-charcoal';

export interface MonogramSpec {
  initials: string;
  placement: MonogramPlacementId;
  style: MonogramStyleId;
  thread: MonogramThreadId;
}

export interface MonogramPlacementMeta {
  id: MonogramPlacementId;
  label: string;
  shortLabel: string;
  /** Percentage coordinate across 4:5 garment cutout container */
  x: number;
  y: number;
  /** Slight rotation angle in degrees to follow tailoring drape */
  angle?: number;
  interior?: boolean;
  tailorNote: string;
}

export interface MonogramStyleMeta {
  id: MonogramStyleId;
  label: string;
  sample: string;
  fontClass: string;
  letterSpacing: string;
}

export interface MonogramThreadMeta {
  id: MonogramThreadId;
  label: string;
  hex: string;
  highlightHex: string;
  shadowHex: string;
}

export const MONOGRAM_STYLES: MonogramStyleMeta[] = [
  {
    id: 'classic-serif',
    label: 'Classic Serif',
    sample: 'C.C',
    fontClass: 'font-display font-semibold uppercase',
    letterSpacing: '0.16em',
  },
  {
    id: 'italic-script',
    label: 'Atelier Italic',
    sample: 'C.C',
    fontClass: 'font-display italic font-medium',
    letterSpacing: '0.07em',
  },
  {
    id: 'architectural-block',
    label: 'Tailored Block',
    sample: 'CC',
    fontClass: 'font-label font-semibold uppercase',
    letterSpacing: '0.24em',
  },
];

export const MONOGRAM_THREADS: MonogramThreadMeta[] = [
  {
    id: 'antique-gold',
    label: 'Antique Gold',
    hex: '#C6A25E',
    highlightHex: '#EAD5A4',
    shadowHex: 'rgba(49, 17, 20, 0.55)',
  },
  {
    id: 'ivory-silk',
    label: 'Ivory Silk',
    hex: '#F6EFE2',
    highlightHex: '#FFFFFF',
    shadowHex: 'rgba(34, 20, 16, 0.52)',
  },
  {
    id: 'espresso-thread',
    label: 'Deep Espresso',
    hex: '#311114',
    highlightHex: '#6A3237',
    shadowHex: 'rgba(255, 248, 240, 0.25)',
  },
  {
    id: 'burgundy-wine',
    label: 'Oxblood Wine',
    hex: '#6E232B',
    highlightHex: '#A64650',
    shadowHex: 'rgba(24, 10, 12, 0.5)',
  },
  {
    id: 'champagne-sand',
    label: 'Warm Sand',
    hex: '#B89E7C',
    highlightHex: '#DFCAAE',
    shadowHex: 'rgba(44, 24, 16, 0.45)',
  },
  {
    id: 'tonal-charcoal',
    label: 'Slate Charcoal',
    hex: '#3B3937',
    highlightHex: '#696561',
    shadowHex: 'rgba(255, 248, 240, 0.24)',
  },
];

const OVERCOAT_PLACEMENTS: MonogramPlacementMeta[] = [
  {
    id: 'inside-breast',
    label: 'Inside Left Breast',
    shortLabel: 'Inside Breast',
    x: 61,
    y: 34,
    interior: true,
    tailorNote: 'Hand-embroidered on the interior silk bemberg lining above the breast pocket.',
  },
  {
    id: 'left-cuff',
    label: 'Left Sleeve Cuff',
    shortLabel: 'Left Cuff',
    x: 77,
    y: 65,
    angle: -6,
    tailorNote: 'Positioned discreetly 2 cm above the working horn cuff buttons.',
  },
  {
    id: 'collar-nape',
    label: 'Under Collar Nape',
    shortLabel: 'Under Collar',
    x: 50,
    y: 15,
    interior: true,
    tailorNote: 'Concealed beneath the under-collar melton, revealed only when turned up.',
  },
];

const SHIRT_PLACEMENTS: MonogramPlacementMeta[] = [
  {
    id: 'left-cuff',
    label: 'Left Cuff',
    shortLabel: 'Left Cuff',
    x: 78,
    y: 72,
    angle: -5,
    tailorNote: 'Centered 1.5 cm above the left cuff button for understated visibility.',
  },
  {
    id: 'left-chest',
    label: 'Left Chest',
    shortLabel: 'Left Chest',
    x: 61,
    y: 35,
    tailorNote: 'Fine sartorial initials positioned at heart height on the left front panel.',
  },
  {
    id: 'hem-side',
    label: 'Lower Left Hem',
    shortLabel: 'Lower Hem',
    x: 65,
    y: 78,
    tailorNote: 'Quietly placed above the curved side gusset along the lower front panel.',
  },
];

const KNITWEAR_PLACEMENTS: MonogramPlacementMeta[] = [
  {
    id: 'left-cuff',
    label: 'Left Rib Cuff',
    shortLabel: 'Left Cuff',
    x: 76,
    y: 70,
    angle: -6,
    tailorNote: 'Fine tonal needlework stitched neatly above the left sleeve rib.',
  },
  {
    id: 'left-chest',
    label: 'Left Chest',
    shortLabel: 'Left Chest',
    x: 60,
    y: 35,
    tailorNote: 'Discreetly placed at heart height with tension-balanced knit backing.',
  },
  {
    id: 'hem-side',
    label: 'Lower Hem',
    shortLabel: 'Lower Hem',
    x: 64,
    y: 79,
    tailorNote: 'Subtle monogram nestled just above the left waist rib.',
  },
  {
    id: 'collar-nape',
    label: 'Interior Back Neck',
    shortLabel: 'Back Neck',
    x: 50,
    y: 17,
    interior: true,
    tailorNote: 'Placed neatly along the interior back neck facing.',
  },
];

const TROUSER_PLACEMENTS: MonogramPlacementMeta[] = [
  {
    id: 'waistband-inside',
    label: 'Inside Waistband',
    shortLabel: 'Inside Waistband',
    x: 57,
    y: 14,
    interior: true,
    tailorNote: 'Embroidered onto the interior waist curtain lining beside the tailor label.',
  },
  {
    id: 'pocket-flap',
    label: 'Right Coin Pocket',
    shortLabel: 'Coin Pocket',
    x: 37,
    y: 23,
    tailorNote: 'Subtle initials stitched cleanly below the right front waistband.',
  },
  {
    id: 'hem-side',
    label: 'Left Side Seam',
    shortLabel: 'Left Hip',
    x: 64,
    y: 26,
    tailorNote: 'Quietly positioned near the left pocket opening along the outer hip.',
  },
];

export function getPlacementsForCategory(
  category: Exclude<CategoryId, 'all'>
): MonogramPlacementMeta[] {
  switch (category) {
    case 'overcoats':
      return OVERCOAT_PLACEMENTS;
    case 'shirts':
      return SHIRT_PLACEMENTS;
    case 'trousers':
    case 'relaxed-trousers':
    case 'tailored-trousers':
      return TROUSER_PLACEMENTS;
    case 'turtlenecks':
    case 'polos':
    case 'sweaters':
    case 't-shirts':
    default:
      return KNITWEAR_PLACEMENTS;
  }
}

export function getPlacementMeta(
  category: Exclude<CategoryId, 'all'>,
  placementId: MonogramPlacementId
): MonogramPlacementMeta {
  const options = getPlacementsForCategory(category);
  return options.find((p) => p.id === placementId) || options[0];
}

export function getStyleMeta(styleId: MonogramStyleId): MonogramStyleMeta {
  return MONOGRAM_STYLES.find((s) => s.id === styleId) || MONOGRAM_STYLES[0];
}

export function getThreadMeta(threadId: MonogramThreadId): MonogramThreadMeta {
  return MONOGRAM_THREADS.find((t) => t.id === threadId) || MONOGRAM_THREADS[0];
}

export function sanitizeMonogramInitials(raw: string): string {
  return raw
    .replace(/[^a-zA-Z]/g, '')
    .toUpperCase()
    .slice(0, 3);
}

export function createDefaultMonogram(
  category: Exclude<CategoryId, 'all'>,
  garmentHex?: string
): MonogramSpec {
  const placements = getPlacementsForCategory(category);
  const isLightGarment = isLightHexColor(garmentHex);
  return {
    initials: 'C.C'.replace(/\./g, ''),
    placement: placements[0].id,
    style: 'classic-serif',
    thread: isLightGarment ? 'espresso-thread' : 'antique-gold',
  };
}

export function isLightHexColor(hex?: string): boolean {
  if (!hex || !hex.startsWith('#')) return false;
  const clean = hex.slice(1);
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62;
}

export function formatMonogramSummary(
  spec: MonogramSpec,
  category: Exclude<CategoryId, 'all'>
): string {
  const placement = getPlacementMeta(category, spec.placement);
  const thread = getThreadMeta(spec.thread);
  const style = getStyleMeta(spec.style);
  return `"${spec.initials}" · ${placement.label} · ${thread.label} · ${style.label}`;
}
