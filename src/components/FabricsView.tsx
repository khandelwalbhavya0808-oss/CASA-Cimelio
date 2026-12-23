import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Ruler,
  X,
  ZoomIn,
} from 'lucide-react';
import {
  FABRIC_BOLTS,
  formatINR,
  type CategoryId,
  type FabricBolt,
  type Product,
} from '../data/catalog';
import { playFabricRustle } from '../utils/atelierAudio';
import { FabricCareGuideModal } from './FabricCareGuideModal';
import { FabricMicroscopeModal } from './FabricMicroscopeModal';
import { ProductPicture } from './ProductPicture';

interface FabricsViewProps {
  products: Product[];
  customCutouts: Record<string, string>;
  preselectedFabricId?: string | null;
  onNavigateToCategory: (category: CategoryId) => void;
  onOpenSizeGuide?: (category: CategoryId, onApplySize: (size: string) => void) => void;
  onAddCommissionToBag: (payload: {
    product: Product;
    fabric: FabricBolt;
    colour: string;
    size: string;
    customNotes?: string;
    unitPrice: number | null;
  }) => void;
}

const SIZES = ['S', 'M', 'L', 'XL', 'Made-to-Measure'];

type CompositionFilterId = 'all' | 'wool' | 'silk' | 'cotton' | 'flannel';

interface CompositionFilterOption {
  id: CompositionFilterId;
  label: string;
  matches: (bolt: FabricBolt) => boolean;
}

const COMPOSITION_FILTERS: CompositionFilterOption[] = [
  { id: 'all', label: 'All Cloths', matches: () => true },
  {
    id: 'wool',
    label: 'Wool',
    matches: (bolt) => /\b(wool|merino)\b/i.test(bolt.composition),
  },
  {
    id: 'silk',
    label: 'Silk',
    matches: (bolt) => /\bsilk\b/i.test(bolt.composition),
  },
  {
    id: 'cotton',
    label: 'Cotton',
    matches: (bolt) => /\bcotton\b/i.test(bolt.composition),
  },
  {
    id: 'flannel',
    label: 'Flannel',
    matches: (bolt) => /\bflannel\b/i.test(`${bolt.name} ${bolt.weave}`),
  },
];

const COMPOSITION_FILTER_COUNTS: Record<CompositionFilterId, number> =
  COMPOSITION_FILTERS.reduce(
    (acc, filter) => {
      acc[filter.id] = FABRIC_BOLTS.filter(filter.matches).length;
      return acc;
    },
    {} as Record<CompositionFilterId, number>
  );

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(t: number): number {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
}

// Quintic smootherstep (C2 continuous: zero velocity & acceleration kinks at curve ends)
function smootherstep(t: number): number {
  const c = clamp(t, 0, 1);
  return c * c * c * (c * (c * 6 - 15) + 10);
}

function formatFabricSurcharge(bolt: FabricBolt): string {
  if (bolt.surcharge === null || bolt.surcharge === undefined) {
    return bolt.surchargeLabel || 'To confirm';
  }
  if (bolt.surcharge === 0) return 'Included';
  return `+${formatINR(bolt.surcharge)} per garment`;
}

function SwatchPicture({
  bolt,
  isActive,
  priority = false,
  scrollDrivenShadow = false,
  className = '',
}: {
  bolt: FabricBolt;
  isActive: boolean;
  priority?: boolean;
  scrollDrivenShadow?: boolean;
  className?: string;
}) {
  const img = bolt.swatchImage;
  const shadowClass = scrollDrivenShadow
    ? ''
    : isActive
      ? 'drop-shadow-[0_26px_36px_rgba(49,17,20,0.22)] drop-shadow-[0_8px_12px_rgba(49,17,20,0.09)] group-hover:drop-shadow-[0_34px_44px_rgba(49,17,20,0.28)] transition-[filter] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]'
      : 'drop-shadow-[0_10px_14px_rgba(49,17,20,0.11)] group-hover:drop-shadow-[0_24px_30px_rgba(49,17,20,0.22)] transition-[filter] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]';

  return (
    <picture className="block w-full h-full pointer-events-none select-none">
      <source
        type="image/webp"
        srcSet={`${img.mobileWebp} 520w, ${img.desktopWebp} 900w`}
        sizes="(max-width: 1023px) 360px, 500px"
      />
      <source
        type="image/png"
        srcSet={`${img.mobilePng} 520w, ${img.desktopPng} 900w`}
        sizes="(max-width: 1023px) 360px, 500px"
      />
      <img
        src={img.desktopWebp}
        alt={`${bolt.name} draped fabric swatch`}
        width={img.width}
        height={img.height}
        decoding="async"
        loading={priority ? 'eager' : 'lazy'}
        draggable={false}
        className={`w-full h-full object-contain ${shadowClass} ${className}`}
      />
    </picture>
  );
}

