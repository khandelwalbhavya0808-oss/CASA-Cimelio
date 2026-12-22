import { describe, expect, it } from 'vitest';
import { MAX_QUANTITY, paiseToRupees, priceLine, rupeesToPaise, totalPaise } from '../../shared/pricing';

describe('priceLine', () => {
  it('adds base, chosen-bolt surcharge and monogram, then multiplies by quantity', () => {
    expect(
      priceLine({ basePaise: 1_250_000, surchargePaise: 150_000, hasMonogram: true, monogramPaise: 50_000, quantity: 3 })
    ).toEqual({
      unitBasePaise: 1_250_000,
      unitSurchargePaise: 150_000,
      unitMonogramPaise: 50_000,
      unitPricePaise: 1_450_000,
      lineTotalPaise: 4_350_000,
    });
  });

  it('charges no surcharge when no bolt was chosen, and no monogram without initials', () => {
    const line = priceLine({ basePaise: 899_900, hasMonogram: false, monogramPaise: 50_000, quantity: 1 });
    expect(line?.unitPricePaise).toBe(899_900);
    expect(line?.unitSurchargePaise).toBe(0);
    expect(line?.unitMonogramPaise).toBe(0);
  });

  it('is complimentary monogramming at the default price of 0', () => {
    expect(priceLine({ basePaise: 100, hasMonogram: true, monogramPaise: 0, quantity: 2 })?.lineTotalPaise).toBe(200);
  });

  it('returns null (unpriced) for a piece without a price or a bolt without a surcharge', () => {
    expect(priceLine({ basePaise: null, hasMonogram: false, monogramPaise: 0, quantity: 1 })).toBeNull();
    expect(priceLine({ basePaise: 100, surchargePaise: null, hasMonogram: false, monogramPaise: 0, quantity: 1 })).toBeNull();
  });

  it('rejects bad quantities and non-integer or negative money', () => {
    for (const quantity of [0, -1, 1.5, MAX_QUANTITY + 1, Number.NaN]) {
      expect(() => priceLine({ basePaise: 100, hasMonogram: false, monogramPaise: 0, quantity })).toThrow(RangeError);
    }
    expect(() => priceLine({ basePaise: 10.5, hasMonogram: false, monogramPaise: 0, quantity: 1 })).toThrow(RangeError);
    expect(() => priceLine({ basePaise: -1, hasMonogram: false, monogramPaise: 0, quantity: 1 })).toThrow(RangeError);
    expect(() => priceLine({ basePaise: 1, surchargePaise: -5, hasMonogram: false, monogramPaise: 0, quantity: 1 })).toThrow(RangeError);
  });
});

describe('totalPaise', () => {
  it('sums exactly in integer paise (no float drift)', () => {
    const lines = Array.from({ length: 10 }, () =>
      priceLine({ basePaise: 10, hasMonogram: false, monogramPaise: 0, quantity: 1 })
    );
    expect(totalPaise(lines)).toBe(100);
  });
  it('is null when any line is unpriced', () => {
    expect(totalPaise([priceLine({ basePaise: 1, hasMonogram: false, monogramPaise: 0, quantity: 1 }), null])).toBeNull();
  });
});

describe('rupee/paise conversion', () => {
  it('round-trips display values', () => {
    expect(rupeesToPaise(12_500)).toBe(1_250_000);
    expect(rupeesToPaise(0.1 + 0.2)).toBe(30);
    expect(paiseToRupees(1_250_050)).toBe(12_500.5);
    expect(rupeesToPaise(null)).toBeNull();
  });
});
