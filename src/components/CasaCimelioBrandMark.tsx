import React, { forwardRef, useId, useImperativeHandle, useRef } from 'react';

/**
 * Continuous calligraphic script paths for the "Casa Cimelio" wordmark (viewBox 0 0 420 88).
 * Designed on an 11-degree italic baseline (cap height y=15, x-height y=41, baseline y=67)
 * so the cotton thread traces each letter left-to-right in natural handwriting order
 * and settles seamlessly into the solid house wordmark.
 */
export const WORDMARK_VIEWBOX = '0 0 420 88';
export const WORDMARK_VB_WIDTH = 420;
export const WORDMARK_VB_HEIGHT = 88;

// Entry point of the "C" in "Casa" (in viewBox coordinates)
export const WORDMARK_START_POINT = { x: 65, y: 24 };

// Word 1: "Casa" — one uninterrupted calligraphic script path
export const PATH_CASA =
  'M 65 24 ' +
  'C 62 16, 48 14, 37 22 ' +
  'C 23 33, 21 56, 33 65 ' +
  'C 45 73, 62 66, 71 54 ' +
  // -> a
  'C 77 45, 86 41, 91 44 ' +
  'C 84 41, 74 47, 72 58 ' +
  'C 70 67, 79 70, 87 62 ' +
  'C 91 57, 94 49, 95 43 ' +
  'C 93 52, 91 61, 93 66 ' +
  'C 95 69, 100 66, 106 57 ' +
  // -> s
  'C 110 51, 114 44, 115 41 ' +
  'C 117 47, 122 54, 119 62 ' +
  'C 116 69, 107 69, 105 64 ' +
  'C 108 67, 118 66, 127 56 ' +
  // -> a
  'C 133 48, 141 41, 147 44 ' +
  'C 140 41, 130 47, 128 58 ' +
  'C 126 67, 135 70, 143 62 ' +
  'C 147 57, 150 49, 151 43 ' +
  'C 149 52, 147 61, 149 66 ' +
  'C 151 69, 157 65, 163 57';

// Graceful transient thread carry across the word space ("Casa" -> "Cimelio")
export const PATH_SPACE_BRIDGE =
  'M 163 57 C 173 43, 184 22, 198 18 C 209 15, 222 17, 224 24';

// Word 2: "Cimelio" — one uninterrupted calligraphic script path
export const PATH_CIMELIO =
  'M 224 24 ' +
  'C 221 16, 207 14, 196 22 ' +
  'C 182 33, 180 56, 192 65 ' +
  'C 204 73, 220 66, 229 54 ' +
  // -> i
  'C 233 49, 236 44, 237 42 ' +
  'C 235 51, 233 61, 235 66 ' +
  'C 237 69, 242 66, 248 56 ' +
  // -> m (three fluid italic arches)
  'C 251 50, 254 44, 256 42 ' +
  'C 254 50, 252 60, 251 66 ' +
  'C 254 55, 261 42, 268 42 ' +
  'C 272 42, 270 55, 267 66 ' +
  'C 270 55, 277 42, 284 42 ' +
  'C 288 42, 285 57, 285 65 ' +
  'C 286 69, 292 67, 299 58 ' +
  // -> e
  'C 306 53, 314 48, 313 43 ' +
  'C 311 40, 304 42, 300 49 ' +
  'C 296 57, 298 67, 307 68 ' +
  'C 314 68, 321 62, 327 52 ' +
  // -> l (tall graceful ascender loop)
  'C 334 40, 342 23, 340 16 ' +
  'C 338 13, 333 17, 330 27 ' +
  'C 326 41, 324 57, 326 65 ' +
  'C 328 69, 334 67, 341 57 ' +
  // -> i
  'C 345 51, 348 45, 349 42 ' +
  'C 347 51, 345 61, 347 66 ' +
  'C 349 69, 355 66, 362 56 ' +
  // -> o
  'C 368 47, 377 41, 383 45 ' +
  'C 377 41, 367 47, 364 57 ' +
  'C 362 66, 370 70, 378 66 ' +
  'C 386 62, 389 51, 384 45 ' +
  'C 382 50, 387 54, 396 50';

export const DOT_I_1 = { cx: 240.5, cy: 31.5 };
export const DOT_I_2 = { cx: 352.5, cy: 31.5 };

