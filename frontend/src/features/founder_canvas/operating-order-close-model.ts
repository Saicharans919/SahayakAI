// One invented order only. All values below are integer paise, not per-unit prices.
export const orderTotal = 10_000;
export const amounts = {
  mixed: { cash: 4_000, digital: 3_000, unpaid: 3_000 },
  digital: { cash: 0, digital: 10_000, unpaid: 0 },
  unpaid: { cash: 0, digital: 0, unpaid: 10_000 },
} as const;
export type SampleSplit = Readonly<{ cash: number; digital: number; unpaid: number }>;
export type Handover = "pending" | "cancelled" | "handed";
const money = (n: number) => Number.isSafeInteger(n) && n >= 0;

export function checkClose(handover: Handover, split: SampleSplit | null, count: number | null) {
  if (handover !== "handed") return { kind: "noHandover", handover } as const;
  if (!split) return { kind: "noSplit" } as const;
  const { cash, digital, unpaid } = split;
  if (![cash, digital, unpaid].every(money) || cash > orderTotal || digital > orderTotal - cash ||
      unpaid !== orderTotal - cash - digital) return { kind: "invalidSplit" } as const;
  if (count !== null && !money(count)) return { kind: "invalidCount" } as const;
  // Opening cash, expenses and advances are all zero in this example.
  return { kind: "checked", total: orderTotal, received: orderTotal - unpaid, cash, digital, unpaid,
    expected: cash, count, difference: count === null ? null : count - cash } as const;
}

export function rupees(paise: number): string {
  const n = BigInt(paise);
  const abs = n < 0n ? -n : n;
  const fraction = abs % 100n;
  return (n < 0n ? "−₹" : "₹") + (abs / 100n) +
    (fraction ? "." + fraction.toString().padStart(2, "0") : "");
}
