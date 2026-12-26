// One physical item, one unit (cups). Never guess that two exclusion groups are disjoint.
export type Piles = "" | "separate" | "overlap";
export type StockCount = number | null;

export function reviewStock(total: StockCount, reserved: StockCount, unusable: StockCount, piles: Piles) {
  if (total === null || reserved === null || unusable === null) return { kind: "missing" } as const;
  if (![total, reserved, unusable].every(n => Number.isSafeInteger(n) && n >= 0))
    return { kind: "invalid" } as const;
  if (reserved > total || unusable > total) return { kind: "overcount" } as const;
  if (piles === "overlap") return { kind: "overlap" } as const;
  if (piles !== "separate") return { kind: "missing" } as const;
  // Subtract before comparing: even very large safe counts never overflow in an intermediate sum.
  if (unusable > total - reserved) return { kind: "overcount" } as const;
  return { kind: "available", available: total - reserved - unusable } as const;
}
