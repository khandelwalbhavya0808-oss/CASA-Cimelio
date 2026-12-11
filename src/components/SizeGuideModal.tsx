import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  Check,
  Compass,
  Ruler,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import type { CategoryId } from '../data/catalog';

export type SizeChartGroup = 'overcoats' | 'knitwear' | 'shirts' | 'trousers';

interface SizeGuideModalProps {
  open: boolean;
  initialCategory?: CategoryId;
  canApplySize?: boolean;
  onApplySize?: (size: string) => void;
  onBookConsultation?: () => void;
  onClose: () => void;
}

interface ChartColumn {
  key: string;
  label: string;
}

interface SizeRow {
  size: 'S' | 'M' | 'L' | 'XL';
  bodyRangeIn: [number, number];
  measurementsIn: Record<string, number>;
}

interface CategoryChartSpec {
  id: SizeChartGroup;
  label: string;
  garmentsNote: string;
  easeNote: string;
  primaryMeasureLabel: string;
  columns: ChartColumn[];
  rows: SizeRow[];
  howToMeasure: { title: string; guide: string }[];
}

const CHARTS: Record<SizeChartGroup, CategoryChartSpec> = {
  overcoats: {
    id: 'overcoats',
    label: 'Overcoats',
    garmentsNote: 'Camel Tailored Overcoat · 500–600 GSM Wool-Cashmere',
    easeNote:
      'Cut with 4.5 in of structured tailoring ease through the chest so the coat sits cleanly over knitwear or a suit jacket.',
    primaryMeasureLabel: 'Chest',
    columns: [
      { key: 'chest', label: 'Garment Chest' },
      { key: 'shoulder', label: 'Shoulder' },
      { key: 'sleeve', label: 'Sleeve' },
      { key: 'length', label: 'Back Length' },
    ],
    rows: [
      {
        size: 'S',
        bodyRangeIn: [36, 38],
        measurementsIn: { chest: 41.5, shoulder: 17.75, sleeve: 24.5, length: 39.5 },
      },
      {
        size: 'M',
        bodyRangeIn: [38, 40],
        measurementsIn: { chest: 43.5, shoulder: 18.5, sleeve: 25.25, length: 40.5 },
      },
      {
        size: 'L',
        bodyRangeIn: [40, 42],
        measurementsIn: { chest: 45.5, shoulder: 19.25, sleeve: 26.0, length: 41.5 },
      },
      {
        size: 'XL',
        bodyRangeIn: [42, 44],
        measurementsIn: { chest: 47.5, shoulder: 20.0, sleeve: 26.5, length: 42.5 },
      },
    ],
    howToMeasure: [
      {
        title: 'Chest',
        guide: 'Measure around the fullest part of your chest over a light knit, keeping the tape level under the arms.',
      },
      {
        title: 'Shoulder',
        guide: 'Measure straight across the upper back from one outer shoulder bone to the other.',
      },
      {
        title: 'Sleeve',
        guide: 'With arms relaxed at your sides, measure from the shoulder seam to just past the wrist bone.',
      },
    ],
  },
  knitwear: {
    id: 'knitwear',
    label: 'Knitwear',
    garmentsNote: 'Turtlenecks · Knit Polos · V-Neck, Crewneck & Quarter-Zip Sweaters',
    easeNote:
      'Fine-gauge merino, silk, and cashmere knits carry natural horizontal spring and are shaped to layer cleanly beneath tailoring without bulk.',
    primaryMeasureLabel: 'Chest',
    columns: [
      { key: 'chest', label: 'Garment Chest' },
      { key: 'shoulder', label: 'Shoulder' },
      { key: 'sleeve', label: 'Sleeve' },
      { key: 'length', label: 'Back Length' },
    ],
    rows: [
      {
        size: 'S',
        bodyRangeIn: [36, 38],
        measurementsIn: { chest: 39.0, shoulder: 16.75, sleeve: 24.25, length: 25.5 },
      },
      {
        size: 'M',
        bodyRangeIn: [38, 40],
        measurementsIn: { chest: 41.0, shoulder: 17.5, sleeve: 25.0, length: 26.5 },
      },
      {
        size: 'L',
        bodyRangeIn: [40, 42],
        measurementsIn: { chest: 43.0, shoulder: 18.25, sleeve: 25.75, length: 27.5 },
      },
      {
        size: 'XL',
        bodyRangeIn: [42, 44],
        measurementsIn: { chest: 45.0, shoulder: 19.0, sleeve: 26.25, length: 28.25 },
      },
    ],
    howToMeasure: [
      {
        title: 'Chest',
        guide: 'Measure comfortably around the fullest part of your chest without pulling the tape tight.',
      },
      {
        title: 'Back Length',
        guide: 'Measure from the base of the back collar down to the mid-hip where you prefer knitwear hems to rest.',
      },
      {
        title: 'Layering Tip',
        guide: 'If you wear knit polos or quarter-zips over dress shirts, stay true to size or step up for a relaxed drape.',
      },
    ],
  },
  shirts: {
    id: 'shirts',
    label: 'Shirts',
    garmentsNote: 'Riviera Twill Shirt · 2-Ply Giza / Sea Island Cotton Twill',
    easeNote:
      'Cut with a clean tailored torso and 3.5 in of chest ease for effortless movement and crisp tuck-in drape.',
    primaryMeasureLabel: 'Chest',
    columns: [
      { key: 'collar', label: 'Collar' },
      { key: 'chest', label: 'Garment Chest' },
      { key: 'shoulder', label: 'Shoulder' },
      { key: 'sleeve', label: 'Sleeve' },
      { key: 'length', label: 'Back Length' },
    ],
    rows: [
      {
        size: 'S',
        bodyRangeIn: [36, 38],
        measurementsIn: { collar: 15.0, chest: 40.5, shoulder: 17.25, sleeve: 24.5, length: 29.0 },
      },
      {
        size: 'M',
        bodyRangeIn: [38, 40],
        measurementsIn: { collar: 15.75, chest: 42.5, shoulder: 18.0, sleeve: 25.25, length: 29.75 },
      },
      {
        size: 'L',
        bodyRangeIn: [40, 42],
        measurementsIn: { collar: 16.5, chest: 44.5, shoulder: 18.75, sleeve: 26.0, length: 30.5 },
      },
      {
        size: 'XL',
        bodyRangeIn: [42, 44],
        measurementsIn: { collar: 17.25, chest: 46.5, shoulder: 19.5, sleeve: 26.5, length: 31.25 },
      },
    ],
    howToMeasure: [
      {
        title: 'Collar',
        guide: 'Wrap the tape around the base of your neck with one finger tucked inside for breathing ease.',
      },
      {
        title: 'Chest',
        guide: 'Measure around the widest part of the chest across the shoulder blades while breathing naturally.',
      },
      {
        title: 'Sleeve',
        guide: 'Measure from the shoulder point along the slightly bent arm to the wrist bone.',
      },
    ],
  },
  trousers: {
    id: 'trousers',
    label: 'Trousers',
    garmentsNote: 'Savile Flannel Trouser · 320–380 GSM Worsted Wool Flannel',
    easeNote:
      'Mid-to-high tailored rise with a flat front, clean straight taper, and generous hem allowance for precise shoe-break tailoring.',
    primaryMeasureLabel: 'Waist',
    columns: [
      { key: 'waist', label: 'Waist' },
      { key: 'seat', label: 'Seat / Hip' },
      { key: 'rise', label: 'Front Rise' },
      { key: 'thigh', label: 'Thigh' },
      { key: 'inseam', label: 'Inseam' },
    ],
    rows: [
      {
        size: 'S',
        bodyRangeIn: [29, 31],
        measurementsIn: { waist: 30.5, seat: 39.5, rise: 11.25, thigh: 24.0, inseam: 31.5 },
      },
      {
        size: 'M',
        bodyRangeIn: [31, 33],
        measurementsIn: { waist: 32.5, seat: 41.5, rise: 11.75, thigh: 25.0, inseam: 32.0 },
      },
      {
        size: 'L',
        bodyRangeIn: [33, 35],
        measurementsIn: { waist: 34.5, seat: 43.5, rise: 12.25, thigh: 26.25, inseam: 32.5 },
      },
      {
        size: 'XL',
        bodyRangeIn: [35, 37],
        measurementsIn: { waist: 36.5, seat: 45.5, rise: 12.75, thigh: 27.5, inseam: 33.0 },
      },
    ],
    howToMeasure: [
      {
        title: 'Natural Waist',
        guide: 'Measure around your waist just below the navel where tailored trousers comfortably sit.',
      },
      {
        title: 'Seat / Hip',
        guide: 'Stand with feet together and measure around the fullest part of the hips.',
      },
      {
        title: 'Inseam',
        guide: 'Measure down the inside leg from the crotch seam to the top of your dress shoe for a clean single break.',
      },
    ],
  },
};

