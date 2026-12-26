import type { CanvasLocale } from "../founder_canvas/model.ts";
import { exactNumber, numberLimits } from "../../i18n/localNumbers.ts";

export const cycleSalesVersion = "local-first-cycle-sales-v1" as const;
export type CycleSalesDraft = Readonly<{ unitPrice: string; paidUnits: string }>;
export const blankCycleSales: CycleSalesDraft = Object.freeze({ unitPrice: "", paidUnits: "" });
export const safeCycleSalePrice = (value: string) => /^[0-9.\u0966-\u096f\u0c66-\u0c6f]{0,10}$/u.test(value);
export const safeCyclePaidUnits = (value: string) => /^[0-9\u0966-\u096f\u0c66-\u0c6f]{0,3}$/u.test(value);
export type CycleSalesIssue = "cost" | "scope" | "unitPrice" | "paidUnits" | "aboveLot";
export type CycleRecoveryGrade = "fullCannotCover" | "paidUnitsShort" | "coversProjected";
type Base = Readonly<{ version: typeof cycleSalesVersion; provenance: "founderScenario" }>;
export type CycleSalesReview = (Base & Readonly<{ status: "unknown"; issue: CycleSalesIssue }>) |
  (Base & Readonly<{ status: "projected"; grade: CycleRecoveryGrade; quantity: number; paidUnits: number;
    unitPricePaise: number; allPaidPaise: number; paidScenarioPaise: number; allPaidGapPaise: number;
    paidScenarioGapPaise: number; surplusOverUpfrontPaise: number; requiredPaidUnits: number | null }>);

const base = { version: cycleSalesVersion, provenance: "founderScenario" as const };
const unknown = (issue: CycleSalesIssue): CycleSalesReview => ({ ...base, status: "unknown", issue });

/** Hypothetical paid-sales arithmetic against reviewed upfront costs, never a
 * forecast of demand, a tender, or business cash available before payment. */
export function reviewCycleSales(reviewedCostPaise: number | null, quantity: number | null, draft: CycleSalesDraft,
    locale: CanvasLocale): CycleSalesReview {
  if (reviewedCostPaise === null || !Number.isSafeInteger(reviewedCostPaise) || reviewedCostPaise < 0) return unknown("cost");
  if (quantity === null || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > numberLimits.maxQuantity)
    return unknown("scope");
  if (typeof draft.unitPrice !== "string" || !safeCycleSalePrice(draft.unitPrice)) return unknown("unitPrice");
  const price = exactNumber({ text: draft.unitPrice, locale }, "rupees");
  if (price.status !== "ok") return unknown("unitPrice");
  if (typeof draft.paidUnits !== "string" || !safeCyclePaidUnits(draft.paidUnits)) return unknown("paidUnits");
  // Whole digits only. The exact lexer for rupees admits explicit zero; its
  // paise scale is removed here for the integer unit count, not for a price.
  const count = exactNumber({ text: draft.paidUnits, locale }, "rupees");
  if (count.status !== "ok") return unknown("paidUnits");
  const paidUnits = count.value / 100;
  if (!Number.isSafeInteger(paidUnits) || paidUnits > quantity) return unknown("aboveLot");
  const allPaidPaise = quantity * price.value, paidScenarioPaise = paidUnits * price.value;
  if (!Number.isSafeInteger(allPaidPaise) || !Number.isSafeInteger(paidScenarioPaise)) return unknown("unitPrice");
  const allPaidGapPaise = Math.max(0, reviewedCostPaise - allPaidPaise);
  const paidScenarioGapPaise = Math.max(0, reviewedCostPaise - paidScenarioPaise);
  // No finite target is displayed when the current lot cannot cover. Exact
  // integer ceiling; zero price and zero reviewed cost never divide.
  const requiredPaidUnits = reviewedCostPaise === 0 ? 0 : allPaidGapPaise > 0 || price.value === 0 ? null :
    Number((BigInt(reviewedCostPaise) + BigInt(price.value) - 1n) / BigInt(price.value));
  const grade = allPaidGapPaise > 0 ? "fullCannotCover" : paidScenarioGapPaise > 0 ? "paidUnitsShort" : "coversProjected";
  return { ...base, status: "projected", grade, quantity, paidUnits, unitPricePaise: price.value,
    allPaidPaise, paidScenarioPaise, allPaidGapPaise, paidScenarioGapPaise,
    surplusOverUpfrontPaise: Math.max(0, paidScenarioPaise - reviewedCostPaise), requiredPaidUnits };
}
