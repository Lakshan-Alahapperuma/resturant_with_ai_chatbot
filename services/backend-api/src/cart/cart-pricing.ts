export interface PricedLineInput {
  unitPriceMinor: number;
  modifiersTotalMinor: number;
  quantity: number;
}

export interface TotalsCalculation {
  subtotalMinor: number;
  discountMinor: number;
  taxMinor: number;
  serviceChargeMinor: number;
  totalMinor: number;
}

export function calculateCartTotals(
  lines: PricedLineInput[],
  options: { discountPct?: number; minOrderForDiscountMinor?: number; taxRateBps?: number; serviceBps?: number } = {},
): TotalsCalculation {
  const subtotalMinor = lines.reduce(
    (sum, line) => sum + (line.unitPriceMinor + line.modifiersTotalMinor) * line.quantity,
    0,
  );

  const discountPct = options.discountPct ?? 0;
  const minOrder = options.minOrderForDiscountMinor ?? 0;
  const discountMinor =
    discountPct > 0 && subtotalMinor >= minOrder
      ? Math.round((subtotalMinor * discountPct) / 100)
      : 0;

  const discountedBase = Math.max(0, subtotalMinor - discountMinor);
  const taxMinor = Math.round((discountedBase * (options.taxRateBps ?? 0)) / 10000);
  const serviceChargeMinor = Math.round((discountedBase * (options.serviceBps ?? 0)) / 10000);
  const totalMinor = discountedBase + taxMinor + serviceChargeMinor;

  return {
    subtotalMinor,
    discountMinor,
    taxMinor,
    serviceChargeMinor,
    totalMinor,
  };
}
