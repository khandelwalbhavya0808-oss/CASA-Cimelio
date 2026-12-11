import wovenBrownShirtUrl from '../assets/images/woven_brown_shirt_1796665565348.jpg';

export const BUILD_DURATION = 2.4; // 0.0 - 2.4s: thread drops and weaves shirt hem -> collar
export const SNIP_INSTANT = 2.55; // Exact instant gold shears close and sever the thread
const TOTAL_LAYERS = 52;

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

function easeOutQuad(t: number): number {
  const c = clamp01(t);
  return 1 - (1 - c) * (1 - c);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

interface Span {
  left: number;
  right: number;
}

interface LayerRow {
  index: number;
  yNorm: number;
  leftNorm: number;
  rightNorm: number;
  sleeveSpans: Span[];
  sagFactor: number;
  archFactor: number;
  dashPhase: number;
}

export interface PreparedShirt {
  cutout: HTMLCanvasElement;
  bgColor: string;
  topNorm: number;
  bottomNorm: number;
  torsoCenterNorm: number;
  torsoLeftBoundNorm: number;
  torsoRightBoundNorm: number;
  collarBaseNorm: number;
  sleeveBottomNorm: number;
  sleeveTopNorm: number;
  layers: LayerRow[];
}

export interface ShirtLayoutMetrics {
  drawSize: number;
  originX: number;
  originY: number;
  shirtCenterX: number;
  shirtCenterY: number;
  collarTopY: number;
  hemBottomY: number;
  snipX: number;
  snipY: number;
  threadWidth: number;
  wordmarkWidth: number;
  wordmarkHeight: number;
  wordmarkLeft: number;
  wordmarkTop: number;
  wordmarkStartX: number;
  wordmarkStartY: number;
}

let cachedPreparedShirt: PreparedShirt | null = null;
let pendingPromise: Promise<PreparedShirt> | null = null;

/**
 * Samples the flat studio cream background, keys it cleanly with border flood-fill
 * alpha matting, and scans the exact horizontal silhouette of the real shirt row-by-row.
 */
function prepareShirtAsset(img: HTMLImageElement): PreparedShirt {
  const size = Math.min(820, Math.max(512, img.naturalWidth || 768));
  const cutout = document.createElement('canvas');
  cutout.width = size;
  cutout.height = size;
  const ctx = cutout.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, size, size);

  const imgData = ctx.getImageData(0, 0, size, size);
  const data = imgData.data;

  // 1. Sample exact background RGB from the 4 corners
  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  let count = 0;
  const patch = 12;
  const corners: [number, number][] = [
    [0, 0],
    [size - patch, 0],
    [0, size - patch],
    [size - patch, size - patch],
  ];
  for (const [cx, cy] of corners) {
    for (let y = cy; y < cy + patch; y++) {
      for (let x = cx; x < cx + patch; x++) {
        const idx = (y * size + x) * 4;
        rSum += data[idx];
        gSum += data[idx + 1];
        bSum += data[idx + 2];
        count++;
      }
    }
  }
  const bgR = Math.round(rSum / count);
  const bgG = Math.round(gSum / count);
  const bgB = Math.round(bSum / count);
  const bgColor = `rgb(${bgR}, ${bgG}, ${bgB})`;

  // 2. Border BFS flood-fill to isolate the flat studio background without punching holes inside the shirt
  const totalPx = size * size;
  const isBg = new Uint8Array(totalPx);
  const queue = new Int32Array(totalPx);
  let head = 0;
  let tail = 0;

  const colorDist = (pxIdx: number): number => {
    const o = pxIdx * 4;
    const dr = data[o] - bgR;
    const dg = data[o + 1] - bgG;
    const db = data[o + 2] - bgB;
    return Math.sqrt(dr * dr + dg * dg + db * db);
  };

  const tryPush = (pxIdx: number) => {
    if (isBg[pxIdx] === 0 && colorDist(pxIdx) < 34) {
      isBg[pxIdx] = 1;
      queue[tail++] = pxIdx;
    }
  };

  for (let x = 0; x < size; x++) {
    tryPush(x);
    tryPush((size - 1) * size + x);
  }
  for (let y = 1; y < size - 1; y++) {
    tryPush(y * size);
    tryPush(y * size + (size - 1));
  }

  while (head < tail) {
    const cur = queue[head++];
    const x = cur % size;
    const y = (cur - x) / size;
    if (x > 0) tryPush(cur - 1);
    if (x < size - 1) tryPush(cur + 1);
    if (y > 0) tryPush(cur - size);
    if (y < size - 1) tryPush(cur + size);
  }

  // Apply clean feathered alpha matte on the cutout canvas
  for (let i = 0; i < totalPx; i++) {
    const o = i * 4;
    if (isBg[i] === 1) {
      data[o + 3] = 0;
    } else {
      const x = i % size;
      const y = (i - x) / size;
      const touchesBg =
        (x > 0 && isBg[i - 1] === 1) ||
        (x < size - 1 && isBg[i + 1] === 1) ||
        (y > 0 && isBg[i - size] === 1) ||
        (y < size - 1 && isBg[i + size] === 1);
      if (touchesBg) {
        const d = colorDist(i);
        const softAlpha = clamp01((d - 22) / 36);
        data[o + 3] = Math.round(softAlpha * 255);
      } else {
        data[o + 3] = 255;
      }
    }
  }
  ctx.putImageData(imgData, 0, 0);

  // 3. Scan vertical bounds (topY, bottomY) of the real shirt
  let topPx = size;
  let bottomPx = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (isBg[y * size + x] === 0) {
        if (y < topPx) topPx = y;
        if (y > bottomPx) bottomPx = y;
      }
    }
  }
  if (topPx >= bottomPx) {
    topPx = Math.round(size * 0.12);
    bottomPx = Math.round(size * 0.9);
  }

  const getSpansAtY = (py: number): Span[] => {
    const y = Math.max(0, Math.min(size - 1, Math.round(py)));
    const raw: Span[] = [];
    let inSeg = false;
    let segStart = 0;
    for (let x = 0; x < size; x++) {
      const solid = isBg[y * size + x] === 0;
      if (solid && !inSeg) {
        inSeg = true;
        segStart = x;
      } else if (!solid && inSeg) {
        inSeg = false;
        if (x - segStart >= 4) {
          raw.push({ left: segStart / size, right: (x - 1) / size });
        }
      }
    }
    if (inSeg && size - segStart >= 4) {
      raw.push({ left: segStart / size, right: (size - 1) / size });
    }
    const merged: Span[] = [];
    for (const s of raw) {
      const prev = merged[merged.length - 1];
      if (prev && s.left - prev.right < 0.008) {
        prev.right = s.right;
      } else {
        merged.push({ ...s });
      }
    }
    return merged;
  };

  const sampleWaistY = lerp(bottomPx, topPx, 0.28);
  const waistSpans = getSpansAtY(sampleWaistY);
  const waistSpan = waistSpans[0] ?? { left: 0.31, right: 0.69 };
  const torsoCenterNorm = (waistSpan.left + waistSpan.right) * 0.5;
  const torsoLeftBoundNorm = waistSpan.left - 0.014;
  const torsoRightBoundNorm = waistSpan.right + 0.014;

  let sleeveBottomPx = topPx;
  let sleeveTopPx = bottomPx;
  for (let y = bottomPx; y >= topPx; y -= 2) {
    const spans = getSpansAtY(y);
    const hasOuterSleeve = spans.some(
      (s) => s.left < torsoLeftBoundNorm - 0.035 || s.right > torsoRightBoundNorm + 0.035
    );
    if (hasOuterSleeve) {
      if (y > sleeveBottomPx) sleeveBottomPx = y;
      if (y < sleeveTopPx) sleeveTopPx = y;
    }
  }
  if (sleeveBottomPx <= sleeveTopPx) {
    sleeveBottomPx = Math.round(lerp(bottomPx, topPx, 0.48));
    sleeveTopPx = Math.round(lerp(bottomPx, topPx, 0.85));
  }

  const collarBaseNorm = lerp(topPx, bottomPx, 0.14) / size;

  const layers: LayerRow[] = [];
  for (let i = 0; i < TOTAL_LAYERS; i++) {
    const f = i / (TOTAL_LAYERS - 1);
    const py = lerp(bottomPx - 4, topPx + 6, f);
    const spans = getSpansAtY(py);

    let mainSpan =
      spans.find((s) => s.left <= torsoCenterNorm && s.right >= torsoCenterNorm) ??
      spans[0] ?? { left: torsoCenterNorm - 0.12, right: torsoCenterNorm + 0.12 };

    const sleeveSpans = spans.filter((s) => s !== mainSpan);
    const inset = f > 0.9 ? 0.004 : 0.002;
    mainSpan = {
      left: Math.min(torsoCenterNorm - 0.02, mainSpan.left + inset),
      right: Math.max(torsoCenterNorm + 0.02, mainSpan.right - inset),
    };

    layers.push({
      index: i,
      yNorm: py / size,
      leftNorm: mainSpan.left,
      rightNorm: mainSpan.right,
      sleeveSpans,
      sagFactor: f > 0.88 ? 0.009 : lerp(0.017, 0.008, f),
      archFactor: f > 0.88 ? 0.008 : lerp(0.009, 0.012, f),
      dashPhase: (i * 5.7) % 13,
    });
  }

  return {
    cutout,
    bgColor,
    topNorm: topPx / size,
    bottomNorm: bottomPx / size,
    torsoCenterNorm,
    torsoLeftBoundNorm,
    torsoRightBoundNorm,
    collarBaseNorm,
    sleeveBottomNorm: sleeveBottomPx / size,
    sleeveTopNorm: sleeveTopPx / size,
    layers,
  };
}

