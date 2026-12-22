import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Archive,
  ArrowRight,
  Check,
  Download,
  Droplets,
  Flame,
  ShieldCheck,
  Sparkles,
  Sun,
  Wind,
  X,
} from 'lucide-react';
import type { FabricBolt } from '../data/catalog';
import { useCatalog } from '../lib/catalog';

interface FabricCareGuideModalProps {
  open: boolean;
  initialFabricId?: string | null;
  onClose: () => void;
  onCommission: (bolt: FabricBolt) => void;
}

interface ClothCareProtocol {
  afterWear: string;
  cleaning: string;
  drying: string;
  steaming: string;
  surfaceCare: string;
  storage: string;
  avoid: string[];
}

const CARE_PROTOCOLS: Record<string, ClothCareProtocol> = {
  'wool-silk-cashmere': {
    afterWear:
      'Rest flat for 24 hours between wears so the merino spring and upright roll-neck collar recover naturally.',
    cleaning:
      'Air out after most wears. When needed, hand wash in cool water (under 25°C) with a pH-neutral wool-and-silk detergent, or entrust to a specialist dry cleaner.',
    drying:
      'Never wring. Press excess moisture gently in a clean cotton towel, reshape collar and cuffs, and dry flat away from direct sunlight.',
    steaming:
      'Use light vertical steam held 3–4 cm off the knit to refresh drape and release travel creases; avoid direct iron contact on the silk sheen.',
    surfaceCare:
      'Low-pilling blend—if minor surface fuzz appears at friction points, glide a fine cedar knit comb gently in one direction after resting.',
    storage:
      'Always store folded (never hung) on an open shelf or in a breathable cotton pouch with red cedar.',
    avoid: ['Wire or thin hangers', 'Tumble drying or wringing', 'Direct hot iron plates'],
  },
  'merino-silk': {
    afterWear:
      'Naturally odour-resistant and temperature-regulating—simply air on a clean flat surface overnight after wear.',
    cleaning:
      'Cool hand wash in mild silk-safe wash without soaking longer than 5 minutes, or specialist gentle dry clean.',
    drying:
      'Roll inside a dry white towel to blot water, then lay flat on a mesh rack out of direct sun to protect the liquid lustre.',
    steaming:
      'Gentle vertical steam restores the sleek drape under tailored jackets; press only on silk setting through a damp cloth if needed.',
    surfaceCare:
      'Zero-fuzz finish needs minimal upkeep; keep watch clasps, cufflinks, and rough jacket linings clear of snags.',
    storage:
      'Fold neatly with acid-free tissue between creases to prevent shoulder impressions.',
    avoid: ['Enzyme or bleach detergents', 'Hanging while damp or in storage', 'Direct perfume spray on silk fibers'],
  },
  'extra-fine-merino': {
    afterWear:
      'Allow 24 hours of airflow between wears; 17.5–19.5 micron merino naturally releases creases and odour overnight.',
    cleaning:
      'Cool hand wash or delicate wool cycle inside a mesh laundry bag using wool-specific wash; engineered to snap cleanly back into shape after washing.',
    drying:
      'Support the full weight of the wet knit when lifting, blot in a towel, smooth ribs into alignment, and dry flat.',
    steaming:
      'Light steam refreshes ribbed collars and hems without flattening the stitch structure.',
    surfaceCare:
      'Brush lightly with a soft cashmere brush to lift dust before folding away.',
    storage:
      'Store folded in a cool, dry wardrobe with cedar wood or dried lavender sachets.',
    avoid: ['Warm or hot wash cycles', 'Tumble dryers', 'Hanging knitwear on coat hangers'],
  },
  'merino-cashmere': {
    afterWear:
      'Rest for 24–48 hours between wears so the plush cashmere halo and structured knit polo collar keep their loft.',
    cleaning:
      'Wash sparingly—every 5–7 wears—by cool hand wash with gentle cashmere shampoo, or dry clean with a trusted tailor.',
    drying:
      'Gently squeeze (never twist) in a thick towel, reshape the polo collar or quarter-zip placket, and dry flat.',
    steaming:
      'Hold a steamer gently over the knit to revive its cosy matte halo; avoid heavy pressing that flattens the plush hand.',
    surfaceCare:
      'Soft surface halo is natural to cashmere—remove any stray pills gently by hand or with a fine knit comb after airing.',
    storage:
      'Fold flat in breathable cotton storage bags with natural cedar blocks during warmer months.',
    avoid: ['Frequent washing', 'Abrasive shoulder bags over the knit', 'Sealed plastic storage bags'],
  },
  'giza-sea-island-twill': {
    afterWear:
      'Unbutton collar and cuffs and hang on a smooth wooden shirt hanger immediately after wear to let diagonal twill creases relax.',
    cleaning:
      'Gentle cool-to-warm wash (30°C) with mild liquid detergent, turned inside out with collar stays removed.',
    drying:
      'Remove promptly at the end of a low spin, smooth placket and collar by hand, and line dry in shade.',
    steaming:
      'Press while slightly damp on medium-high cotton steam—focus on collar points, placket, and cuffs to preserve the subtle sheen.',
    surfaceCare:
      'Treat collar lines promptly with mild soap before washing rather than harsh stain removers.',
    storage:
      'Hang with top button fastened on contoured wooden hangers with breathing space between shirts.',
    avoid: ['Chlorine bleach or optical brighteners', 'High-heat tumble drying', 'Stiff commercial starch'],
  },
  'worsted-wool-flannel': {
    afterWear:
      'Empty pockets completely and hang inverted from the cuffs on a clamped trouser hanger so gravity restores the clean leg drape.',
    cleaning:
      'Dry clean only, sparingly (typically once or twice a winter season) to protect natural lanolin in the 320–380 GSM worsted wool.',
    drying:
      'If caught in light rain or mist, hang in an airy room away from heaters and brush once completely dry.',
    steaming:
      'Steam lightly to lift surface wrinkles; to maintain the razor-sharp front crease, press only through a damp cotton press cloth.',
    surfaceCare:
      'Brush downwards after wear with a soft natural-bristle garment brush to lift surface dust and keep the brushed flannel nap fresh.',
    storage:
      'Hang full-length on clamped cedar trouser hangers inside breathable cotton covers for off-season storage.',
    avoid: ['Machine washing or home soaking', 'Bare iron contact (causes shine)', 'Over-cleaning'],
  },
  'wool-cashmere-overcoat': {
    afterWear:
      'Always rest on a wide, contoured shoulder coat hanger so the 500–600 GSM cloth holds its sharp tailored shoulder line and lapels.',
    cleaning:
      'Specialist dry clean once at the end of the winter season before storing; spot-clean minor marks gently with cool water and a clean cloth.',
    drying:
      'Allow damp coats to dry naturally at room temperature with generous airflow—never near radiators or direct sun.',
    steaming:
      'Refresh vertically with gentle steam to relax travel folds and revive the velvety, windproof nap without flattening the lapel roll.',
    surfaceCare:
      'Brush top-to-bottom along the nap after wearing with a soft boar-bristle coat brush to remove dust and keep fibers aligned.',
    storage:
      'Store off-season in a breathable cotton garment bag with fresh cedar wood; avoid tight wardrobe compression.',
    avoid: ['Thin wire hangers', 'Dry cleaning too frequently', 'Plastic dry-cleaner sleeves during storage'],
  },
};

