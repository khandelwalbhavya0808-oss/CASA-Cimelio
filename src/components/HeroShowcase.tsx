import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react';
import {
  buildCategoryFilters,
  formatINR,
  type CategoryId,
  type Product,
} from '../data/catalog';
import { buildStagePalette, type StagePalette } from '../utils/stagePalette';
import type { IntroPhase } from './LoadingCurtain';
import { ProductPicture } from './ProductPicture';

interface HeroShowcaseProps {
  products: Product[];
  bgOverrides: Record<string, string>;
  customCutouts: Record<string, string>;
  introPhase?: IntroPhase;
  onSelectProduct: (product: Product) => void;
  onReplayIntro: () => void;
}

interface CardTransform {
  x: number;
  y: number;
  scale: number;
  opacity: number;
  zIndex: number;
  shadowOpacity: number;
}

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

/**
 * Continuous piecewise-linear transform for a floating garment at fractional offset `delta = idx - progress`.
 * Right items (+1) slide smoothly into centre and grow to full scale;
 * Centre item (0) moves left (-1) while shrinking and fading gracefully.
 */
function interpolateCardTransform(
  delta: number,
  step1: number,
  step2: number,
  step3: number
): CardTransform {
  const stops: [number, number, number, number, number][] = [
    [-3.6, -(step3 + 110), 28, 0.28, 0],
    [-3, -step3, 24, 0.36, 0.22],
    [-2, -step2, 17, 0.48, 0.48],
    [-1, -step1, 9, 0.65, 0.72],
    [0, 0, 0, 1.0, 1.0],
    [1, step1, 8, 0.66, 0.88],
    [2, step2, 16, 0.48, 0.68],
    [3, step3, 22, 0.36, 0.42],
    [3.6, step3 + 110, 26, 0.28, 0],
  ];

  const abs = Math.abs(delta);
  const zIndex = Math.max(1, Math.round(30 - abs * 9));
  const shadowOpacity = clamp(1 - abs * 0.42, 0.32, 1);

  if (delta <= stops[0][0]) {
    const [, x, y, scale, opacity] = stops[0];
    return { x, y, scale, opacity, zIndex, shadowOpacity };
  }
  const last = stops[stops.length - 1];
  if (delta >= last[0]) {
    const [, x, y, scale, opacity] = last;
    return { x, y, scale, opacity, zIndex, shadowOpacity };
  }

  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i];
    const b = stops[i + 1];
    if (delta >= a[0] && delta <= b[0]) {
      const t = (delta - a[0]) / (b[0] - a[0]);
      return {
        x: lerp(a[1], b[1], t),
        y: lerp(a[2], b[2], t),
        scale: lerp(a[3], b[3], t),
        opacity: lerp(a[4], b[4], t),
        zIndex,
        shadowOpacity,
      };
    }
  }

  return { x: 0, y: 0, scale: 1, opacity: 1, zIndex: 30, shadowOpacity: 1 };
}

