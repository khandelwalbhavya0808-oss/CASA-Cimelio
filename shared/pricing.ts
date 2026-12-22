/**
 * The one pricing rule, shared by the storefront (display) and the Worker (truth).
 * All arithmetic is in integer paise; rupees exist only at the display edge.
 *
 *   unit  = base price + fabric surcharge (only when a Cloth Library bolt was chosen)
 *           + monogram price (only when initials are present)
 *   line  = unit × quantity
 *   total = Σ lines
 *
 * A piece with no price (or a chosen bolt with no surcharge yet) is "unpriced":
 * it shows "Price to confirm" and checkout refuses it.
 */

export interface PriceInputs {
  basePaise: number | null;
  /** Surcharge of the explicitly chosen bolt; undefined when no bolt was chosen. */
  surchargePaise?: number | null;
  hasMonogram: boolean;
  monogramPaise: number;
  quantity: number;
}

export interface PricedLine {
  unitBasePaise: number;
  unitSurchargePaise: number;
  unitMonogramPaise: number;
  unitPricePaise: number;
  lineTotalPaise: number;
}

export const MAX_QUANTITY = 20;

function assertPaise(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${label} must be a non-negative integer number of paise`);
  }
}

/** Returns null when the line cannot be priced yet. */
export function priceLine(input: PriceInputs): PricedLine | null {
  const { basePaise, surchargePaise, hasMonogram, monogramPaise, quantity } = input;
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) {
    throw new RangeError(`quantity must be an integer between 1 and ${MAX_QUANTITY}`);
  }
  if (basePaise === null) return null;
  if (surchargePaise === null) return null;
  assertPaise(basePaise, 'basePaise');
  assertPaise(monogramPaise, 'monogramPaise');
  const unitSurchargePaise = surchargePaise ?? 0;
  assertPaise(unitSurchargePaise, 'surchargePaise');

  const unitMonogramPaise = hasMonogram ? monogramPaise : 0;
  const unitPricePaise = basePaise + unitSurchargePaise + unitMonogramPaise;
  const lineTotalPaise = unitPricePaise * quantity;
  if (!Number.isSafeInteger(lineTotalPaise)) {
    throw new RangeError('line total exceeds safe integer range');
  }
  return {
    unitBasePaise: basePaise,
    unitSurchargePaise,
    unitMonogramPaise,
    unitPricePaise,
    lineTotalPaise,
  };
}

/** Sum of lines, or null if any line is unpriced. */
export function totalPaise(lines: (PricedLine | null)[]): number | null {
  let total = 0;
  for (const line of lines) {
    if (line === null) return null;
    total += line.lineTotalPaise;
  }
  if (!Number.isSafeInteger(total)) throw new RangeError('total exceeds safe integer range');
  return total;
}

/** Display-edge conversions. Prices are whole rupees or exact paise; never floats in storage. */
export const paiseToRupees = (paise: number | null): number | null => (paise === null ? null : paise / 100);
export const rupeesToPaise = (rupees: number | null): number | null =>
  rupees === null ? null : Math.round(rupees * 100);