const ATELIER_RITUALS = [
  {
    icon: Wind,
    title: 'Rest Between Wears',
    body: 'Natural wool, cashmere, and silk fibers carry memory. Resting a garment for 24–48 hours lets moisture evaporate and yarns spring back to their tailored shape.',
  },
  {
    icon: Sparkles,
    title: 'Brush Before Cleaning',
    body: 'Most winter tailoring and flannel pieces need a soft natural-bristle brush and fresh air far more often than dry cleaning—preserving fiber oils and colour depth.',
  },
  {
    icon: Flame,
    title: 'Steam Over Heavy Ironing',
    body: 'Vertical steam relaxes wrinkles without crushing plush knitwear halos or leaving shine on worsted wool. Whenever pressing is needed, always use a clean cotton press cloth.',
  },
  {
    icon: Archive,
    title: 'Breathable Seasonal Storage',
    body: 'Clean pieces thoroughly before monsoon or summer storage. Keep them in breathable cotton covers—never sealed plastic—paired with natural red cedar blocks.',
  },
];

function buildCareCardText(bolt: FabricBolt, protocol: ClothCareProtocol): string {
  const rule = '============================================================';
  const thin = '------------------------------------------------------------';
  return [
    rule,
    'CASA CIMELIO — PATRON FABRIC CARE GUIDE',
    rule,
    `Cloth:          ${bolt.boltNumber} · ${bolt.name}`,
    `Composition:    ${bolt.composition}`,
    `Weight (GSM):   ${bolt.weight}`,
    `Structure:      ${bolt.weave}`,
    `Mill Care Tag:  ${bolt.care}`,
    thin,
    'AFTER WEARING',
    protocol.afterWear,
    '',
    'CLEANING & WASHING',
    protocol.cleaning,
    '',
    'DRYING & RESHAPING',
    protocol.drying,
    '',
    'STEAMING & PRESSING',
    protocol.steaming,
    '',
    'SURFACE & NAP CARE',
    protocol.surfaceCare,
    '',
    'SEASONAL STORAGE',
    protocol.storage,
    '',
    'AVOID',
    ...protocol.avoid.map((item) => `• ${item}`),
    thin,
    'Note: Above guidance reflects Casa Cimelio atelier standards.',
    'Final garment-specific mill care tags are confirmed at dispatch.',
    rule,
  ].join('\n');
}