export function getCachedPreparedShirt(): PreparedShirt | null {
  return cachedPreparedShirt;
}

export function loadPreparedShirt(): Promise<PreparedShirt> {
  if (cachedPreparedShirt) {
    return Promise.resolve(cachedPreparedShirt);
  }
  if (pendingPromise) {
    return pendingPromise;
  }

  pendingPromise = new Promise<PreparedShirt>((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      try {
        const prepared = prepareShirtAsset(img);
        cachedPreparedShirt = prepared;
        resolve(prepared);
      } catch (err) {
        pendingPromise = null;
        reject(err);
      }
    };
    img.onerror = (err) => {
      pendingPromise = null;
      reject(err);
    };
    img.src = wovenBrownShirtUrl;
  });

  return pendingPromise;
}

/**
 * Computes responsive placement for the woven shirt, snip point above the collar,
 * and the Casa Cimelio wordmark positioned gracefully beneath the shirt hem.
 */
export function computeShirtLayout(
  w: number,
  h: number,
  shirt: PreparedShirt
): ShirtLayoutMetrics {
  const isPortraitMobile = w < 640;
  const drawSize = isPortraitMobile
    ? Math.min(w * 0.78, h * 0.50, 380)
    : Math.min(w * 0.58, h * 0.56, 480);

  const originX = (w - drawSize) * 0.5;
  // Slightly above center so the Casa Cimelio wordmark sits with generous editorial breathing room below
  const verticalBias = isPortraitMobile ? 0.415 : 0.425;
  const originY = h * verticalBias - drawSize * 0.5;

  const collarTopY = originY + shirt.topNorm * drawSize;
  const hemBottomY = originY + shirt.bottomNorm * drawSize;
  const shirtCenterX = originX + shirt.torsoCenterNorm * drawSize;
  const shirtCenterY = (collarTopY + hemBottomY) * 0.5;

  const snipX = originX + (shirt.torsoCenterNorm + 0.008) * drawSize;
  const snipY = collarTopY - Math.max(16, drawSize * 0.042);
  const threadWidth = Math.max(2.4, Math.min(3.9, drawSize * 0.0064));

  // Wordmark placement directly below the shirt hem (and safely above bottom corner captions)
  const wordmarkWidth = isPortraitMobile
    ? Math.min(w * 0.68, 256)
    : Math.min(w * 0.34, 316);
  const wordmarkHeight = wordmarkWidth * (88 / 420);
  const wordmarkLeft = (w - wordmarkWidth) * 0.5;
  const idealTop = hemBottomY + (isPortraitMobile ? 24 : 28);
  const maxSafeTop = h - wordmarkHeight - (isPortraitMobile ? 96 : 86);
  const wordmarkTop = Math.min(idealTop, maxSafeTop);

  // Exact pixel coordinates of the "C" opening stroke in Casa Cimelio (viewBox 65, 24)
  const wordmarkStartX = wordmarkLeft + (65 / 420) * wordmarkWidth;
  const wordmarkStartY = wordmarkTop + (24 / 88) * wordmarkHeight;

  return {
    drawSize,
    originX,
    originY,
    shirtCenterX,
    shirtCenterY,
    collarTopY,
    hemBottomY,
    snipX,
    snipY,
    threadWidth,
    wordmarkWidth,
    wordmarkHeight,
    wordmarkLeft,
    wordmarkTop,
    wordmarkStartX,
    wordmarkStartY,
  };
}

