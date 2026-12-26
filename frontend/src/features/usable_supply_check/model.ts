import { authoredText, type CanvasLocale } from "../founder_canvas/model";
import { safeCaseText } from "../founder_local_journey/case-packet";
import { reviewStock, type Piles } from "../founder_canvas/operating-stock-rehearsal-model";

export type SupplyReviewScope = Readonly<{ reviewIdentity: object; caseRevision: number; currentRevision: number;
  displayRevision: number; estimateRevision: number }>;
export function usableScope(s: SupplyReviewScope): boolean {
  return s.reviewIdentity !== null && typeof s.reviewIdentity === "object" &&
    Number.isSafeInteger(s.caseRevision) && s.caseRevision > 0 && s.caseRevision === s.currentRevision &&
    Number.isSafeInteger(s.displayRevision) && s.displayRevision >= 0 &&
    Number.isSafeInteger(s.estimateRevision) && s.estimateRevision >= 0;
}
export type Count = Readonly<{ text: string; locale: CanvasLocale }>;
export type Requirement = Readonly<{ item: string; unit: string; needed: number }>;
export type StockDraft = Readonly<{ onHand: Count; reserved: Count; unusable: Count; piles: Piles; same: boolean }>;
export type StockField = "onHand" | "reserved" | "unusable";

const nativeZero = { en: 0x30, hi: 0x966, te: 0xc66 } as const;
// Stock is not money or output quantity: require whole counts; never
// round a mass/volume or convert one package, piece or size to another.
export function readCount(n: Count): number | "missing" | "invalid" {
  if (!n || typeof n.text !== "string" || !Object.hasOwn(nativeZero, n.locale)) return "invalid";
  if (!n.text) return "missing";
  if (n.text.length > 8) return "invalid";
  let value = 0, base: number | null = null;
  const zero = nativeZero[n.locale];
  for (const ch of n.text) {
    const cp = ch.charCodeAt(0), script = cp >= 48 && cp <= 57 ? 48 :
      cp >= zero && cp <= zero + 9 ? zero : null;
    if (script === null || (base !== null && script !== base)) return "invalid";
    base = script; value = value * 10 + cp - script;
  }
  return value;
}
export function reviewRequirement(item: string, unit: string, needed: Count): Requirement | null {
  if (typeof item !== "string" || typeof unit !== "string") return null;
  const name = safeCaseText("offer", item), measure = safeCaseText("unit", unit);
  const oneLine = authoredText(item, 70, true);
  const n = readCount(needed);
  return name.ok && oneLine.ok && measure.ok && measure.value.trim() && typeof n === "number" && n > 0 ?
    { item: oneLine.value, unit: measure.value, needed: n } : null;
}
export type SupplyResult =
  | Readonly<{ kind: "different" | "missing" | "invalid" | "overlap" | "overcount" }>
  | Readonly<{ kind: "fits" | "short"; available: number; shortage: number }>;
export function assessSupply(r: Requirement, fields: StockDraft): SupplyResult {
  if (!Number.isSafeInteger(r.needed) || r.needed <= 0) return { kind: "invalid" };
  if (fields.same !== true) return { kind: "different" };
  const counts = [fields.onHand, fields.reserved, fields.unusable].map(readCount);
  if (counts.includes("invalid")) return { kind: "invalid" };
  if (counts.includes("missing")) return { kind: "missing" };
  const [total, reserved, unusable] = counts;
  if (typeof total !== "number" || typeof reserved !== "number" || typeof unusable !== "number") return { kind: "missing" };
  return assessSupplyAtoms(r.needed,total,reserved,unusable,fields.piles);
}
// Counted pieces or explicitly scaled integral quantities, all in one dimension.
export function assessSupplyAtoms(needed:number,total:number,reserved:number,unusable:number,piles:Piles):SupplyResult {
  if (!Number.isSafeInteger(needed) || needed <= 0) return {kind:"invalid"};
  const stock = reviewStock(total, reserved, unusable, piles);
  if (stock.kind !== "available") return { kind: stock.kind };
  const shortage = Math.max(0, needed - stock.available);
  return { kind: shortage === 0 ? "fits" : "short", available: stock.available, shortage };
}