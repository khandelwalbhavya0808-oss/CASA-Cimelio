import { useCallback, useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { playScissorsSnip, useAtelierSound } from '../utils/atelierAudio';
import type { StagePalette } from '../utils/stagePalette';
import { CasaCimelioCrest } from './AtelierVisuals';
import {
  CasaCimelioWordmark,
  TailorShearsSvg,
  type CasaCimelioWordmarkHandle,
  type TailorShearsHandle,
} from './CasaCimelioBrandMark';
import {
  computeShirtLayout,
  getCachedPreparedShirt,
  loadPreparedShirt,
  renderShirtWeaveFrame,
  SNIP_INSTANT,
  type PreparedShirt,
  type ShirtLayoutMetrics,
} from './ShirtWeave2D';

export type IntroPhase = 'active' | 'handoff' | 'done';

export const INTRO_SESSION_KEY = 'cc_photo_weave_intro_seen';

export function hasSeenIntroInSession(): boolean {
  try {
    return sessionStorage.getItem(INTRO_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

export function markIntroSeenInSession(): void {
  try {
    sessionStorage.setItem(INTRO_SESSION_KEY, '1');
  } catch {
    // Ignore storage failures in restricted contexts
  }
}

interface LoadingCurtainProps {
  visible: boolean;
  playKey: number;
  targetPalette: StagePalette;
  onPhaseChange: (phase: IntroPhase) => void;
  onFinish: () => void;
}

const TOTAL_DURATION = 5.0; // Hard 5.0s ceiling
const SPREAD_START = 3.8;
const HANDOFF_START = 4.6;
const SKIP_DURATION = 0.4;
const LOAD_WATCHDOG_MS = 1500;

const CRAFT_CAPTIONS = [
  'Selecting cloth',
  'Cutting',
  'Stitching',
  'Finishing',
] as const;

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function easeOutCubic(t: number): number {
  const c = clamp01(t);
  return 1 - Math.pow(1 - c, 3);
}

function easeInOutCubic(t: number): number {
  const c = clamp01(t);
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

function easeInOutQuart(t: number): number {
  const c = clamp01(t);
  return c < 0.5 ? 8 * c * c * c * c : 1 - Math.pow(-2 * c + 2, 4) / 2;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const num = parseInt(full, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function lerpHex(hexA: string, hexB: string, t: number): string {
  const c = clamp01(t);
  const [r1, g1, b1] = parseHexRgb(hexA);
  const [r2, g2, b2] = parseHexRgb(hexB);
  const r = Math.round(lerp(r1, r2, c));
  const g = Math.round(lerp(g1, g2, c));
  const b = Math.round(lerp(b1, b2, c));
  return `rgb(${r}, ${g}, ${b})`;
}

function randomPieceNumber(): number {
  return Math.floor(100 + Math.random() * 900);
}

function getCaptionIndex(elapsed: number): number {
  if (elapsed < 0.6) return 0; // Selecting cloth (0.0 - 0.6s)
  if (elapsed < 1.2) return 1; // Cutting (0.6 - 1.2s)
  if (elapsed < 2.2) return 2; // Stitching (1.2 - 2.2s)
  if (elapsed < 2.8) return 3; // Finishing (2.2 - 2.8s)
  return -1; // Faded out after 2.8s
}

export function LoadingCurtain({
  visible,
  playKey,
  targetPalette,
  onPhaseChange,
  onFinish,
}: LoadingCurtainProps) {
  const [pieceNumber, setPieceNumber] = useState<number>(() => randomPieceNumber());
  const [captionIndex, setCaptionIndex] = useState<number>(0);
  const [skipVisible, setSkipVisible] = useState<boolean>(false);
  const [isReducedMotion, setIsReducedMotion] = useState<boolean>(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false
  );
  const [inHandoff, setInHandoff] = useState<boolean>(false);
  const { soundEnabled, toggleSound } = useAtelierSound();

  // Refs for zero-jank 60fps imperative DOM updates
  const rootRef = useRef<HTMLDivElement | null>(null);
  const backdropWrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const spreadOuterRef = useRef<HTMLDivElement | null>(null);
  const spreadTargetBgRef = useRef<HTMLDivElement | null>(null);
  const cornersRef = useRef<HTMLDivElement | null>(null);
  const shearsWrapRef = useRef<HTMLDivElement | null>(null);
  const shearsRef = useRef<TailorShearsHandle | null>(null);
  const wordmarkWrapRef = useRef<HTMLDivElement | null>(null);
  const wordmarkRef = useRef<CasaCimelioWordmarkHandle | null>(null);

  const onPhaseChangeRef = useRef(onPhaseChange);
  onPhaseChangeRef.current = onPhaseChange;
  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;
  const targetPaletteRef = useRef(targetPalette);
  targetPaletteRef.current = targetPalette;

  // Imperative skip trigger accessible from Skip button and Escape key
  const skipTriggerRef = useRef<() => void>(() => {});

  const handleSkip = useCallback(() => {
    skipTriggerRef.current();
  }, []);

  useEffect(() => {
    if (!visible) return;

    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    setIsReducedMotion(prefersReduced);
    setPieceNumber(randomPieceNumber());
    setCaptionIndex(prefersReduced ? -1 : 0);
    setSkipVisible(prefersReduced);
    setInHandoff(false);

    // In reduced motion, homepage stays visible underneath for a pure 1.0s hold -> crossfade
    onPhaseChangeRef.current(prefersReduced ? 'done' : 'active');

    let cancelled = false;
    let rafId = 0;
    let watchdogId = 0;
    let finished = false;
    let started = false;

    let shirtAsset: PreparedShirt | null = getCachedPreparedShirt();
    let lastCaptionIdx = prefersReduced ? -1 : 0;
    let lastSkipVis = prefersReduced;
    let handoffFired = false;
    let snipSoundPlayed = false;

    // Skip state (0.4s accelerated circular colour spread)
    let skipActive = false;
    let skipStartMs = 0;
    let skipStartRadius = 0;
    let frozenElapsed = 0;
    let frozenWordmarkOpacity = 0;
    let currentSpreadRadius = 0;

    // Reduced-motion crossfade state
    let reducedStartMs = 0;
    let reducedSkipCrossfade = false;

    // Measured handoff vector (computed once at 4.60s from live #cc-header-wordmark rect)
    let handoffVec: { dx: number; dy: number; scale: number } | null = null;

    const completeIntro = () => {
      if (finished || cancelled) return;
      finished = true;
      markIntroSeenInSession();
      onPhaseChangeRef.current('done');
      onFinishRef.current();
    };

    const resizeCanvas = (): { ctx: CanvasRenderingContext2D | null; w: number; h: number } => {
      const canvas = canvasRef.current;
      const w = Math.max(1, window.innerWidth);
      const h = Math.max(1, window.innerHeight);
      if (!canvas) return { ctx: null, w, h };
      const ctx = canvas.getContext('2d');
      if (!ctx) return { ctx: null, w, h };
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.round(w * dpr);
      const targetH = Math.round(h * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      return { ctx, w, h };
    };

    const positionOverlays = (metrics: ShirtLayoutMetrics) => {
      if (wordmarkWrapRef.current) {
        wordmarkWrapRef.current.style.width = `${metrics.wordmarkWidth.toFixed(1)}px`;
        wordmarkWrapRef.current.style.height = `${metrics.wordmarkHeight.toFixed(1)}px`;
        wordmarkWrapRef.current.style.left = `${metrics.wordmarkLeft.toFixed(1)}px`;
        wordmarkWrapRef.current.style.top = `${metrics.wordmarkTop.toFixed(1)}px`;
      }
      if (shearsWrapRef.current) {
        // Place the shear blades' cutting bite right onto (snipX, snipY) above the collar
        const shearsW = Math.max(60, Math.min(78, metrics.drawSize * 0.165));
        const shearsH = shearsW * (52 / 88);
        shearsWrapRef.current.style.width = `${shearsW.toFixed(1)}px`;
        shearsWrapRef.current.style.height = `${shearsH.toFixed(1)}px`;
        // Cutting bite sits around x=20/88 (~23%) of shears width, y=24/52 (~46%) of shears height
        shearsWrapRef.current.style.left = `${(metrics.snipX - shearsW * 0.23).toFixed(1)}px`;
        shearsWrapRef.current.style.top = `${(metrics.snipY - shearsH * 0.46).toFixed(1)}px`;
      }
    };

    const computeHandoffVector = (metrics: ShirtLayoutMetrics) => {
      const targetEl = document.getElementById('cc-header-wordmark');
      if (!targetEl) {
        return { dx: 0, dy: -(metrics.wordmarkTop - 28), scale: 0.42 };
      }
      const targetRect = targetEl.getBoundingClientRect();
      if (targetRect.width < 10 || targetRect.height < 6) {
        return { dx: 0, dy: -(metrics.wordmarkTop - 28), scale: 0.42 };
      }
      const curCenterX = metrics.wordmarkLeft + metrics.wordmarkWidth * 0.5;
      const curCenterY = metrics.wordmarkTop + metrics.wordmarkHeight * 0.5;
      const tgtCenterX = targetRect.left + targetRect.width * 0.5;
      const tgtCenterY = targetRect.top + targetRect.height * 0.5;
      const scale = targetRect.width / Math.max(1, metrics.wordmarkWidth);
      return {
        dx: tgtCenterX - curCenterX,
        dy: tgtCenterY - curCenterY,
        scale,
      };
    };

    const maxCircleRadius = (cx: number, cy: number, w: number, h: number) => {
      const dx = Math.max(cx, w - cx);
      const dy = Math.max(cy, h - cy);
      return Math.hypot(dx, dy) * 1.04;
    };

    // Wire Skip trigger
    skipTriggerRef.current = () => {
      if (finished || cancelled) return;
      if (prefersReduced) {
        if (!reducedSkipCrossfade) {
          reducedSkipCrossfade = true;
          reducedStartMs = performance.now() - 1000;
        }
        return;
      }
      if (skipActive || handoffFired) return;
      skipActive = true;
      skipStartMs = performance.now();
      skipStartRadius = currentSpreadRadius;
      setSkipVisible(false);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        skipTriggerRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    // 1.5s Load Watchdog: if intro cannot start within 1.5s, skip cleanly
    watchdogId = window.setTimeout(() => {
      if (!started && !cancelled) {
        completeIntro();
      }
    }, LOAD_WATCHDOG_MS);

    // Prepare transparent shirt canvas immediately over the studio cream backdrop
    {
      const { ctx, w, h } = resizeCanvas();
      if (ctx) {
        ctx.clearRect(0, 0, w, h);
      }
    }

    const startSequence = (shirt: PreparedShirt) => {
      if (cancelled || finished) return;
      started = true;
      shirtAsset = shirt;
      window.clearTimeout(watchdogId);

      // Sync backdrop studio cream to the exact sampled corner colour of the woven shirt image
      if (backdropWrapRef.current) {
        backdropWrapRef.current.style.backgroundColor = shirt.bgColor;
        backdropWrapRef.current.style.opacity = '1';
      }
      if (rootRef.current) rootRef.current.style.opacity = '1';
      if (spreadOuterRef.current) {
        spreadOuterRef.current.style.clipPath = 'circle(0px at 50% 45%)';
        spreadOuterRef.current.style.opacity = '0';
      }
      if (spreadTargetBgRef.current) spreadTargetBgRef.current.style.opacity = '0';
      if (cornersRef.current) cornersRef.current.style.opacity = '1';
      if (shearsWrapRef.current) shearsWrapRef.current.style.opacity = '0';
      if (wordmarkWrapRef.current) {
        wordmarkWrapRef.current.style.transform = 'translate3d(0, 0, 0) scale(1)';
        wordmarkWrapRef.current.style.opacity = prefersReduced ? '1' : '0';
      }

      // =====================================================================
      // REDUCED MOTION PATH: Finished shirt + wordmark for 1.0s -> crossfade
      // =====================================================================
      if (prefersReduced) {
        reducedStartMs = performance.now();
        const { ctx, w, h } = resizeCanvas();
        if (ctx) {
          const metrics = renderShirtWeaveFrame(ctx, w, h, shirt, {
            elapsed: TOTAL_DURATION,
            shirtOpacity: 1,
            reducedMotion: true,
          });
          positionOverlays(metrics);
        }
        wordmarkRef.current?.setFrame(1, 1, '#311114');

        const tickReduced = (now: number) => {
          if (cancelled || finished) return;
          const elapsed = (now - reducedStartMs) / 1000;
          if (elapsed <= 1.0) {
            if (rootRef.current) rootRef.current.style.opacity = '1';
            rafId = window.requestAnimationFrame(tickReduced);
            return;
          }
          const fadeP = clamp01((elapsed - 1.0) / 0.36);
          if (rootRef.current) {
            rootRef.current.style.opacity = (1 - easeOutCubic(fadeP)).toFixed(4);
          }
          if (fadeP >= 1) {
            completeIntro();
            return;
          }
          rafId = window.requestAnimationFrame(tickReduced);
        };

        rafId = window.requestAnimationFrame(tickReduced);
        return;
      }

      // =====================================================================
      // FULL 5.0-SECOND MASTER CHOREOGRAPHY
      // =====================================================================
      const startMs = performance.now();
      wordmarkRef.current?.setFrame(0, 0, '#311114');

      const tick = (now: number) => {
        if (cancelled || finished) return;
        const { ctx, w, h } = resizeCanvas();
        if (!ctx) {
          completeIntro();
          return;
        }

        const palette = targetPaletteRef.current;

        // -------------------------------------------------------------------
        // BRANCH A: ACCELERATED SKIP FLOW (0.40s circular colour spread)
        // -------------------------------------------------------------------
        if (skipActive) {
          const skipElapsed = (now - skipStartMs) / 1000;
          const metrics = computeShirtLayout(w, h, shirt);
          positionOverlays(metrics);

          // Fade out shirt & corners cleanly as the quick circle expands
          const shirtFade = 1 - clamp01(skipElapsed / 0.24);
          renderShirtWeaveFrame(ctx, w, h, shirt, {
            elapsed: frozenElapsed,
            shirtOpacity: shirtFade,
          });

          if (cornersRef.current) {
            cornersRef.current.style.opacity = (1 - clamp01(skipElapsed / 0.14)).toFixed(4);
          }
          if (shearsWrapRef.current) {
            shearsWrapRef.current.style.opacity = '0';
          }
          if (wordmarkWrapRef.current) {
            const wmFade = frozenWordmarkOpacity * (1 - clamp01(skipElapsed / 0.18));
            wordmarkWrapRef.current.style.opacity = wmFade.toFixed(4);
          }

          // Quick circular colour spread from shirt center (0.00 -> 0.34s), continuing smoothly from any active radius
          const spreadP = easeInOutCubic(clamp01(skipElapsed / 0.34));
          const maxR = maxCircleRadius(metrics.shirtCenterX, metrics.shirtCenterY, w, h);
          const radius = lerp(skipStartRadius, maxR, spreadP);
          currentSpreadRadius = radius;

          if (spreadOuterRef.current) {
            spreadOuterRef.current.style.opacity = '1';
            spreadOuterRef.current.style.clipPath = `circle(${radius.toFixed(1)}px at ${metrics.shirtCenterX.toFixed(1)}px ${metrics.shirtCenterY.toFixed(1)}px)`;
          }
          if (spreadTargetBgRef.current) {
            const blendP = easeInOutCubic(clamp01((skipElapsed - 0.04) / 0.26));
            spreadTargetBgRef.current.style.opacity = blendP.toFixed(4);
          }

          // At 0.24s, trigger smooth homepage + navbar fade-in over the matching colour
          if (skipElapsed >= 0.24 && !handoffFired) {
            handoffFired = true;
            setInHandoff(true);
            onPhaseChangeRef.current('done');
          }

          // Fade the intro's backdrop out once spread covers screen (0.34 -> 0.40s)
          if (skipElapsed >= 0.34 && backdropWrapRef.current) {
            const outP = clamp01((skipElapsed - 0.34) / (SKIP_DURATION - 0.34));
            backdropWrapRef.current.style.opacity = (1 - outP).toFixed(4);
          }

          if (skipElapsed >= SKIP_DURATION) {
            completeIntro();
            return;
          }

          rafId = window.requestAnimationFrame(tick);
          return;
        }

        // -------------------------------------------------------------------
        // BRANCH B: FULL 5.00s CHOREOGRAPHY
        // -------------------------------------------------------------------
        const elapsed = (now - startMs) / 1000;
        frozenElapsed = elapsed;

        // 1. Update discrete React states only on boundary crossings
        const nextCaption = getCaptionIndex(elapsed);
        if (nextCaption !== lastCaptionIdx) {
          lastCaptionIdx = nextCaption;
          setCaptionIndex(nextCaption);
        }
        const nextSkipVis = elapsed >= 0.3 && elapsed < SPREAD_START;
        if (nextSkipVis !== lastSkipVis) {
          lastSkipVis = nextSkipVis;
          setSkipVisible(nextSkipVis);
        }

        // 2. Render transparent 2D Canvas Shirt Weave + Snip Recoil + Loose Thread Swoop
        // Shirt floats above the expanding circular spread and fades out smoothly inside it (3.88 -> 4.36s)
        const shirtOpacity =
          elapsed < 3.88 ? 1 : 1 - easeOutCubic(clamp01((elapsed - 3.88) / 0.48));

        let metrics: ShirtLayoutMetrics;
        if (elapsed < HANDOFF_START) {
          metrics = renderShirtWeaveFrame(ctx, w, h, shirt, {
            elapsed,
            shirtOpacity,
            transparentBackground: true,
          });
        } else {
          ctx.clearRect(0, 0, w, h);
          metrics = computeShirtLayout(w, h, shirt);
        }
        positionOverlays(metrics);

        // 3. Gold Tailor's Shears (2.34 -> 2.82s, crisp single snip at 2.55s)
        if (shearsWrapRef.current) {
          if (elapsed >= 2.34 && elapsed <= 2.84) {
            const enterP = easeOutCubic(clamp01((elapsed - 2.34) / 0.12));
            const exitP = easeInOutCubic(clamp01((elapsed - 2.64) / 0.18));
            const op = enterP * (1 - exitP);
            const tx = lerp(16, 0, enterP) + lerp(0, 10, exitP);
            shearsWrapRef.current.style.opacity = op.toFixed(4);
            shearsWrapRef.current.style.transform = `translate3d(${tx.toFixed(2)}px, 0, 0)`;

            // Crisp single snip closing between 2.48s -> 2.57s (blades 26deg -> -1deg)
            const snipCloseP = easeInOutCubic(
              clamp01((elapsed - 2.48) / (SNIP_INSTANT - 2.48 + 0.02))
            );
            const angle = lerp(26, -1, snipCloseP);
            // Brief subtle brass cut-tick right at the instant blades cross the thread
            const tickIn = clamp01((elapsed - 2.54) / 0.03);
            const tickOut = 1 - clamp01((elapsed - 2.58) / 0.08);
            const cutTickOpacity = tickIn * tickOut;
            shearsRef.current?.setState(angle, cutTickOpacity);

            if (elapsed >= SNIP_INSTANT && !snipSoundPlayed) {
              snipSoundPlayed = true;
              playScissorsSnip();
            }
          } else {
            shearsWrapRef.current.style.opacity = '0';
          }
        }

        // 4. Thread Writes "Casa Cimelio" Wordmark (2.70 -> 3.80s, joined by 2.56-2.72s loose-thread swoop)
        if (wordmarkWrapRef.current) {
          if (elapsed >= 2.7) {
            const drawRaw = clamp01((elapsed - 2.7) / 0.98); // 2.70 -> 3.68s
            // Natural handwriting cadence: poised start, fluid letters, graceful finish
            const drawP = lerp(drawRaw, easeInOutCubic(drawRaw), 0.3);
            const settleP = easeInOutCubic(clamp01((elapsed - 3.52) / 0.28)); // 3.52 -> 3.80s

            // Adapt wordmark ink cleanly for contrast over expanding stage colour,
            // then return smoothly to deep atelier brown (#311114) as it lands in the cream navbar pill
            let inkColor = '#311114';
            if (palette.isDark) {
              if (elapsed >= 3.92 && elapsed < HANDOFF_START) {
                const toLight = easeInOutCubic(clamp01((elapsed - 3.92) / 0.45));
                inkColor = lerpHex('#311114', '#FBF7F2', toLight);
              } else if (elapsed >= HANDOFF_START) {
                const toDarkPill = easeInOutCubic(clamp01((elapsed - HANDOFF_START) / 0.34));
                inkColor = lerpHex('#FBF7F2', '#311114', toDarkPill);
              }
            }

            wordmarkWrapRef.current.style.opacity = '1';
            frozenWordmarkOpacity = 1;
            wordmarkRef.current?.setFrame(drawP, settleP, inkColor);
          } else {
            wordmarkWrapRef.current.style.opacity = '0';
            frozenWordmarkOpacity = 0;
          }
        }

        // 5. Editorial Corner Frame fades out cleanly with the colour spread (3.80 -> 4.14s)
        if (cornersRef.current) {
          const cornerAlpha =
            elapsed < SPREAD_START ? 1 : 1 - easeOutCubic(clamp01((elapsed - SPREAD_START) / 0.34));
          cornersRef.current.style.opacity = cornerAlpha.toFixed(4);
        }

        // 6. Circular Colour Spread from Shirt Centre (3.80 -> 4.60s)
        if (elapsed >= SPREAD_START && elapsed < HANDOFF_START) {
          const spreadP = easeInOutCubic(
            clamp01((elapsed - SPREAD_START) / (HANDOFF_START - SPREAD_START))
          );
          const maxR = maxCircleRadius(metrics.shirtCenterX, metrics.shirtCenterY, w, h);
          const radius = maxR * spreadP;
          currentSpreadRadius = radius;

          if (spreadOuterRef.current) {
            spreadOuterRef.current.style.opacity = '1';
            spreadOuterRef.current.style.clipPath = `circle(${radius.toFixed(1)}px at ${metrics.shirtCenterX.toFixed(1)}px ${metrics.shirtCenterY.toFixed(1)}px)`;
          }
          if (spreadTargetBgRef.current) {
            // Starts in shirt's brown hue, blends seamlessly into the first carousel garment's background
            const blendP = easeInOutCubic(clamp01((elapsed - 3.92) / 0.6));
            spreadTargetBgRef.current.style.opacity = blendP.toFixed(4);
          }
        }

        // 7. Handoff (4.60 -> 5.00s): Wordmark glides up into header logo position,
        //    homepage carousel content fades in over the matching colour already on screen
        if (elapsed >= HANDOFF_START) {
          if (!handoffFired) {
            handoffFired = true;
            setInHandoff(true);
            handoffVec = computeHandoffVector(metrics);
            onPhaseChangeRef.current('handoff');
          }

          const handoffP = easeInOutQuart(
            clamp01((elapsed - HANDOFF_START) / (TOTAL_DURATION - HANDOFF_START))
          );

          // Dissolve intro backdrop cleanly into the live homepage stage radial already underneath
          if (backdropWrapRef.current) {
            const bgOutP = easeOutCubic(clamp01((elapsed - HANDOFF_START) / 0.16));
            backdropWrapRef.current.style.opacity = (1 - bgOutP).toFixed(4);
          }

          if (wordmarkWrapRef.current && handoffVec) {
            const tx = handoffVec.dx * handoffP;
            const ty = handoffVec.dy * handoffP;
            const sc = lerp(1, handoffVec.scale, handoffP);
            wordmarkWrapRef.current.style.transform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) scale(${sc.toFixed(4)})`;
          }
        }

        if (elapsed >= TOTAL_DURATION) {
          completeIntro();
          return;
        }

        rafId = window.requestAnimationFrame(tick);
      };

      rafId = window.requestAnimationFrame(tick);
    };

    const handleResize = () => {
      if (!shirtAsset) return;
      const { ctx, w, h } = resizeCanvas();
      if (!ctx) return;
      const metrics = computeShirtLayout(w, h, shirtAsset);
      positionOverlays(metrics);
      if (prefersReduced) {
        renderShirtWeaveFrame(ctx, w, h, shirtAsset, {
          elapsed: TOTAL_DURATION,
          shirtOpacity: 1,
          reducedMotion: true,
        });
      }
      if (handoffFired) {
        handoffVec = computeHandoffVector(metrics);
      }
    };
    window.addEventListener('resize', handleResize, { passive: true });

    if (shirtAsset) {
      startSequence(shirtAsset);
    } else {
      loadPreparedShirt()
        .then((prepared) => {
          if (!cancelled && !finished) {
            startSequence(prepared);
          }
        })
        .catch(() => {
          if (!cancelled && !finished) {
            completeIntro();
          }
        });
    }

    return () => {
      cancelled = true;
      window.clearTimeout(watchdogId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', handleResize);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [visible, playKey]);

  if (!visible) return null;

  return (
    <div
      ref={rootRef}
      id="cc-loader"
      className={`fixed inset-0 z-50 w-screen h-[100dvh] overflow-hidden select-none will-change-[opacity] ${
        inHandoff ? 'pointer-events-none' : 'pointer-events-auto'
      }`}
      role="dialog"
      aria-modal={!inHandoff}
      aria-label="Casa Cimelio Atelier Intro"
    >
      {/* BACKDROP LAYER: Cream Studio Canvas -> Expanding Circular Colour Spread -> Transparent Shirt Canvas dissolving inside */}
      <div
        ref={backdropWrapRef}
        className="absolute inset-0 will-change-[opacity]"
        style={{ backgroundColor: '#EFE3D2' }}
      >
        {/* 3.80 - 4.60s: Circular Colour Spread blooms outward from Shirt Centre behind the garment */}
        <div
          ref={spreadOuterRef}
          className="absolute inset-0 pointer-events-none will-change-[clip-path,opacity]"
          style={{
            opacity: 0,
            clipPath: 'circle(0px at 50% 45%)',
            background:
              'radial-gradient(circle at 50% 44%, #75472A 0%, #5D351D 56%, #462412 100%)',
          }}
          aria-hidden="true"
        >
          <div
            ref={spreadTargetBgRef}
            className="absolute inset-0 will-change-[opacity]"
            style={{
              opacity: 0,
              background: targetPalette.radial,
            }}
          />
        </div>

        {/* Transparent 2D Weave Canvas above the expanding colour so the shirt visibly dissolves inside the spreading colour */}
        <canvas
          ref={canvasRef}
          className="absolute inset-0 w-full h-full block"
          aria-hidden="true"
        />
      </div>

      {/* 2.32 - 2.84s: Refined Gold Tailor's Shears positioned just above the collar */}
      {!isReducedMotion && (
        <div
          ref={shearsWrapRef}
          className="absolute pointer-events-none will-change-[transform,opacity] drop-shadow-[0_2px_3px_rgba(49,17,20,0.16)]"
          style={{ opacity: 0 }}
          aria-hidden="true"
        >
          <TailorShearsSvg ref={shearsRef} className="w-full h-full block" />
        </div>
      )}

      {/* 2.60 - 5.00s: Casa Cimelio Script Wordmark (thread-written below shirt -> glides into Navbar pill) */}
      <div
        ref={wordmarkWrapRef}
        className="absolute pointer-events-none will-change-[transform,opacity]"
        style={{
          opacity: isReducedMotion ? 1 : 0,
          transformOrigin: 'center center',
        }}
        aria-label="Casa Cimelio"
      >
        <CasaCimelioWordmark
          ref={wordmarkRef}
          initialSolid={isReducedMotion}
          inkColor="#311114"
          className="w-full h-full block"
        />
      </div>

      {/* EDITORIAL CORNER FRAME (4 corners, safe-area aware, fades cleanly with colour spread) */}
      <div
        ref={cornersRef}
        className="absolute inset-0 pointer-events-none will-change-[opacity]"
        style={{
          paddingTop: 'max(1.25rem, env(safe-area-inset-top))',
          paddingBottom: 'max(1.25rem, env(safe-area-inset-bottom))',
          paddingLeft: 'max(1.25rem, env(safe-area-inset-left))',
          paddingRight: 'max(1.25rem, env(safe-area-inset-right))',
        }}
      >
        <div className="relative w-full h-full sm:px-4 sm:py-2 lg:px-6 lg:py-3">
          {/* Top-Left: Casa Cimelio Symbol */}
          <div className="absolute top-0 left-0 flex items-center">
            <CasaCimelioCrest className="w-7 h-7 sm:w-8 sm:h-8 text-[#311114]/85" />
          </div>

          {/* Top-Right: Random 3-Digit Piece Number */}
          <div className="absolute top-0 right-0 flex items-center h-7 sm:h-8">
            <span className="font-label text-[10px] sm:text-[11px] font-medium uppercase tracking-[0.2em] text-[#311114]/70 tabular-nums whitespace-nowrap">
              Piece Nº {pieceNumber} · One of one
            </span>
          </div>

          {/* Bottom-Left: Crossfading Craft Captions + "Made to order in India" */}
          <div className="absolute bottom-0 left-0 flex flex-col gap-1">
            {!isReducedMotion && (
              <div className="relative h-4 min-w-[160px]" aria-live="polite">
                {CRAFT_CAPTIONS.map((label, idx) => (
                  <span
                    key={label}
                    className={`absolute left-0 bottom-0 font-label text-[10.5px] sm:text-[11px] font-semibold uppercase tracking-[0.22em] text-[#311114]/70 whitespace-nowrap transition-opacity duration-200 ease-out will-change-[opacity] ${
                      captionIndex === idx ? 'opacity-100' : 'opacity-0'
                    }`}
                  >
                    {label}
                  </span>
                ))}
              </div>
            )}
            <span className="font-label text-[9.5px] sm:text-[10px] font-medium uppercase tracking-[0.18em] text-[#311114]/52 whitespace-nowrap">
              Made to order in India
            </span>
          </div>

          {/* Bottom-Right: Quiet Sound Toggle + Skip button */}
          <div className="absolute bottom-0 right-0 flex items-center gap-3 sm:gap-4">
            <button
              type="button"
              onClick={toggleSound}
              aria-label={soundEnabled ? 'Mute intro sound' : 'Enable intro sound'}
              aria-pressed={soundEnabled}
              className="pointer-events-auto inline-flex items-center justify-center min-h-[44px] min-w-[36px] text-[#311114]/60 hover:text-[#311114] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tertiary rounded-sm"
            >
              {soundEnabled ? (
                <Volume2 className="w-3.5 h-3.5" strokeWidth={1.7} aria-hidden="true" />
              ) : (
                <VolumeX className="w-3.5 h-3.5" strokeWidth={1.7} aria-hidden="true" />
              )}
            </button>

            <button
              id="cc-skip-intro"
              type="button"
              onClick={handleSkip}
              disabled={!skipVisible}
              tabIndex={skipVisible ? 0 : -1}
              aria-label="Skip intro animation"
              className={`inline-flex items-center justify-end min-h-[44px] min-w-[44px] pl-1 pt-0.5 font-label text-[10.5px] sm:text-[11px] font-semibold uppercase tracking-[0.22em] text-[#311114]/70 hover:text-[#311114] transition-opacity duration-300 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tertiary rounded-sm ${
                skipVisible
                  ? 'opacity-100 pointer-events-auto cursor-pointer'
                  : 'opacity-0 pointer-events-none'
              }`}
            >
              <span className="border-b border-[#311114]/30 pb-0.5 hover:border-[#311114]/70 transition-colors">
                Skip
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