export function FabricCareGuideModal({
  open,
  initialFabricId,
  onClose,
  onCommission,
}: FabricCareGuideModalProps) {
  const { fabrics: FABRIC_BOLTS } = useCatalog();
  const firstBoltId = FABRIC_BOLTS[0]?.id ?? 'rituals';
  const [selectedTab, setSelectedTab] = useState<string>(
    initialFabricId || firstBoltId
  );
  const [downloaded, setDownloaded] = useState(false);

  useEffect(() => {
    if (open) {
      setSelectedTab(initialFabricId || firstBoltId);
      setDownloaded(false);
    }
  }, [initialFabricId, open, firstBoltId]);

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

  const activeBolt =
    selectedTab === 'rituals'
      ? null
      : FABRIC_BOLTS.find((b) => b.id === selectedTab) || FABRIC_BOLTS[0] || null;
  const activeProtocol = activeBolt
    ? CARE_PROTOCOLS[activeBolt.id] || CARE_PROTOCOLS['wool-silk-cashmere']
    : null;

  const handleDownloadCareCard = () => {
    if (!activeBolt || !activeProtocol) return;
    const text = buildCareCardText(activeBolt, activeProtocol);
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `casa-cimelio-care-${activeBolt.slug}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    setDownloaded(true);
    window.setTimeout(() => setDownloaded(false), 2200);
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="fabric-care-guide-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          className="fixed inset-0 z-50 bg-primary/45 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-6"
          onClick={onClose}
          role="dialog"
          aria-modal="true"
          aria-label="Casa Cimelio Patron Fabric Care Guide"
        >
          <motion.div
            key="fabric-care-guide-panel"
            initial={{ opacity: 0, y: 16, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.98 }}
            transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl bg-surface border border-outline-variant rounded-t-2xl sm:rounded-md shadow-2xl flex flex-col max-h-[90vh] overflow-hidden"
          >
            {/* Header */}
            <div className="px-5 sm:px-8 pt-5 sm:pt-6 pb-4 border-b border-outline-variant flex items-start justify-between gap-4 shrink-0">
              <div>
                <span className="font-label text-[10.5px] font-semibold uppercase tracking-[1.4px] text-secondary">
                  Patron Instructions · Care &amp; Longevity
                </span>
                <h2 className="font-display text-[28px] sm:text-[36px] leading-[1.08] font-medium text-on-surface mt-1">
                  The Fabric Care Guide
                </h2>
                <p className="font-body text-[13px] sm:text-[14px] text-on-surface-variant mt-1 max-w-xl">
                  Proper resting, brushing, and seasonal storage keep natural wool, cashmere, silk, and 2-ply cotton wearing effortlessly for decades.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close fabric care guide"
                className="inline-flex items-center justify-center w-9 h-9 rounded-full border border-outline-variant text-on-surface hover:border-primary transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Cloth Selector Tabs */}
            <div className="px-5 sm:px-8 py-3 border-b border-outline-variant/80 overflow-x-auto shrink-0">
              <div className="flex items-center gap-1.5 min-w-max">
                {FABRIC_BOLTS.map((bolt) => {
                  const selected = selectedTab === bolt.id;
                  return (
                    <button
                      key={bolt.id}
                      type="button"
                      onClick={() => {
                        setSelectedTab(bolt.id);
                        setDownloaded(false);
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 font-label text-[10.5px] font-semibold uppercase tracking-[0.9px] transition-colors cursor-pointer whitespace-nowrap ${
                        selected
                          ? 'bg-primary text-on-primary'
                          : 'border border-outline-variant text-on-surface-variant hover:border-primary hover:text-on-surface'
                      }`}
                    >
                      <span className="tabular-nums opacity-75">{bolt.boltNumber}</span>
                      <span>{bolt.name}</span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => {
                    setSelectedTab('rituals');
                    setDownloaded(false);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 font-label text-[10.5px] font-semibold uppercase tracking-[0.9px] transition-colors cursor-pointer whitespace-nowrap ${
                    selectedTab === 'rituals'
                      ? 'bg-secondary text-on-secondary'
                      : 'border border-outline-variant text-secondary hover:border-secondary'
                  }`}
                >
                  <span>Atelier Rituals</span>
                </button>
              </div>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto px-5 sm:px-8 py-6">
              {selectedTab === 'rituals' || !activeBolt || !activeProtocol ? (
                <div className="flex flex-col gap-6">
                  <div>
                    <span className="font-label text-[10.5px] font-semibold uppercase tracking-[1.3px] text-secondary">
                      House Principles
                    </span>
                    <h3 className="font-display text-[26px] sm:text-[32px] leading-[1.12] font-medium text-on-surface mt-1">
                      Four habits that double the life of fine cloth.
                    </h3>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-6 border-t border-outline-variant/80 pt-5">
                    {ATELIER_RITUALS.map((ritual) => {
                      const Icon = ritual.icon;
                      return (
                        <div key={ritual.title} className="flex flex-col gap-2">
                          <div className="flex items-center gap-2 text-secondary">
                            <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                            <h4 className="font-headline text-[19px] font-semibold text-on-surface">
                              {ritual.title}
                            </h4>
                          </div>
                          <p className="font-body text-[13.5px] leading-[22px] text-on-surface-variant">
                            {ritual.body}
                          </p>
                        </div>
                      );
                    })}
                  </div>

                  <div className="border-t border-outline-variant/80 pt-5 flex flex-col gap-2">
                    <span className="font-label text-[10.5px] font-semibold uppercase tracking-[1.2px] text-secondary">
                      Atelier Pressing &amp; Refresh Service
                    </span>
                    <p className="font-body text-[13.5px] leading-[22px] text-on-surface-variant max-w-2xl">
                      Every Casa Cimelio garment includes a printed care card tailored to its exact mill bolt at dispatch. For bespoke alterations, re-pressing, or seasonal garment restoration, reach our Client Services team at any time.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-6">
                  {/* Cloth Identity Header */}
                  <div className="flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-6 pb-5 border-b border-outline-variant/80">
                    <div className="w-36 sm:w-44 aspect-[5/2] shrink-0 flex items-center justify-center">
                      <picture className="block w-full h-full pointer-events-none select-none">
                        <source
                          type="image/webp"
                          srcSet={activeBolt.swatchImage.mobileWebp}
                        />
                        <img
                          src={activeBolt.swatchImage.mobilePng}
                          alt={`${activeBolt.name} swatch`}
                          width={520}
                          height={208}
                          className="w-full h-full object-contain drop-shadow-[0_10px_14px_rgba(49,17,20,0.18)]"
                        />
                      </picture>
                    </div>
                    <div className="min-w-0 flex-1 flex flex-col gap-1">
                      <span className="font-label text-[10.5px] font-semibold uppercase tracking-[1.3px] text-secondary tabular-nums">
                        Fabric {activeBolt.boltNumber} · {activeBolt.weight}
                      </span>
                      <h3 className="font-display text-[28px] sm:text-[34px] leading-[1.1] font-medium text-on-surface">
                        {activeBolt.name}
                      </h3>
                      <p className="font-body text-[13.5px] font-medium text-secondary">
                        {activeBolt.composition}
                      </p>
                      <p className="font-body text-[12.5px] text-on-surface-variant mt-0.5">
                        Best for: {activeBolt.offeredIn}
                      </p>
                    </div>
                  </div>

                  {/* Six Open Care Pillars */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-5">
                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center gap-2 text-secondary">
                        <Wind className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span className="font-label text-[10.5px] font-semibold uppercase tracking-[1.2px]">
                          After Wearing
                        </span>
                      </div>
                      <p className="font-body text-[13.5px] leading-[21px] text-on-surface">
                        {activeProtocol.afterWear}
                      </p>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center gap-2 text-secondary">
                        <Droplets className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span className="font-label text-[10.5px] font-semibold uppercase tracking-[1.2px]">
                          Cleaning &amp; Washing
                        </span>
                      </div>
                      <p className="font-body text-[13.5px] leading-[21px] text-on-surface">
                        {activeProtocol.cleaning}
                      </p>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center gap-2 text-secondary">
                        <Sun className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span className="font-label text-[10.5px] font-semibold uppercase tracking-[1.2px]">
                          Drying &amp; Reshaping
                        </span>
                      </div>
                      <p className="font-body text-[13.5px] leading-[21px] text-on-surface">
                        {activeProtocol.drying}
                      </p>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center gap-2 text-secondary">
                        <Flame className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span className="font-label text-[10.5px] font-semibold uppercase tracking-[1.2px]">
                          Steaming &amp; Pressing
                        </span>
                      </div>
                      <p className="font-body text-[13.5px] leading-[21px] text-on-surface">
                        {activeProtocol.steaming}
                      </p>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center gap-2 text-secondary">
                        <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span className="font-label text-[10.5px] font-semibold uppercase tracking-[1.2px]">
                          Surface &amp; Nap Care
                        </span>
                      </div>
                      <p className="font-body text-[13.5px] leading-[21px] text-on-surface">
                        {activeProtocol.surfaceCare}
                      </p>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center gap-2 text-secondary">
                        <Archive className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span className="font-label text-[10.5px] font-semibold uppercase tracking-[1.2px]">
                          Seasonal Storage
                        </span>
                      </div>
                      <p className="font-body text-[13.5px] leading-[21px] text-on-surface">
                        {activeProtocol.storage}
                      </p>
                    </div>
                  </div>

                  {/* What to Avoid + Mill Spec Transparency */}
                  <div className="border-t border-outline-variant/80 pt-4 flex flex-col gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 font-label text-[10.5px] font-semibold uppercase tracking-[1.2px] text-secondary mr-1">
                        <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Avoid:</span>
                      </span>
                      {activeProtocol.avoid.map((item) => (
                        <span
                          key={item}
                          className="rounded-full border border-outline-variant px-3 py-1 font-body text-[12px] text-on-surface-variant"
                        >
                          {item}
                        </span>
                      ))}
                    </div>

                    <p className="font-body text-[12px] leading-[18px] text-on-surface-variant">
                      Mill care label status:{' '}
                      <strong className="font-medium text-on-surface">
                        {activeBolt.care}
                      </strong>
                      . The protocol above reflects Casa Cimelio atelier care standards for{' '}
                      {activeBolt.composition}.
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* Footer Actions */}
            <div className="px-5 sm:px-8 py-4 border-t border-outline-variant bg-surface flex flex-wrap items-center justify-between gap-3 shrink-0">
              {activeBolt ? (
                <>
                  <button
                    type="button"
                    onClick={handleDownloadCareCard}
                    className="inline-flex items-center gap-2 rounded-full border border-outline-variant bg-surface-container-low px-4 py-2.5 font-label text-[11px] font-semibold uppercase tracking-[0.9px] text-on-surface hover:border-primary transition-colors cursor-pointer"
                  >
                    {downloaded ? (
                      <Check className="w-3.5 h-3.5 text-secondary" />
                    ) : (
                      <Download className="w-3.5 h-3.5 text-secondary" />
                    )}
                    <span>
                      {downloaded ? 'Care Card Saved' : 'Download Care Card (.txt)'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onCommission(activeBolt)}
                    className="inline-flex items-center gap-2 rounded-full bg-primary text-on-primary px-5 py-2.5 font-label text-[11.5px] font-semibold uppercase tracking-[0.9px] hover:bg-secondary transition-colors cursor-pointer"
                  >
                    <span>Make a piece in this fabric</span>
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </>
              ) : (
                <div className="w-full flex justify-end">
                  <button
                    type="button"
                    onClick={onClose}
                    className="inline-flex items-center gap-2 rounded-full bg-primary text-on-primary px-5 py-2.5 font-label text-[11.5px] font-semibold uppercase tracking-[0.9px] hover:bg-secondary transition-colors cursor-pointer"
                  >
                    <span>Return to Cloth Library</span>
                  </button>
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
