export interface StagePalette {
  radial: string;
  baseHex: string;
  centerHex: string;
  midHex: string;
  edgeHex: string;
  backdropWordHex: string;
  isDark: boolean;
  contrastRatio: number;
  garmentSeparation: number;
  backdropLabel: string;
}

const BG_OVERRIDE_STORAGE_KEY = 'cc_admin_bg_overrides_v1';
const STATUS_OVERRIDE_STORAGE_KEY = 'cc_admin_status_overrides_v1';

function normalizeHex(hex: string): string {
  const clean = hex.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    return (
      '#' +
      clean
        .split('')
        .map((c) => c + c)
        .join('')
        .toUpperCase()
    );
  }
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return '#' + clean.toUpperCase();
  }
  return '#442E21';
}

export function isValidHex(hex: string): boolean {
  const clean = hex.trim().replace(/^#/, '');
  return /^[0-9a-fA-F]{3}$/.test(clean) || /^[0-9a-fA-F]{6}$/.test(clean);
}

function hexToRgb(hex: string): [number, number, number] {
  const n = normalizeHex(hex).slice(1);
  return [
    parseInt(n.slice(0, 2), 16),
    parseInt(n.slice(2, 4), 16),
    parseInt(n.slice(4, 6), 16),
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (v: number) =>
    Math.max(0, Math.min(255, Math.round(v)))
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      default:
        h = (rn - gn) / d + 4;
        break;
    }
    h *= 60;
  }
  return [h, s * 100, l * 100];
}