// Subtle calligraphic downstroke weighting for editorial house poise
const CALLIGRAPHIC_SHADE_PATHS = [
  'M 37 22 C 23 33, 21 56, 33 65',
  'M 78 44 C 73 48, 71 57, 73 63',
  'M 95 43 C 93 52, 91 61, 93 66',
  'M 115 42 C 118 48, 121 55, 119 62',
  'M 134 44 C 129 48, 127 57, 129 63',
  'M 151 43 C 149 52, 147 61, 149 66',
  'M 196 22 C 182 33, 180 56, 192 65',
  'M 237 42 C 235 51, 233 61, 235 66',
  'M 256 42 C 254 50, 252 60, 251 66',
  'M 270 46 C 269 53, 268 60, 267 66',
  'M 286 46 C 286 53, 285 60, 285 65',
  'M 301 48 C 296 56, 298 65, 304 67',
  'M 332 23 C 327 38, 324 56, 326 65',
  'M 349 42 C 347 51, 345 61, 347 66',
  'M 369 46 C 365 50, 363 58, 366 64',
];

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

export interface CasaCimelioWordmarkHandle {
  /** Imperatively updates stroke-dashoffset, live thread needle-tip, cotton-to-solid settle, and ink colour at 60fps. */
  setFrame: (drawProgress: number, settleProgress: number, inkColor: string) => void;
  getSvgElement: () => SVGSVGElement | null;
}

export interface CasaCimelioWordmarkProps {
  className?: string;
  /** Initial static mode: true renders full solid mark immediately (Navbar / reduced motion) */
  initialSolid?: boolean;
  /** Default solid ink colour */
  inkColor?: string;
}