export function HeroShowcase({
  products,
  bgOverrides,
  customCutouts,
  introPhase = 'done',
  onSelectProduct,
  onReplayIntro,
}: HeroShowcaseProps) {
  const [category, setCategory] = useState<CategoryId>('all');
  const [activeIndex, setActiveIndex] = useState(0);
  const [bgStage, setBgStage] = useState<{ active: number; prev: number }>({
    active: 0,
    prev: 0,
  });
  const [pair, setPair] = useState<{ base: number; next: number }>({ base: 0, next: 1 });
  const [viewportWidth, setViewportWidth] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1440
  );
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false
  );

  // Refs for zero-jank native scroll -> GPU transform/opacity updates
  const runwayRef = useRef<HTMLDivElement | null>(null);
  const stickyRef = useRef<HTMLDivElement | null>(null);
  const garmentRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const shadowRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const metaARef = useRef<HTMLDivElement | null>(null);
  const metaBRef = useRef<HTMLDivElement | null>(null);
  const progressBarRef = useRef<HTMLDivElement | null>(null);
  const reducedCardRefs = useRef<(HTMLElement | null)[]>([]);

  const targetProgressRef = useRef(0);
  const visualProgressRef = useRef(0);
  const rafIdRef = useRef<number | null>(null);
  const snapTimerRef = useRef<number | null>(null);
  const progScrollTimerRef = useRef<number | null>(null);
  const isProgrammaticScrollRef = useRef(false);
  const isTouchingRef = useRef(false);
  const activeIndexRef = useRef(0);
  const bgActiveRef = useRef(0);
  const intendedIndexRef = useRef(0);
  const pairRef = useRef<{ base: number; next: number }>({ base: 0, next: 1 });

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setPrefersReducedMotion(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const heroFilters = useMemo(() => buildCategoryFilters(products), [products]);

  useEffect(() => {
    if (category !== 'all' && !heroFilters.some((f) => f.id === category)) {
      setCategory('all');
      setActiveIndex(0);
    }
  }, [category, heroFilters]);

  const orderedProducts = useMemo(() => {
    const sorted = [...products].sort((a, b) => a.order - b.order);
    if (category === 'all') return sorted;
    return sorted.filter((p) => p.category === category);
  }, [products, category]);

  const count = orderedProducts.length;

  const palettes: StagePalette[] = useMemo(
    () =>
      orderedProducts.map((p) =>
        buildStagePalette(
          p.garmentColorHex,
          p.backdropLabel,
          bgOverrides[p.id] || p.backgroundColorOverride,
          p.preferLightStage
        )
      ),
    [orderedProducts, bgOverrides]
  );

  // Preserve exact cover-flow spacing and sizes across desktop, tablet, and phone
  const isCompact = viewportWidth < 640;
  const isMedium = viewportWidth >= 640 && viewportWidth < 1024;
  const cardWidth = isCompact ? 205 : isMedium ? 280 : 350;
  const step1 = isCompact ? 182 : isMedium ? 260 : 340;
  const step2 = isCompact ? 315 : isMedium ? 450 : 575;
  const step3 = isCompact ? 425 : isMedium ? 600 : 760;

  const safeIndex = Math.min(activeIndex, Math.max(0, count - 1));
  const safeBgActive = Math.min(bgStage.active, Math.max(0, count - 1));
  const safeBgPrev = Math.min(bgStage.prev, Math.max(0, count - 1));
  const activeProduct = orderedProducts[safeIndex] || products[0];
  const activePalette = palettes[safeIndex] || buildStagePalette('#442E21', 'COLLECTION');
  const activeBgPalette = palettes[safeBgActive] || activePalette;
  const prevBgPalette = palettes[safeBgPrev] || activeBgPalette;
  const isDark = activeBgPalette.isDark;

  const safeBase = Math.min(pair.base, Math.max(0, count - 1));
  const safeNext = Math.min(pair.next, Math.max(0, count - 1));
  const baseProduct = orderedProducts[safeBase] || activeProduct;
  const nextProduct = orderedProducts[safeNext] || activeProduct;

  /**
   * Computes exact GPU-only DOM transforms and opacities from continuous scroll progress `p in [0, count - 1]`.
   */
  const applyVisualProgress = useCallback(
    (p: number) => {
      const maxIdx = Math.max(0, count - 1);
      const clampedP = clamp(p, 0, maxIdx);
      const base = Math.min(maxIdx, Math.floor(clampedP));
      const next = Math.min(maxIdx, base + 1);
      const frac = base === next ? 0 : clampedP - base;

      // Sync React pair state ONLY when crossing an integer garment boundary
      const pairChanged = pairRef.current.base !== base || pairRef.current.next !== next;
      if (pairChanged) {
        pairRef.current = { base, next };
        setPair({ base, next });
      }

      // Sync nearest centered index ONLY when crossing the 0.5 midpoint
      const nearest = clamp(Math.round(clampedP), 0, maxIdx);
      if (activeIndexRef.current !== nearest) {
        activeIndexRef.current = nearest;
        if (!isProgrammaticScrollRef.current) {
          intendedIndexRef.current = nearest;
        }
        setActiveIndex(nearest);
      }

      // Background colour ONLY transitions once the incoming cloth reaches the middle (within 22% of center)
      const distToCenter = Math.abs(clampedP - nearest);
      if (distToCenter <= 0.22 && bgActiveRef.current !== nearest) {
        const previousBg = Math.min(bgActiveRef.current, maxIdx);
        bgActiveRef.current = nearest;
        setBgStage({ active: nearest, prev: previousBg });
      } else if (bgActiveRef.current > maxIdx) {
        bgActiveRef.current = maxIdx;
        setBgStage({ active: maxIdx, prev: maxIdx });
      }

      // 1. Floating garments: GPU translate3d + scale + opacity only
      for (let i = 0; i < count; i++) {
        const el = garmentRefs.current[i];
        if (!el) continue;
        const delta = i - clampedP;
        const tf = interpolateCardTransform(delta, step1, step2, step3);
        el.style.transform = `translate3d(${tf.x.toFixed(2)}px, ${tf.y.toFixed(2)}px, 0) scale(${tf.scale.toFixed(4)})`;
        el.style.opacity = tf.opacity.toFixed(4);
        el.style.zIndex = String(tf.zIndex);
        el.style.pointerEvents = Math.abs(delta) <= 3.15 ? 'auto' : 'none';

        const shadowEl = shadowRefs.current[i];
        if (shadowEl) {
          shadowEl.style.opacity = tf.shadowOpacity.toFixed(3);
        }
      }

      // 2. Bottom metadata: skip pre-commit writes on pair change so useLayoutEffect paints cleanly with zero 1-frame flash
      if (!pairChanged) {
        const metaA = metaARef.current;
        const metaB = metaBRef.current;
        if (metaA && metaB) {
          if (base === next) {
            metaA.style.opacity = '1';
            metaA.style.transform = 'translate3d(0, 0, 0)';
            metaB.style.opacity = '0';
            metaB.style.transform = 'translate3d(0, 12px, 0)';
          } else {
            const outT = smoothstep(clamp(frac / 0.46, 0, 1));
            const inT = smoothstep(clamp((frac - 0.5) / 0.5, 0, 1));
            metaA.style.opacity = (1 - outT).toFixed(4);
            metaA.style.transform = `translate3d(0, ${(-12 * outT).toFixed(2)}px, 0)`;
            metaB.style.opacity = inT.toFixed(4);
            metaB.style.transform = `translate3d(0, ${(14 * (1 - inT)).toFixed(2)}px, 0)`;
          }
        }
      }

      // 5. Thin progress line near counter (01 -> N) via GPU scaleX
      if (progressBarRef.current) {
        const fill = count <= 1 ? 1 : (1 + clampedP) / count;
        progressBarRef.current.style.transform = `scaleX(${fill.toFixed(4)})`;
      }
    },
    [count, palettes, step1, step2, step3]
  );

  // Measure native scroll position -> continuous progress in [0, count - 1]
  const readNativeScrollProgress = useCallback((): {
    progress: number;
    scrolled: number;
    travel: number;
    runwayTopAbs: number;
  } => {
    const runwayEl = runwayRef.current;
    const stickyEl = stickyRef.current;
    if (!runwayEl || !stickyEl || count <= 1) {
      const top = runwayEl ? window.scrollY + runwayEl.getBoundingClientRect().top : 0;
      return { progress: 0, scrolled: 0, travel: 0, runwayTopAbs: top };
    }
    const rect = runwayEl.getBoundingClientRect();
    const travel = Math.max(0, runwayEl.offsetHeight - stickyEl.offsetHeight);
    const scrolled = -rect.top;
    const norm = travel > 0 ? clamp(scrolled / travel, 0, 1) : 0;
    return {
      progress: norm * (count - 1),
      scrolled,
      travel,
      runwayTopAbs: window.scrollY + rect.top,
    };
  }, [count]);

  const scrollToGarmentIndex = useCallback(
    (targetIdx: number, behavior: ScrollBehavior = 'smooth') => {
      const maxIdx = Math.max(0, count - 1);
      const clampedIdx = clamp(targetIdx, 0, maxIdx);
      intendedIndexRef.current = clampedIdx;

      if (prefersReducedMotion) {
        activeIndexRef.current = clampedIdx;
        setActiveIndex(clampedIdx);
        const card = reducedCardRefs.current[clampedIdx];
        if (card) {
          card.scrollIntoView({ behavior: 'auto', block: 'start' });
        }
        return;
      }

      const { travel, runwayTopAbs } = readNativeScrollProgress();
      const targetY =
        maxIdx === 0 || travel <= 0
          ? Math.max(0, Math.round(runwayTopAbs))
          : Math.max(0, Math.round(runwayTopAbs + (clampedIdx / maxIdx) * travel));

      if (snapTimerRef.current !== null) {
        window.clearTimeout(snapTimerRef.current);
        snapTimerRef.current = null;
      }

      if (behavior === 'instant') {
        isProgrammaticScrollRef.current = false;
        targetProgressRef.current = clampedIdx;
        visualProgressRef.current = clampedIdx;
        window.scrollTo({ top: targetY, behavior: 'instant' as ScrollBehavior });
        applyVisualProgress(clampedIdx);
        return;
      }

      isProgrammaticScrollRef.current = true;
      if (progScrollTimerRef.current !== null) {
        window.clearTimeout(progScrollTimerRef.current);
      }
      progScrollTimerRef.current = window.setTimeout(() => {
        isProgrammaticScrollRef.current = false;
      }, 950);

      window.scrollTo({ top: targetY, behavior });
    },
    [count, prefersReducedMotion, readNativeScrollProgress, applyVisualProgress]
  );

  // Settle smoothly on the nearest garment once the visitor stops scrolling inside the pinned zone
  const performSnapIfNeeded = useCallback(() => {
    if (prefersReducedMotion || isProgrammaticScrollRef.current || isTouchingRef.current || count <= 1) {
      return;
    }
    const { progress, scrolled, travel, runwayTopAbs } = readNativeScrollProgress();
    if (travel <= 0) return;

    // Only snap while inside the pinned runway (never fight scrolling past the last garment or above the first)
    if (scrolled <= 2 || scrolled >= travel - 2) return;

    const nearest = clamp(Math.round(progress), 0, count - 1);
    if (Math.abs(progress - nearest) < 0.012) return;

    const targetY = Math.max(0, Math.round(runwayTopAbs + (nearest / (count - 1)) * travel));
    isProgrammaticScrollRef.current = true;
    intendedIndexRef.current = nearest;
    if (progScrollTimerRef.current !== null) {
      window.clearTimeout(progScrollTimerRef.current);
    }
    progScrollTimerRef.current = window.setTimeout(() => {
      isProgrammaticScrollRef.current = false;
    }, 520);

    window.scrollTo({ top: targetY, behavior: 'smooth' });
  }, [count, prefersReducedMotion, readNativeScrollProgress]);

  // Native passive scroll listener + damped rAF follower for silky 60fps wheel, trackpad, and touch motion
  useEffect(() => {
    if (prefersReducedMotion) return;

    const startRaf = () => {
      if (rafIdRef.current !== null) return;
      const tick = () => {
        const target = targetProgressRef.current;
        const current = visualProgressRef.current;
        const diff = target - current;

        if (Math.abs(diff) < 0.0008) {
          visualProgressRef.current = target;
          applyVisualProgress(target);
          rafIdRef.current = null;
          return;
        }

        // Responsive critically-damped lerp: tracks touch/trackpad tightly and softens discrete wheel steps
        const nextVal = current + diff * 0.26;
        visualProgressRef.current = nextVal;
        applyVisualProgress(nextVal);
        rafIdRef.current = window.requestAnimationFrame(tick);
      };
      rafIdRef.current = window.requestAnimationFrame(tick);
    };

    const onScroll = () => {
      const { progress } = readNativeScrollProgress();
      targetProgressRef.current = progress;
      startRaf();

      if (snapTimerRef.current !== null) {
        window.clearTimeout(snapTimerRef.current);
      }
      if (!isProgrammaticScrollRef.current && !isTouchingRef.current) {
        snapTimerRef.current = window.setTimeout(performSnapIfNeeded, 150);
      }
    };

    const onScrollEnd = () => {
      if (isProgrammaticScrollRef.current) {
        isProgrammaticScrollRef.current = false;
        if (progScrollTimerRef.current !== null) {
          window.clearTimeout(progScrollTimerRef.current);
          progScrollTimerRef.current = null;
        }
        return;
      }
      if (snapTimerRef.current !== null) {
        window.clearTimeout(snapTimerRef.current);
        snapTimerRef.current = null;
      }
      performSnapIfNeeded();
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
      snapTimerRef.current = window.setTimeout(performSnapIfNeeded, 170);
    };

    // Sync immediately on mount or layout change
    const initial = readNativeScrollProgress();
    targetProgressRef.current = initial.progress;
    visualProgressRef.current = initial.progress;
    applyVisualProgress(initial.progress);

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('scrollend', onScrollEnd, { passive: true });
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    window.addEventListener('touchcancel', onTouchEnd, { passive: true });

    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('scrollend', onScrollEnd);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchEnd);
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
    };
  }, [prefersReducedMotion, readNativeScrollProgress, applyVisualProgress, performSnapIfNeeded]);

  // Synchronously re-apply GPU styles right after pair/filter/resize React commits so there is zero 1-frame flash
  useLayoutEffect(() => {
    if (prefersReducedMotion) return;
    applyVisualProgress(visualProgressRef.current);
  }, [prefersReducedMotion, pair, orderedProducts, palettes, viewportWidth, applyVisualProgress]);

  const goPrev = useCallback(() => {
    if (count <= 1) return;
    const baseIdx = isProgrammaticScrollRef.current
      ? intendedIndexRef.current
      : activeIndexRef.current;
    const prevIdx = baseIdx > 0 ? baseIdx - 1 : count - 1;
    scrollToGarmentIndex(prevIdx, 'smooth');
  }, [count, scrollToGarmentIndex]);

  const goNext = useCallback(() => {
    if (count <= 1) return;
    const baseIdx = isProgrammaticScrollRef.current
      ? intendedIndexRef.current
      : activeIndexRef.current;
    const nextIdx = baseIdx < count - 1 ? baseIdx + 1 : 0;
    scrollToGarmentIndex(nextIdx, 'smooth');
  }, [count, scrollToGarmentIndex]);

  const handleCategoryChange = (nextCat: CategoryId) => {
    if (nextCat === category) {
      scrollToGarmentIndex(0, 'smooth');
      return;
    }

    setCategory(nextCat);
    activeIndexRef.current = 0;
    bgActiveRef.current = 0;
    intendedIndexRef.current = 0;
    pairRef.current = { base: 0, next: 1 };
    setActiveIndex(0);
    setBgStage({ active: 0, prev: 0 });
    setPair({ base: 0, next: 1 });
    targetProgressRef.current = 0;
    visualProgressRef.current = 0;

    // Scroll back to the first piece of the newly selected filter without mid-runway jump
    const runwayEl = runwayRef.current;
    const runwayTopAbs = runwayEl
      ? Math.max(0, Math.round(window.scrollY + runwayEl.getBoundingClientRect().top))
      : 0;
    if (snapTimerRef.current !== null) {
      window.clearTimeout(snapTimerRef.current);
      snapTimerRef.current = null;
    }
    window.scrollTo({
      top: runwayTopAbs,
      behavior: (prefersReducedMotion ? 'auto' : 'instant') as ScrollBehavior,
    });
  };

  // Keyboard Left/Right arrows stay synced with scroll position
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }
      if (e.key === 'ArrowRight') {
        goNext();
      } else if (e.key === 'ArrowLeft') {
        goPrev();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [goNext, goPrev]);

  if (!activeProduct) return null;

  // =========================================================================
  // REDUCED-MOTION ACCESSIBLE MODE: No pinning, simple vertical list (1/screen)
  // =========================================================================
  if (prefersReducedMotion) {
    return (
      <section
        id="main"
        aria-label="Casa Cimelio Featured Showcase"
        className="relative w-full"
      >
        <div
          ref={runwayRef}
          className="w-full"
        >
          {orderedProducts.map((product, idx) => {
            const pal = palettes[idx] || activePalette;
            const dark = pal.isDark;
            const fill = count <= 1 ? 1 : (idx + 1) / count;

            return (
              <article
                key={product.id}
                ref={(el) => {
                  reducedCardRefs.current[idx] = el;
                }}
                style={{ background: pal.radial }}
                className="relative w-full min-h-[100svh] overflow-hidden flex flex-col justify-between pt-24 lg:pt-28 pb-7 lg:pb-10 transition-opacity duration-300"
              >
                {/* Top bar (filters shown on first slide, counter + progress line on every slide) */}
                <div className="relative z-20 w-full max-w-[1440px] mx-auto px-4 lg:px-12 flex flex-wrap items-center justify-between gap-3">
                  {idx === 0 ? (
                    <div
                      role="tablist"
                      aria-label="Showcase Categories"
                      className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto max-w-full pb-1 sm:pb-0"
                    >
                      {heroFilters.map((filter) => {
                        const active = category === filter.id;
                        return (
                          <button
                            key={filter.id}
                            type="button"
                            role="tab"
                            aria-selected={active}
                            onClick={() => handleCategoryChange(filter.id)}
                            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 font-label text-[11px] font-semibold uppercase tracking-[1.1px] transition-opacity whitespace-nowrap shrink-0 cursor-pointer ${
                              active
                                ? dark
                                  ? 'bg-[#FBF7F2] text-[#230C0E]'
                                  : 'bg-[#230C0E] text-[#FBF7F2]'
                                : dark
                                  ? 'bg-white/12 text-[#FBF7F2] border border-white/20'
                                  : 'bg-[#230C0E]/10 text-[#230C0E] border border-[#230C0E]/20'
                            }`}
                          >
                            <span>{filter.mobileLabel}</span>
                            <span className="opacity-75 tabular-nums">{filter.count}</span>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <span
                      className={`font-label text-[11px] font-semibold uppercase tracking-[1.2px] ${
                        dark ? 'text-[#FBF7F2]/75' : 'text-[#230C0E]/75'
                      }`}
                    >
                      {product.categoryLabel}
                    </span>
                  )}

                  <div className="flex items-center gap-4 shrink-0">
                    {idx === 0 && (
                      <button
                        id="cc-replay-btn"
                        type="button"
                        onClick={onReplayIntro}
                        className={`inline-flex items-center gap-1.5 font-label text-[10.5px] sm:text-[11px] font-semibold uppercase tracking-[1.2px] cursor-pointer whitespace-nowrap ${
                          dark ? 'text-[#FBF7F2]/85' : 'text-[#230C0E]/80'
                        }`}
                      >
                        <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.7} aria-hidden="true" />
                        <span className="hidden sm:inline">Replay intro</span>
                        <span className="sm:hidden">Replay</span>
                      </button>
                    )}

                    <div className="flex items-center gap-3">
                      <div
                        aria-hidden="true"
                        className={`relative w-14 sm:w-20 h-[2px] rounded-full overflow-hidden ${
                          dark ? 'bg-[#FBF7F2]/25' : 'bg-[#230C0E]/20'
                        }`}
                      >
                        <div
                          style={{
                            transform: `scaleX(${fill})`,
                            transformOrigin: 'left center',
                          }}
                          className={`absolute inset-0 rounded-full ${
                            dark ? 'bg-[#FBF7F2]' : 'bg-[#230C0E]'
                          }`}
                        />
                      </div>
                      <span
                        className={`font-label text-[12px] font-semibold uppercase tracking-[1.6px] tabular-nums ${
                          dark ? 'text-[#FBF7F2]' : 'text-[#230C0E]'
                        }`}
                      >
                        {String(idx + 1).padStart(2, '0')} / {String(count).padStart(2, '0')}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Centered Garment + Faded Category Word */}
                <div className="relative z-10 flex-1 w-full flex items-center justify-center min-h-[360px] my-2">
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 flex items-center justify-center pointer-events-none overflow-hidden px-4"
                  >
                    <span
                      style={{
                        color: pal.backdropWordHex,
                        opacity: dark ? 0.16 : 0.13,
                      }}
                      className="font-display font-semibold uppercase whitespace-nowrap tracking-[0.04em] leading-none text-[18vw] sm:text-[15vw] lg:text-[13vw]"
                    >
                      {pal.backdropLabel}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => onSelectProduct(product)}
                    aria-label={`Discover ${product.name}`}
                    style={{ width: cardWidth }}
                    className="relative aspect-[4/5] bg-transparent border-0 p-0 cursor-pointer flex items-center justify-center"
                  >
                    <ProductPicture
                      product={product}
                      customCutoutUrl={customCutouts[product.id]}
                      eager={idx === 0}
                      shadowTone={dark ? 'on-dark' : 'on-light'}
                      sizes="(max-width: 640px) 240px, (max-width: 1024px) 300px, 370px"
                      className="w-full h-full object-contain"
                    />
                  </button>
                </div>

                {/* Bottom Metadata + Discover */}
                <div className="relative z-20 w-full max-w-[1440px] mx-auto px-4 lg:px-12 flex flex-col sm:flex-row sm:items-end justify-between gap-5">
                  <div className="flex flex-col gap-1">
                    <span
                      className={`font-label text-[11px] font-semibold uppercase tracking-[1.4px] ${
                        dark ? 'text-[#FBF7F2]/85' : 'text-[#311114]/85'
                      }`}
                    >
                      {product.categoryLabel} · {formatINR(product.price)}
                    </span>
                    <h2
                      className={`font-title text-[26px] leading-[30px] sm:text-[34px] sm:leading-[38px] lg:text-[42px] lg:leading-[44px] font-bold uppercase tracking-[-0.02em] ${
                        dark ? 'text-[#FBF7F2]' : 'text-[#230C0E]'
                      }`}
                    >
                      {product.name}
                    </h2>
                    <p
                      className={`font-display italic text-[22px] leading-[26px] sm:text-[26px] sm:leading-[30px] font-medium ${
                        dark ? 'text-[#E5C996]' : 'text-[#4E2813]'
                      }`}
                    >
                      {product.editionLine}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => onSelectProduct(product)}
                    className={`w-fit inline-flex items-center justify-center gap-2 rounded-full px-6 py-3 font-label text-[12px] font-semibold uppercase tracking-[1.1px] cursor-pointer whitespace-nowrap shrink-0 ${
                      dark ? 'bg-[#FBF7F2] text-[#230C0E]' : 'bg-[#230C0E] text-[#FBF7F2]'
                    }`}
                  >
                    <span>Discover</span>
                    <ArrowRight className="w-4 h-4" strokeWidth={1.8} aria-hidden="true" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </section>
    );
  }

  // =========================================================================
  // SCROLL-DRIVEN PINNED CAROUSEL (100svh sticky viewport + 70svh per garment)
  // =========================================================================
  const runwayHeight = count <= 1 ? '100svh' : `calc(100svh + ${(count - 1) * 70}svh)`;

  return (
    <section
      id="main"
      ref={runwayRef}
      aria-label="Casa Cimelio Featured Showcase"
      style={{ height: runwayHeight }}
      className="relative w-full"
    >
      <div
        ref={stickyRef}
        className="sticky top-0 w-full h-[100svh] overflow-hidden flex flex-col justify-between pt-20 sm:pt-24 lg:pt-28 pb-5 sm:pb-7 lg:pb-10 select-none"
      >
        {/* Center-Triggered Ambient Radial Stage Background (changes only when cloth reaches middle) */}
        <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
          <div
            style={{ background: prevBgPalette.radial }}
            className="absolute inset-0"
          />
          <motion.div
            key={`${orderedProducts[safeBgActive]?.id || 'stage'}-${activeBgPalette.baseHex}`}
            initial={{ opacity: safeBgActive === safeBgPrev ? 1 : 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.48, ease: [0.22, 1, 0.36, 1] }}
            style={{ background: activeBgPalette.radial }}
            className="absolute inset-0 will-change-[opacity]"
          />
        </div>

        {/* Subtle architectural top vignette for pill header readability */}
        <div
          className="absolute inset-x-0 top-0 h-32 pointer-events-none z-10 transition-opacity duration-300"
          style={{
            background: isDark
              ? 'linear-gradient(to bottom, rgba(16,6,7,0.32), transparent)'
              : 'linear-gradient(to bottom, rgba(49,17,20,0.06), transparent)',
          }}
          aria-hidden="true"
        />

        {/* TOP STAGE BAR: Dynamic Category Filter Pills (Left) + Replay, Progress Line & Counter (Right) */}
        <div
          className={`relative z-20 w-full max-w-[1440px] mx-auto px-4 lg:px-12 flex flex-wrap items-center justify-between gap-3 transition-opacity duration-[400ms] ease-out will-change-[opacity] ${
            introPhase === 'active' ? 'opacity-0' : 'opacity-100'
          }`}
        >
          <div
            role="tablist"
            aria-label="Showcase Categories"
            className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto max-w-full pb-1 sm:pb-0"
          >
            {heroFilters.map((filter) => {
              const active = category === filter.id;
              return (
                <button
                  key={filter.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => handleCategoryChange(filter.id)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 font-label text-[11px] font-semibold uppercase tracking-[1.1px] transition-colors duration-200 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tertiary ${
                    active
                      ? isDark
                        ? 'bg-[#FBF7F2] text-[#230C0E] shadow-sm'
                        : 'bg-[#230C0E] text-[#FBF7F2] shadow-sm'
                      : isDark
                        ? 'bg-white/12 text-[#FBF7F2] hover:bg-white/20 border border-white/20'
                        : 'bg-[#230C0E]/10 text-[#230C0E] hover:bg-[#230C0E]/18 border border-[#230C0E]/20'
                  }`}
                >
                  <span>{filter.mobileLabel}</span>
                  <span className="opacity-75 tabular-nums">{filter.count}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <button
              id="cc-replay-btn"
              type="button"
              onClick={onReplayIntro}
              className={`inline-flex items-center gap-1.5 font-label text-[10.5px] sm:text-[11px] font-semibold uppercase tracking-[1.2px] transition-colors duration-300 cursor-pointer whitespace-nowrap ${
                isDark
                  ? 'text-[#FBF7F2]/85 hover:text-[#FBF7F2]'
                  : 'text-[#230C0E]/80 hover:text-[#230C0E]'
              }`}
            >
              <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.7} aria-hidden="true" />
              <span className="hidden sm:inline">Replay intro</span>
              <span className="sm:hidden">Replay</span>
            </button>

            {/* Editorial Hairline Progress Track (01 -> 11) + Counter */}
            <div className="flex items-center gap-3">
              <div
                aria-hidden="true"
                className={`relative w-14 sm:w-20 h-[2px] rounded-full overflow-hidden transition-colors duration-300 ${
                  isDark ? 'bg-[#FBF7F2]/25' : 'bg-[#230C0E]/20'
                }`}
              >
                <div
                  ref={progressBarRef}
                  style={{
                    transform: `scaleX(${count <= 1 ? 1 : 1 / count})`,
                    transformOrigin: 'left center',
                  }}
                  className={`absolute inset-0 rounded-full will-change-transform transition-colors duration-300 ${
                    isDark ? 'bg-[#FBF7F2]' : 'bg-[#230C0E]'
                  }`}
                />
              </div>

              <span
                className={`font-label text-[12px] font-semibold uppercase tracking-[1.6px] tabular-nums transition-colors duration-300 ${
                  isDark ? 'text-[#FBF7F2]' : 'text-[#230C0E]'
                }`}
              >
                {String(safeIndex + 1).padStart(2, '0')} / {String(count).padStart(2, '0')}
              </span>
            </div>
          </div>
        </div>

        {/* CENTER SCROLL-DRIVEN SHOWCASE RAIL — FLOATING CUTOUT GARMENTS (ZERO BOXES) */}
        <div
          className={`relative z-10 flex-1 w-full flex items-center justify-center min-h-[260px] sm:min-h-[420px] lg:min-h-[480px] my-1 transition-opacity duration-[400ms] ease-out will-change-[opacity] ${
            introPhase === 'active' ? 'opacity-0' : 'opacity-100'
          }`}
        >
          {/* Oversized Kinetic Category Typography — changes only when incoming cloth reaches middle */}
          <div
            className="absolute inset-0 flex items-center justify-center pointer-events-none overflow-hidden px-4"
            aria-hidden="true"
          >
            <AnimatePresence mode="wait">
              <motion.span
                key={activeBgPalette.backdropLabel}
                initial={{ opacity: 0, y: 18, scale: 0.985 }}
                animate={{
                  opacity: activeBgPalette.isDark ? 0.16 : 0.13,
                  y: 0,
                  scale: 1,
                }}
                exit={{ opacity: 0, y: -18, scale: 1.015 }}
                transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
                style={{ color: activeBgPalette.backdropWordHex }}
                className="font-display font-semibold uppercase whitespace-nowrap tracking-[0.04em] leading-none text-[18vw] sm:text-[15vw] lg:text-[13vw] transition-colors duration-500 will-change-[transform,opacity]"
              >
                {activeBgPalette.backdropLabel}
              </motion.span>
            </AnimatePresence>
          </div>

          {/* Scroll-Synced Floating Garment Rail (GPU transform + opacity only) */}
          <div className="relative w-full h-[265px] sm:h-[395px] lg:h-[460px] flex items-center justify-center">
            {orderedProducts.map((product, index) => {
              const isCentered = index === safeIndex;

              return (
                <button
                  key={product.id}
                  ref={(el) => {
                    garmentRefs.current[index] = el;
                  }}
                  type="button"
                  aria-label={
                    isCentered ? `Discover ${product.name}` : `Scroll to ${product.name}`
                  }
                  aria-current={isCentered ? 'true' : undefined}
                  onClick={() => {
                    if (isCentered) {
                      onSelectProduct(product);
                    } else {
                      scrollToGarmentIndex(index, 'smooth');
                    }
                  }}
                  style={{
                    width: cardWidth,
                  }}
                  className="group absolute aspect-[4/5] bg-transparent border-0 p-0 cursor-pointer will-change-[transform,opacity] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tertiary rounded-full"
                >
                  <div className="relative w-full h-full flex items-center justify-center transition-transform duration-300 ease-out group-hover:scale-[1.03] group-hover:-translate-y-1">
                    <ProductPicture
                      product={product}
                      customCutoutUrl={customCutouts[product.id]}
                      eager={index === 0}
                      shadowTone={isDark ? 'on-dark' : 'on-light'}
                      sizes="(max-width: 640px) 240px, (max-width: 1024px) 300px, 370px"
                      className="w-full h-full object-contain"
                    />

                    {/* Soft natural elliptical floor contact shadow beneath floating garment */}
                    <span
                      ref={(el) => {
                        shadowRefs.current[index] = el;
                      }}
                      aria-hidden="true"
                      className="pointer-events-none absolute -bottom-1 left-1/2 -translate-x-1/2 w-[56%] h-5 rounded-full blur-md"
                      style={{
                        background: isDark
                          ? 'radial-gradient(ellipse at center, rgba(6, 2, 3, 0.36) 0%, transparent 72%)'
                          : 'radial-gradient(ellipse at center, rgba(44, 24, 16, 0.24) 0%, transparent 72%)',
                      }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* BOTTOM STAGE BAR: Scroll-Synced Editorial Title/Edition/Price (Left) + Prev/Next & Discover CTA (Right) */}
        <div
          className={`relative z-20 w-full max-w-[1440px] mx-auto px-4 lg:px-12 flex flex-col sm:flex-row sm:items-end justify-between gap-4 sm:gap-5 transition-opacity duration-[400ms] ease-out will-change-[opacity] ${
            introPhase === 'active' ? 'opacity-0' : 'opacity-100'
          }`}
        >
          <div className="relative min-h-[84px] sm:min-h-[92px] flex-1 max-w-2xl">
            {/* Layer A (Base garment metadata) */}
            <div
              ref={metaARef}
              className="absolute inset-x-0 bottom-0 flex flex-col gap-1 will-change-[transform,opacity]"
            >
              <span
                className={`font-label text-[11px] font-semibold uppercase tracking-[1.4px] transition-colors duration-300 ${
                  isDark ? 'text-[#FBF7F2]/85' : 'text-[#311114]/85'
                }`}
              >
                {baseProduct.categoryLabel} · {formatINR(baseProduct.price)}
              </span>
              <h1
                className={`font-title text-[24px] leading-[28px] sm:text-[34px] sm:leading-[38px] lg:text-[42px] lg:leading-[44px] font-bold uppercase tracking-[-0.02em] transition-colors duration-300 ${
                  isDark ? 'text-[#FBF7F2]' : 'text-[#230C0E]'
                }`}
              >
                {baseProduct.name}
              </h1>
              <p
                className={`font-display italic text-[20px] leading-[24px] sm:text-[26px] sm:leading-[30px] font-medium transition-colors duration-300 ${
                  isDark ? 'text-[#E5C996]' : 'text-[#4E2813]'
                }`}
              >
                {baseProduct.editionLine}
              </p>
            </div>

            {/* Layer B (Incoming garment metadata) */}
            <div
              ref={metaBRef}
              aria-hidden="true"
              style={{ opacity: 0 }}
              className="absolute inset-x-0 bottom-0 flex flex-col gap-1 pointer-events-none will-change-[transform,opacity]"
            >
              <span
                className={`font-label text-[11px] font-semibold uppercase tracking-[1.4px] transition-colors duration-300 ${
                  isDark ? 'text-[#FBF7F2]/85' : 'text-[#311114]/85'
                }`}
              >
                {nextProduct.categoryLabel} · {formatINR(nextProduct.price)}
              </span>
              <span
                className={`font-title text-[24px] leading-[28px] sm:text-[34px] sm:leading-[38px] lg:text-[42px] lg:leading-[44px] font-bold uppercase tracking-[-0.02em] transition-colors duration-300 ${
                  isDark ? 'text-[#FBF7F2]' : 'text-[#230C0E]'
                }`}
              >
                {nextProduct.name}
              </span>
              <span
                className={`font-display italic text-[20px] leading-[24px] sm:text-[26px] sm:leading-[30px] font-medium transition-colors duration-300 ${
                  isDark ? 'text-[#E5C996]' : 'text-[#4E2813]'
                }`}
              >
                {nextProduct.editionLine}
              </span>
            </div>
          </div>

          {/* Right Controls: < > Circular Steppers (Synced with Scroll) + Discover Pill CTA */}
          <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={goPrev}
                aria-label="Previous garment"
                disabled={count <= 1}
                className={`inline-flex items-center justify-center w-10 h-10 rounded-full border transition-colors duration-200 cursor-pointer disabled:opacity-40 disabled:cursor-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tertiary ${
                  isDark
                    ? 'border-white/30 bg-white/10 text-[#FBF7F2] hover:bg-white/20'
                    : 'border-[#230C0E]/30 bg-[#230C0E]/8 text-[#230C0E] hover:bg-[#230C0E]/16'
                }`}
              >
                <ChevronLeft className="w-4 h-4" strokeWidth={1.8} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={goNext}
                aria-label="Next garment"
                disabled={count <= 1}
                className={`inline-flex items-center justify-center w-10 h-10 rounded-full border transition-colors duration-200 cursor-pointer disabled:opacity-40 disabled:cursor-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tertiary ${
                  isDark
                    ? 'border-white/30 bg-white/10 text-[#FBF7F2] hover:bg-white/20'
                    : 'border-[#230C0E]/30 bg-[#230C0E]/8 text-[#230C0E] hover:bg-[#230C0E]/16'
                }`}
              >
                <ChevronRight className="w-4 h-4" strokeWidth={1.8} aria-hidden="true" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => onSelectProduct(activeProduct)}
              className={`inline-flex items-center justify-center gap-2 rounded-full px-6 py-3 font-label text-[12px] font-semibold uppercase tracking-[1.1px] transition-colors duration-200 cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tertiary ${
                isDark
                  ? 'bg-[#FBF7F2] text-[#230C0E] hover:bg-[#EFE3D2]'
                  : 'bg-[#230C0E] text-[#FBF7F2] hover:bg-[#4A1C20]'
              }`}
            >
              <span>Discover</span>
              <ArrowRight className="w-4 h-4" strokeWidth={1.8} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
