import { useLayoutEffect, useRef, useState } from "react";
import type { CanvasLocale } from "../founder_canvas/model";
import type { StockQuoteSeed } from "../usable_supply_check/UsableSupplyCheck";
import { exactNumber, formatPaise } from "../../i18n/localNumbers";
import { currentProcurementQuoteReader, type FixtureQuotePort } from "./procurement-quote-port";
import { checkPurchaseText, checkReviewedPurchase, confirmPurchase, emptyPurchase, purchaseFields, purchaseLimits,
  recommendTrialCost, sameCheckedLine, type ConfirmedPurchase, type PurchaseCostCheck, type PurchaseDraft, type PurchaseField,
  type TrialCostBasis } from "./reviewed-cost-line";
import { trialCostCopy } from "./trial-cost-copy";
import { FirstCycleEstimate } from "./first-cycle-estimate-view";
import type { FirstCycleAuthority } from "./first-cycle-estimate";
import type { ComparisonPlaces, ComparisonRoute, RouteComparison } from "./selling-route-comparison";
import { blankFounderQuote, chooseFounderWrittenQuote, compareFounderWrittenQuotes, reviewFounderWrittenQuote,
  type FounderQuoteCheck, type FounderQuoteDraft, type FounderQuotePair, type FounderQuotePreview } from "./founder-written-quote";
import type { QuoteSide } from "../founder_canvas/written-quote-model";
import { FounderWrittenQuoteForm } from "./founder-written-quote-view";

const id = (part: string) => "local-founder-purchase-" + part;
const btn = "rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2 text-left min-h-[48px]";
const input = "w-full rounded-xl border border-borderStrong px-3 py-2 min-h-[48px]";
type Checked = Readonly<{ request: ConfirmedPurchase; result: PurchaseCostCheck; accepted: boolean }>;
type PairedQuote = Readonly<{
  draft: FounderQuoteDraft; checked: FounderQuoteCheck | null; comparison: FounderQuotePair | null; attempted: boolean;
  selection: Readonly<{ side: QuoteSide; preview: FounderQuotePreview }> | null;
}>;
const blankPair: PairedQuote = Object.freeze({
  draft: blankFounderQuote, checked: null, comparison: null, attempted: false, selection: null,
});
const retirePair = (pair: PairedQuote) => ({ ...pair, comparison: null, attempted: false, selection: null });
const previewOf = (checked: FounderQuoteCheck | null) => checked?.status === "ready" ? checked.preview : null;
type Panel = Readonly<{
  open: boolean; draft: PurchaseDraft; issue: boolean; checked: Checked | null;
  founderOpen: boolean; founderDraft: FounderQuoteDraft; founderChecked: FounderQuoteCheck | null; pair: PairedQuote | null;
}>;
const gapCopy = {
  en: { intro: (i: string, n: string, u: string) => `Your count for “${i}” is short by ${n} ${u}. Nothing has been requested.`,
    use: (u: string) => `My supplier uses exactly “${u}”: fill the quote draft`,
    replace: (u: string) => `My supplier uses exactly “${u}”: replace the old draft and clear its quote details`,
    mismatch: "This draft names a different material or unit. No quantity was copied. Compare like with like; don't convert a pack or size here.",
    help: "Only the material, unit and missing quantity will be filled. Check specifications and delivery yourself." },
  te: { intro: (i: string, n: string, u: string) => `మీ లెక్కలో “${i}” ${n} ${u} తక్కువ. ఎవరికీ ఏ అభ్యర్థనా పంపలేదు.`,
    use: (u: string) => `నా సరఫరాదారు కూడా సరిగ్గా “${u}”లోనే లెక్కిస్తారు: ధర అడిగే ముసాయిదాలో నింపండి`,
    replace: (u: string) => `నా సరఫరాదారు “${u}”లోనే లెక్కిస్తారు: పాత ముసాయిదా స్థానంలో నింపి పాత ధర వివరాలు తీసేయండి`,
    mismatch: "ఈ ముసాయిదాలో సరుకు లేదా యూనిట్ వేరుగా ఉంది. పరిమాణం కాపీ కాలేదు. ఇక్కడ ప్యాక్ పరిమాణాలు మార్చవద్దు.",
    help: "సరుకు, యూనిట్, తక్కువైన పరిమాణం మాత్రమే నిండతాయి. సరుకు రకం, డెలివరీ విడిగా చూసుకోండి." },
  hi: { intro: (i: string, n: string, u: string) => `आपकी गिनती में “${i}” की ${n} ${u} कम हैं। किसी को कोई अनुरोध नहीं भेजा गया।`,
    use: (u: string) => `मेरा सप्लायर भी ठीक “${u}” में गिनता है: भाव पूछने का मसौदा भरें`,
    replace: (u: string) => `मेरा सप्लायर भी “${u}” में गिनता है: पुराना मसौदा बदलें और उसके भाव की जानकारी हटाएँ`,
    mismatch: "इस मसौदे में सामान या इकाई अलग है। मात्रा नहीं भरी गई। यहाँ पैक या आकार न बदलें।",
    help: "सिर्फ़ सामान, इकाई और कम पड़ रही मात्रा भरेंगे। सामान की ख़ासियतें और डिलीवरी अलग से जाँचें।" },
} as const;