export const CasaCimelioWordmark = forwardRef<CasaCimelioWordmarkHandle, CasaCimelioWordmarkProps>(
  function CasaCimelioWordmark(
    { className = 'w-full h-auto', initialSolid = true, inkColor = 'currentColor' },
    ref
  ) {
    const uid = useId().replace(/:/g, '');
    const maskCasaId = `cc-ply-c-${uid}`;
    const maskCimelioId = `cc-ply-m-${uid}`;

    const svgRef = useRef<SVGSVGElement | null>(null);
    const threadGroupRef = useRef<SVGGElement | null>(null);
    const solidGroupRef = useRef<SVGGElement | null>(null);
    const shadeGroupRef = useRef<SVGGElement | null>(null);
    const bridgeGroupRef = useRef<SVGGElement | null>(null);

    const casaPathsRef = useRef<(SVGPathElement | null)[]>([]);
    const cimelioPathsRef = useRef<(SVGPathElement | null)[]>([]);
    const bridgePathsRef = useRef<(SVGPathElement | null)[]>([]);
    const maskCasaPathRef = useRef<SVGPathElement | null>(null);
    const maskCimelioPathRef = useRef<SVGPathElement | null>(null);
    const dot1ThreadRef = useRef<SVGCircleElement | null>(null);
    const dot2ThreadRef = useRef<SVGCircleElement | null>(null);
    const dot1SolidRef = useRef<SVGCircleElement | null>(null);
    const dot2SolidRef = useRef<SVGCircleElement | null>(null);

    // Live cotton thread lead-tip (subtle tapered thread head gliding along the active stroke)
    const tipGroupRef = useRef<SVGGElement | null>(null);
    const tipCoreRef = useRef<SVGCircleElement | null>(null);
    const tipHighlightRef = useRef<SVGCircleElement | null>(null);
    const cachedLengthsRef = useRef<{ casa: number; bridge: number; cimelio: number } | null>(null);

    useImperativeHandle(ref, () => ({
      getSvgElement: () => svgRef.current,
      setFrame: (drawProgress: number, settleProgress: number, color: string) => {
        const dp = clamp01(drawProgress);
        const sp = clamp01(settleProgress);

        // Lazily measure real SVG path lengths once for exact cross-browser stroke-dashoffset + live thread tip
        if (!cachedLengthsRef.current) {
          const casaEl = casaPathsRef.current[1] ?? casaPathsRef.current[3];
          const bridgeEl = bridgePathsRef.current[0];
          const cimelioEl = cimelioPathsRef.current[1] ?? cimelioPathsRef.current[3];
          if (casaEl && cimelioEl) {
            try {
              cachedLengthsRef.current = {
                casa: casaEl.getTotalLength() || 620,
                bridge: bridgeEl?.getTotalLength() || 95,
                cimelio: cimelioEl.getTotalLength() || 980,
              };
            } catch {
              cachedLengthsRef.current = { casa: 620, bridge: 95, cimelio: 980 };
            }
          }
        }

        const lengths = cachedLengthsRef.current ?? { casa: 620, bridge: 95, cimelio: 980 };

        // Natural handwriting pace:
        // "Casa" (0.00 -> 0.36), word-space thread carry (0.36 -> 0.42), "Cimelio" (0.42 -> 0.96), i-dots (0.91 -> 1.00)
        const casaP = clamp01(dp / 0.36);
        const bridgeDrawP = clamp01((dp - 0.36) / 0.06);
        const bridgeFadeOut = clamp01((dp - 0.42) / 0.13);
        const bridgeOpacity = bridgeDrawP > 0 ? (1 - bridgeFadeOut) * (1 - sp) : 0;
        const cimelioP = clamp01((dp - 0.42) / 0.54);
        const dot1P = clamp01((dp - 0.90) / 0.055);
        const dot2P = clamp01((dp - 0.945) / 0.055);

        const casaDash = lengths.casa.toFixed(1);
        const casaOffset = ((1 - casaP) * lengths.casa).toFixed(2);
        const bridgeDash = lengths.bridge.toFixed(1);
        const bridgeOffset = ((1 - bridgeDrawP) * lengths.bridge).toFixed(2);
        const cimelioDash = lengths.cimelio.toFixed(1);
        const cimelioOffset = ((1 - cimelioP) * lengths.cimelio).toFixed(2);

        if (threadGroupRef.current) {
          threadGroupRef.current.style.opacity = (dp > 0.001 ? 1 - sp : 0).toFixed(4);
        }
        if (solidGroupRef.current) {
          solidGroupRef.current.style.opacity = (dp > 0.001 ? sp : 0).toFixed(4);
          solidGroupRef.current.style.color = color;
        }
        if (shadeGroupRef.current) {
          const shadeOp = clamp01((dp - 0.90) / 0.10) * 0.94;
          shadeGroupRef.current.style.opacity = shadeOp.toFixed(4);
        }
        if (bridgeGroupRef.current) {
          bridgeGroupRef.current.style.opacity = bridgeOpacity.toFixed(4);
        }

        for (const el of casaPathsRef.current) {
          if (el) {
            el.setAttribute('stroke-dasharray', casaDash);
            el.setAttribute('stroke-dashoffset', casaOffset);
            el.style.opacity = casaP > 0.001 ? '1' : '0';
          }
        }
        for (const el of cimelioPathsRef.current) {
          if (el) {
            el.setAttribute('stroke-dasharray', cimelioDash);
            el.setAttribute('stroke-dashoffset', cimelioOffset);
            el.style.opacity = cimelioP > 0.001 ? '1' : '0';
          }
        }
        for (const el of bridgePathsRef.current) {
          if (el) {
            el.setAttribute('stroke-dasharray', bridgeDash);
            el.setAttribute('stroke-dashoffset', bridgeOffset);
          }
        }
        if (maskCasaPathRef.current) {
          maskCasaPathRef.current.setAttribute('stroke-dasharray', casaDash);
          maskCasaPathRef.current.setAttribute('stroke-dashoffset', casaOffset);
        }
        if (maskCimelioPathRef.current) {
          maskCimelioPathRef.current.setAttribute('stroke-dasharray', cimelioDash);
          maskCimelioPathRef.current.setAttribute('stroke-dashoffset', cimelioOffset);
        }

        // Update live cotton thread drawing tip position along the active SVG path
        if (tipGroupRef.current && tipCoreRef.current && tipHighlightRef.current) {
          const tipVisible = dp > 0.004 && dp < 0.97 && sp < 0.85;
          if (tipVisible) {
            let activeEl: SVGPathElement | null = null;
            let activeLen = 0;
            let activeP = 0;
            if (dp <= 0.36) {
              activeEl = casaPathsRef.current[1];
              activeLen = lengths.casa;
              activeP = casaP;
            } else if (dp <= 0.42) {
              activeEl = bridgePathsRef.current[0];
              activeLen = lengths.bridge;
              activeP = bridgeDrawP;
            } else {
              activeEl = cimelioPathsRef.current[1];
              activeLen = lengths.cimelio;
              activeP = cimelioP;
            }
            if (activeEl) {
              try {
                const pt = activeEl.getPointAtLength(activeLen * activeP);
                tipCoreRef.current.setAttribute('cx', pt.x.toFixed(2));
                tipCoreRef.current.setAttribute('cy', pt.y.toFixed(2));
                tipHighlightRef.current.setAttribute('cx', (pt.x - 0.5).toFixed(2));
                tipHighlightRef.current.setAttribute('cy', (pt.y - 0.6).toFixed(2));
                const endFade = 1 - clamp01((dp - 0.92) / 0.05);
                tipGroupRef.current.style.opacity = (endFade * (1 - sp)).toFixed(3);
              } catch {
                tipGroupRef.current.style.opacity = '0';
              }
            }
          } else {
            tipGroupRef.current.style.opacity = '0';
          }
        }

        if (dot1ThreadRef.current) {
          dot1ThreadRef.current.style.opacity = dot1P.toFixed(3);
          dot1ThreadRef.current.setAttribute('r', (2.35 * dot1P).toFixed(2));
        }
        if (dot2ThreadRef.current) {
          dot2ThreadRef.current.style.opacity = dot2P.toFixed(3);
          dot2ThreadRef.current.setAttribute('r', (2.35 * dot2P).toFixed(2));
        }
        if (dot1SolidRef.current) {
          dot1SolidRef.current.style.opacity = dot1P.toFixed(3);
        }
        if (dot2SolidRef.current) {
          dot2SolidRef.current.style.opacity = dot2P.toFixed(3);
        }
      },
    }));

    const initSolidOp = initialSolid ? 1 : 0;

    return (
      <svg
        ref={svgRef}
        viewBox={WORDMARK_VIEWBOX}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={className}
        aria-hidden="true"
      >
        {!initialSolid && (
          <defs>
            <mask id={maskCasaId}>
              <path
                ref={maskCasaPathRef}
                d={PATH_CASA}
                stroke="#FFFFFF"
                strokeWidth="12"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeDasharray="1000"
                strokeDashoffset="1000"
              />
            </mask>
            <mask id={maskCimelioId}>
              <path
                ref={maskCimelioPathRef}
                d={PATH_CIMELIO}
                stroke="#FFFFFF"
                strokeWidth="12"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeDasharray="1000"
                strokeDashoffset="1000"
              />
            </mask>
          </defs>
        )}

        {/* LAYER 1: COTTON THREAD STROKE (active during 2.6-3.85s, settles into solid wordmark) */}
        {!initialSolid && (
          <g ref={threadGroupRef} style={{ opacity: 0 }}>
            {/* Transient thread carry between Casa and Cimelio */}
            <g ref={bridgeGroupRef} style={{ opacity: 0 }}>
              <path
                ref={(el) => {
                  bridgePathsRef.current[0] = el;
                }}
                d={PATH_SPACE_BRIDGE}
                stroke="#4B2814"
                strokeWidth="3.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeDasharray="200"
                strokeDashoffset="200"
              />
              <path
                ref={(el) => {
                  bridgePathsRef.current[1] = el;
                }}
                d={PATH_SPACE_BRIDGE}
                stroke="#734528"
                strokeWidth="1.95"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeDasharray="200"
                strokeDashoffset="200"
              />
            </g>

            {/* Warm studio contact drop beneath cotton thread */}
            <path
              ref={(el) => {
                casaPathsRef.current[0] = el;
              }}
              d={PATH_CASA}
              transform="translate(0, 1.45)"
              stroke="rgba(34, 15, 6, 0.18)"
              strokeWidth="4.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray="1000"
              strokeDashoffset="1000"
              style={{ opacity: 0 }}
            />
            <path
              ref={(el) => {
                cimelioPathsRef.current[0] = el;
              }}
              d={PATH_CIMELIO}
              transform="translate(0, 1.45)"
              stroke="rgba(34, 15, 6, 0.18)"
              strokeWidth="4.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray="1000"
              strokeDashoffset="1000"
              style={{ opacity: 0 }}
            />

            {/* Deep brown cotton rope core */}
            <path
              ref={(el) => {
                casaPathsRef.current[1] = el;
              }}
              d={PATH_CASA}
              stroke="#4B2814"
              strokeWidth="4.1"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray="1000"
              strokeDashoffset="1000"
              style={{ opacity: 0 }}
            />
            <path
              ref={(el) => {
                cimelioPathsRef.current[1] = el;
              }}
              d={PATH_CIMELIO}
              stroke="#4B2814"
              strokeWidth="4.1"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray="1000"
              strokeDashoffset="1000"
              style={{ opacity: 0 }}
            />

            {/* Lit warm-brown cotton body */}
            <path
              ref={(el) => {
                casaPathsRef.current[2] = el;
              }}
              d={PATH_CASA}
              transform="translate(-0.35, -0.45)"
              stroke="#78492A"
              strokeWidth="2.55"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray="1000"
              strokeDashoffset="1000"
              style={{ opacity: 0 }}
            />
            <path
              ref={(el) => {
                cimelioPathsRef.current[2] = el;
              }}
              d={PATH_CIMELIO}
              transform="translate(-0.35, -0.45)"
              stroke="#78492A"
              strokeWidth="2.55"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray="1000"
              strokeDashoffset="1000"
              style={{ opacity: 0 }}
            />

            {/* Fine 3-ply twisted cotton fiber specular sheen */}
            <path
              d={PATH_CASA}
              transform="translate(-0.45, -0.68)"
              stroke="rgba(190, 142, 102, 0.82)"
              strokeWidth="1.15"
              strokeLinecap="round"
              strokeDasharray="2.8 4.2"
              mask={`url(#${maskCasaId})`}
            />
            <path
              d={PATH_CIMELIO}
              transform="translate(-0.45, -0.68)"
              stroke="rgba(190, 142, 102, 0.82)"
              strokeWidth="1.15"
              strokeLinecap="round"
              strokeDasharray="2.8 4.2"
              mask={`url(#${maskCimelioId})`}
            />

            {/* Tactile cotton thread lead-tip gliding along active stroke */}
            <g ref={tipGroupRef} style={{ opacity: 0 }}>
              <circle ref={tipCoreRef} cx="65" cy="24" r="2.5" fill="#4B2814" />
              <circle ref={tipHighlightRef} cx="64.5" cy="23.4" r="1.15" fill="#C49A74" />
            </g>

            {/* Cotton thread dots on the two "i"s */}
            <circle
              ref={dot1ThreadRef}
              cx={DOT_I_1.cx}
              cy={DOT_I_1.cy}
              r={0}
              fill="#5C341D"
              style={{ opacity: 0 }}
            />
            <circle
              ref={dot2ThreadRef}
              cx={DOT_I_2.cx}
              cy={DOT_I_2.cy}
              r={0}
              fill="#5C341D"
              style={{ opacity: 0 }}
            />
          </g>
        )}

        {/* LAYER 2: SOLID HOUSE WORDMARK */}
        <g ref={solidGroupRef} style={{ opacity: initSolidOp, color: inkColor }}>
          <path
            ref={(el) => {
              casaPathsRef.current[3] = el;
            }}
            d={PATH_CASA}
            stroke="currentColor"
            strokeWidth="3.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            ref={(el) => {
              cimelioPathsRef.current[3] = el;
            }}
            d={PATH_CIMELIO}
            stroke="currentColor"
            strokeWidth="3.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <g ref={shadeGroupRef} style={{ opacity: initialSolid ? 0.94 : 0 }}>
            {CALLIGRAPHIC_SHADE_PATHS.map((d, idx) => (
              <path
                key={idx}
                d={d}
                stroke="currentColor"
                strokeWidth="5.1"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ))}
          </g>
          <circle
            ref={dot1SolidRef}
            cx={DOT_I_1.cx}
            cy={DOT_I_1.cy}
            r={2.6}
            fill="currentColor"
            style={{ opacity: initialSolid ? 1 : 0 }}
          />
          <circle
            ref={dot2SolidRef}
            cx={DOT_I_2.cx}
            cy={DOT_I_2.cy}
            r={2.6}
            fill="currentColor"
            style={{ opacity: initialSolid ? 1 : 0 }}
          />
        </g>
      </svg>
    );
  }
);