export function FabricsView({
  products,
  customCutouts,
  preselectedFabricId,
  onNavigateToCategory,
  onOpenSizeGuide,
  onAddCommissionToBag,
}: FabricsViewProps) {
  const [compositionFilter, setCompositionFilter] =
    useState<CompositionFilterId>('all');

  const activeFilterDef = useMemo(
    () =>
      COMPOSITION_FILTERS.find((f) => f.id === compositionFilter) ||
      COMPOSITION_FILTERS[0],
    [compositionFilter]
  );

  const bolts = useMemo(
    () => FABRIC_BOLTS.filter(activeFilterDef.matches),
    [activeFilterDef]
  );
  const count = bolts.length;

  const initialIdx = useMemo(() => {
    if (!preselectedFabricId) return 0;
    const found = FABRIC_BOLTS.findIndex((b) => b.id === preselectedFabricId);
    return found >= 0 ? found : 0;
  }, [preselectedFabricId]);

  const [activeIndex, setActiveIndex] = useState(initialIdx);
  const [viewport, setViewport] = useState(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1440,
    height: typeof window !== 'undefined' ? window.innerHeight : 900,
  }));
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false
  );

  // Bespoke Commission Studio, Microscopic Zoom & Care Guide modal state
  const [studioBolt, setStudioBolt] = useState<FabricBolt | null>(null);
  const [microscopeIndex, setMicroscopeIndex] = useState<number | null>(null);
  const [careGuideFabricId, setCareGuideFabricId] = useState<string | null>(null);
  const [chosenProductId, setChosenProductId] = useState<string>('');
  const [chosenColour, setChosenColour] = useState<string>('');
  const [chosenSize, setChosenSize] = useState<string>('M');
  const [customNotes, setCustomNotes] = useState<string>('');

  // Scroll-driven GPU animation refs
  const runwayRef = useRef<HTMLDivElement | null>(null);
  const swatchRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const hoverStageRefs = useRef<(HTMLDivElement | null)[]>([]);
  const swatchFilterRefs = useRef<(HTMLDivElement | null)[]>([]);
  const hoverShadowRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const shadowRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const railTrackRef = useRef<HTMLDivElement | null>(null);
  const railFillRef = useRef<HTMLDivElement | null>(null);
  const railBeadRef = useRef<HTMLSpanElement | null>(null);
  const railTickRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const railNumRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const mobileBarFillRef = useRef<HTMLDivElement | null>(null);
  const reducedItemRefs = useRef<(HTMLElement | null)[]>([]);

  const targetProgressRef = useRef(initialIdx);
  const visualProgressRef = useRef(initialIdx);
  const progressVelocityRef = useRef(0);
  const rafIdRef = useRef<number | null>(null);
  const lastFrameTimeRef = useRef<number | null>(null);
  const snapTimerRef = useRef<number | null>(null);
  const progScrollTimerRef = useRef<number | null>(null);
  const isProgrammaticScrollRef = useRef(false);
  const isTouchingRef = useRef(false);
  const activeIndexRef = useRef(initialIdx);
  const consumedPreselectedRef = useRef<string | null>(null);

  const isDesktop = viewport.width >= 1024;
  const stepVh = isDesktop ? 60 : 52;

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setPrefersReducedMotion(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const onResize = () =>
      setViewport({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Compute responsive swatch dimensions so all visible layers sit generously sized with clean vertical separation inside 100svh
  const desktopStackGeometry = useMemo(() => {
    const swatchWidth = clamp(Math.round(viewport.width * 0.34), 340, 495);
    const swatchHeight = Math.round(swatchWidth * 0.4);
    const usableHeight = Math.max(420, viewport.height - 156);
    const baseGap = clamp(
      Math.round((usableHeight - swatchHeight * 0.74) / Math.max(1, count - 1)),
      64,
      102
    );
    return { swatchWidth, swatchHeight, baseGap };
  }, [viewport.width, viewport.height, count]);

  const applyVisualProgress = useCallback(
    (p: number) => {
      const maxIdx = Math.max(0, count - 1);
      const clampedP = clamp(p, 0, maxIdx);
      const nearest = clamp(Math.round(clampedP), 0, maxIdx);

      if (activeIndexRef.current !== nearest) {
        activeIndexRef.current = nearest;
        setActiveIndex(nearest);
        playFabricRustle('cloth');
      }

      const mid = (count - 1) / 2;
      const { baseGap } = desktopStackGeometry;

      for (let idx = 0; idx < count; idx++) {
        const el = swatchRefs.current[idx];
        if (!el) continue;

        const delta = idx - clampedP;
        const abs = Math.abs(delta);
        // C2 quintic elevation curve for butter-smooth 3D scale & lift entry/exit
        const elev = Math.pow(1 - smootherstep(clamp(abs / 1.48, 0, 1)), 1.18);
        const scaleCurve = smootherstep(elev);
        const shadowEl = shadowRefs.current[idx];
        const filterEl = swatchFilterRefs.current[idx];

        if (isDesktop) {
          // Smooth 3D elevation: active cloth rises toward viewer with velvety 3D scale & continuous drop-shadow blur
          const baseY = (idx - mid) * baseGap;
          const partDir = delta === 0 ? 0 : Math.sign(delta);
          const partOffset = partDir * smootherstep(clamp(abs / 1.05, 0, 1)) * 32;
          const y = baseY + partOffset;
          const x = lerp(0, 22, scaleCurve);
          const z = lerp(-32, 68, scaleCurve);
          const rotateX = clamp(-delta, -1.65, 1.65) * 4.4 * (1 - scaleCurve);
          const scale = lerp(0.88, 1.13, scaleCurve);
          const opacity = lerp(0.42, 1, Math.pow(elev, 0.68));
          const zIndex = Math.max(1, 30 - Math.round(abs * 4));

          el.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, ${z.toFixed(2)}px) rotateX(${rotateX.toFixed(2)}deg) scale3d(${scale.toFixed(4)}, ${scale.toFixed(4)}, 1)`;
          el.style.opacity = opacity.toFixed(3);
          el.style.zIndex = String(zIndex);
          el.style.pointerEvents = 'auto';

          if (filterEl) {
            const ambY = lerp(7, 28, scaleCurve);
            const ambBlur = lerp(10, 36, scaleCurve);
            const ambAlpha = lerp(0.08, 0.22, scaleCurve);
            const conY = lerp(2, 9, scaleCurve);
            const conBlur = lerp(3, 12, scaleCurve);
            const conAlpha = lerp(0.05, 0.1, scaleCurve);
            filterEl.style.filter = `drop-shadow(0px ${ambY.toFixed(1)}px ${ambBlur.toFixed(1)}px rgba(49, 17, 20, ${ambAlpha.toFixed(3)})) drop-shadow(0px ${conY.toFixed(1)}px ${conBlur.toFixed(1)}px rgba(49, 17, 20, ${conAlpha.toFixed(3)}))`;
          }

          if (shadowEl) {
            const shadowY = lerp(5, 26, scaleCurve);
            const shadowScaleX = lerp(0.74, 1.02, scaleCurve);
            const shadowScaleY = lerp(0.66, 1.12, scaleCurve);
            const shadowOpacity = lerp(0.05, 0.24, scaleCurve);
            shadowEl.style.transform = `translate3d(0px, ${shadowY.toFixed(2)}px, 0px) scale3d(${shadowScaleX.toFixed(3)}, ${shadowScaleY.toFixed(3)}, 1)`;
            shadowEl.style.opacity = shadowOpacity.toFixed(3);
          }
        } else {
          // Mobile: compact centered stack with smooth 3D scale lift & continuous drop-shadow blur
          const y = delta * 66;
          const z = lerp(-24, 40, scaleCurve);
          const rotateX = clamp(-delta, -1.5, 1.5) * 3.6 * (1 - scaleCurve);
          const scale = lerp(0.79, 1.07, scaleCurve);
          const opacity =
            abs > 2.35 ? 0 : lerp(0.22, 1, Math.pow(elev, 0.72));
          const zIndex = Math.max(1, 30 - Math.round(abs * 6));

          el.style.transform = `translate3d(0px, ${y.toFixed(2)}px, ${z.toFixed(2)}px) rotateX(${rotateX.toFixed(2)}deg) scale3d(${scale.toFixed(4)}, ${scale.toFixed(4)}, 1)`;
          el.style.opacity = opacity.toFixed(3);
          el.style.zIndex = String(zIndex);
          el.style.pointerEvents = abs <= 1.6 ? 'auto' : 'none';

          if (filterEl) {
            const ambY = lerp(5, 20, scaleCurve);
            const ambBlur = lerp(8, 26, scaleCurve);
            const ambAlpha = abs > 2.1 ? 0 : lerp(0.06, 0.2, scaleCurve);
            filterEl.style.filter = `drop-shadow(0px ${ambY.toFixed(1)}px ${ambBlur.toFixed(1)}px rgba(49, 17, 20, ${ambAlpha.toFixed(3)}))`;
          }

          if (shadowEl) {
            const shadowY = lerp(4, 18, scaleCurve);
            const shadowScaleX = lerp(0.72, 0.98, scaleCurve);
            const shadowOpacity = abs > 2.0 ? 0 : lerp(0.04, 0.21, scaleCurve);
            shadowEl.style.transform = `translate3d(0px, ${shadowY.toFixed(2)}px, 0px) scale3d(${shadowScaleX.toFixed(3)}, 1, 1)`;
            shadowEl.style.opacity = shadowOpacity.toFixed(3);
          }
        }
      }

      // Continuously animate the vertical progress rail line, gliding bead, and number highlights
      const norm = maxIdx > 0 ? clampedP / maxIdx : 0;

      if (railFillRef.current) {
        railFillRef.current.style.transform = `scaleY(${clamp(norm, 0.002, 1).toFixed(4)})`;
      }
      if (railBeadRef.current && railTrackRef.current) {
        const trackH = railTrackRef.current.clientHeight;
        const beadY = norm * trackH;
        railBeadRef.current.style.transform = `translate3d(-50%, ${beadY.toFixed(2)}px, 0)`;
      }

      for (let idx = 0; idx < count; idx++) {
        const dist = Math.abs(idx - clampedP);
        const focus = 1 - smoothstep(clamp(dist / 0.85, 0, 1));
        const tickEl = railTickRefs.current[idx];
        const numEl = railNumRefs.current[idx];

        if (tickEl) {
          const tickScale = lerp(0.45, 1.35, focus);
          const tickOpacity = lerp(0.36, 1, focus);
          tickEl.style.transform = `scaleX(${tickScale.toFixed(3)})`;
          tickEl.style.opacity = tickOpacity.toFixed(3);
        }

        if (numEl) {
          const numScale = lerp(0.95, 1.14, focus);
          const numX = lerp(0, 4.5, focus);
          const numOpacity = lerp(0.42, 1, focus);
          numEl.style.transform = `translate3d(${numX.toFixed(2)}px, 0, 0) scale(${numScale.toFixed(3)})`;
          numEl.style.opacity = numOpacity.toFixed(3);
        }
      }

      if (mobileBarFillRef.current) {
        const mobileFill = clamp((1 / Math.max(1, count)) + norm * (1 - 1 / Math.max(1, count)), 0.14, 1);
        mobileBarFillRef.current.style.transform = `scaleX(${mobileFill.toFixed(4)})`;
      }
    },
    [count, desktopStackGeometry, isDesktop]
  );

  const readScrollProgress = useCallback((): number => {
    const runway = runwayRef.current;
    if (!runway || count <= 1) return 0;
    const rect = runway.getBoundingClientRect();
    const scrollSpan = Math.max(1, runway.offsetHeight - window.innerHeight);
    const scrolled = clamp(-rect.top, 0, scrollSpan);
    return (scrolled / scrollSpan) * (count - 1);
  }, [count]);

  const startAnimationLoop = useCallback(() => {
    if (rafIdRef.current !== null) return;
    lastFrameTimeRef.current = null;

    const tick = (now: number) => {
      const prev = lastFrameTimeRef.current ?? now - 16.67;
      lastFrameTimeRef.current = now;
      const dt = clamp((now - prev) / 1000, 0.004, 0.04);

      const target = targetProgressRef.current;
      const current = visualProgressRef.current;
      const velocity = progressVelocityRef.current;
      const displacement = target - current;

      if (Math.abs(displacement) < 0.0004 && Math.abs(velocity) < 0.002) {
        visualProgressRef.current = target;
        progressVelocityRef.current = 0;
        applyVisualProgress(target);
        rafIdRef.current = null;
        lastFrameTimeRef.current = null;
        return;
      }

      // Critically damped spring (zero bounce, silky velocity continuity across 60Hz–144Hz)
      const stiffness = 132;
      const damping = 23.0;
      const accel = stiffness * displacement - damping * velocity;
      const nextVelocity = velocity + accel * dt;
      const nextProgress = current + nextVelocity * dt;

      progressVelocityRef.current = nextVelocity;
      visualProgressRef.current = nextProgress;
      applyVisualProgress(nextProgress);
      rafIdRef.current = window.requestAnimationFrame(tick);
    };

    rafIdRef.current = window.requestAnimationFrame(tick);
  }, [applyVisualProgress]);

  const getScrollTopForIndex = useCallback(
    (idx: number): number => {
      const runway = runwayRef.current;
      if (!runway) return 0;
      const runwayTop = runway.getBoundingClientRect().top + window.scrollY;
      if (count <= 1) return Math.round(runwayTop);
      const scrollSpan = Math.max(0, runway.offsetHeight - window.innerHeight);
      const frac = clamp(idx, 0, count - 1) / (count - 1);
      return Math.round(runwayTop + frac * scrollSpan);
    },
    [count]
  );

  const scrollToFabric = useCallback(
    (idx: number, instant = false) => {
      const clampedIdx = clamp(idx, 0, Math.max(0, count - 1));

      if (prefersReducedMotion) {
        activeIndexRef.current = clampedIdx;
        setActiveIndex(clampedIdx);
        const card = reducedItemRefs.current[clampedIdx];
        if (card) {
          card.scrollIntoView({ behavior: 'auto', block: 'center' });
        }
        return;
      }

      if (snapTimerRef.current !== null) {
        window.clearTimeout(snapTimerRef.current);
        snapTimerRef.current = null;
      }

      const targetTop = getScrollTopForIndex(clampedIdx);
      isProgrammaticScrollRef.current = true;

      if (progScrollTimerRef.current !== null) {
        window.clearTimeout(progScrollTimerRef.current);
      }

      if (instant) {
        targetProgressRef.current = clampedIdx;
        visualProgressRef.current = clampedIdx;
        progressVelocityRef.current = 0;
        applyVisualProgress(clampedIdx);
        window.scrollTo({ top: targetTop, behavior: 'auto' });
        progScrollTimerRef.current = window.setTimeout(() => {
          isProgrammaticScrollRef.current = false;
        }, 120);
      } else {
        window.scrollTo({ top: targetTop, behavior: 'smooth' });
        progScrollTimerRef.current = window.setTimeout(() => {
          isProgrammaticScrollRef.current = false;
        }, 720);
      }
    },
    [applyVisualProgress, count, getScrollTopForIndex, prefersReducedMotion]
  );

  // Reset filter to All when a new preselected fabric arrives externally
  useEffect(() => {
    if (preselectedFabricId && consumedPreselectedRef.current !== preselectedFabricId) {
      setCompositionFilter('all');
    }
  }, [preselectedFabricId]);

  // Initial layout paint, filter transitions & preselected fabric jump
  useLayoutEffect(() => {
    if (prefersReducedMotion) return;

    const shouldJumpToPreselected =
      Boolean(preselectedFabricId) &&
      compositionFilter === 'all' &&
      consumedPreselectedRef.current !== preselectedFabricId;

    if (shouldJumpToPreselected && initialIdx > 0) {
      consumedPreselectedRef.current = preselectedFabricId ?? null;
      const targetTop = getScrollTopForIndex(initialIdx);
      window.scrollTo({ top: targetTop, behavior: 'auto' });
      targetProgressRef.current = initialIdx;
      visualProgressRef.current = initialIdx;
      progressVelocityRef.current = 0;
      applyVisualProgress(initialIdx);
    } else {
      if (shouldJumpToPreselected) {
        consumedPreselectedRef.current = preselectedFabricId ?? null;
      }
      const p = readScrollProgress();
      targetProgressRef.current = p;
      visualProgressRef.current = p;
      progressVelocityRef.current = 0;
      applyVisualProgress(p);
    }
  }, [
    applyVisualProgress,
    compositionFilter,
    getScrollTopForIndex,
    initialIdx,
    prefersReducedMotion,
    preselectedFabricId,
    readScrollProgress,
  ]);

  // Native passive scroll listener + scroll-stop settling snap
  useEffect(() => {
    if (prefersReducedMotion) return;

    const snapToNearestIfPinned = () => {
      if (isProgrammaticScrollRef.current || isTouchingRef.current || count <= 1) return;
      const runway = runwayRef.current;
      if (!runway) return;
      const rect = runway.getBoundingClientRect();
      const scrollSpan = runway.offsetHeight - window.innerHeight;
      if (scrollSpan <= 0) return;

      // Only snap while actively pinned inside the fabric runway (releases smoothly past fabric 07)
      if (rect.top <= 4 && rect.top >= -(scrollSpan - 4)) {
        const p = readScrollProgress();
        const nearest = clamp(Math.round(p), 0, count - 1);
        const dist = Math.abs(p - nearest);
        if (dist > 0.015) {
          scrollToFabric(nearest, false);
        }
      }
    };

    const onScroll = () => {
      const p = readScrollProgress();
      targetProgressRef.current = p;
      startAnimationLoop();

      if (snapTimerRef.current !== null) {
        window.clearTimeout(snapTimerRef.current);
      }
      if (!isProgrammaticScrollRef.current && !isTouchingRef.current) {
        snapTimerRef.current = window.setTimeout(snapToNearestIfPinned, 165);
      }
    };

    const onScrollEnd = () => {
      if (snapTimerRef.current !== null) {
        window.clearTimeout(snapTimerRef.current);
        snapTimerRef.current = null;
      }
      if (isProgrammaticScrollRef.current) {
        isProgrammaticScrollRef.current = false;
        return;
      }
      snapToNearestIfPinned();
    };

    const onTouchStart = () => {
      isTouchingRef.current = true;
      if (snapTimerRef.current !== null) {
        window.clearTimeout(snapTimerRef.current);
        snapTimerRef.current = null;
      }
    };

    const onTouchEnd = () => {
      isTouchingRef.current = false;
      if (snapTimerRef.current !== null) {
        window.clearTimeout(snapTimerRef.current);
      }
      snapTimerRef.current = window.setTimeout(snapToNearestIfPinned, 200);
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('scrollend', onScrollEnd, { passive: true });
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });

    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('scrollend', onScrollEnd);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchend', onTouchEnd);
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      if (snapTimerRef.current !== null) {
        window.clearTimeout(snapTimerRef.current);
      }
      if (progScrollTimerRef.current !== null) {
        window.clearTimeout(progScrollTimerRef.current);
      }
    };
  }, [
    count,
    prefersReducedMotion,
    readScrollProgress,
    scrollToFabric,
    startAnimationLoop,
  ]);

  // Keyboard Left / Right arrow support (synced with scroll runway)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (studioBolt || microscopeIndex !== null || careGuideFabricId !== null) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        scrollToFabric(activeIndexRef.current + 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        scrollToFabric(activeIndexRef.current - 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [careGuideFabricId, microscopeIndex, scrollToFabric, studioBolt]);

  // Bespoke Commission Studio helpers
  const availableSilhouettes = useMemo(() => {
    if (!studioBolt) return [];
    const matching = products.filter(
      (p) => studioBolt.offeredCategories.includes(p.category) && p.available
    );
    return matching.length > 0 ? matching : products.filter((p) => p.available);
  }, [products, studioBolt]);

  const openStudioForBolt = (bolt: FabricBolt) => {
    const matchingProducts = products.filter(
      (p) => bolt.offeredCategories.includes(p.category) && p.available
    );
    setStudioBolt(bolt);
    setChosenProductId(matchingProducts[0]?.id || products[0]?.id || '');
    setChosenColour(bolt.swatches[0]?.name || '');
    setChosenSize('M');
    setCustomNotes('');
  };

  const activeStudioProduct =
    products.find((p) => p.id === chosenProductId) ||
    availableSilhouettes[0] ||
    products[0];

  const computeTotal = (
    prod: Product | undefined,
    bolt: FabricBolt | null
  ): number | null => {
    if (!prod || !bolt || prod.price === null || bolt.surcharge === null) {
      return null;
    }
    return prod.price + bolt.surcharge;
  };

  const handleCommissionSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!studioBolt || !activeStudioProduct) return;
    onAddCommissionToBag({
      product: activeStudioProduct,
      fabric: studioBolt,
      colour: chosenColour || studioBolt.swatches[0]?.name || 'House Standard',
      size: chosenSize,
      customNotes: customNotes.trim() || undefined,
      unitPrice: computeTotal(activeStudioProduct, studioBolt),
    });
    setStudioBolt(null);
  };

  const handleSwatchPointerMove = useCallback(
    (idx: number, isActive: boolean, e: React.PointerEvent<HTMLButtonElement>) => {
      if (prefersReducedMotion || e.pointerType !== 'mouse') return;
      const stage = hoverStageRefs.current[idx];
      if (!stage) return;

      const rect = e.currentTarget.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const nx = clamp(((e.clientX - rect.left) / rect.width) * 2 - 1, -1, 1);
      const ny = clamp(((e.clientY - rect.top) / rect.height) * 2 - 1, -1, 1);

      const rotX = -ny * 8.5;
      const rotY = nx * 10.5;
      const shiftX = nx * 4.5;
      const liftY = isActive ? -7 : -6;
      const liftZ = isActive ? 30 : 24;
      const scale = isActive ? 1.04 : 1.055;

      stage.style.transition =
        'transform 200ms cubic-bezier(0.22, 1, 0.36, 1)';
      stage.style.transform = `translate3d(${shiftX.toFixed(2)}px, ${liftY}px, ${liftZ}px) rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg) scale(${scale})`;

      const hoverShadow = hoverShadowRefs.current[idx];
      if (hoverShadow) {
        hoverShadow.style.transition =
          'transform 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 260ms ease-out';
        hoverShadow.style.transform = `translate3d(${(-nx * 12).toFixed(2)}px, ${(14 - ny * 4).toFixed(2)}px, 0px) scale(1.04)`;
        hoverShadow.style.opacity = isActive ? '0.26' : '0.2';
      }
    },
    [prefersReducedMotion]
  );

  const handleSwatchPointerLeave = useCallback((idx: number) => {
    const stage = hoverStageRefs.current[idx];
    if (stage) {
      stage.style.transition =
        'transform 520ms cubic-bezier(0.22, 1, 0.36, 1)';
      stage.style.transform =
        'translate3d(0px, 0px, 0px) rotateX(0deg) rotateY(0deg) scale(1)';
    }

    const hoverShadow = hoverShadowRefs.current[idx];
    if (hoverShadow) {
      hoverShadow.style.transition =
        'transform 520ms cubic-bezier(0.22, 1, 0.36, 1), opacity 380ms ease-out';
      hoverShadow.style.transform = 'translate3d(0px, 6px, 0px) scale(0.92)';
      hoverShadow.style.opacity = '0';
    }
  }, []);

  const handleSelectCompositionFilter = useCallback(
    (nextFilter: CompositionFilterId) => {
      if (nextFilter === compositionFilter) return;
      playFabricRustle('filter');

      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      if (snapTimerRef.current !== null) {
        window.clearTimeout(snapTimerRef.current);
        snapTimerRef.current = null;
      }
      if (progScrollTimerRef.current !== null) {
        window.clearTimeout(progScrollTimerRef.current);
        progScrollTimerRef.current = null;
      }

      // Clear any active hover tilts before indices rebind
      hoverStageRefs.current.forEach((stage) => {
        if (stage) {
          stage.style.transition = 'none';
          stage.style.transform =
            'translate3d(0px, 0px, 0px) rotateX(0deg) rotateY(0deg) scale(1)';
        }
      });
      hoverShadowRefs.current.forEach((shadow) => {
        if (shadow) {
          shadow.style.transition = 'none';
          shadow.style.transform = 'translate3d(0px, 6px, 0px) scale(0.92)';
          shadow.style.opacity = '0';
        }
      });

      const nextCount = COMPOSITION_FILTER_COUNTS[nextFilter];
      swatchRefs.current.length = nextCount;
      hoverStageRefs.current.length = nextCount;
      swatchFilterRefs.current.length = nextCount;
      hoverShadowRefs.current.length = nextCount;
      shadowRefs.current.length = nextCount;
      railTickRefs.current.length = nextCount;
      railNumRefs.current.length = nextCount;

      setMicroscopeIndex(null);
      activeIndexRef.current = 0;
      targetProgressRef.current = 0;
      visualProgressRef.current = 0;
      progressVelocityRef.current = 0;
      setActiveIndex(0);

      // If pinned mid-runway, return cleanly to the top of the runway so bolt 01 of the filtered set is centered
      if (!prefersReducedMotion && runwayRef.current) {
        const rect = runwayRef.current.getBoundingClientRect();
        if (rect.top < 0) {
          const runwayTop = Math.round(rect.top + window.scrollY);
          isProgrammaticScrollRef.current = true;
          window.scrollTo({ top: runwayTop, behavior: 'auto' });
          progScrollTimerRef.current = window.setTimeout(() => {
            isProgrammaticScrollRef.current = false;
          }, 140);
        }
      }

      setCompositionFilter(nextFilter);
    },
    [compositionFilter, prefersReducedMotion]
  );

  const safeActiveIndex = clamp(activeIndex, 0, Math.max(0, count - 1));
  const activeBolt = bolts[safeActiveIndex] || bolts[0];
  const totalFormatted = String(count).padStart(2, '0');
  const isFiltered = compositionFilter !== 'all';

  const renderCompositionFilterBar = (variant: 'sticky' | 'static') => (
    <div
      role="group"
      aria-label="Filter fabric bolts by composition"
      className={`w-full flex items-center justify-between gap-3 border-b border-outline-variant/60 ${
        variant === 'sticky' ? 'pb-2.5 lg:pb-3 shrink-0' : 'pb-4 mb-2'
      }`}
    >
      <div className="flex items-center gap-2 lg:gap-2.5 overflow-x-auto no-scrollbar py-0.5 min-w-0">
        <span className="hidden md:inline-block font-label text-[10px] font-semibold uppercase tracking-[1.3px] text-on-surface-variant shrink-0 pr-1">
          Composition
        </span>
        {COMPOSITION_FILTERS.map((filter) => {
          const selected = filter.id === compositionFilter;
          const matchCount = COMPOSITION_FILTER_COUNTS[filter.id];
          return (
            <button
              key={filter.id}
              type="button"
              onClick={() => handleSelectCompositionFilter(filter.id)}
              aria-pressed={selected}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 font-label text-[10.5px] lg:text-[11px] font-semibold uppercase tracking-[0.9px] transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tertiary ${
                selected
                  ? 'border-primary bg-primary text-on-primary'
                  : 'border-outline-variant/85 bg-surface-container-low/65 text-on-surface-variant hover:border-primary hover:text-on-surface'
              }`}
            >
              <span>{filter.label}</span>
              <span
                className={`tabular-nums text-[10px] ${
                  selected ? 'text-on-primary/75' : 'text-on-surface-variant/75'
                }`}
              >
                {matchCount}
              </span>
            </button>
          );
        })}
      </div>

      {isFiltered && (
        <button
          type="button"
          onClick={() => handleSelectCompositionFilter('all')}
          className="hidden sm:inline-flex items-center gap-1 font-label text-[10px] font-semibold uppercase tracking-[1.1px] text-secondary hover:text-primary transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <X className="w-3 h-3" aria-hidden="true" />
          <span>Show all 7</span>
        </button>
      )}
    </div>
  );

  const renderDetailsContent = (
    bolt: FabricBolt,
    compact = false,
    positionIndex = safeActiveIndex
  ) => (
    <div className={`flex flex-col ${compact ? 'gap-3.5' : 'gap-5'}`}>
      {/* Eyebrow + Fabric Name + Composition */}
      <div className="flex flex-col gap-1.5">
        <span className="font-label text-[11px] font-semibold uppercase tracking-[1.4px] text-secondary tabular-nums">
          {isFiltered
            ? `Bolt ${bolt.boltNumber} · ${String(positionIndex + 1).padStart(2, '0')} / ${totalFormatted} ${activeFilterDef.label}`
            : `Fabric ${bolt.boltNumber} / ${totalFormatted}`}
        </span>
        <h2
          className={`font-display font-medium text-on-surface tracking-[-0.6px] text-balance ${
            compact
              ? 'text-[28px] leading-[32px] sm:text-[32px] sm:leading-[36px]'
              : 'text-[34px] leading-[38px] xl:text-[44px] xl:leading-[48px]'
          }`}
        >
          {bolt.name}
        </h2>
        <p className="font-body text-[13px] lg:text-[14px] font-medium text-secondary">
          {bolt.composition}
        </p>
      </div>

      {/* Editorial Description */}
      <p
        className={`font-body text-on-surface-variant text-pretty max-w-[46ch] ${
          compact ? 'text-[13.5px] leading-[21px]' : 'text-[15px] leading-[24px]'
        }`}
      >
        {bolt.notes}
      </p>

      {/* Open Hairline Property List (No Boxes or Cards) */}
      <dl
        className={`grid grid-cols-2 border-y border-outline-variant/75 ${
          compact ? 'gap-x-4 gap-y-2.5 py-3' : 'gap-x-8 gap-y-4 py-4'
        }`}
      >
        <div>
          <dt className="font-label text-[10px] font-semibold uppercase tracking-[1.2px] text-on-surface-variant">
            Weight (GSM)
          </dt>
          <dd className="font-body text-[13px] lg:text-[14px] leading-[20px] text-on-surface mt-0.5 tabular-nums">
            {bolt.weight}
          </dd>
        </div>
        <div>
          <dt className="font-label text-[10px] font-semibold uppercase tracking-[1.2px] text-on-surface-variant">
            Season
          </dt>
          <dd className="font-body text-[13px] lg:text-[14px] leading-[20px] text-on-surface mt-0.5">
            {bolt.season}
          </dd>
        </div>
        <div>
          <dt className="font-label text-[10px] font-semibold uppercase tracking-[1.2px] text-on-surface-variant">
            Feel
          </dt>
          <dd className="font-body text-[13px] lg:text-[14px] leading-[20px] text-on-surface mt-0.5">
            {bolt.handle}
          </dd>
        </div>
        <div>
          <dt className="font-label text-[10px] font-semibold uppercase tracking-[1.2px] text-on-surface-variant">
            Care
          </dt>
          <dd className="font-body text-[13px] lg:text-[14px] leading-[20px] text-on-surface mt-0.5 flex flex-col items-start gap-1">
            <span>{bolt.care}</span>
            <button
              type="button"
              onClick={() => setCareGuideFabricId(bolt.id)}
              className="inline-flex items-center gap-1 font-label text-[10px] font-semibold uppercase tracking-[1px] text-secondary hover:text-primary underline decoration-outline-variant hover:decoration-primary underline-offset-4 transition-colors cursor-pointer"
            >
              <span>Patron care guide</span>
              <ArrowRight className="w-3 h-3" aria-hidden="true" />
            </button>
          </dd>
        </div>
      </dl>

      {/* Best For Category Pills */}
      <div className="flex flex-col gap-2">
        <span className="font-label text-[10px] font-semibold uppercase tracking-[1.2px] text-on-surface-variant">
          Best for
        </span>
        <div className="flex flex-wrap gap-2">
          {bolt.bestFor.map((link) => (
            <button
              key={`${bolt.id}-${link.categoryId}-${link.label}`}
              type="button"
              onClick={() => onNavigateToCategory(link.categoryId)}
              className="inline-flex items-center gap-1.5 rounded-full border border-outline-variant px-3.5 py-1.5 font-label text-[11px] font-semibold uppercase tracking-[0.9px] text-on-surface transition-colors hover:border-primary hover:bg-primary hover:text-on-primary cursor-pointer"
            >
              <span>{link.label}</span>
              <ArrowRight className="w-3 h-3 opacity-70" aria-hidden="true" />
            </button>
          ))}
        </div>
      </div>

      {/* Price / Surcharge + Primary Action */}
      <div
        className={`flex flex-wrap items-center justify-between gap-4 ${
          compact ? 'pt-1' : 'pt-2'
        }`}
      >
        <div>
          <span className="block font-label text-[10px] font-semibold uppercase tracking-[1.2px] text-on-surface-variant">
            Fabric surcharge
          </span>
          <span className="font-body text-[14px] font-medium text-on-surface tabular-nums">
            {formatFabricSurcharge(bolt)}
          </span>
        </div>

        <button
          type="button"
          onClick={() => openStudioForBolt(bolt)}
          className="inline-flex items-center justify-center gap-2 rounded-full bg-primary text-on-primary px-6 py-3.5 font-label text-[12px] font-semibold uppercase tracking-[0.9px] transition-colors hover:bg-secondary cursor-pointer whitespace-nowrap"
        >
          <span>Make a piece in this fabric</span>
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );

  return (
    <div id="main" className="w-full bg-surface">
      {/* OPEN SECTION INTRO — No outer box or border */}
      <section className="max-w-[1440px] mx-auto px-5 lg:px-12 pt-4 lg:pt-8 pb-4 lg:pb-6 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <span className="font-label text-[11px] font-semibold uppercase tracking-[1.4px] text-secondary">
            The Cloth Library
          </span>
          <h1 className="font-display text-[36px] leading-[40px] lg:text-[56px] lg:leading-[60px] tracking-[-0.6px] lg:tracking-[-1px] font-medium text-on-surface text-balance">
            Chosen for the way it wears.
          </h1>
          <p className="font-body text-[14px] leading-[22px] lg:text-[16px] lg:leading-[25px] text-on-surface-variant max-w-2xl text-pretty">
            Seven house cloths from our winter archive, layered by weight, lustre, and structure.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setCareGuideFabricId(activeBolt.id)}
          className="inline-flex items-center gap-2 self-start lg:self-end rounded-full border border-outline-variant bg-surface-container-low/75 px-4 py-2.5 font-label text-[11px] font-semibold uppercase tracking-[1px] text-on-surface hover:border-primary hover:bg-primary hover:text-on-primary transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Fabric Care Guide</span>
        </button>
      </section>

      {/* REDUCED MOTION: SIMPLE VERTICAL LIST (NO PINNING) */}
      {prefersReducedMotion ? (
        <section
          aria-label="Fabric guide"
          className="max-w-[1440px] mx-auto px-5 lg:px-12 pb-20"
        >
          {renderCompositionFilterBar('static')}
          <div className="divide-y divide-outline-variant/75">
            {bolts.map((bolt, idx) => (
              <article
                key={bolt.id}
                ref={(el) => {
                  reducedItemRefs.current[idx] = el;
                }}
                className="py-12 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center"
              >
                <div className="lg:col-span-6 flex items-center justify-center">
                  <button
                    type="button"
                    onClick={() => {
                      playFabricRustle('light');
                      setMicroscopeIndex(idx);
                    }}
                    aria-label={`Inspect microscopic weave of ${bolt.name}`}
                    className="group relative w-full max-w-[480px] aspect-[5/2] cursor-zoom-in focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tertiary rounded-md"
                  >
                    <SwatchPicture bolt={bolt} isActive priority={idx < 2} />
                    <span className="pointer-events-none absolute -bottom-7 left-1/2 -translate-x-1/2 inline-flex items-center gap-1.5 rounded-full bg-surface/95 border border-outline-variant px-3 py-1 font-label text-[10px] font-semibold uppercase tracking-[1px] text-on-surface opacity-0 group-hover:opacity-100 transition-opacity duration-200 whitespace-nowrap shadow-xs">
                      <ZoomIn className="w-3 h-3 text-secondary" aria-hidden="true" />
                      <span>Inspect weave</span>
                    </span>
                  </button>
                </div>
                <div className="lg:col-span-6">
                  {renderDetailsContent(bolt, false, idx)}
                </div>
              </article>
            ))}
          </div>
        </section>
      ) : (
        /* NATIVE SCROLL-DRIVEN PINNED FABRIC GUIDE */
        <section
          ref={runwayRef}
          aria-label="Interactive layered fabric guide"
          className="relative w-full"
          style={{
            height: `calc(100svh + ${(count - 1) * stepVh}svh)`,
          }}
        >
          <div className="sticky top-0 h-[100svh] w-full overflow-hidden">
            <div className="h-full max-w-[1440px] mx-auto px-5 lg:px-10 pt-[72px] lg:pt-[76px] pb-4 lg:pb-6 flex flex-col">
              {/* COMPOSITION FILTER BAR (PINNED WITH STAGE FOR INSTANT SWITCHING) */}
              {renderCompositionFilterBar('sticky')}

              <div className="flex-1 min-h-0 flex flex-col lg:flex-row lg:items-center pt-2 lg:pt-0">
                {/* LEFT (~53% desktop) / TOP (mobile): STACKED 3D DRAPED SWATCHES */}
                <div
                  className="relative w-full lg:w-[53%] h-[205px] sm:h-[235px] lg:h-full shrink-0 flex items-center justify-center"
                  style={{
                    perspective: isDesktop ? '1380px' : '1040px',
                    transformStyle: 'preserve-3d',
                  }}
                >
                  {bolts.map((bolt, idx) => {
                    const isActive = idx === safeActiveIndex;
                  return (
                    <button
                      key={bolt.id}
                      ref={(el) => {
                        swatchRefs.current[idx] = el;
                      }}
                      type="button"
                      onPointerMove={(e) => handleSwatchPointerMove(idx, isActive, e)}
                      onPointerLeave={() => handleSwatchPointerLeave(idx)}
                      onBlur={() => handleSwatchPointerLeave(idx)}
                      onClick={() => {
                        if (isActive) {
                          playFabricRustle('light');
                          setMicroscopeIndex(idx);
                        } else {
                          playFabricRustle('cloth');
                          scrollToFabric(idx);
                        }
                      }}
                      aria-label={
                        isActive
                          ? `Open microscopic weave zoom for ${bolt.name}`
                          : `Select ${bolt.boltNumber} ${bolt.name}`
                      }
                      aria-current={isActive ? 'step' : undefined}
                      className={`group absolute left-1/2 lg:left-[40%] xl:left-[38%] top-1/2 -translate-x-1/2 -translate-y-1/2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tertiary rounded-md will-change-transform ${
                        isActive ? 'cursor-zoom-in' : 'cursor-pointer'
                      }`}
                      style={{
                        width: isDesktop
                          ? `${desktopStackGeometry.swatchWidth}px`
                          : 'min(86vw, 360px)',
                        aspectRatio: '5 / 2',
                        transformStyle: 'preserve-3d',
                      }}
                    >
                      <span
                        ref={(el) => {
                          shadowRefs.current[idx] = el;
                        }}
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-[8%] bottom-[4%] h-[36%] rounded-full blur-[24px] will-change-transform"
                        style={{
                          background:
                            'radial-gradient(ellipse at center, rgba(49, 17, 20, 0.58) 0%, rgba(49, 17, 20, 0.2) 50%, transparent 78%)',
                          opacity: isActive ? 0.24 : 0.05,
                        }}
                      />
                      <span
                        ref={(el) => {
                          hoverShadowRefs.current[idx] = el;
                        }}
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-[12%] bottom-[2%] h-[36%] rounded-full blur-[22px] will-change-transform"
                        style={{
                          background:
                            'radial-gradient(ellipse at center, rgba(49, 17, 20, 0.72) 0%, rgba(49, 17, 20, 0.22) 55%, transparent 80%)',
                          opacity: 0,
                          transform: 'translate3d(0px, 6px, 0px) scale(0.92)',
                        }}
                      />
                      <div
                        ref={(el) => {
                          hoverStageRefs.current[idx] = el;
                        }}
                        className="w-full h-full will-change-transform"
                        style={{
                          transformStyle: 'preserve-3d',
                          transform:
                            'translate3d(0px, 0px, 0px) rotateX(0deg) rotateY(0deg) scale(1)',
                        }}
                      >
                        <div
                          ref={(el) => {
                            swatchFilterRefs.current[idx] = el;
                          }}
                          className="w-full h-full will-change-[filter]"
                        >
                          <SwatchPicture
                            bolt={bolt}
                            isActive={isActive}
                            scrollDrivenShadow
                            priority={idx < 3}
                          />
                        </div>
                      </div>
                      {isActive && (
                        <span
                          aria-hidden="true"
                          className="pointer-events-none hidden lg:inline-flex items-center gap-1.5 absolute -bottom-5 left-1/2 -translate-x-1/2 rounded-full bg-surface/94 border border-outline-variant/90 px-3 py-1 font-label text-[9.5px] font-semibold uppercase tracking-[1.1px] text-on-surface opacity-0 group-hover:opacity-100 transition-opacity duration-200 whitespace-nowrap shadow-xs"
                        >
                          <ZoomIn className="w-3 h-3 text-secondary" />
                          <span>Inspect weave</span>
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* MOBILE PROGRESS STRIP (BETWEEN SWATCH STACK AND DETAILS) */}
              <div className="lg:hidden flex flex-col gap-2 py-2 shrink-0">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    {bolts.map((bolt, idx) => {
                      const isActive = idx === safeActiveIndex;
                      return (
                        <button
                          key={bolt.id}
                          type="button"
                          onClick={() => scrollToFabric(idx)}
                          aria-label={`Jump to fabric ${bolt.boltNumber}: ${bolt.name}`}
                          aria-current={isActive ? 'step' : undefined}
                          className={`px-2 py-0.5 rounded-full font-label text-[10px] font-semibold tabular-nums transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer ${
                            isActive
                              ? 'bg-primary text-on-primary scale-105'
                              : 'text-on-surface-variant hover:text-on-surface'
                          }`}
                        >
                          {bolt.boltNumber}
                        </button>
                      );
                    })}
                  </div>
                  <span className="font-label text-[10px] uppercase tracking-[1.1px] text-on-surface-variant">
                    {count > 1 ? 'Scroll' : '1 cloth'}
                  </span>
                </div>
                <div className="w-full h-[2px] rounded-full bg-outline-variant/65 overflow-hidden">
                  <div
                    ref={mobileBarFillRef}
                    className="h-full w-full origin-left bg-primary will-change-transform"
                    style={{ transform: `scaleX(${count === 1 ? 1 : 0.14})` }}
                  />
                </div>
              </div>

              {/* DESKTOP MIDDLE: SLIM VERTICAL PROGRESS RAIL */}
              <div className="hidden lg:flex flex-col items-center justify-center w-[96px] xl:w-[116px] shrink-0 gap-4 select-none">
                {count > 1 && (
                  <button
                    type="button"
                    onClick={() => scrollToFabric(safeActiveIndex - 1)}
                    disabled={safeActiveIndex <= 0}
                    aria-label="Previous fabric"
                    className="inline-flex items-center justify-center w-7 h-7 rounded-full text-on-surface-variant hover:text-primary disabled:opacity-25 disabled:cursor-default transition-colors cursor-pointer"
                  >
                    <ChevronUp className="w-4 h-4" />
                  </button>
                )}

                {count === 1 ? (
                  <div className="flex items-center gap-3 py-2">
                    <span
                      aria-hidden="true"
                      className="w-[8px] h-[8px] rounded-full bg-primary ring-[2px] ring-surface shadow-[0_0_0_1px_rgba(184,147,82,0.85)]"
                    />
                    <span className="inline-flex items-center gap-2 font-label text-[11px] font-semibold tabular-nums tracking-[0.8px] text-primary">
                      <span
                        aria-hidden="true"
                        className="h-[1.5px] w-3 rounded-full bg-secondary"
                      />
                      <span>{activeBolt.boltNumber}</span>
                    </span>
                  </div>
                ) : (
                  <div
                    className={`relative flex items-stretch gap-3.5 ${
                      count <= 3
                        ? 'h-[92px] xl:h-[104px]'
                        : 'h-[260px] xl:h-[290px]'
                    }`}
                  >
                    {/* Slim vertical progress track aligned center-to-center from first to last cloth */}
                    <div className="relative w-3 flex justify-center">
                      <div
                        ref={railTrackRef}
                        className="relative w-[2px] my-[8px] flex-1 rounded-full bg-outline-variant/75"
                      >
                        <div
                          ref={railFillRef}
                          className="w-full h-full origin-top rounded-full bg-primary will-change-transform"
                          style={{ transform: 'scaleY(0.002)' }}
                        />
                        <span
                          ref={railBeadRef}
                          aria-hidden="true"
                          className="pointer-events-none absolute top-0 left-1/2 -mt-[4px] w-[8px] h-[8px] rounded-full bg-primary ring-[2px] ring-surface shadow-[0_0_0_1px_rgba(184,147,82,0.85)] will-change-transform"
                          style={{ transform: 'translate3d(-50%, 0px, 0)' }}
                        />
                      </div>
                    </div>

                    {/* Clickable cloth numbers with continuous scroll-synced highlight */}
                    <div className="flex flex-col justify-between h-full">
                      {bolts.map((bolt, idx) => {
                        const isActive = idx === safeActiveIndex;
                        return (
                          <button
                            key={bolt.id}
                            type="button"
                            onClick={() => scrollToFabric(idx)}
                            aria-label={`Fabric ${bolt.boltNumber}: ${bolt.name}`}
                            aria-current={isActive ? 'step' : undefined}
                            className="group h-4 flex items-center gap-2 font-label text-[11px] tabular-nums tracking-[0.8px] text-primary cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tertiary rounded-xs"
                          >
                            <span
                              ref={(el) => {
                                railTickRefs.current[idx] = el;
                              }}
                              aria-hidden="true"
                              className={`h-[1.5px] w-2.5 origin-left rounded-full will-change-transform transition-colors duration-300 ${
                                isActive
                                  ? 'bg-secondary'
                                  : 'bg-on-surface-variant group-hover:bg-primary'
                              }`}
                            />
                            <span
                              ref={(el) => {
                                railNumRefs.current[idx] = el;
                              }}
                              className={`inline-block origin-left will-change-transform transition-colors duration-300 ${
                                isActive
                                  ? 'font-semibold text-primary'
                                  : 'font-medium text-on-surface-variant group-hover:text-primary'
                              }`}
                            >
                              {bolt.boltNumber}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {count > 1 && (
                  <button
                    type="button"
                    onClick={() => scrollToFabric(safeActiveIndex + 1)}
                    disabled={safeActiveIndex >= count - 1}
                    aria-label="Next fabric"
                    className="inline-flex items-center justify-center w-7 h-7 rounded-full text-on-surface-variant hover:text-primary disabled:opacity-25 disabled:cursor-default transition-colors cursor-pointer"
                  >
                    <ChevronDown className="w-4 h-4" />
                  </button>
                )}

                <span className="font-label text-[9.5px] font-semibold uppercase tracking-[1.3px] text-on-surface-variant/85 text-center leading-[14px] max-w-[78px]">
                  {count > 1
                    ? 'Scroll to explore'
                    : `${activeFilterDef.label} bolt`}
                </span>
              </div>

              {/* RIGHT (~45% desktop) / BOTTOM (mobile): OPEN DETAILS PANEL */}
              <div className="flex-1 min-w-0 lg:pl-4 xl:pl-6 flex flex-col justify-center overflow-y-auto lg:overflow-visible">
                <AnimatePresence mode="wait">
                  <motion.div
                    key={activeBolt.id}
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                  >
                    {renderDetailsContent(activeBolt, !isDesktop, safeActiveIndex)}
                  </motion.div>
                </AnimatePresence>
              </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* BESPOKE COMMISSION STUDIO MODAL */}
      {studioBolt && (
        <div
          className="fixed inset-0 z-50 bg-primary/35 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-6"
          onClick={() => setStudioBolt(null)}
        >
          <div
            className="w-full max-w-xl bg-surface border border-outline-variant rounded-t-2xl sm:rounded-md p-6 lg:p-8 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label={`Commission a piece in ${studioBolt.name}`}
          >
            <div className="flex items-start justify-between gap-4 border-b border-outline-variant pb-4">
              <div>
                <span className="font-label text-[11px] font-semibold uppercase tracking-[1.2px] text-secondary">
                  Fabric &amp; Colour Studio · {studioBolt.boltNumber}
                </span>
                <h2 className="font-display text-[28px] leading-[34px] font-medium text-on-surface mt-1">
                  {studioBolt.name}
                </h2>
                <p className="font-body text-[13px] text-on-surface-variant mt-0.5">
                  {studioBolt.composition} · {studioBolt.weight} ·{' '}
                  {formatFabricSurcharge(studioBolt)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setStudioBolt(null)}
                aria-label="Close studio configurator"
                className="inline-flex items-center justify-center w-9 h-9 rounded-full border border-outline-variant text-on-surface hover:border-primary cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCommissionSubmit} className="flex flex-col gap-5 pt-5">
              {/* Floating Silhouette Preview (no box or backdrop behind garment) */}
              {activeStudioProduct && (
                <div className="relative flex items-center gap-5 py-2">
                  <div className="relative w-28 sm:w-32 aspect-[4/5] shrink-0 flex items-center justify-center">
                    <ProductPicture
                      product={activeStudioProduct}
                      customCutoutUrl={customCutouts[activeStudioProduct.id]}
                      sizes="140px"
                      shadowTone="on-light"
                      className="w-full h-full object-contain"
                    />
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute -bottom-1 left-1/2 -translate-x-1/2 w-[56%] h-2.5 rounded-full blur-[6px] opacity-20"
                      style={{
                        background:
                          'radial-gradient(ellipse at center, rgba(42,22,16,0.65) 0%, transparent 72%)',
                      }}
                    />
                  </div>
                  <div className="min-w-0 flex flex-col gap-1">
                    <span className="font-label text-[10px] font-semibold uppercase tracking-[1.2px] text-secondary">
                      Selected Silhouette · {activeStudioProduct.categoryLabel}
                    </span>
                    <span className="font-display text-[22px] leading-[26px] font-medium text-on-surface">
                      {activeStudioProduct.name}
                    </span>
                    <span className="font-body text-[13px] text-on-surface-variant">
                      {chosenColour || studioBolt.swatches[0]?.name} · {studioBolt.name}
                    </span>
                  </div>
                </div>
              )}

              {/* Step 1: Choose Silhouette */}
              <div>
                <span className="block font-label text-[11px] font-semibold uppercase tracking-[1.2px] text-on-surface-variant pb-2">
                  1. Select Silhouette
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {availableSilhouettes.map((item) => {
                    const selected = activeStudioProduct?.id === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setChosenProductId(item.id)}
                        className={`text-left p-3 rounded-md border transition-colors cursor-pointer flex items-center gap-3 ${
                          selected
                            ? 'border-primary bg-surface ring-1 ring-primary'
                            : 'border-outline-variant bg-surface hover:border-outline'
                        }`}
                      >
                        <div className="w-11 aspect-[4/5] shrink-0 flex items-center justify-center">
                          <ProductPicture
                            product={item}
                            customCutoutUrl={customCutouts[item.id]}
                            sizes="64px"
                            shadowTone="subtle"
                            className="w-full h-full object-contain"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="font-headline text-[16px] font-semibold text-on-surface truncate">
                              {item.name}
                            </span>
                          </div>
                          <span className="block font-body text-[12px] text-on-surface-variant mt-0.5 tabular-nums">
                            {item.categoryLabel} · {formatINR(item.price)}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Step 2: Colourway */}
              <div>
                <span className="block font-label text-[11px] font-semibold uppercase tracking-[1.2px] text-on-surface-variant pb-2">
                  2. Select Cloth Colour
                </span>
                <div className="flex flex-wrap gap-2.5">
                  {studioBolt.swatches.map((swatch) => {
                    const selected =
                      (chosenColour || studioBolt.swatches[0]?.name) === swatch.name;
                    return (
                      <button
                        key={swatch.name}
                        type="button"
                        onClick={() => setChosenColour(swatch.name)}
                        className={`inline-flex items-center gap-2 rounded-full px-3.5 py-2 border font-body text-[13px] cursor-pointer transition-colors ${
                          selected
                            ? 'border-primary bg-surface-container-low text-on-surface'
                            : 'border-outline-variant bg-surface text-on-surface-variant hover:border-outline'
                        }`}
                      >
                        <span
                          className="w-3.5 h-3.5 rounded-full border border-outline-variant"
                          style={{ backgroundColor: swatch.hex }}
                        />
                        <span>{swatch.name}</span>
                        {selected && <Check className="w-3.5 h-3.5 text-secondary" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Step 3: Size */}
              <div>
                <div className="flex items-center justify-between pb-2">
                  <span className="font-label text-[11px] font-semibold uppercase tracking-[1.2px] text-on-surface-variant">
                    3. Cutting Specification
                  </span>
                  {onOpenSizeGuide && activeStudioProduct && (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenSizeGuide(activeStudioProduct.category, (sz) =>
                          setChosenSize(sz)
                        )
                      }
                      className="inline-flex items-center gap-1 font-label text-[11px] font-semibold uppercase tracking-[1px] text-secondary hover:text-primary cursor-pointer"
                    >
                      <Ruler className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Size guide</span>
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {SIZES.map((sz) => {
                    const selected = chosenSize === sz;
                    return (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => setChosenSize(sz)}
                        className={`rounded-full px-4 py-2 font-label text-[11px] font-semibold uppercase tracking-[1px] transition-colors cursor-pointer ${
                          selected
                            ? 'bg-primary text-on-primary'
                            : 'border border-outline-variant bg-surface-container-low text-on-surface hover:border-primary'
                        }`}
                      >
                        {sz}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Optional Patron Notes */}
              <div>
                <label
                  htmlFor="bespoke-notes"
                  className="block font-label text-[11px] font-semibold uppercase tracking-[1.2px] text-on-surface-variant pb-1.5"
                >
                  Tailoring Notes (Optional)
                </label>
                <input
                  id="bespoke-notes"
                  type="text"
                  value={customNotes}
                  onChange={(e) => setCustomNotes(e.target.value)}
                  placeholder="e.g., 40-inch chest, slightly relaxed sleeve, monogram cuff"
                  className="w-full rounded-md border border-outline-variant bg-surface-container-low px-3.5 py-2.5 font-body text-[14px] text-on-surface placeholder:text-outline focus:border-primary focus:outline-none focus:ring-2 focus:ring-tertiary"
                />
              </div>

              <div className="border-t border-outline-variant pt-4 flex items-center justify-between gap-4">
                <div>
                  <span className="block font-label text-[11px] font-semibold uppercase tracking-[1.2px] text-on-surface-variant">
                    Commission Total
                  </span>
                  <span className="font-headline text-[24px] font-semibold text-on-surface tabular-nums">
                    {formatINR(computeTotal(activeStudioProduct, studioBolt))}
                  </span>
                </div>
                <button
                  type="submit"
                  className="inline-flex items-center gap-2 rounded-full bg-primary text-on-primary px-6 py-3.5 font-label text-[12px] font-semibold uppercase tracking-[1px] hover:bg-secondary transition-colors cursor-pointer"
                >
                  <span>Commission Piece</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* HIGH-RESOLUTION MICROSCOPIC TEXTURE ZOOM VIEW */}
      <FabricMicroscopeModal
        bolt={microscopeIndex !== null ? bolts[microscopeIndex] || null : null}
        totalBolts={count}
        hasPrev={microscopeIndex !== null && microscopeIndex > 0}
        hasNext={microscopeIndex !== null && microscopeIndex < count - 1}
        onPrev={() => {
          if (microscopeIndex === null || microscopeIndex <= 0) return;
          const prevIdx = microscopeIndex - 1;
          playFabricRustle('cloth');
          setMicroscopeIndex(prevIdx);
          scrollToFabric(prevIdx, true);
        }}
        onNext={() => {
          if (microscopeIndex === null || microscopeIndex >= count - 1) return;
          const nextIdx = microscopeIndex + 1;
          playFabricRustle('cloth');
          setMicroscopeIndex(nextIdx);
          scrollToFabric(nextIdx, true);
        }}
        onClose={() => setMicroscopeIndex(null)}
        onCommission={(bolt) => {
          setMicroscopeIndex(null);
          openStudioForBolt(bolt);
        }}
      />

      {/* COMPREHENSIVE PATRON FABRIC CARE GUIDE MODAL */}
      <FabricCareGuideModal
        open={careGuideFabricId !== null}
        initialFabricId={careGuideFabricId}
        onClose={() => setCareGuideFabricId(null)}
        onCommission={(bolt) => {
          setCareGuideFabricId(null);
          openStudioForBolt(bolt);
        }}
      />
    </div>
  );
}
