import type {
  DecisionReceiptBuildResponse,
  ScenarioEstimateRequest,
  VentureCaseResponse,
  VentureQuoteResponse,
} from "../../api/client";

function digits(text: string): string {
  return text.trim().replace(/[०-९౦-౯]/gu, (d) =>
    String(d.charCodeAt(0) - (d < "౦" ? 0x966 : 0xc66)),
  );
}

/** Accept Indian and international grouping. Check separators before removing them. */
export function parseRupeesToPaise(raw: string): number | null {
  const text = digits(raw);
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3})(?:\.\d{1,2})?$/u.test(text)) return null;
  const [rupees, fraction = ""] = text.replaceAll(",", "").split(".");
  const paise = Number(rupees + fraction.padEnd(2, "0"));
  return Number.isSafeInteger(paise) ? paise : null;
}

export const emptyScenario = {
  opening: "", outflowDay: "1", outflow: "", emiDay: "1", emi: "",
  quantity: "", coverage: "", minimum: "1", price: "",
};

type Draft = typeof emptyScenario;
type ScenarioResult =
  | { scenario: ScenarioEstimateRequest | null }
  | { error: "invalidAmount" | "invalidDay" | "missingOpening" | "invalidPack" };

function whole(raw: string, min: number, max = Number.MAX_SAFE_INTEGER) {
  const text = digits(raw);
  const value = Number(text);
  return /^\d+$/u.test(text) && Number.isSafeInteger(value) && value >= min && value <= max ? value : null;
}

function positiveQuantity(raw: string) {
  const value = digits(raw);
  return /^\d+(?:\.\d+)?$/u.test(value) && /[1-9]/u.test(value) ? value : null;
}

// The server owns dates, calculations and the verdict. Never round or silently drop half a draft.
export function reviewScenario(draft: Draft): ScenarioResult {
  const scenario: ScenarioEstimateRequest = {};
  const hasOpening = Boolean(draft.opening.trim());
  if (!hasOpening && (draft.outflow.trim() || draft.emi.trim())) return { error: "missingOpening" };
  const opening = hasOpening ? parseRupeesToPaise(draft.opening) : null;
  if (hasOpening && opening === null) return { error: "invalidAmount" };
  if (opening !== null) {
    const events: NonNullable<ScenarioEstimateRequest["dated_cash"]>["events"] = [];
    for (const [raw, day, kind, label, sequence] of [
      [draft.outflow, draft.outflowDay, "outflow", "Stated outflow", 0],
      [draft.emi, draft.emiDay, "reserve_hold", "Stated EMI or commitment", 1],
    ] as const) {
      if (!raw.trim()) continue;
      const dayIndex = whole(day, 0, 366);
      const amount = parseRupeesToPaise(raw);
      if (dayIndex === null) return { error: "invalidDay" };
      if (amount === null) return { error: "invalidAmount" };
      events.push({ day_index: dayIndex, label, kind, amount_paise: amount, sequence });
    }
    scenario.dated_cash = { opening_cash_paise: opening, events, outflows_before_inflows: true };
  }
  if (draft.quantity.trim() || draft.coverage.trim() || draft.price.trim() || draft.minimum !== "1") {
    const quantity = positiveQuantity(draft.quantity);
    const coverage = positiveQuantity(draft.coverage);
    const packs = whole(draft.minimum, 1);
    const price = parseRupeesToPaise(draft.price);
    if (!quantity || !coverage || packs === null || price === null) return { error: "invalidPack" };
    scenario.moq_purchase = {
      required_quantity: quantity, coverage_per_pack: coverage, required_unit: "unit", pack_unit: "unit",
      moq_packs: packs, pack_increment: 1, price_per_pack_paise: price, available_cash_paise: opening,
    };
  }
  return { scenario: scenario.dated_cash || scenario.moq_purchase ? scenario : null };
}

export function civilDate(value: string | null | undefined): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/u.test(value)) return false;
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function matchesReview(
  result: DecisionReceiptBuildResponse,
  selected: VentureCaseResponse,
  quotes: VentureQuoteResponse[],
  locale: DecisionReceiptBuildResponse["receipt"]["language_code"],
): boolean {
  const pin = result?.dependency_pin;
  if (selected.status !== "active" || result?.saved !== false ||
      result.receipt?.schema_version !== "decision_receipt.v1" || result.receipt.language_code !== locale ||
      pin?.case_revision !== selected.case_revision || !civilDate(pin.as_of)) return false;
  const active = pin.active_quote_ids ?? [];
  const retired = pin.withdrawn_or_expired_quote_ids ?? [];
  if (!Array.isArray(active) || !Array.isArray(retired) || active.length + retired.length !== quotes.length) return false;
  // A receipt can identify a quote by the case's quote code or its row ID.
  const matched = new Set<string>();
  for (const [keys, expectedActive] of [[active, true], [retired, false]] as const) {
    for (const key of keys) {
      const rows = quotes.filter(q => q.quote_code === key || q.id === key);
      const q = rows[0];
      if (rows.length !== 1 || matched.has(q.id) || q.venture_id !== selected.venture_id) return false;
      const usable = q.effective_status === "active" && q.status === "active" &&
        civilDate(q.issued_on) && q.issued_on <= pin.as_of &&
        (q.expires_on == null || (civilDate(q.expires_on) && q.expires_on >= pin.as_of));
      if (usable !== expectedActive) return false;
      matched.add(q.id);
    }
  }
  return true;
}