function quadPoint(
  x0: number,
  y0: number,
  cx: number,
  cy: number,
  x1: number,
  y1: number,
  t: number
): [number, number] {
  const mt = 1 - t;
  return [
    mt * mt * x0 + 2 * mt * t * cx + t * t * x1,
    mt * mt * y0 + 2 * mt * t * cy + t * t * y1,
  ];
}

function cubicPoint(
  x0: number,
  y0: number,
  c1x: number,
  c1y: number,
  c2x: number,
  c2y: number,
  x1: number,
  y1: number,
  t: number
): [number, number] {
  const mt = 1 - t;
  const mt2 = mt * mt;
  const t2 = t * t;
  return [
    mt2 * mt * x0 + 3 * mt2 * t * c1x + 3 * mt * t2 * c2x + t2 * t * x1,
    mt2 * mt * y0 + 3 * mt2 * t * c1y + 3 * mt * t2 * c2y + t2 * t * y1,
  ];
}

function strokePartialQuad(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  cx: number,
  cy: number,
  x1: number,
  y1: number,
  frac: number
) {
  const t = clamp01(frac);
  if (t <= 0.005) return;
  const qx0 = lerp(x0, cx, t);
  const qy0 = lerp(y0, cy, t);
  const qx1 = lerp(cx, x1, t);
  const qy1 = lerp(cy, y1, t);
  const ex = lerp(qx0, qx1, t);
  const ey = lerp(qy0, qy1, t);

  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.quadraticCurveTo(qx0, qy0, ex, ey);
  ctx.stroke();
}