function mapCategoryToGroup(category?: CategoryId): SizeChartGroup {
  if (category === 'overcoats') return 'overcoats';
  if (category === 'shirts') return 'shirts';
  if (
    category === 'trousers' ||
    category === 'relaxed-trousers' ||
    category === 'tailored-trousers'
  ) {
    return 'trousers';
  }
  return 'knitwear';
}

function formatMeasure(inches: number, unit: 'in' | 'cm'): string {
  if (unit === 'in') {
    return `${inches % 1 === 0 ? inches.toFixed(0) : inches.toFixed(2).replace(/0$/, '')}"`;
  }
  return `${(inches * 2.54).toFixed(1)} cm`;
}

function formatRange(range: [number, number], unit: 'in' | 'cm'): string {
  if (unit === 'in') return `${range[0]}–${range[1]}"`;
  return `${Math.round(range[0] * 2.54)}–${Math.round(range[1] * 2.54)} cm`;
}

type FitPreference = 'tailored' | 'atelier' | 'relaxed';

export function SizeGuideModal({
  open,
  initialCategory,
  canApplySize = false,
  onApplySize,
  onBookConsultation,
  onClose,
}: SizeGuideModalProps) {
  const [group, setGroup] = useState<SizeChartGroup>(() =>
    mapCategoryToGroup(initialCategory)
  );
  const [unit, setUnit] = useState<'in' | 'cm'>('in');
  const [activeTab, setActiveTab] = useState<'chart' | 'finder'>('chart');
  const [highlightedSize, setHighlightedSize] = useState<'S' | 'M' | 'L' | 'XL'>('M');

  // Patron Fit Recommender inputs
  const [heightCm, setHeightCm] = useState<number>(178);
  const [weightKg, setWeightKg] = useState<number>(75);
  const [chestIn, setChestIn] = useState<number>(39.5);
  const [waistIn, setWaistIn] = useState<number>(32.5);
  const [fitPreference, setFitPreference] = useState<FitPreference>('atelier');

  useEffect(() => {
    if (open) {
      setGroup(mapCategoryToGroup(initialCategory));
    }
  }, [initialCategory, open]);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, open]);

  const chart = CHARTS[group];

  // Live Fit Recommendation engine tailored to Casa Cimelio garment blocks
  const recommendation = useMemo(() => {
    const prefShift =
      fitPreference === 'tailored' ? -0.6 : fitPreference === 'relaxed' ? 0.8 : 0;

    if (group === 'trousers') {
      const effectiveWaist = waistIn + prefShift * 0.6;
      const tallInseam = heightCm >= 186;
      const petiteInseam = heightCm <= 167;

      let baseSize: 'S' | 'M' | 'L' | 'XL' = 'M';
      if (effectiveWaist < 30.75) baseSize = 'S';
      else if (effectiveWaist < 32.75) baseSize = 'M';
      else if (effectiveWaist < 34.75) baseSize = 'L';
      else baseSize = 'XL';

      const suggestMTM =
        effectiveWaist < 28.5 ||
        effectiveWaist > 37.5 ||
        tallInseam ||
        petiteInseam;

      const headlineSize = suggestMTM ? 'Made-to-Measure' : baseSize;
      const reason = suggestMTM
        ? effectiveWaist < 28.5 || effectiveWaist > 37.5
          ? `Your natural waist (${formatMeasure(waistIn, unit)}) sits outside our standard ready blocks. Made-to-Measure cuts the waistband and seat to your exact proportions.`
          : `Size ${baseSize} matches your waist, while your height (${heightCm} cm) benefits from Made-to-Measure inseam and rise tailoring for a clean shoe break.`
        : `Size ${baseSize} aligns cleanly with your ${formatMeasure(waistIn, unit)} natural waist in our ${
            fitPreference === 'tailored'
              ? 'closer tailored'
              : fitPreference === 'relaxed'
                ? 'relaxed'
                : 'balanced Atelier'
          } flannel cut.`;

      return {
        size: headlineSize,
        nearestStandard: baseSize,
        reason,
        atelierNote:
          'Every Savile Flannel Trouser is cut after ordering with 2 inches of interior seam allowance for effortless future adjustments.',
      };
    }

    // Upper-body garments (Overcoats, Knitwear, Shirts)
    const effectiveChest = chestIn + prefShift;
    const tallSleeves = heightCm >= 188;
    const shorterSleeves = heightCm <= 165;
    const athleticDrop = chestIn - waistIn >= 9;

    let baseSize: 'S' | 'M' | 'L' | 'XL' = 'M';
    if (effectiveChest < 37.75) baseSize = 'S';
    else if (effectiveChest < 39.75) baseSize = 'M';
    else if (effectiveChest < 41.75) baseSize = 'L';
    else baseSize = 'XL';

    const suggestMTM =
      effectiveChest < 35.5 ||
      effectiveChest > 44.5 ||
      tallSleeves ||
      shorterSleeves ||
      (group === 'shirts' && athleticDrop);

    const headlineSize = suggestMTM ? 'Made-to-Measure' : baseSize;
    let reason: string;

    if (effectiveChest < 35.5 || effectiveChest > 44.5) {
      reason = `Your chest measurement (${formatMeasure(chestIn, unit)}) falls outside our S–XL blocks. Selecting Made-to-Measure lets our pattern cutter draft the shoulders and torso specifically for you.`;
    } else if (tallSleeves || shorterSleeves) {
      reason = `Size ${baseSize} matches your chest (${formatMeasure(chestIn, unit)}), while your height (${heightCm} cm) makes Made-to-Measure ideal for exact sleeve and back length balance.`;
    } else if (group === 'shirts' && athleticDrop) {
      reason = `Size ${baseSize} fits your chest cleanly, and Made-to-Measure will taper the waist for your ${formatMeasure(chestIn - waistIn, unit)} chest-to-waist drop with zero billowing.`;
    } else if (group === 'overcoats') {
      reason = `Size ${baseSize} fits your ${formatMeasure(chestIn, unit)} chest with structured shoulder poise and 4.5 in of room to layer comfortably over winter knitwear.`;
    } else if (group === 'shirts') {
      reason = `Size ${baseSize} balances your ${formatMeasure(chestIn, unit)} chest and ${weightKg} kg frame in our 2-ply diagonal twill cut.`;
    } else {
      reason = `Size ${baseSize} matches your ${formatMeasure(chestIn, unit)} chest with natural fine-gauge spring and clean layering drape.`;
    }

    return {
      size: headlineSize,
      nearestStandard: baseSize,
      reason,
      atelierNote:
        fitPreference === 'relaxed'
          ? 'Relaxed preference factored in—gives extra drape through the chest and shoulder line.'
          : fitPreference === 'tailored'
            ? 'Close-tailored preference factored in—follows the shoulder and torso neatly without pulling.'
            : 'Balanced Casa Cimelio house proportion—structured through the shoulder with effortless ease.',
    };
  }, [chestIn, fitPreference, group, heightCm, unit, waistIn, weightKg]);

  const heightFeetInches = useMemo(() => {
    const totalInches = Math.round(heightCm / 2.54);
    const ft = Math.floor(totalInches / 12);
    const rem = totalInches % 12;
    return `${ft}'${rem}"`;
  }, [heightCm]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="size-guide-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          className="fixed inset-0 z-[60] bg-primary/45 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-6"
          onClick={onClose}
          role="dialog"
          aria-modal="true"
          aria-label="Casa Cimelio Interactive Size Guide & Fit Recommender"
        >
          <motion.div
            key="size-guide-panel"
            initial={{ opacity: 0, y: 18, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.98 }}
            transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl bg-surface border border-outline-variant rounded-t-2xl sm:rounded-md shadow-2xl flex flex-col max-h-[92vh] overflow-hidden"
          >
            {/* Header */}
            <div className="px-5 sm:px-8 pt-5 sm:pt-6 pb-4 border-b border-outline-variant flex items-start justify-between gap-4 shrink-0">
              <div>
                <span className="font-label text-[10.5px] font-semibold uppercase tracking-[1.4px] text-secondary">
                  Atelier Pattern Architecture
                </span>
                <h2 className="font-display text-[28px] sm:text-[36px] leading-[1.08] font-medium text-on-surface mt-1">
                  Size Guide &amp; Fit Finder
                </h2>
                <p className="font-body text-[13px] sm:text-[14px] text-on-surface-variant mt-1">
                  Garment measurement charts in inches or centimetres, plus a tailored size recommendation for every silhouette.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close size guide"
                className="inline-flex items-center justify-center w-9 h-9 rounded-full border border-outline-variant text-on-surface hover:border-primary transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Category Bar + View Mode & Unit Controls */}
            <div className="px-5 sm:px-8 py-3.5 border-b border-outline-variant/80 flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="flex flex-wrap items-center gap-1.5">
                {(['overcoats', 'knitwear', 'shirts', 'trousers'] as SizeChartGroup[]).map(
                  (id) => {
                    const active = group === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setGroup(id)}
                        className={`rounded-full px-3.5 py-1.5 font-label text-[10.5px] font-semibold uppercase tracking-[0.9px] transition-colors cursor-pointer ${
                          active
                            ? 'bg-primary text-on-primary'
                            : 'border border-outline-variant text-on-surface-variant hover:border-primary hover:text-on-surface'
                        }`}
                      >
                        {CHARTS[id].label}
                      </button>
                    );
                  }
                )}
              </div>

              <div className="flex items-center gap-2">
                {/* Mode Toggle */}
                <div className="inline-flex items-center rounded-full border border-outline-variant bg-surface-container-low p-0.5">
                  <button
                    type="button"
                    onClick={() => setActiveTab('chart')}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-label text-[10px] font-semibold uppercase tracking-[0.9px] transition-colors cursor-pointer ${
                      activeTab === 'chart'
                        ? 'bg-primary text-on-primary'
                        : 'text-on-surface-variant hover:text-on-surface'
                    }`}
                  >
                    <Ruler className="w-3 h-3" aria-hidden="true" />
                    <span>Charts</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('finder')}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-label text-[10px] font-semibold uppercase tracking-[0.9px] transition-colors cursor-pointer ${
                      activeTab === 'finder'
                        ? 'bg-primary text-on-primary'
                        : 'text-on-surface-variant hover:text-on-surface'
                    }`}
                  >
                    <SlidersHorizontal className="w-3 h-3" aria-hidden="true" />
                    <span>Fit Finder</span>
                  </button>
                </div>

                {/* IN / CM Toggle */}
                <div
                  className="inline-flex items-center rounded-full border border-outline-variant bg-surface-container-low p-0.5"
                  role="group"
                  aria-label="Measurement units"
                >
                  {(['in', 'cm'] as const).map((u) => (
                    <button
                      key={u}
                      type="button"
                      onClick={() => setUnit(u)}
                      className={`rounded-full px-2.5 py-1 font-label text-[10px] font-semibold uppercase tracking-[0.9px] transition-colors cursor-pointer ${
                        unit === u
                          ? 'bg-secondary text-on-secondary'
                          : 'text-on-surface-variant hover:text-on-surface'
                      }`}
                    >
                      {u}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto px-5 sm:px-8 py-6">
              {activeTab === 'chart' ? (
                <div className="flex flex-col gap-6">
                  {/* Chart Context */}
                  <div className="flex flex-col gap-1">
                    <span className="font-label text-[10.5px] font-semibold uppercase tracking-[1.2px] text-secondary">
                      {chart.garmentsNote}
                    </span>
                    <p className="font-body text-[13.5px] leading-[21px] text-on-surface-variant max-w-2xl">
                      {chart.easeNote}
                    </p>
                  </div>

                  {/* Measurement Table */}
                  <div className="overflow-x-auto border-y border-outline-variant">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-outline-variant/80">
                          <th className="py-3 pr-4 font-label text-[10px] font-semibold uppercase tracking-[1.2px] text-on-surface-variant">
                            Size
                          </th>
                          <th className="py-3 px-3 font-label text-[10px] font-semibold uppercase tracking-[1.2px] text-on-surface-variant whitespace-nowrap">
                            Body {chart.primaryMeasureLabel}
                          </th>
                          {chart.columns.map((col) => (
                            <th
                              key={col.key}
                              className="py-3 px-3 font-label text-[10px] font-semibold uppercase tracking-[1.2px] text-on-surface-variant whitespace-nowrap"
                            >
                              {col.label}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-outline-variant/60">
                        {chart.rows.map((row) => {
                          const isSelected = highlightedSize === row.size;
                          const isRec = recommendation.nearestStandard === row.size;
                          return (
                            <tr
                              key={row.size}
                              onClick={() => setHighlightedSize(row.size)}
                              className={`transition-colors cursor-pointer ${
                                isSelected
                                  ? 'bg-surface-container-low'
                                  : 'hover:bg-surface-container-low/60'
                              }`}
                            >
                              <td className="py-3.5 pr-4 whitespace-nowrap">
                                <div className="inline-flex items-center gap-2">
                                  <span
                                    className={`inline-flex items-center justify-center w-7 h-7 rounded-full font-label text-[11px] font-semibold ${
                                      isSelected
                                        ? 'bg-primary text-on-primary'
                                        : 'border border-outline-variant text-on-surface'
                                    }`}
                                  >
                                    {row.size}
                                  </span>
                                  {isRec && (
                                    <span className="font-label text-[9.5px] font-semibold uppercase tracking-[1px] text-secondary">
                                      Your Match
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="py-3.5 px-3 font-body text-[13.5px] font-medium text-secondary tabular-nums whitespace-nowrap">
                                {formatRange(row.bodyRangeIn, unit)}
                              </td>
                              {chart.columns.map((col) => (
                                <td
                                  key={col.key}
                                  className="py-3.5 px-3 font-body text-[13.5px] text-on-surface tabular-nums whitespace-nowrap"
                                >
                                  {formatMeasure(row.measurementsIn[col.key], unit)}
                                </td>
                              ))}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Quick Prompt to Fit Finder */}
                  <div className="flex flex-wrap items-center justify-between gap-3 py-1">
                    <p className="font-body text-[13px] text-on-surface-variant">
                      Between two sizes or prefer custom sleeve/inseam balance?
                    </p>
                    <button
                      type="button"
                      onClick={() => setActiveTab('finder')}
                      className="inline-flex items-center gap-1.5 font-label text-[11px] font-semibold uppercase tracking-[1px] text-secondary hover:text-primary underline underline-offset-4 cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Calculate my exact fit</span>
                    </button>
                  </div>

                  {/* How to Measure Guide */}
                  <div className="border-t border-outline-variant/80 pt-5">
                    <span className="inline-flex items-center gap-1.5 font-label text-[10.5px] font-semibold uppercase tracking-[1.2px] text-secondary pb-3">
                      <Compass className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>How to Measure · {chart.label}</span>
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
                      {chart.howToMeasure.map((step) => (
                        <div key={step.title} className="flex flex-col gap-1">
                          <h4 className="font-headline text-[17px] font-semibold text-on-surface">
                            {step.title}
                          </h4>
                          <p className="font-body text-[13px] leading-[20px] text-on-surface-variant">
                            {step.guide}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                /* INTERACTIVE FIT RECOMMENDER */
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
                  {/* Left: Patron Measurements Input Sliders */}
                  <div className="lg:col-span-7 flex flex-col gap-5">
                    <div>
                      <span className="font-label text-[10.5px] font-semibold uppercase tracking-[1.2px] text-secondary">
                        Step 1 · Your Proportions
                      </span>
                      <p className="font-body text-[13px] text-on-surface-variant mt-0.5">
                        Adjust your measurements below for a tailored {chart.label.toLowerCase()} recommendation.
                      </p>
                    </div>

                    {/* Primary Measure (Chest or Waist) */}
                    {group === 'trousers' ? (
                      <div className="flex flex-col gap-2">
                        <div className="flex items-baseline justify-between">
                          <label
                            htmlFor="fit-waist"
                            className="font-label text-[11px] font-semibold uppercase tracking-[1.1px] text-on-surface"
                          >
                            Natural Waist
                          </label>
                          <span className="font-body text-[14px] font-semibold text-secondary tabular-nums">
                            {formatMeasure(waistIn, unit)}
                          </span>
                        </div>
                        <input
                          id="fit-waist"
                          type="range"
                          min={27}
                          max={40}
                          step={0.5}
                          value={waistIn}
                          onChange={(e) => setWaistIn(parseFloat(e.target.value))}
                          className="w-full accent-[#311114] cursor-pointer"
                        />
                        <div className="flex justify-between font-label text-[10px] text-on-surface-variant tabular-nums">
                          <span>{formatMeasure(27, unit)}</span>
                          <span>{formatMeasure(33.5, unit)}</span>
                          <span>{formatMeasure(40, unit)}</span>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-col gap-2">
                        <div className="flex items-baseline justify-between">
                          <label
                            htmlFor="fit-chest"
                            className="font-label text-[11px] font-semibold uppercase tracking-[1.1px] text-on-surface"
                          >
                            Chest Circumference
                          </label>
                          <span className="font-body text-[14px] font-semibold text-secondary tabular-nums">
                            {formatMeasure(chestIn, unit)}
                          </span>
                        </div>
                        <input
                          id="fit-chest"
                          type="range"
                          min={34}
                          max={47}
                          step={0.5}
                          value={chestIn}
                          onChange={(e) => setChestIn(parseFloat(e.target.value))}
                          className="w-full accent-[#311114] cursor-pointer"
                        />
                        <div className="flex justify-between font-label text-[10px] text-on-surface-variant tabular-nums">
                          <span>{formatMeasure(34, unit)}</span>
                          <span>{formatMeasure(40.5, unit)}</span>
                          <span>{formatMeasure(47, unit)}</span>
                        </div>
                      </div>
                    )}

                    {/* Height & Weight */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                      <div className="flex flex-col gap-2">
                        <div className="flex items-baseline justify-between">
                          <label
                            htmlFor="fit-height"
                            className="font-label text-[11px] font-semibold uppercase tracking-[1.1px] text-on-surface"
                          >
                            Height
                          </label>
                          <span className="font-body text-[13.5px] font-semibold text-secondary tabular-nums">
                            {unit === 'cm' ? `${heightCm} cm` : `${heightFeetInches} (${heightCm} cm)`}
                          </span>
                        </div>
                        <input
                          id="fit-height"
                          type="range"
                          min={158}
                          max={200}
                          step={1}
                          value={heightCm}
                          onChange={(e) => setHeightCm(parseInt(e.target.value, 10))}
                          className="w-full accent-[#311114] cursor-pointer"
                        />
                      </div>

                      <div className="flex flex-col gap-2">
                        <div className="flex items-baseline justify-between">
                          <label
                            htmlFor="fit-weight"
                            className="font-label text-[11px] font-semibold uppercase tracking-[1.1px] text-on-surface"
                          >
                            Weight
                          </label>
                          <span className="font-body text-[13.5px] font-semibold text-secondary tabular-nums">
                            {unit === 'cm'
                              ? `${weightKg} kg`
                              : `${Math.round(weightKg * 2.2046)} lbs (${weightKg} kg)`}
                          </span>
                        </div>
                        <input
                          id="fit-weight"
                          type="range"
                          min={52}
                          max={115}
                          step={1}
                          value={weightKg}
                          onChange={(e) => setWeightKg(parseInt(e.target.value, 10))}
                          className="w-full accent-[#311114] cursor-pointer"
                        />
                      </div>
                    </div>

                    {/* Preferred Silhouette */}
                    <div className="flex flex-col gap-2 pt-1">
                      <span className="font-label text-[11px] font-semibold uppercase tracking-[1.1px] text-on-surface">
                        Preferred Silhouette
                      </span>
                      <div className="grid grid-cols-3 gap-2">
                        {(
                          [
                            { id: 'tailored', label: 'Close Tailored' },
                            { id: 'atelier', label: 'Atelier Standard' },
                            { id: 'relaxed', label: 'Relaxed Layering' },
                          ] as const
                        ).map((opt) => {
                          const active = fitPreference === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => setFitPreference(opt.id)}
                              className={`rounded-full px-3 py-2 font-label text-[10.5px] font-semibold uppercase tracking-[0.8px] transition-colors cursor-pointer text-center ${
                                active
                                  ? 'bg-primary text-on-primary'
                                  : 'border border-outline-variant bg-surface-container-low text-on-surface-variant hover:border-primary hover:text-on-surface'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {/* Right: Live Recommendation Card */}
                  <div className="lg:col-span-5 border-t lg:border-t-0 lg:border-l border-outline-variant pt-5 lg:pt-0 lg:pl-7 flex flex-col gap-4">
                    <div>
                      <span className="font-label text-[10px] font-semibold uppercase tracking-[1.3px] text-secondary">
                        Recommended Pattern · {chart.label}
                      </span>
                      <div className="flex items-baseline gap-3 mt-1.5">
                        <span className="font-display text-[42px] leading-[1] font-medium text-on-surface">
                          {recommendation.size}
                        </span>
                        {recommendation.size === 'Made-to-Measure' && (
                          <span className="font-label text-[10.5px] font-semibold uppercase tracking-[1px] text-secondary">
                            Base block {recommendation.nearestStandard}
                          </span>
                        )}
                      </div>
                    </div>

                    <p className="font-body text-[13.5px] leading-[21px] text-on-surface">
                      {recommendation.reason}
                    </p>

                    <p className="font-body text-[12.5px] leading-[19px] text-on-surface-variant border-t border-outline-variant/75 pt-3">
                      {recommendation.atelierNote}
                    </p>

                    <div className="flex flex-col gap-2 pt-1">
                      {canApplySize && onApplySize && (
                        <button
                          type="button"
                          onClick={() => {
                            onApplySize(recommendation.size);
                            onClose();
                          }}
                          className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-primary text-on-primary px-5 py-3 font-label text-[11.5px] font-semibold uppercase tracking-[0.9px] hover:bg-secondary transition-colors cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Apply {recommendation.size} to Piece</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          setHighlightedSize(recommendation.nearestStandard);
                          setActiveTab('chart');
                        }}
                        className="w-full inline-flex items-center justify-center gap-1.5 rounded-full border border-outline-variant bg-surface-container-low px-4 py-2.5 font-label text-[11px] font-semibold uppercase tracking-[0.9px] text-on-surface hover:border-primary transition-colors cursor-pointer"
                      >
                        <Ruler className="w-3.5 h-3.5 text-secondary" aria-hidden="true" />
                        <span>Inspect Size {recommendation.nearestStandard} Measurements</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="px-5 sm:px-8 py-4 border-t border-outline-variant bg-surface flex flex-wrap items-center justify-between gap-3 shrink-0">
              <span className="font-body text-[12.5px] text-on-surface-variant">
                Every Casa Cimelio garment is cut after ordering—custom Made-to-Measure specs are always welcome.
              </span>

              <div className="flex items-center gap-2.5">
                {onBookConsultation && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onBookConsultation();
                    }}
                    className="inline-flex items-center gap-1.5 font-label text-[11px] font-semibold uppercase tracking-[1px] text-secondary hover:text-primary underline underline-offset-4 cursor-pointer whitespace-nowrap"
                  >
                    <span>Book Private Fitting</span>
                    <ArrowRight className="w-3 h-3" aria-hidden="true" />
                  </button>
                )}

                {canApplySize && onApplySize && activeTab === 'chart' && (
                  <button
                    type="button"
                    onClick={() => {
                      onApplySize(highlightedSize);
                      onClose();
                    }}
                    className="inline-flex items-center gap-2 rounded-full bg-primary text-on-primary px-5 py-2.5 font-label text-[11.5px] font-semibold uppercase tracking-[0.9px] hover:bg-secondary transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <span>Select Size {highlightedSize}</span>
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
