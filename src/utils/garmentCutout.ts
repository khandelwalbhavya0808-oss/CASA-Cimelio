export interface CutoutResult {
  dataUrl: string;
  sampledClothHex: string;
  width: number;
  height: number;
}

const CUSTOM_CUTOUT_STORAGE_KEY = 'cc_admin_custom_cutouts_v1';

export function loadCustomCutouts(): Record<string, string> {
  try {
    const raw = localStorage.getItem(CUSTOM_CUTOUT_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, string>;
    return typeof parsed === 'object' && parsed !== null ? parsed : {};
  } catch {
    return {};
  }
}

export function saveCustomCutouts(map: Record<string, string>): void {
  try {
    localStorage.setItem(CUSTOM_CUTOUT_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors for very large uploads
  }
}

function toHex(r: number, g: number, b: number): string {
  const c = (v: number) =>
    Math.max(0, Math.min(255, Math.round(v)))
      .toString(16)
      .padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`.toUpperCase();
}

/**
 * Automatic client-side studio garment cutout engine for Admin photo uploads.
 * Performs per-row backdrop sampling, projective floor-shadow removal,
 * interior gap transparency, largest-component isolation, and 2px halo decontamination,
 * then centers the clean cutout into a 4:5 transparent WebP (with PNG fallback).
 */
export async function runAutoGarmentCutout(
  imageSrc: string,
  tolerance = 26
): Promise<CutoutResult> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = 'anonymous';
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Could not decode uploaded image'));
    el.src = imageSrc;
  });

  // Work at max 900px dimension for fast, crisp client-side matting
  const scale = Math.min(1, 900 / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
  const W = Math.max(16, Math.round((img.naturalWidth || 600) * scale));
  const H = Math.max(16, Math.round((img.naturalHeight || 750) * scale));

  const workCanvas = document.createElement('canvas');
  workCanvas.width = W;
  workCanvas.height = H;
  const ctx = workCanvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, W, H);

  const imgData = ctx.getImageData(0, 0, W, H);
  const raw = imgData.data;
  const total = W * H;

  // 1. Sample per-row studio backdrop from brighter of left vs right margin
  const bgR = new Float32Array(H);
  const bgG = new Float32Array(H);
  const bgB = new Float32Array(H);
  const margin = Math.max(4, Math.min(16, Math.floor(W * 0.03)));
  for (let y = 0; y < H; y++) {
    let lr = 0, lg = 0, lb = 0, lc = 0;
    let rr = 0, rg = 0, rb = 0, rc = 0;
    for (let x = 1; x < margin; x++) {
      const o = (y * W + x) * 4;
      lr += raw[o]; lg += raw[o + 1]; lb += raw[o + 2]; lc++;
    }
    for (let x = W - margin; x < W - 1; x++) {
      const o = (y * W + x) * 4;
      rr += raw[o]; rg += raw[o + 1]; rb += raw[o + 2]; rc++;
    }
    if ((rr + rg + rb) / Math.max(1, rc) >= (lr + lg + lb) / Math.max(1, lc)) {
      bgR[y] = rr / Math.max(1, rc);
      bgG[y] = rg / Math.max(1, rc);
      bgB[y] = rb / Math.max(1, rc);
    } else {
      bgR[y] = lr / Math.max(1, lc);
      bgG[y] = lg / Math.max(1, lc);
      bgB[y] = lb / Math.max(1, lc);
    }
  }

  // 2. Outer border flood-fill with projective shadow removal
  const isBg = new Uint8Array(total);
  const shadowMinK = Math.max(0.55, 0.84 - tolerance * 0.006);
  const isCandidateBg = (idx: number): boolean => {
    const x = idx % W;
    const y = (idx - x) / W;
    const o = idx * 4;
    if (raw[o + 3] < 20) return true;
    const r = raw[o], g = raw[o + 1], b = raw[o + 2];
    const br = bgR[y], bg = bgG[y], bb = bgB[y];
    const dist = Math.hypot(r - br, g - bg, b - bb);
    if (dist < tolerance) return true;

    const bgLen2 = Math.max(1, br * br + bg * bg + bb * bb);
    const k = (r * br + g * bg + b * bb) / bgLen2;
    const perp = Math.hypot(r - k * br, g - k * bg, b - k * bb);
    if (y > H * 0.75) {
      if (k >= shadowMinK && k <= 1.06 && perp < 12) return true;
    } else if (k >= 0.84 && k <= 1.05 && perp < 9 && dist < tolerance * 1.65) {
      return true;
    }
    return false;
  };

  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;
  const push = (idx: number) => {
    if (isBg[idx] === 0 && isCandidateBg(idx)) {
      isBg[idx] = 1;
      queue[tail++] = idx;
    }
  };
  for (let x = 0; x < W; x++) {
    push(x);
    push((H - 1) * W + x);
  }
  for (let y = 1; y < H - 1; y++) {
    push(y * W);
    push(y * W + (W - 1));
  }
  while (head < tail) {
    const cur = queue[head++];
    const x = cur % W;
    const y = (cur - x) / W;
    if (x > 0) push(cur - 1);
    if (x < W - 1) push(cur + 1);
    if (y > 0) push(cur - W);
    if (y < H - 1) push(cur + W);
  }

  // 3. Remove interior backdrop gaps (between legs / sleeves)
  const visInt = new Uint8Array(total);
  const compQueue = new Int32Array(total);
  for (let idx = 0; idx < total; idx++) {
    if (isBg[idx] === 1 || visInt[idx] === 1) continue;
    const y0 = Math.floor(idx / W);
    const o0 = idx * 4;
    if (Math.hypot(raw[o0] - bgR[y0], raw[o0 + 1] - bgG[y0], raw[o0 + 2] - bgB[y0]) >= tolerance * 0.72) {
      continue;
    }
    let ch = 0;
    let ct = 0;
    visInt[idx] = 1;
    compQueue[ct++] = idx;
    while (ch < ct) {
      const c = compQueue[ch++];
      const cx = c % W;
      const cy = (c - cx) / W;
      const nbs = [c - 1, c + 1, c - W, c + W];
      for (const nb of nbs) {
        if (nb < 0 || nb >= total || isBg[nb] === 1 || visInt[nb] === 1) continue;
        const nx = nb % W;
        const ny = (nb - nx) / W;
        if (Math.abs(nx - cx) + Math.abs(ny - cy) !== 1) continue;
        const no = nb * 4;
        if (Math.hypot(raw[no] - bgR[ny], raw[no + 1] - bgG[ny], raw[no + 2] - bgB[ny]) < tolerance * 0.9) {
          visInt[nb] = 1;
          compQueue[ct++] = nb;
        }
      }
    }
    if (ct >= 16) {
      for (let k = 0; k < ct; k++) isBg[compQueue[k]] = 1;
    }
  }

  // 4. Keep only the largest connected foreground component (removes isolated floor shadows/watermarks)
  const fgVis = new Uint8Array(total);
  const comps: { pixels: Int32Array; size: number }[] = [];
  for (let idx = 0; idx < total; idx++) {
    if (isBg[idx] === 1 || fgVis[idx] === 1) continue;
    let ch = 0;
    let ct = 0;
    fgVis[idx] = 1;
    compQueue[ct++] = idx;
    while (ch < ct) {
      const c = compQueue[ch++];
      const cx = c % W;
      const cy = (c - cx) / W;
      const nbs = [c - 1, c + 1, c - W, c + W];
      for (const nb of nbs) {
        if (nb < 0 || nb >= total || isBg[nb] === 1 || fgVis[nb] === 1) continue;
        const nx = nb % W;
        const ny = (nb - nx) / W;
        if (Math.abs(nx - cx) + Math.abs(ny - cy) !== 1) continue;
        fgVis[nb] = 1;
        compQueue[ct++] = nb;
      }
    }
    comps.push({ pixels: compQueue.slice(0, ct), size: ct });
  }
  comps.sort((a, b) => b.size - a.size);
  for (let i = 1; i < comps.length; i++) {
    const px = comps[i].pixels;
    for (let k = 0; k < px.length; k++) isBg[px[k]] = 1;
  }

  // 5. 2px velvet alpha matting + backdrop halo color decontamination
  const edgeDist = new Uint8Array(total);
  for (let i = 0; i < total; i++) {
    if (isBg[i] === 0) edgeDist[i] = 3;
  }
  for (let pass = 1; pass <= 2; pass++) {
    const next = new Uint8Array(edgeDist);
    for (let y = 1; y < H - 1; y++) {
      for (let x = 1; x < W - 1; x++) {
        const i = y * W + x;
        if (edgeDist[i] <= pass) continue;
        if (
          edgeDist[i - 1] < pass ||
          edgeDist[i + 1] < pass ||
          edgeDist[i - W] < pass ||
          edgeDist[i + W] < pass
        ) {
          next[i] = pass;
        }
      }
    }
    edgeDist.set(next);
  }

  let clothRSum = 0;
  let clothGSum = 0;
  let clothBSum = 0;
  let clothCount = 0;
  let minX = W;
  let maxX = 0;
  let minY = H;
  let maxY = 0;

  for (let y = 0; y < H; y++) {
    const br = bgR[y], bg = bgG[y], bb = bgB[y];
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const o = i * 4;
      if (isBg[i] === 1) {
        raw[o] = 0;
        raw[o + 1] = 0;
        raw[o + 2] = 0;
        raw[o + 3] = 0;
        continue;
      }

      if (edgeDist[i] >= 3) {
        clothRSum += raw[o];
        clothGSum += raw[o + 1];
        clothBSum += raw[o + 2];
        clothCount++;
        raw[o + 3] = 255;
      } else {
        const r = raw[o], g = raw[o + 1], b = raw[o + 2];
        let fr = 0, fgC = 0, fb = 0, fcnt = 0;
        for (let dy = -2; dy <= 2; dy++) {
          const ny = y + dy;
          if (ny < 0 || ny >= H) continue;
          for (let dx = -2; dx <= 2; dx++) {
            const nx = x + dx;
            if (nx < 0 || nx >= W) continue;
            const ni = ny * W + nx;
            if (edgeDist[ni] >= 3) {
              const no = ni * 4;
              fr += raw[no]; fgC += raw[no + 1]; fb += raw[no + 2]; fcnt++;
            }
          }
        }
        if (fcnt > 0) {
          fr /= fcnt; fgC /= fcnt; fb /= fcnt;
        } else {
          fr = r; fgC = g; fb = b;
        }
        const vr = fr - br, vg = fgC - bg, vb = fb - bb;
        const vLen2 = vr * vr + vg * vg + vb * vb;
        let alpha = 1;
        if (vLen2 > 64) {
          alpha = Math.max(0, Math.min(1, ((r - br) * vr + (g - bg) * vg + (b - bb) * vb) / vLen2));
        }
        alpha = edgeDist[i] === 1
          ? Math.max(0, Math.min(1, (alpha - 0.16) / 0.8))
          : Math.max(0, Math.min(1, (alpha - 0.05) / 0.93));

        if (alpha < 0.05) {
          raw[o] = 0; raw[o + 1] = 0; raw[o + 2] = 0; raw[o + 3] = 0;
        } else {
          const unmixR = Math.max(0, Math.min(255, (r - (1 - alpha) * br) / Math.max(alpha, 0.35)));
          const unmixG = Math.max(0, Math.min(255, (g - (1 - alpha) * bg) / Math.max(alpha, 0.35)));
          const unmixB = Math.max(0, Math.min(255, (b - (1 - alpha) * bb) / Math.max(alpha, 0.35)));
          const trust = Math.min(1, alpha * 1.15);
          raw[o] = Math.round(unmixR * trust + fr * (1 - trust));
          raw[o + 1] = Math.round(unmixG * trust + fgC * (1 - trust));
          raw[o + 2] = Math.round(unmixB * trust + fb * (1 - trust));
          raw[o + 3] = Math.round(alpha * 255);
        }
      }

      if (raw[o + 3] > 20) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  ctx.putImageData(imgData, 0, 0);

  // 6. Center cleanly inside a 4:5 portrait transparent canvas (640x800)
  const outW = 640;
  const outH = 800;
  const outCanvas = document.createElement('canvas');
  outCanvas.width = outW;
  outCanvas.height = outH;
  const outCtx = outCanvas.getContext('2d')!;

  const gW = Math.max(1, maxX - minX + 1);
  const gH = Math.max(1, maxY - minY + 1);
  const fitScale = Math.min((outW * 0.88) / gW, (outH * 0.88) / gH);
  const drawW = gW * fitScale;
  const drawH = gH * fitScale;
  const dx = (outW - drawW) * 0.5;
  const dy = (outH - drawH) * 0.5;

  outCtx.drawImage(workCanvas, minX, minY, gW, gH, dx, dy, drawW, drawH);

  // Export transparent WebP (falls back to PNG if browser doesn't encode WebP)
  let dataUrl = outCanvas.toDataURL('image/webp', 0.88);
  if (!dataUrl.startsWith('data:image/webp')) {
    dataUrl = outCanvas.toDataURL('image/png');
  }

  const sampledClothHex =
    clothCount > 0
      ? toHex(clothRSum / clothCount, clothGSum / clothCount, clothBSum / clothCount)
      : '#5E5C57';

  return { dataUrl, sampledClothHex, width: outW, height: outH };
}