export interface TailorShearsHandle {
  /** Sets blade opening angle (degrees) and optional crisp metallic cut-tick opacity (0..1) */
  setState: (openAngleDeg: number, cutTickOpacity?: number) => void;
}

/**
 * Refined pair of forged gold tailor's shears (clean, editorial, architectural silhouette).
 * Blades articulate cleanly around the central brass pivot screw at (38, 24).
 */
export const TailorShearsSvg = forwardRef<TailorShearsHandle, { className?: string }>(
  function TailorShearsSvg({ className = 'w-16 h-10' }, ref) {
    const upperBladeRef = useRef<SVGGElement | null>(null);
    const lowerBladeRef = useRef<SVGGElement | null>(null);
    const cutTickRef = useRef<SVGGElement | null>(null);

    useImperativeHandle(ref, () => ({
      setState: (deg: number, cutTickOpacity = 0) => {
        const half = Math.max(-1.5, Math.min(30, deg));
        if (upperBladeRef.current) {
          upperBladeRef.current.setAttribute('transform', `rotate(${half.toFixed(2)} 38 24)`);
        }
        if (lowerBladeRef.current) {
          lowerBladeRef.current.setAttribute('transform', `rotate(${(-half).toFixed(2)} 38 24)`);
        }
        if (cutTickRef.current) {
          cutTickRef.current.style.opacity = clamp01(cutTickOpacity).toFixed(3);
        }
      },
    }));

    return (
      <svg
        viewBox="0 0 88 52"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={className}
        aria-hidden="true"
      >
        {/* Subtle crisp metallic glint tick right at blade bite on exact snip instant (no glow/confetti) */}
        <g ref={cutTickRef} style={{ opacity: 0 }}>
          <line x1="16" y1="20.5" x2="21.5" y2="23.5" stroke="#EAD29E" strokeWidth="1.1" strokeLinecap="round" />
          <line x1="16" y1="27.5" x2="21.5" y2="24.5" stroke="#B89352" strokeWidth="1.0" strokeLinecap="round" />
        </g>

        {/* Upper blade + lower elongated tailor finger bow */}
        <g ref={upperBladeRef} transform="rotate(26 38 24)">
          <path
            d="M 5 23.7 L 38 21.1 L 46 23.8 L 38 25.3 Z"
            fill="#C7A158"
            stroke="#5E421B"
            strokeWidth="1.05"
            strokeLinejoin="round"
          />
          <line x1="9" y1="23.3" x2="36" y2="22.2" stroke="#F3E1B6" strokeWidth="0.8" />
          <path
            d="M 43 24.4 L 58 29.0"
            stroke="#A88240"
            strokeWidth="2.35"
            strokeLinecap="round"
          />
          <path
            d="M 43 24.2 L 58 28.8"
            stroke="#D9B773"
            strokeWidth="0.9"
            strokeLinecap="round"
          />
          <ellipse
            cx="68.5"
            cy="31.2"
            rx="9.2"
            ry="4.9"
            transform="rotate(9 68.5 31.2)"
            stroke="#5E421B"
            strokeWidth="2.9"
            fill="none"
          />
          <ellipse
            cx="68.5"
            cy="31.2"
            rx="9.2"
            ry="4.9"
            transform="rotate(9 68.5 31.2)"
            stroke="#C59E56"
            strokeWidth="1.95"
            fill="none"
          />
          <ellipse
            cx="68.5"
            cy="31.2"
            rx="9.2"
            ry="4.9"
            transform="rotate(9 68.5 31.2)"
            stroke="#F2DFB4"
            strokeWidth="0.65"
            strokeOpacity="0.7"
            fill="none"
          />
        </g>

        {/* Lower blade + upper thumb ring */}
        <g ref={lowerBladeRef} transform="rotate(-26 38 24)">
          <path
            d="M 5 24.3 L 38 26.9 L 46 24.2 L 38 22.7 Z"
            fill="#B58E47"
            stroke="#5E421B"
            strokeWidth="1.05"
            strokeLinejoin="round"
          />
          <line x1="9" y1="24.7" x2="36" y2="25.8" stroke="#F0DCAD" strokeWidth="0.75" />
          <path
            d="M 43 23.6 L 58 19.0"
            stroke="#A88240"
            strokeWidth="2.35"
            strokeLinecap="round"
          />
          <path
            d="M 43 23.4 L 58 18.8"
            stroke="#D9B773"
            strokeWidth="0.9"
            strokeLinecap="round"
          />
          <ellipse
            cx="67.5"
            cy="17.2"
            rx="7.9"
            ry="4.5"
            transform="rotate(-9 67.5 17.2)"
            stroke="#5E421B"
            strokeWidth="2.9"
            fill="none"
          />
          <ellipse
            cx="67.5"
            cy="17.2"
            rx="7.9"
            ry="4.5"
            transform="rotate(-9 67.5 17.2)"
            stroke="#C59E56"
            strokeWidth="1.95"
            fill="none"
          />
          <ellipse
            cx="67.5"
            cy="17.2"
            rx="7.9"
            ry="4.5"
            transform="rotate(-9 67.5 17.2)"
            stroke="#F2DFB4"
            strokeWidth="0.65"
            strokeOpacity="0.7"
            fill="none"
          />
        </g>

        {/* Central brass pivot screw */}
        <circle cx="38" cy="24" r="2.45" fill="#E8CE93" stroke="#5E421B" strokeWidth="0.95" />
        <line x1="36.8" y1="23.3" x2="39.2" y2="24.7" stroke="#5E421B" strokeWidth="0.75" />
      </svg>
    );
  }
);