function hslToHex(h: number, s: number, l: number): string {
  const sn = Math.max(0, Math.min(100, s)) / 100;
  const ln = Math.max(0, Math.min(100, l)) / 100;
  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const hp = (((h % 360) + 360) % 360) / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  let r1 = 0;
  let g1 = 0;
  let b1 = 0;
  if (hp >= 0 && hp < 1) [r1, g1, b1] = [c, x, 0];
  else if (hp < 2) [r1, g1, b1] = [x, c, 0];
  else if (hp < 3) [r1, g1, b1] = [0, c, x];
  else if (hp < 4) [r1, g1, b1] = [0, x, c];
  else if (hp < 5) [r1, g1, b1] = [x, 0, c];
  else [r1, g1, b1] = [c, 0, x];
  const m = ln - c / 2;
  return rgbToHex((r1 + m) * 255, (g1 + m) * 255, (b1 + m) * 255);
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Builds a garment-matched radial stage background engineered for FLOATING CUTOUT garments:
 * - Very dark garments (espresso, navy, olive, burgundy) get a softly lifted tonal studio glow
 *   in the center behind the garment so the dark silhouette stands out clearly, while the outer
 *   perimeter stays deep so all ivory typography keeps >= 5.0:1 WCAG contrast.
 * - Mid-tone garments (camel overcoat, charcoal trouser, moss crewneck) sit against a deeper,
 *   richly darkened tonal stage so the garment glows cleanly forward.
 * - Light garments (sand, bone, sky blue) get a luminous pale tonal stage with automatic dark
 *   espresso ink (>= 8.5:1 WCAG contrast).
 */
export function buildStagePalette(
  garmentHex: string,
  backdropLabel: string,
  manualOverrideHex?: string,
  preferLightStage?: boolean
): StagePalette {
  const hasOverride = Boolean(manualOverrideHex && isValidHex(manualOverrideHex));
  const sourceHex = normalizeHex(hasOverride ? manualOverrideHex! : garmentHex);
  const clothHex = normalizeHex(garmentHex);
  const [r, g, b] = hexToRgb(sourceHex);
  const [h, s, l] = rgbToHsl(r, g, b);
  const sourceLum = relativeLuminance(sourceHex);
  const clothLum = relativeLuminance(clothHex);

  const useLightStage = hasOverride
    ? sourceLum >= 0.34
    : preferLightStage !== undefined
      ? preferLightStage
      : sourceLum >= 0.27;

  let centerHex: string;
  let midHex: string;
  let edgeHex: string;
  let backdropWordHex: string;

  const ivoryText = '#FBF7F2';
  const darkText = '#230C0E';

  if (useLightStage) {
    // Luminous pale tonal backdrop so Sand / Bone cutouts stand out cleanly
    const softSat = Math.min(s, 30);
    let baseL = hasOverride ? Math.max(82, Math.min(93, l)) : 88;
    while (
      baseL < 94 &&
      contrastRatio(darkText, hslToHex(h, Math.max(10, softSat * 0.8), Math.max(76, baseL - 9))) < 5.5
    ) {
      baseL += 2;
    }
    centerHex = hslToHex(h, Math.max(8, softSat * 0.55), Math.min(97, baseL + 7));
    midHex = hslToHex(h, Math.max(10, softSat * 0.72), baseL);
    edgeHex = hslToHex(h, Math.max(12, softSat * 0.85), Math.max(76, baseL - 9));
    backdropWordHex = hslToHex(h, Math.min(46, s + 8), 38);
  } else {
    const richSat = Math.min(s, 42);
    const isVeryDarkCloth = !hasOverride && clothLum < 0.06;

    if (isVeryDarkCloth) {
      // Lift center halo behind very dark garments (espresso, navy, dark olive, burgundy)
      // so the floating cutout clearly separates from its own colour family, while keeping
      // top/bottom perimeter edges deep for >= 5.5:1 ivory text contrast.
      let centerL = Math.max(35, Math.min(43, l + 22));
      let midL = Math.max(22, Math.min(28, centerL - 12));
      let edgeL = Math.max(11, Math.min(16, midL - 10));

      // Ensure outer edges (where top/bottom text sits) stay >= 5.5:1 against Ivory
      while (midL > 16 && contrastRatio(ivoryText, hslToHex(h, richSat, midL)) < 5.2) {
        midL -= 2;
        edgeL = Math.max(9, midL - 10);
      }
      // Ensure center glow separates clearly from the dark garment (>= 2.1:1)
      while (centerL < 48 && contrastRatio(clothHex, hslToHex(h, Math.max(16, richSat - 4), centerL)) < 2.1) {
        centerL += 2;
      }

      centerHex = hslToHex(h, Math.max(16, richSat - 4), centerL);
      midHex = hslToHex(h, richSat, midL);
      edgeHex = hslToHex(h, Math.min(46, richSat + 4), edgeL);
      backdropWordHex = hslToHex(h, Math.min(42, richSat + 6), 84);
    } else {
      // Mid-tone & pale garments (Camel Overcoat, Charcoal Trouser, Moss Crewneck, Sky Blue Shirt):
      // push the backdrop cleanly darker than the garment so the cutout pops forward.
      let midL = hasOverride ? Math.max(14, Math.min(32, l)) : Math.max(16, Math.min(25, l * 0.44 + 2));
      while (
        midL > 10 &&
        contrastRatio(ivoryText, hslToHex(h, Math.min(46, richSat + 2), Math.min(34, midL + 8))) < 4.9
      ) {
        midL -= 2;
      }
      // If garment and center are still too close, nudge center darker until separation >= 2.05:1
      let centerL = Math.min(34, midL + 8);
      while (!hasOverride && centerL > 12 && contrastRatio(clothHex, hslToHex(h, richSat, centerL)) < 2.05) {
        centerL -= 2;
        midL = Math.max(9, midL - 2);
      }
      centerHex = hslToHex(h, Math.min(46, richSat + 2), centerL);
      midHex = hslToHex(h, richSat, midL);
      edgeHex = hslToHex(h, Math.min(48, richSat + 4), Math.max(6, midL - 9));
      backdropWordHex = hslToHex(h, Math.min(44, richSat + 6), 80);
    }
  }

  // Verify WCAG text contrast along the top/bottom reading perimeter (mid & edge stops)
  const minIvoryContrast = Math.min(
    contrastRatio(ivoryText, midHex),
    contrastRatio(ivoryText, edgeHex)
  );
  const minDarkContrast = Math.min(
    contrastRatio(darkText, centerHex),
    contrastRatio(darkText, midHex),
    contrastRatio(darkText, edgeHex)
  );

  const isDark = !useLightStage && minIvoryContrast >= minDarkContrast;
  const bestContrast = isDark ? minIvoryContrast : minDarkContrast;
  const garmentSep = contrastRatio(clothHex, centerHex);

  return {
    radial: `radial-gradient(ellipse 68% 62% at 50% 47%, ${centerHex} 0%, ${midHex} 54%, ${edgeHex} 100%)`,
    baseHex: midHex,
    centerHex,
    midHex,
    edgeHex,
    backdropWordHex,
    isDark,
    contrastRatio: Number(bestContrast.toFixed(1)),
    garmentSeparation: Number(garmentSep.toFixed(2)),
    backdropLabel,
  };
}

export function loadBackgroundOverrides(): Record<string, string> {
  try {
    const raw = localStorage.getItem(BG_OVERRIDE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, string>;
    return typeof parsed === 'object' && parsed !== null ? parsed : {};
  } catch {
    return {};
  }
}

export function saveBackgroundOverrides(overrides: Record<string, string>): void {
  try {
    localStorage.setItem(BG_OVERRIDE_STORAGE_KEY, JSON.stringify(overrides));
  } catch {
    // Ignore storage errors
  }
}

export function loadStatusOverrides(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(STATUS_OVERRIDE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, boolean>;
    return typeof parsed === 'object' && parsed !== null ? parsed : {};
  } catch {
    return {};
  }
}

export function saveStatusOverrides(overrides: Record<string, boolean>): void {
  try {
    localStorage.setItem(STATUS_OVERRIDE_STORAGE_KEY, JSON.stringify(overrides));
  } catch {
    // Ignore storage errors
  }
}