function drawFrontCottonStrand(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  cx: number,
  cy: number,
  x1: number,
  y1: number,
  frac: number,
  thickness: number,
  dashPhase: number
) {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  ctx.strokeStyle = 'rgba(34, 15, 6, 0.22)';
  ctx.lineWidth = thickness * 1.15;
  ctx.setLineDash([]);
  strokePartialQuad(
    ctx,
    x0,
    y0 + thickness * 0.45,
    cx,
    cy + thickness * 0.45,
    x1,
    y1 + thickness * 0.45,
    frac
  );

  ctx.strokeStyle = '#4B2814';
  ctx.lineWidth = thickness;
  strokePartialQuad(ctx, x0, y0, cx, cy, x1, y1, frac);

  ctx.strokeStyle = '#734528';
  ctx.lineWidth = thickness * 0.68;
  strokePartialQuad(
    ctx,
    x0,
    y0 - thickness * 0.14,
    cx,
    cy - thickness * 0.14,
    x1,
    y1 - thickness * 0.14,
    frac
  );

  ctx.strokeStyle = 'rgba(176, 128, 92, 0.72)';
  ctx.lineWidth = Math.max(0.85, thickness * 0.3);
  ctx.setLineDash([thickness * 0.85, thickness * 1.45]);
  ctx.lineDashOffset = dashPhase;
  strokePartialQuad(
    ctx,
    x0,
    y0 - thickness * 0.22,
    cx,
    cy - thickness * 0.22,
    x1,
    y1 - thickness * 0.22,
    frac
  );

  ctx.restore();
}

function drawBackCottonStrand(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  cx: number,
  cy: number,
  x1: number,
  y1: number,
  frac: number,
  thickness: number,
  dashPhase: number
) {
  ctx.save();
  ctx.lineCap = 'round';

  ctx.strokeStyle = 'rgba(54, 28, 14, 0.88)';
  ctx.lineWidth = thickness * 0.76;
  ctx.setLineDash([]);
  strokePartialQuad(ctx, x0, y0, cx, cy, x1, y1, frac);

  ctx.strokeStyle = 'rgba(102, 60, 34, 0.5)';
  ctx.lineWidth = Math.max(0.7, thickness * 0.24);
  ctx.setLineDash([thickness * 0.7, thickness * 1.5]);
  ctx.lineDashOffset = dashPhase + 2.3;
  strokePartialQuad(
    ctx,
    x0,
    y0 - thickness * 0.1,
    cx,
    cy - thickness * 0.1,
    x1,
    y1 - thickness * 0.1,
    frac
  );

  ctx.restore();
}

function drawStyledCottonPolyline(
  ctx: CanvasRenderingContext2D,
  pts: [number, number][],
  thickness: number,
  alpha = 1
) {
  if (pts.length < 2 || alpha <= 0.004) return;

  const trace = (dx: number, dy: number) => {
    ctx.beginPath();
    ctx.moveTo(pts[0][0] + dx, pts[0][1] + dy);
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i][0] + dx, pts[i][1] + dy);
    }
    ctx.stroke();
  };

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  ctx.strokeStyle = 'rgba(34, 15, 6, 0.15)';
  ctx.lineWidth = thickness * 1.12;
  ctx.setLineDash([]);
  trace(thickness * 0.45, thickness * 0.42);

  ctx.strokeStyle = '#4B2814';
  ctx.lineWidth = thickness;
  trace(0, 0);

  ctx.strokeStyle = '#744528';
  ctx.lineWidth = thickness * 0.66;
  trace(-thickness * 0.12, -thickness * 0.1);

  ctx.strokeStyle = 'rgba(176, 128, 92, 0.76)';
  ctx.lineWidth = Math.max(0.8, thickness * 0.28);
  ctx.setLineDash([thickness * 0.9, thickness * 1.45]);
  trace(-thickness * 0.18, -thickness * 0.12);

  ctx.restore();
}

