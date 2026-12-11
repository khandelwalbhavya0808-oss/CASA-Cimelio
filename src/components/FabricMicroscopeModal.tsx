import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Minus,
  Plus,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import type { FabricBolt } from '../data/catalog';

interface FabricMicroscopeModalProps {
  bolt: FabricBolt | null;
  totalBolts: number;
  hasPrev: boolean;
  hasNext: boolean;
  onPrev: () => void;
  onNext: () => void;
  onClose: () => void;
  onCommission: (bolt: FabricBolt) => void;
}

const ZOOM_PRESETS = [1, 2, 3.5, 5] as const;
const MIN_ZOOM = 1;
const MAX_ZOOM = 5;
const LOUPE_SIZE = 208;
const LOUPE_MAG = 3.8;
const MACRO_NATURAL_RATIO = 1400 / 980;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function FabricMicroscopeModal({
  bolt,
  totalBolts,
  hasPrev,
  hasNext,
  onPrev,
  onNext,
  onClose,
  onCommission,
}: FabricMicroscopeModalProps) {
  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [loupeEnabled, setLoupeEnabled] = useState(true);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const loupeRef = useRef<HTMLDivElement | null>(null);
  const loupeImgRef = useRef<HTMLDivElement | null>(null);
  const loupeGlintRef = useRef<HTMLDivElement | null>(null);
  const loupeMagLabelRef = useRef<HTMLSpanElement | null>(null);

  // Smooth spring-damped optical lens animation state (zero React re-renders during hover)
  const lensStateRef = useRef({
    active: false,
    initialized: false,
    targetX: 0,
    targetY: 0,
    curX: 0,
    curY: 0,
    curOpacity: 0,
    curScale: 0.74,
    curMag: 1.4,
    rafId: null as number | null,
    lastTime: null as number | null,
  });

  const dragOriginRef = useRef<{
    pointerX: number;
    pointerY: number;
    panX: number;
    panY: number;
    moved: boolean;
  } | null>(null);

  const renderLensFrame = useCallback(() => {
    const stage = stageRef.current;
    const loupe = loupeRef.current;
    const loupeInner = loupeImgRef.current;
    if (!stage || !loupe || !loupeInner) return;

    const state = lensStateRef.current;
    const rect = stage.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    // Exact object-cover geometry of the 1400x980 macro plate for sub-pixel-accurate optical alignment
    const stageRatio = rect.width / rect.height;
    let coverW: number;
    let coverH: number;
    let offsetX = 0;
    let offsetY = 0;

    if (stageRatio > MACRO_NATURAL_RATIO) {
      coverW = rect.width;
      coverH = rect.width / MACRO_NATURAL_RATIO;
      offsetY = (coverH - rect.height) / 2;
    } else {
      coverH = rect.height;
      coverW = rect.height * MACRO_NATURAL_RATIO;
      offsetX = (coverW - rect.width) / 2;
    }

    const mag = state.curMag;
    const tx = state.curX - LOUPE_SIZE / 2;
    const ty = state.curY - LOUPE_SIZE / 2;

    loupe.style.transform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) scale(${state.curScale.toFixed(4)})`;
    loupe.style.opacity = state.curOpacity.toFixed(3);

    const bgW = coverW * mag;
    const bgH = coverH * mag;
    const imgX = state.curX + offsetX;
    const imgY = state.curY + offsetY;
    const bgX = LOUPE_SIZE / 2 - imgX * mag;
    const bgY = LOUPE_SIZE / 2 - imgY * mag;

    loupeInner.style.backgroundSize = `${bgW.toFixed(2)}px ${bgH.toFixed(2)}px`;
    loupeInner.style.backgroundPosition = `${bgX.toFixed(2)}px ${bgY.toFixed(2)}px`;

    // Subtle glass specular highlight shift responding to lens position
    if (loupeGlintRef.current) {
      const normX = clamp(state.curX / rect.width, 0, 1) - 0.5;
      const normY = clamp(state.curY / rect.height, 0, 1) - 0.5;
      const glintX = (-normX * 14).toFixed(1);
      const glintY = (-normY * 12).toFixed(1);
      loupeGlintRef.current.style.transform = `translate3d(${glintX}px, ${glintY}px, 0)`;
    }

    if (loupeMagLabelRef.current) {
      loupeMagLabelRef.current.textContent = `${mag.toFixed(1)}×`;
    }
  }, []);

  const ensureLensLoop = useCallback(() => {
    const state = lensStateRef.current;
    if (state.rafId !== null) return;
    state.lastTime = null;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const tick = (now: number) => {
      const prev = state.lastTime ?? now - 16.67;
      state.lastTime = now;
      const dt = clamp((now - prev) / 1000, 0.004, 0.05);

      const targetOpacity = state.active ? 1 : 0;
      const targetScale = state.active ? 1 : 0.74;
      const targetMag = state.active ? LOUPE_MAG : 1.35;

      if (prefersReduced) {
        state.curX = state.targetX;
        state.curY = state.targetY;
        state.curOpacity = targetOpacity;
        state.curScale = targetScale;
        state.curMag = targetMag;
      } else {
        // Silky frame-rate-independent optical tracking + smooth lens bloom
        const posAlpha = 1 - Math.exp(-20 * dt);
        const opticsAlpha = 1 - Math.exp(-12 * dt);

        state.curX = lerp(state.curX, state.targetX, posAlpha);
        state.curY = lerp(state.curY, state.targetY, posAlpha);
        state.curOpacity = lerp(state.curOpacity, targetOpacity, opticsAlpha);
        state.curScale = lerp(state.curScale, targetScale, opticsAlpha);
        state.curMag = lerp(state.curMag, targetMag, opticsAlpha);
      }

      renderLensFrame();

      const settled =
        Math.abs(state.curX - state.targetX) < 0.15 &&
        Math.abs(state.curY - state.targetY) < 0.15 &&
        Math.abs(state.curOpacity - targetOpacity) < 0.005 &&
        Math.abs(state.curScale - targetScale) < 0.003 &&
        Math.abs(state.curMag - targetMag) < 0.01;

      if (settled) {
        state.curX = state.targetX;
        state.curY = state.targetY;
        state.curOpacity = targetOpacity;
        state.curScale = targetScale;
        state.curMag = targetMag;
        if (!state.active) {
          state.initialized = false;
        }
        renderLensFrame();
        state.rafId = null;
        state.lastTime = null;
        return;
      }

      state.rafId = window.requestAnimationFrame(tick);
    };

    state.rafId = window.requestAnimationFrame(tick);
  }, [renderLensFrame]);

  const hideLens = useCallback(() => {
    const state = lensStateRef.current;
    if (!state.active && state.curOpacity <= 0.005) return;
    state.active = false;
    ensureLensLoop();
  }, [ensureLensLoop]);

  const moveLensTo = useCallback(
    (clientX: number, clientY: number) => {
      const stage = stageRef.current;
      if (!stage) return;
      const rect = stage.getBoundingClientRect();
      const x = clamp(clientX - rect.left, 0, rect.width);
      const y = clamp(clientY - rect.top, 0, rect.height);

      const state = lensStateRef.current;
      state.targetX = x;
      state.targetY = y;

      // On first entry into stage, seed lens directly at cursor so it blooms in place without flying across the viewport
      if (!state.initialized) {
        state.curX = x;
        state.curY = y;
        state.initialized = true;
      }
      state.active = true;
      ensureLensLoop();
    },
    [ensureLensLoop]
  );

  // Clean up rAF loop on unmount
  useEffect(() => {
    const state = lensStateRef.current;
    return () => {
      if (state.rafId !== null) {
        window.cancelAnimationFrame(state.rafId);
        state.rafId = null;
      }
    };
  }, []);

  // Reset pan cleanly when switching between fabrics
  useEffect(() => {
    setPan({ x: 0, y: 0 });
    hideLens();
  }, [bolt?.id, hideLens]);

  // Reset zoom & lens state when modal closes
  useEffect(() => {
    if (!bolt) {
      setZoom(1);
      setPan({ x: 0, y: 0 });
      const state = lensStateRef.current;
      state.active = false;
      state.initialized = false;
      state.curOpacity = 0;
      state.curScale = 0.74;
      state.curMag = 1.35;
      if (state.rafId !== null) {
        window.cancelAnimationFrame(state.rafId);
        state.rafId = null;
      }
    }
  }, [bolt]);

  // Hide lens immediately if user disables loupe or zooms full plate
  useEffect(() => {
    if (!loupeEnabled || zoom > 1) {
      hideLens();
    }
  }, [hideLens, loupeEnabled, zoom]);

  // Lock page scroll while microscopic inspection lightbox is open
  useEffect(() => {
    if (!bolt) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [bolt]);

  const clampPan = useCallback((nextX: number, nextY: number, z: number) => {
    const stage = stageRef.current;
    if (!stage || z <= 1) return { x: 0, y: 0 };
    const maxOffsetX = ((z - 1) * stage.clientWidth) / 2;
    const maxOffsetY = ((z - 1) * stage.clientHeight) / 2;
    return {
      x: clamp(nextX, -maxOffsetX, maxOffsetX),
      y: clamp(nextY, -maxOffsetY, maxOffsetY),
    };
  }, []);

  const applyZoom = useCallback(
    (nextZoom: number) => {
      const clampedZ = clamp(Number(nextZoom.toFixed(2)), MIN_ZOOM, MAX_ZOOM);
      setZoom(clampedZ);
      setPan((prev) => clampPan(prev.x, prev.y, clampedZ));
      if (clampedZ > 1) {
        hideLens();
      }
    },
    [clampPan, hideLens]
  );

  // Keyboard controls inside modal
  useEffect(() => {
    if (!bolt) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowLeft' && hasPrev) {
        e.preventDefault();
        onPrev();
      } else if (e.key === 'ArrowRight' && hasNext) {
        e.preventDefault();
        onNext();
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        applyZoom(zoom + 0.75);
      } else if (e.key === '-' || e.key === '_') {
        e.preventDefault();
        applyZoom(zoom - 0.75);
      } else if (e.key === '0') {
        e.preventDefault();
        applyZoom(1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [applyZoom, bolt, hasNext, hasPrev, onClose, onNext, onPrev, zoom]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragOriginRef.current = {
      pointerX: e.clientX,
      pointerY: e.clientY,
      panX: pan.x,
      panY: pan.y,
      moved: false,
    };
    if (zoom > 1) {
      setIsDragging(true);
    } else if (loupeEnabled && e.pointerType === 'touch') {
      // On touch drag at 1x, gently elevate the lens slightly above fingertip
      moveLensTo(e.clientX, e.clientY - 44);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const origin = dragOriginRef.current;
    if (origin && zoom > 1) {
      const dx = e.clientX - origin.pointerX;
      const dy = e.clientY - origin.pointerY;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
        origin.moved = true;
      }
      setPan(clampPan(origin.panX + dx, origin.panY + dy, zoom));
      return;
    }

    if (origin && zoom <= 1 && e.pointerType === 'touch') {
      const dx = e.clientX - origin.pointerX;
      const dy = e.clientY - origin.pointerY;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
        origin.moved = true;
      }
      if (loupeEnabled) {
        moveLensTo(e.clientX, e.clientY - 44);
      }
      return;
    }

    if (zoom <= 1 && loupeEnabled && e.pointerType === 'mouse') {
      moveLensTo(e.clientX, e.clientY);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const origin = dragOriginRef.current;
    dragOriginRef.current = null;
    setIsDragging(false);

    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    if (e.pointerType === 'touch' && origin?.moved && zoom <= 1) {
      hideLens();
      return;
    }

    // Tap/click without dragging toggles between 1x (smooth lens hover mode) and 2.5x full zoom centered on click point
    if (origin && !origin.moved) {
      if (zoom <= 1) {
        const stage = stageRef.current;
        const targetZoom = 2.5;
        if (stage) {
          const rect = stage.getBoundingClientRect();
          const relX = e.clientX - rect.left - rect.width / 2;
          const relY = e.clientY - rect.top - rect.height / 2;
          setZoom(targetZoom);
          setPan(clampPan(-relX * (targetZoom - 1), -relY * (targetZoom - 1), targetZoom));
          hideLens();
        } else {
          applyZoom(targetZoom);
        }
      } else {
        applyZoom(1);
      }
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.5 : -0.5;
    applyZoom(zoom + delta);
  };

  return (
    <AnimatePresence>
      {bolt && (
        <motion.div
          key="fabric-microscope-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
          className="fixed inset-0 z-50 bg-primary/55 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 lg:p-8"
          onClick={onClose}
          role="dialog"
          aria-modal="true"
          aria-label={`Microscopic texture view of ${bolt.name}`}
        >
          <motion.div
            key="fabric-microscope-panel"
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-5xl bg-surface border border-outline-variant rounded-md overflow-hidden shadow-2xl flex flex-col max-h-[92vh]"
          >
            {/* Top Atelier Header Bar */}
            <div className="px-5 sm:px-7 py-4 border-b border-outline-variant/80 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <span className="font-label text-[10px] font-semibold uppercase tracking-[1.4px] text-secondary tabular-nums">
                  Weave Microscope · {bolt.boltNumber} / {String(totalBolts).padStart(2, '0')}
                </span>
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 mt-0.5">
                  <h2 className="font-display text-[24px] sm:text-[30px] leading-[1.1] font-medium text-on-surface truncate">
                    {bolt.name}
                  </h2>
                  <span className="font-body text-[12.5px] sm:text-[13px] text-on-surface-variant truncate">
                    {bolt.composition}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <div className="hidden sm:flex items-center gap-1 mr-1">
                  <button
                    type="button"
                    onClick={onPrev}
                    disabled={!hasPrev}
                    aria-label="Previous fabric texture"
                    className="inline-flex items-center justify-center w-8 h-8 rounded-full border border-outline-variant text-on-surface hover:border-primary disabled:opacity-30 disabled:cursor-default transition-colors cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={onNext}
                    disabled={!hasNext}
                    aria-label="Next fabric texture"
                    className="inline-flex items-center justify-center w-8 h-8 rounded-full border border-outline-variant text-on-surface hover:border-primary disabled:opacity-30 disabled:cursor-default transition-colors cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close microscopic texture view"
                  className="inline-flex items-center justify-center w-9 h-9 rounded-full border border-outline-variant text-on-surface hover:border-primary transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Interactive High-Resolution Macro Viewport */}
            <div
              ref={stageRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              onPointerLeave={() => {
                hideLens();
                if (isDragging) {
                  dragOriginRef.current = null;
                  setIsDragging(false);
                }
              }}
              onWheel={handleWheel}
              className={`relative w-full h-[46vh] sm:h-[56vh] min-h-[300px] max-h-[600px] overflow-hidden bg-[#221815] select-none touch-none ${
                zoom > 1
                  ? isDragging
                    ? 'cursor-grabbing'
                    : 'cursor-grab'
                  : loupeEnabled
                    ? 'cursor-none'
                    : 'cursor-zoom-in'
              }`}
            >
              {/* Magnifiable Macro Texture Plate */}
              <div
                className="w-full h-full will-change-transform"
                style={{
                  transform: `translate3d(${pan.x.toFixed(1)}px, ${pan.y.toFixed(1)}px, 0) scale(${zoom})`,
                  transition: isDragging
                    ? 'none'
                    : 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1)',
                  transformOrigin: 'center center',
                }}
              >
                <picture className="block w-full h-full pointer-events-none">
                  <source type="image/webp" srcSet={bolt.swatchImage.macroWebp} />
                  <img
                    src={bolt.swatchImage.macroJpg}
                    alt={`High-resolution microscopic weave of ${bolt.name}`}
                    width={1400}
                    height={980}
                    draggable={false}
                    className="w-full h-full object-cover"
                  />
                </picture>
              </div>

              {/* Smooth Spring-Damped Optical Glass Magnifying Lens */}
              <div
                ref={loupeRef}
                aria-hidden="true"
                className="pointer-events-none absolute top-0 left-0 rounded-full overflow-hidden border-[1.5px] border-tertiary/90 shadow-[0_24px_48px_rgba(16,8,6,0.52),0_4px_14px_rgba(16,8,6,0.28),inset_0_0_0_1px_rgba(255,248,236,0.34)] will-change-transform"
                style={{
                  width: `${LOUPE_SIZE}px`,
                  height: `${LOUPE_SIZE}px`,
                  opacity: 0,
                  transform: 'translate3d(-999px, -999px, 0) scale(0.74)',
                }}
              >
                {/* Sub-pixel calibrated magnified macro weave */}
                <div
                  ref={loupeImgRef}
                  className="w-full h-full bg-no-repeat"
                  style={{
                    backgroundImage: `url(${bolt.swatchImage.macroWebp})`,
                    filter: 'contrast(1.06) saturate(1.04)',
                  }}
                />

                {/* Convex glass reflection & delicate vignette rim */}
                <div
                  ref={loupeGlintRef}
                  className="absolute -inset-4 rounded-full pointer-events-none will-change-transform"
                  style={{
                    background:
                      'radial-gradient(circle at 34% 28%, rgba(255, 250, 240, 0.24) 0%, rgba(255, 250, 240, 0.05) 34%, rgba(30, 16, 12, 0.04) 68%, rgba(24, 12, 10, 0.34) 100%)',
                  }}
                />

                {/* Delicate optical reticle ticks */}
                <span className="absolute left-1/2 top-2.5 -translate-x-1/2 w-[1px] h-2 bg-surface/65" />
                <span className="absolute left-1/2 bottom-2.5 -translate-x-1/2 w-[1px] h-2 bg-surface/65" />
                <span className="absolute top-1/2 left-2.5 -translate-y-1/2 h-[1px] w-2 bg-surface/65" />
                <span className="absolute top-1/2 right-2.5 -translate-y-1/2 h-[1px] w-2 bg-surface/65" />
                <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-1.5 h-1.5 rounded-full border border-surface/55" />

                {/* Live optical magnification badge */}
                <span
                  ref={loupeMagLabelRef}
                  className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-primary/78 px-2.5 py-0.5 font-label text-[9px] font-semibold uppercase tracking-[1px] text-on-primary tabular-nums backdrop-blur-xs"
                >
                  {LOUPE_MAG.toFixed(1)}×
                </span>
              </div>

              {/* Subtle Instruction Cue (top-left) */}
              <div className="pointer-events-none absolute top-3.5 left-3.5 sm:top-4 sm:left-4 inline-flex items-center gap-1.5 rounded-full bg-primary/72 backdrop-blur-xs text-on-primary px-3 py-1 font-label text-[10px] font-semibold uppercase tracking-[1.1px]">
                <Maximize2 className="w-3 h-3 text-tertiary" aria-hidden="true" />
                <span>
                  {zoom <= 1
                    ? loupeEnabled
                      ? 'Glide cursor to magnify weave · Click to lock zoom'
                      : 'Click anywhere to zoom'
                    : 'Drag to pan · Click to reset'}
                </span>
              </div>

              {/* Magnification & Optical Lens Controls (bottom-center floating pill) */}
              <div
                onPointerDown={(e) => e.stopPropagation()}
                onPointerMove={(e) => {
                  e.stopPropagation();
                  hideLens();
                }}
                onClick={(e) => e.stopPropagation()}
                className="absolute bottom-3.5 left-1/2 -translate-x-1/2 inline-flex items-center gap-1 rounded-full bg-surface/94 backdrop-blur-md border border-outline-variant/90 px-2 py-1.5 shadow-md"
              >
                <button
                  type="button"
                  onClick={() => {
                    if (zoom > 1) {
                      applyZoom(1);
                      setLoupeEnabled(true);
                    } else {
                      setLoupeEnabled((v) => !v);
                    }
                  }}
                  aria-pressed={loupeEnabled && zoom <= 1}
                  aria-label="Toggle hover magnifying lens"
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-label text-[10px] font-semibold uppercase tracking-[0.8px] transition-colors cursor-pointer ${
                    loupeEnabled && zoom <= 1
                      ? 'bg-secondary text-on-secondary'
                      : 'text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  <Search className="w-3 h-3" aria-hidden="true" />
                  <span className="hidden sm:inline">Lens</span>
                </button>

                <span className="h-4 w-[1px] bg-outline-variant/80 mx-0.5" aria-hidden="true" />

                <button
                  type="button"
                  onClick={() => applyZoom(zoom - 0.75)}
                  disabled={zoom <= MIN_ZOOM}
                  aria-label="Zoom out"
                  className="inline-flex items-center justify-center w-7 h-7 rounded-full text-on-surface hover:bg-surface-container disabled:opacity-30 disabled:cursor-default transition-colors cursor-pointer"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>

                <div className="flex items-center gap-0.5 px-1">
                  {ZOOM_PRESETS.map((preset) => {
                    const active = Math.abs(zoom - preset) < 0.25;
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => applyZoom(preset)}
                        className={`px-2.5 py-1 rounded-full font-label text-[10.5px] font-semibold tabular-nums transition-colors cursor-pointer ${
                          active
                            ? 'bg-primary text-on-primary'
                            : 'text-on-surface-variant hover:text-on-surface'
                        }`}
                      >
                        {preset}×
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => applyZoom(zoom + 0.75)}
                  disabled={zoom >= MAX_ZOOM}
                  aria-label="Zoom in"
                  className="inline-flex items-center justify-center w-7 h-7 rounded-full text-on-surface hover:bg-surface-container disabled:opacity-30 disabled:cursor-default transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>

                {zoom > 1 && (
                  <button
                    type="button"
                    onClick={() => applyZoom(1)}
                    aria-label="Reset zoom"
                    className="inline-flex items-center justify-center w-7 h-7 rounded-full text-secondary hover:bg-surface-container transition-colors cursor-pointer ml-0.5"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Clean Hairline Metadata & Action Footer */}
            <div className="px-5 sm:px-7 py-4 bg-surface flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-t border-outline-variant/80">
              <dl className="grid grid-cols-3 gap-x-5 gap-y-2 flex-1 min-w-0">
                <div className="min-w-0">
                  <dt className="font-label text-[9.5px] font-semibold uppercase tracking-[1.2px] text-on-surface-variant">
                    Weight
                  </dt>
                  <dd className="font-body text-[12.5px] sm:text-[13px] text-on-surface mt-0.5 truncate tabular-nums">
                    {bolt.weight}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="font-label text-[9.5px] font-semibold uppercase tracking-[1.2px] text-on-surface-variant">
                    Structure
                  </dt>
                  <dd className="font-body text-[12.5px] sm:text-[13px] text-on-surface mt-0.5 truncate">
                    {bolt.weave}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="font-label text-[9.5px] font-semibold uppercase tracking-[1.2px] text-on-surface-variant">
                    Handle
                  </dt>
                  <dd className="font-body text-[12.5px] sm:text-[13px] text-on-surface mt-0.5 truncate">
                    {bolt.handle}
                  </dd>
                </div>
              </dl>

              <div className="flex items-center justify-between sm:justify-end gap-2.5 shrink-0">
                <div className="flex sm:hidden items-center gap-1.5">
                  <button
                    type="button"
                    onClick={onPrev}
                    disabled={!hasPrev}
                    aria-label="Previous fabric texture"
                    className="inline-flex items-center justify-center w-9 h-9 rounded-full border border-outline-variant text-on-surface disabled:opacity-30 cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={onNext}
                    disabled={!hasNext}
                    aria-label="Next fabric texture"
                    className="inline-flex items-center justify-center w-9 h-9 rounded-full border border-outline-variant text-on-surface disabled:opacity-30 cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => onCommission(bolt)}
                  className="inline-flex items-center justify-center gap-2 rounded-full bg-primary text-on-primary px-5 py-2.5 font-label text-[11.5px] font-semibold uppercase tracking-[0.9px] hover:bg-secondary transition-colors cursor-pointer whitespace-nowrap"
                >
                  <span>Make a piece in this fabric</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
