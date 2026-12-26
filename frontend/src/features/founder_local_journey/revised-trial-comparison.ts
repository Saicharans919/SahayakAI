import { numberLimits } from "../../i18n/localNumbers.ts";
import { checkCaseDay } from "./case-packet.ts";
import type { TrialCostComparisonMetrics } from "./first-cycle-estimate.ts";

export type TrialComparisonOption = Readonly<{
  metrics: TrialCostComparisonMetrics;
  unit: string;
  channel: "direct" | "marketplace";
}>;

type Direction = "lower" | "same" | "higher";
type ComparisonMetric = Readonly<{
  totalPaise: number; approximatePerOutputPaise: number; quantity: number;
  cashGapPaise: number; capGapPaise: number; origin: TrialCostComparisonMetrics["origin"];
}>;

const direction = (revised: bigint, original: bigint): Direction =>
  revised < original ? "lower" : revised > original ? "higher" : "same";

const knownAmount = (value: number | null): boolean => value === null || Number.isSafeInteger(value) && value >= 0;
function complete(option: TrialComparisonOption | null): option is TrialComparisonOption {
  if (!option || !option.metrics || typeof option.unit !== "string" || !option.unit ||
      (option.channel !== "direct" && option.channel !== "marketplace")) return false;
  const m = option.metrics;
  return typeof m.day === "string" && m.day !== "" && checkCaseDay(m.day) !== "invalid" &&
    Number.isSafeInteger(m.quantity) && m.quantity >= 1 && m.quantity <= numberLimits.maxQuantity &&
    Number.isSafeInteger(m.totalPaise) && m.totalPaise >= 0 && knownAmount(m.capPaise) && knownAmount(m.cashPaise) &&
    (m.origin === "founderEstimate" || m.origin === "includesFounderWrittenQuote");
}

export function compareRevisedTrial(
  original: TrialComparisonOption | null, revised: TrialComparisonOption | null, sameScope: boolean,
) {
  if (!complete(original)) return { state: "missingOriginal" } as const;
  if (!complete(revised)) return { state: "missingRevised" } as const;
  const old = original.metrics, next = revised.metrics;
  if (old.day !== next.day) return { state: "differentDate" } as const;
  if (original.unit !== revised.unit || original.channel !== revised.channel) return { state: "differentUnitOrChannel" } as const;
  if (old.cashPaise === null || next.cashPaise === null || old.capPaise === null || next.capPaise === null)
    return { state: "limitsUnknown" } as const;
  if (old.cashPaise !== next.cashPaise || old.capPaise !== next.capPaise)
    return { state: "differentLimits" } as const;
  if (!sameScope) return { state: "confirmSameScope" } as const;

  const row = (m: TrialCostComparisonMetrics, cashPaise: number, capPaise: number): ComparisonMetric => {
    const q = BigInt(m.quantity), total = BigInt(m.totalPaise);
    // Display rounds half up to one paise. Compare using exact fractions below.
    return { totalPaise: m.totalPaise, approximatePerOutputPaise: Number((2n * total + q) / (2n * q)),
      quantity: m.quantity, cashGapPaise: Math.max(0, m.totalPaise - cashPaise), capGapPaise: Math.max(0, m.totalPaise - capPaise),
      origin: m.origin };
  };
  return { state: "compared",
    original: row(old, old.cashPaise, old.capPaise), revised: row(next, next.cashPaise, next.capPaise),
    total: direction(BigInt(next.totalPaise), BigInt(old.totalPaise)),
    perOutput: direction(BigInt(next.totalPaise) * BigInt(old.quantity), BigInt(old.totalPaise) * BigInt(next.quantity)),
    day: old.day, unit: original.unit,
  } as const;
}