function drawVerticalFeedThread(
  ctx: CanvasRenderingContext2D,
  anchorX: number,
  tipX: number,
  tipY: number,
  thickness: number
) {
  const bendStartY = Math.min(tipY - thickness * 16, Math.max(-40, tipY - 115));
  const c1x = anchorX;
  const c1y = tipY - Math.min(34, Math.max(12, Math.abs(tipX - anchorX) * 0.25));
  const c2x = lerp(anchorX, tipX, 0.45);
  const c2y = tipY - 5;

  const tracePath = (dx: number, dy: number) => {
    ctx.beginPath();
    ctx.moveTo(anchorX + dx, -40 + dy);
    ctx.lineTo(anchorX + dx, bendStartY + dy);
    ctx.bezierCurveTo(c1x + dx, c1y + dy, c2x + dx, c2y + dy, tipX + dx, tipY + dy);
    ctx.stroke();
  };

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  ctx.strokeStyle = 'rgba(34, 15, 6, 0.14)';
  ctx.lineWidth = thickness * 1.1;
  ctx.setLineDash([]);
  tracePath(thickness * 0.55, thickness * 0.35);

  ctx.strokeStyle = '#4B2814';
  ctx.lineWidth = thickness;
  tracePath(0, 0);

  ctx.strokeStyle = '#744528';
  ctx.lineWidth = thickness * 0.66;
  tracePath(-thickness * 0.12, -thickness * 0.08);

  ctx.strokeStyle = 'rgba(176, 128, 92, 0.78)';
  ctx.lineWidth = Math.max(0.85, thickness * 0.28);
  ctx.setLineDash([thickness * 0.9, thickness * 1.4]);
  tracePath(-thickness * 0.18, -thickness * 0.1);

  ctx.restore();
}

/**
 * Computes the gentle damped spring settle after the thread is snipped at SNIP_INSTANT (2.55s).
 * Drops ~8px and settles serenely with zero cartoon bounce.
 */
export function computeShirtDropOffset(elapsed: number): number {
  if (elapsed <= SNIP_INSTANT) return 0;
  const dt = elapsed - SNIP_INSTANT;
  const dropDist = 8;
  // Restrained underdamped micro-settle (~0.6px soft cushion, fully settled by +0.42s)
  const decay = Math.exp(-11.5 * dt);
  const settle = 1 - decay * (Math.cos(13.5 * dt) + 0.48 * Math.sin(13.5 * dt));
  return dropDist * Math.max(0, settle);
}

export interface RenderWeaveOptions {
  elapsed: number;
  shirtOpacity?: number;
  reducedMotion?: boolean;
  /** When true, clears canvas to transparent so the circular colour spread can expand cleanly behind the shirt */
  transparentBackground?: boolean;
}

/**
 * Renders one synchronized frame of the Casa Cimelio thread-builds-the-shirt intro onto a 2D canvas:
 * - 0.00 - 2.40s: Existing thread drop + 52-layer cotton weave hem -> collar
 * - 2.40 - 2.80s: Thread cut at SNIP_INSTANT (2.55s), upper recoil up out of frame, shirt drops 8px + contact shadow
 * - 2.60 - 3.00s: Loose cut thread swoops smoothly down into the opening stroke of "Casa Cimelio"
 * - 3.86 - 4.35s: Shirt & shadow fade cleanly inside the spreading colour circle
 */