const clean: Panel = { open: false, draft: emptyPurchase, issue: false, checked: null,
  founderOpen: false, founderDraft: blankFounderQuote, founderChecked: null, pair: null };
const founderOf = (panel: Panel) => panel.pair ? panel.pair.selection?.preview ?? null : previewOf(panel.founderChecked);

export function ReviewedPurchaseLine({ locale, basis, gap, isCurrent, onNoSpend, cycleSelected, reviewCurrent, estimateRevision,
    onCycleReview, salesSelected, onSelectSales, outputUnit, revisedSalesPrice, comparisonPlaces, comparisonAuthority, onComparedRoute, quotePort, openRequest }: {
  locale: CanvasLocale; basis: TrialCostBasis; gap?: StockQuoteSeed | null; isCurrent: () => boolean; onNoSpend?: () => void;
  cycleSelected: boolean; reviewCurrent: boolean; estimateRevision: number; onCycleReview: (authority: FirstCycleAuthority | null) => void;
  salesSelected: boolean; onSelectSales: () => void; outputUnit: string | null; revisedSalesPrice?: string;
  comparisonPlaces: ComparisonPlaces; comparisonAuthority: FirstCycleAuthority | null;
  onComparedRoute: (comparison: RouteComparison, route: ComparisonRoute) => void;
  quotePort?: FixtureQuotePort; openRequest?:object;
}) {
  const reader = quotePort?.read ?? currentProcurementQuoteReader;
  const [panel, setPanel] = useState<Panel>(clean);
  const lease = useRef<Panel | null>(null);
  useLayoutEffect(() => {
    lease.current = panel;
    return () => { lease.current = null; };
  }, [panel]);
  const c = trialCostCopy[locale];
  const [consumed, consume] = useState<StockQuoteSeed | null>(null);
  // A count projection is a draft suggestion only. The quote form's own
  // complete spec/delivery/date checks remain mandatory at its Review.
  const validGap = gap && gap !== consumed && gap.isCurrent() && !basis.cash.noSpend && basis.asOf &&
    gap.reviewIdentity === basis.reviewIdentity && gap.caseRevision === basis.caseRevision &&
    gap.displayRevision === basis.displayRevision && gap.estimateRevision === estimateRevision &&
    exactNumber({ locale, text: String(gap.quantity) }, "quantity").status === "ok" &&
    checkPurchaseText("item", gap.item) === gap.item && checkPurchaseText("unit", gap.unit) === gap.unit ? gap : null;
  const quantity = validGap ? String(validGap.quantity) : "";
  const different = validGap && ((panel.draft.item !== "" && panel.draft.item !== validGap.item) ||
    (panel.draft.unit !== "" && panel.draft.unit !== validGap.unit));
  const authored = purchaseFields.some(f => panel.draft[f] !== "") || panel.checked !== null ||
    panel.founderChecked !== null || panel.founderDraft !== blankFounderQuote || panel.pair !== null;
  const g = gapCopy[locale];
  function update(project: () => Panel, publish = true) {
    if (lease.current !== panel || !isCurrent()) return;
    const next = project();
    if (next === panel) return;
    lease.current = next;
    setPanel(next);
    if (publish && cycleSelected && (next.draft !== panel.draft || panel.checked?.accepted && next.checked !== panel.checked ||
        panel.pair !== next.pair || founderOf(panel) !== null && founderOf(next) !== founderOf(panel)))
      onCycleReview(null);
  }
  const change = (field: PurchaseField, raw: string) => update(() => {
    const value = checkPurchaseText(field, raw);
    return { ...panel, draft: { ...panel.draft, [field]: value ?? "" }, issue: value === null, checked: null,
      founderDraft: blankFounderQuote, founderChecked: null, pair: panel.pair ? blankPair : null };
  });
  const checked = panel.checked;
  const priorComparable = checked?.result.status === "comparable" ? checked.result : null;
  // The subscribed local snapshot can change while the preview is open.
  // Legacy unconfigured/test-injected readers retain their action-time checks.
  const stale = !!(quotePort && checked && priorComparable &&
    !sameCheckedLine(priorComparable, checkReviewedPurchase(checked.request, reader)));
  const comparable = stale ? null : priorComparable;
  const accepted = checked?.accepted ? comparable : null;
  useLayoutEffect(() => {
    if (!stale || !checked || lease.current !== panel) return;
    const next: Panel = { ...panel, checked: { ...checked, accepted: false,
      result: { status: "unknown", reason: "notComparable" } } };
    lease.current = next;
    setPanel(next);
  }, [stale, checked, panel]);
  const founder = founderOf(panel);
  function editFounder(draft: FounderQuoteDraft, edit: Partial<FounderQuoteDraft>): FounderQuoteDraft {
    const termsChanged = !Object.hasOwn(edit, "exactMatch") && !Object.hasOwn(edit, "whollyDue");
    return { ...draft, ...(termsChanged ? { exactMatch: false, whollyDue: false } : {}), ...edit };
  }
  function checkFounder(draft: FounderQuoteDraft): FounderQuoteCheck {
    const request = confirmPurchase(basis, panel.draft, locale);
    return "status" in request ? { status: "check", issue: "scope" } : reviewFounderWrittenQuote(basis, request, draft, locale);
  }
  const next = recommendTrialCost(basis, accepted);
  const amount = (paise: number | null) => paise === null ? c.unknown : formatPaise(paise, locale);

  return <div className="space-y-2" data-testid={id("check")}>
    {validGap && <div className="space-y-1" data-testid={id("gap-option")}>
      <p>{g.intro(validGap.item, quantity, validGap.unit)}</p>
      {different ? <p data-testid={id("gap-mismatch")}>{g.mismatch}</p> : <>
        <p>{g.help}</p>
        <button type="button" className={btn} data-testid={id("gap-use")} onClick={() => {
          if (!validGap.isCurrent() || !isCurrent()) return;
          update(() => {
            if (!validGap.isCurrent()) return panel;
            consume(validGap);
            return { ...clean, open: true, draft: { ...emptyPurchase, item: validGap.item, unit: validGap.unit, quantity } };
          });
        }}>{authored ? g.replace(validGap.unit) : g.use(validGap.unit)}</button>
      </>}
    </div>}
    <button type="button" className={btn} data-testid={id("toggle")} aria-expanded={panel.open}
      aria-controls={panel.open ? id("body") : undefined}
      onClick={() => update(() => panel.open ? { ...clean } : { ...clean, open: true })}>
      {panel.open ? c.close : c.open}
    </button>
    {panel.open && <div id={id("body")} className="space-y-2 border-t border-borderSubtle pt-3">
      <p data-testid={id("founder-estimate")} data-status={basis.cash.assumedTotalPaise === null ? "unknown" : "founderAssumption"}>
        <strong>{c.estimate}:</strong> {amount(basis.cash.assumedTotalPaise)}
      </p>
      <p data-testid={id("reported-cash")}><strong>{c.cash}:</strong> {amount(basis.cash.reportedPaise)}</p>
      {!basis.cash.noSpend && basis.asOf && <form className="space-y-2" noValidate onSubmit={event => {
        event.preventDefault();
        update(() => {
          const request = confirmPurchase(basis, panel.draft, locale);
          if ("status" in request) return { ...panel, checked: null, issue: true };
          return { ...panel, issue: false, checked: {
            request, result: checkReviewedPurchase(request, reader), accepted: false,
          } };
        });
      }}>
        <p className="text-sm">{c.help}</p>
        {purchaseFields.map(field => <div key={field} className="space-y-1">
          <label className="block" htmlFor={id(field)}>{c.fields[field]}</label>
          <input type="text" id={id(field)} data-testid={id(field)} className={input} autoComplete="off" spellCheck={false}
            inputMode={field === "quantity" ? "numeric" : undefined} maxLength={purchaseLimits[field]}
            value={panel.draft[field]} onChange={event => change(field, event.currentTarget.value)} />
        </div>)}
        <button type="submit" className={btn} data-testid={id("review")}>{c.check}</button>
      </form>}
      {panel.issue && <p role="alert">{c.invalid}</p>}
      {comparable && checked ? <div className="space-y-1" data-testid={id("line")}
        data-status={checked.accepted ? "accepted" : "preview"}>
        <p><strong>{quotePort ? ({ en: "Fictional local quote (practice only)", te: "ఊహాత్మక స్థానిక కొటేషన్ (సాధన మాత్రమే)", hi: "काल्पनिक स्थानीय भाव (सिर्फ अभ्यास)" } as const)[locale] : c.quote}</strong>{checked.accepted && <> · {c.accepted}</>}</p>
        <p><strong>{c.source}:</strong> {comparable.sourceRef} · <strong>{c.reviewedDate}:</strong>{" "}
          <time dateTime={comparable.sourceReviewedOn}>{comparable.sourceReviewedOn}</time></p>
        <p><strong>{c.checkDay}:</strong> <time dateTime={checked.request.asOf}>{checked.request.asOf}</time> ·{" "}
          <strong>{c.validThrough}:</strong> <time dateTime={comparable.validThrough}>{comparable.validThrough}</time></p>
        <p>{c.priced}: {amount(comparable.goodsPaise)} · {c.tax}: {amount(comparable.taxPaise)} · {c.freight}: {amount(comparable.freightPaise)}</p>
        <p data-testid={id("landed")}><strong>{c.landed}:</strong> {amount(comparable.landedPaise)}</p>
        {!checked.accepted && <button type="button" className={btn} data-testid={id("use")}
          onClick={() => update(() => {
            const current = checkReviewedPurchase(checked.request, reader);
            return { ...panel, checked: sameCheckedLine(comparable, current)
              ? { ...checked, accepted: true, result: current } : {
                ...checked, accepted: false, result: { status: "unknown", reason: "notComparable" },
              } };
          })}>{c.use}</button>}
      </div> : <p data-testid={id("evidence")} data-status="unknown">{c.unavailable}</p>}
      {!basis.cash.noSpend && basis.asOf && <FounderWrittenQuoteForm locale={locale} asOf={basis.asOf}
        purchase={panel.draft} open={panel.founderOpen} draft={panel.founderDraft} checked={panel.founderChecked}
        pair={panel.pair}
        onToggle={() => update(() => ({ ...panel, founderOpen: !panel.founderOpen, founderDraft: blankFounderQuote,
          founderChecked: null, pair: null }))}
        onPairToggle={() => update(() => ({ ...panel, pair: panel.pair ? null : blankPair, founderChecked: null,
          founderDraft: { ...panel.founderDraft, exactMatch: false, whollyDue: false } }))}
        onEdit={(side, edit) => update(() => side === "a" ? {
          ...panel, founderChecked: null, founderDraft: editFounder(panel.founderDraft, edit),
          pair: panel.pair ? retirePair(panel.pair) : null,
        } : panel.pair ? {
          ...panel, pair: { ...retirePair(panel.pair), checked: null, draft: editFounder(panel.pair.draft, edit) },
        } : panel)}
        onReview={side => update(() => side === "a" ? {
          ...panel, founderChecked: checkFounder(panel.founderDraft),
          pair: panel.pair ? retirePair(panel.pair) : null,
        } : panel.pair ? {
          ...panel, pair: { ...retirePair(panel.pair), checked: checkFounder(panel.pair.draft) },
        } : panel)}
        onCompare={() => update(() => {
          if (!panel.pair) return panel;
          const a = previewOf(panel.founderChecked), b = previewOf(panel.pair.checked);
          const comparison = a && b ? compareFounderWrittenQuotes(basis, a, b) : null;
          return { ...panel, pair: { ...panel.pair, comparison, attempted: true, selection: null } };
        })}
        onSelect={side => update(() => {
          const pair = panel.pair;
          if (!pair?.comparison || pair.selection?.side === side) return panel;
          const chosen = chooseFounderWrittenQuote(basis, pair.comparison, side);
          return { ...panel, pair: chosen ? { ...pair, selection: { side, preview: chosen } }
            : { ...retirePair(pair), attempted: true } };
        })} />}
      <p data-testid={id("verified-total")} data-status="unknown">{c.totalUnverified}</p>
      {!cycleSelected && <p role="status" data-testid={id("next")} data-next={next}>{c.next[next]}</p>}
      {onNoSpend && !accepted && <button type="button" className={btn} data-testid={id("no-spend")} onClick={() => update(() => {
        onNoSpend();
        return { ...clean };
      })}>{c.noSpendAction}</button>}
    </div>}
    <FirstCycleEstimate openRequest={openRequest} locale={locale} basis={basis} purchase={panel.draft} quoteReader={reader}
      estimateRevision={estimateRevision} reviewCurrent={reviewCurrent} onCycleReview={onCycleReview}
      salesSelected={salesSelected} onSelectSales={onSelectSales} outputUnit={outputUnit} revisedSalesPrice={revisedSalesPrice}
      comparisonPlaces={comparisonPlaces} comparisonAuthority={comparisonAuthority} onComparedRoute={onComparedRoute}
      founder={founder} accepted={accepted && checked ? { request: checked.request, line: accepted } : null}
      isCurrent={() => lease.current === panel && isCurrent()}
      retireQuote={kind => update(() => kind === "founderQuote" ? {
        ...panel, founderChecked: null, pair: panel.pair ? retirePair(panel.pair) : null,
      } : { ...panel, checked: null }, false)} />
  </div>;
}
