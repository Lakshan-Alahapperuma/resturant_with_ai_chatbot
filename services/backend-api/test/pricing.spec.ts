import { calculateCartTotals } from '../src/cart/cart-pricing';

describe('calculateCartTotals', () => {
  it('computes chicken burger x2 with extra cheese accurately in minor units', () => {
    // 2 x (LKR 750 + LKR 100 extra cheese) = LKR 1,700 = 170000 minor units
    const totals = calculateCartTotals([
      { unitPriceMinor: 75000, modifiersTotalMinor: 10000, quantity: 2 },
    ]);

    expect(totals.subtotalMinor).toBe(170000);
    expect(totals.discountMinor).toBe(0);
    expect(totals.totalMinor).toBe(170000);
  });

  it('applies percentage coupon only when subtotal meets minimum threshold', () => {
    const eligible = calculateCartTotals(
      [{ unitPriceMinor: 85000, modifiersTotalMinor: 35000, quantity: 1 }],
      { discountPct: 10, minOrderForDiscountMinor: 100000 },
    );
    expect(eligible.subtotalMinor).toBe(120000);
    expect(eligible.discountMinor).toBe(12000);
    expect(eligible.totalMinor).toBe(108000);

    const ineligible = calculateCartTotals(
      [{ unitPriceMinor: 75000, modifiersTotalMinor: 0, quantity: 1 }],
      { discountPct: 10, minOrderForDiscountMinor: 100000 },
    );
    expect(ineligible.discountMinor).toBe(0);
    expect(ineligible.totalMinor).toBe(75000);
  });

  it('computes tax and service charge after discount', () => {
    const totals = calculateCartTotals(
      [{ unitPriceMinor: 100000, modifiersTotalMinor: 0, quantity: 1 }],
      { discountPct: 10, taxRateBps: 800, serviceBps: 1000 },
    );
    expect(totals.subtotalMinor).toBe(100000);
    expect(totals.discountMinor).toBe(10000);
    // discountedBase = 90000 -> tax 8% = 7200, service 10% = 9000
    expect(totals.taxMinor).toBe(7200);
    expect(totals.serviceChargeMinor).toBe(9000);
    expect(totals.totalMinor).toBe(106200);
  });
});