export function renderShirtWeaveFrame(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  shirt: PreparedShirt,
  options: RenderWeaveOptions
): ShirtLayoutMetrics {
  const {
    elapsed,
    shirtOpacity = 1,
    reducedMotion = false,
    transparentBackground = true,
  } = options;
  const metrics = computeShirtLayout(w, h, shirt);

  // Clear to transparent (or solid cream if requested) so the circular colour spread can expand behind the garment
  if (transparentBackground) {
    ctx.clearRect(0, 0, w, h);
  } else {
    ctx.fillStyle = shirt.bgColor;
    ctx.fillRect(0, 0, w, h);
  }

  if (shirtOpacity <= 0.003) {
    return metrics;
  }

  const { drawSize, originX, threadWidth } = metrics;

  // Compute gentle hang float before snip, transitioning cleanly into the 8px drop settle after snip
  const preSnipFloat = reducedMotion
    ? 0
    : Math.sin(Math.min(elapsed, SNIP_INSTANT) * 1.6) * 1.4 * (1 - clamp01((elapsed - 2.3) / 0.25));
  const dropY = reducedMotion ? 8 : computeShirtDropOffset(elapsed);
  const originY = metrics.originY + preSnipFloat + dropY;

  const toX = (nx: number) => originX + nx * drawSize;
  const toY = (ny: number) => originY + ny * drawSize;

  ctx.save();
  ctx.globalAlpha = clamp01(shirtOpacity);

  // Soft elliptical contact shadow beneath the shirt hem (fades in after snip, or static in reduced motion)
  const shadowAlpha = reducedMotion
    ? 1
    : easeOutCubic(clamp01((elapsed - (SNIP_INSTANT + 0.03)) / 0.36));

  if (shadowAlpha > 0.005) {
    const hemY = toY(shirt.bottomNorm) + 8;
    const shadowRx = drawSize * 0.24 * lerp(0.92, 1.0, shadowAlpha);
    const shadowRy = Math.max(7, drawSize * 0.022);
    const cx = toX(shirt.torsoCenterNorm);

    ctx.save();
    ctx.translate(cx, hemY);
    ctx.scale(1, shadowRy / shadowRx);
    const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, shadowRx);
    grad.addColorStop(0, `rgba(49, 17, 20, ${(0.17 * shadowAlpha).toFixed(4)})`);
    grad.addColorStop(0.55, `rgba(49, 17, 20, ${(0.08 * shadowAlpha).toFixed(4)})`);
    grad.addColorStop(1, 'rgba(49, 17, 20, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, shadowRx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // REDUCED MOTION: static finished woven shirt grounded over its soft shadow
  if (reducedMotion) {
    ctx.drawImage(shirt.cutout, originX, originY, drawSize, drawSize);
    ctx.restore();
    return metrics;
  }

  // =========================================================================
  // 0.00 - 2.40s BUILD TIMELINE (existing 52-layer cotton weave sped up cleanly)
  // =========================================================================
  const tBuild = Math.min(elapsed, BUILD_DURATION);

  // 1. 0.00s -> 0.25s: Single taut vertical thread drops from top edge to bottom hem
  const dropT = easeOutCubic(tBuild / 0.25);

  // 2. 0.25s -> 2.16s: Continuous horizontal layer-by-layer weave bottom -> top
  const weaveT = clamp01((tBuild - 0.25) / 1.91);
  const easedWeave = lerp(weaveT, easeInOutCubic(weaveT), 0.28);
  const layerFloat = easedWeave * TOTAL_LAYERS;
  const activeLayerIdx = Math.min(TOTAL_LAYERS - 1, Math.floor(layerFloat));
  const rowFrac = layerFloat - activeLayerIdx;

  // 3. Solid woven cloth frontier follows smoothly behind active weaving thread -> complete by 2.34s
  const clothFuseT = easeInOutCubic((tBuild - 0.48) / 1.86);
  const clothY = toY(lerp(shirt.bottomNorm + 0.02, shirt.topNorm - 0.02, clothFuseT));

  // 4. Real center button placket rises ahead of clothY through the open coils
  const placketT = easeInOutCubic((tBuild - 0.36) / 1.66);
  const placketTopY = toY(
    lerp(shirt.bottomNorm + 0.01, shirt.collarBaseNorm + 0.02, placketT)
  );

  // 5. Real rolled short sleeves weave in cleanly bottom-to-top
  const sleeveT = easeInOutCubic((tBuild - 0.94) / 0.78);
  const sleeveClipY = toY(
    lerp(shirt.sleeveBottomNorm + 0.02, shirt.sleeveTopNorm - 0.03, sleeveT)
  );

  // =========================================================================
  // LAYER 1: BACK-WALL HORIZONTAL COTTON COILS
  // =========================================================================
  if (tBuild >= 0.25 && clothFuseT < 0.995) {
    for (let i = 0; i <= activeLayerIdx; i++) {
      const row = shirt.layers[i];
      const ry = toY(row.yNorm);
      if (ry > clothY + threadWidth * 0.9) continue;

      const isCurrent = i === activeLayerIdx && tBuild < 2.16;
      const goingRight = i % 2 === 0;
      const backFrac = isCurrent ? clamp01((rowFrac - 0.62) / 0.38) : 1;
      if (backFrac <= 0.01) continue;

      const xL = toX(row.leftNorm);
      const xR = toX(row.rightNorm);
      const startX = goingRight ? xR : xL;
      const endX = goingRight ? xL : xR;
      const midX = (xL + xR) * 0.5;
      const midY = ry - row.archFactor * drawSize;

      drawBackCottonStrand(
        ctx,
        startX,
        ry,
        midX,
        midY,
        endX,
        ry,
        backFrac,
        threadWidth,
        row.dashPhase
      );
    }
  }

  // =========================================================================
  // LAYER 2: REAL PHOTOREALISTIC ROLLED SHORT SLEEVES
  // =========================================================================
  if (sleeveT > 0.005 && clothFuseT < 0.995) {
    const torsoLeftX = toX(shirt.torsoLeftBoundNorm);
    const torsoRightX = toX(shirt.torsoRightBoundNorm);
    const sleeveBottomY = toY(shirt.sleeveBottomNorm + 0.03);

    ctx.save();
    ctx.beginPath();
    ctx.rect(
      originX,
      sleeveClipY,
      Math.max(0, torsoLeftX - originX + 2),
      Math.max(0, sleeveBottomY - sleeveClipY)
    );
    ctx.clip();
    ctx.drawImage(shirt.cutout, originX, originY, drawSize, drawSize);
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.rect(
      torsoRightX - 2,
      sleeveClipY,
      Math.max(0, originX + drawSize - torsoRightX + 2),
      Math.max(0, sleeveBottomY - sleeveClipY)
    );
    ctx.clip();
    ctx.drawImage(shirt.cutout, originX, originY, drawSize, drawSize);
    ctx.restore();
  }

  // =========================================================================
  // LAYER 3: REAL PHOTOREALISTIC SOLID WOVEN COTTON SHIRT
  // =========================================================================
  if (clothFuseT > 0.002) {
    if (clothFuseT >= 0.995) {
      // Full woven garment (fast single drawImage call once build completes)
      ctx.drawImage(shirt.cutout, originX, originY, drawSize, drawSize);
    } else {
      ctx.save();
      ctx.beginPath();
      ctx.rect(originX, clothY, drawSize, Math.max(0, originY + drawSize - clothY + 4));
      ctx.clip();
      ctx.drawImage(shirt.cutout, originX, originY, drawSize, drawSize);

      const fuseRow = shirt.layers.reduce((best, r) =>
        Math.abs(toY(r.yNorm) - clothY) < Math.abs(toY(best.yNorm) - clothY) ? r : best
      );
      ctx.strokeStyle = 'rgba(54, 27, 13, 0.45)';
      ctx.lineWidth = Math.max(1.4, threadWidth * 0.55);
      ctx.beginPath();
      ctx.moveTo(toX(fuseRow.leftNorm), clothY + 1);
      ctx.lineTo(toX(fuseRow.rightNorm), clothY + 1);
      ctx.stroke();
      ctx.restore();
    }
  }

  // =========================================================================
  // LAYER 4: FRONT-WALL HORIZONTAL LAYER-BY-LAYER COTTON COILS
  // =========================================================================
  if (tBuild >= 0.25 && clothFuseT < 0.995) {
    for (let i = 0; i <= activeLayerIdx; i++) {
      const row = shirt.layers[i];
      const ry = toY(row.yNorm);
      if (ry > clothY + threadWidth * 0.65) continue;

      const isCurrent = i === activeLayerIdx && tBuild < 2.16;
      const goingRight = i % 2 === 0;
      const frontFrac = isCurrent ? clamp01(rowFrac / 0.62) : 1;
      if (frontFrac <= 0.01) continue;

      const xL = toX(row.leftNorm);
      const xR = toX(row.rightNorm);
      const startX = goingRight ? xL : xR;
      const endX = goingRight ? xR : xL;
      const midX = (xL + xR) * 0.5;
      const midY = ry + row.sagFactor * drawSize;

      drawFrontCottonStrand(
        ctx,
        startX,
        ry,
        midX,
        midY,
        endX,
        ry,
        frontFrac,
        threadWidth,
        row.dashPhase
      );
    }
  }

  // =========================================================================
  // LAYER 5: REAL PHOTOREALISTIC CENTER BUTTON PLACKET RISING THROUGH COILS
  // =========================================================================
  if (placketT > 0.005 && clothFuseT < 0.995) {
    const placketHalfW = drawSize * 0.0205;
    const placketX = toX(shirt.torsoCenterNorm) - placketHalfW;
    const placketBottomY = Math.min(toY(shirt.bottomNorm + 0.01), clothY + 4);
    const placketH = Math.max(0, placketBottomY - placketTopY);

    if (placketH > 2) {
      ctx.save();
      ctx.shadowColor = 'rgba(34, 15, 6, 0.28)';
      ctx.shadowBlur = 4;
      ctx.shadowOffsetX = 1.5;
      ctx.shadowOffsetY = 1;

      ctx.beginPath();
      ctx.rect(placketX, placketTopY, placketHalfW * 2, placketH);
      ctx.clip();
      ctx.drawImage(shirt.cutout, originX, originY, drawSize, drawSize);
      ctx.restore();
    }
  }

  // =========================================================================
  // LAYER 6: VERTICAL FEED THREAD (0.00 - 2.55s) -> SNIP RECOIL & SWOOP (2.55 - 3.16s)
  // =========================================================================
  const anchorTopX = metrics.snipX;
  const collarAttachY = toY(shirt.topNorm) + 4;

  if (elapsed < SNIP_INSTANT) {
    const firstRow = shirt.layers[0];
    let feedTipX = toX(firstRow.leftNorm);
    let feedTipY = lerp(-30, toY(firstRow.yNorm), dropT);

    if (elapsed >= 0.25 && elapsed < 2.16) {
      const row = shirt.layers[activeLayerIdx];
      const ry = toY(row.yNorm);
      const xL = toX(row.leftNorm);
      const xR = toX(row.rightNorm);
      const goingRight = activeLayerIdx % 2 === 0;

      if (rowFrac <= 0.62) {
        const f = rowFrac / 0.62;
        const startX = goingRight ? xL : xR;
        const endX = goingRight ? xR : xL;
        const midX = (xL + xR) * 0.5;
        const midY = ry + row.sagFactor * drawSize;
        [feedTipX, feedTipY] = quadPoint(startX, ry, midX, midY, endX, ry, f);
      } else {
        const f = (rowFrac - 0.62) / 0.38;
        const startX = goingRight ? xR : xL;
        const endX = goingRight ? xL : xR;
        const midX = (xL + xR) * 0.5;
        const midY = ry - row.archFactor * drawSize;
        [feedTipX, feedTipY] = quadPoint(startX, ry, midX, midY, endX, ry, f);
      }
    } else if (elapsed >= 2.16) {
      // Smoothly center the taut hanging thread directly above the collar (2.16 -> 2.38s)
      const settleT = easeInOutCubic((elapsed - 2.16) / 0.22);
      const topRow = shirt.layers[TOTAL_LAYERS - 1];
      const lastEndX =
        (TOTAL_LAYERS - 1) % 2 === 0 ? toX(topRow.leftNorm) : toX(topRow.rightNorm);
      feedTipX = lerp(lastEndX, anchorTopX, settleT);
      feedTipY = lerp(toY(topRow.yNorm), collarAttachY, settleT);
    }

    drawVerticalFeedThread(ctx, anchorTopX, feedTipX, feedTipY, threadWidth);
  } else {
    // --- POST-SNIP UPPER THREAD: recoils smoothly up out of the top of the frame (2.55 -> 2.82s) ---
    const recoilT = clamp01((elapsed - SNIP_INSTANT) / 0.27);
    if (recoilT < 1) {
      const easedRecoil = easeOutQuad(recoilT);
      const tipY = lerp(metrics.snipY - 4, -48, easedRecoil);
      const whipAmp = Math.sin(recoilT * Math.PI * 2.2) * (1 - recoilT) * 8.0;
      const samples = 18;
      const pts: [number, number][] = [];
      for (let i = 0; i <= samples; i++) {
        const u = i / samples; // 0 at top (-48), 1 at cut tip
        const py = lerp(-48, tipY, u);
        const wave = Math.sin(u * Math.PI) * whipAmp * u;
        pts.push([anchorTopX + wave, py]);
      }
      drawStyledCottonPolyline(ctx, pts, threadWidth, 1 - clamp01((recoilT - 0.72) / 0.28));
    }

    // --- POST-SNIP LOWER LOOSE END: swoops down below the shirt into the "C" of Casa Cimelio (2.56 -> 3.00s) ---
    const swoopStart = 2.56;
    const swoopArrive = 2.72;
    const swoopRetractEnd = 3.00;

    if (elapsed >= swoopStart && elapsed <= swoopRetractEnd) {
      const headT = easeInOutCubic(clamp01((elapsed - swoopStart) / (swoopArrive - swoopStart)));
      // Tail pulls neatly into the opening "C" stroke as the wordmark begins writing at 2.70s
      const tailT = easeInOutCubic(
        clamp01((elapsed - (swoopArrive - 0.02)) / (swoopRetractEnd - (swoopArrive - 0.02)))
      );

      if (headT > tailT + 0.004) {
        // Graceful single S-curve swooping from below the cut point down to the wordmark opening stroke
        const p0x = anchorTopX;
        const p0y = metrics.snipY + 5 + dropY * 0.4;
        const p3x = metrics.wordmarkStartX;
        const p3y = metrics.wordmarkStartY;

        const c1x = toX(shirt.torsoLeftBoundNorm) - drawSize * 0.14;
        const c1y = lerp(p0y, toY(shirt.bottomNorm), 0.4);
        const c2x = Math.min(c1x + drawSize * 0.04, p3x - 26);
        const c2y = toY(shirt.bottomNorm) + 12;

        const steps = 36;
        const pts: [number, number][] = [];
        for (let i = 0; i <= steps; i++) {
          const u = lerp(tailT, headT, i / steps);
          pts.push(cubicPoint(p0x, p0y, c1x, c1y, c2x, c2y, p3x, p3y, u));
        }

        const fadeOut = 1 - clamp01((elapsed - 2.90) / 0.10);
        drawStyledCottonPolyline(ctx, pts, threadWidth * 0.94, fadeOut);
      }
    }
  }

  ctx.restore();
  return metrics;
}
