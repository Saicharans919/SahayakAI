import { useLayoutEffect, useRef, useState } from "react";
import type { CanvasLocale } from "../founder_canvas/model";
import { formatPaise } from "../../i18n/localNumbers";
import { currentProcurementQuoteReader } from "./procurement-quote-port";
import { cycleEstimateCopy, founderQuoteCycleCopy, laterFeeCopy, laterFundingCopy } from "./first-cycle-copy";
import { allowedCycleCharges, blankLaterFunding, cycleFields, emptyCycle, isQuotedCycleRow, manualChoices, manualRow,
  quoteRowIsCurrent, replaceNamedCycleCost, replaceNamedFounderQuote, reviewFirstCycleDecision, safeCycleAmount,
  type AcceptedPurchase, type CycleChargeRole, type CycleChoice, type CycleDraft, type CycleField, type CycleRow, type FirstCycleAuthority, type FirstCycleReview, type LaterCycleRole, type LaterFundingDraft } from "./first-cycle-estimate";
import { checkPurchaseText, type PurchaseDraft, type TrialCostBasis, type IndependentlyStewardedQuoteReader } from "./reviewed-cost-line";
import type { FounderQuotePreview } from "./founder-written-quote";
import { blankCycleSales, type CycleSalesDraft, type CycleSalesReview } from "./first-cycle-sales";
import { FirstCycleSales } from "./first-cycle-sales-view";
import { SellingRouteComparison } from "./selling-route-comparison-view";
import type { ComparisonPlaces, ComparisonRoute, RouteComparison } from "./selling-route-comparison";

const id = (part: string) => "local-founder-cycle-" + part;
const btn = "rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2 text-left min-h-[48px]";
const input = "w-full rounded-xl border border-borderStrong px-3 py-2 min-h-[48px]";
type LimitField = "cap" | "availableCash";
type Form = Readonly<{
  open: boolean; purchase: PurchaseDraft; draft: CycleDraft; result: FirstCycleReview | null; changedQuote: boolean;
  salesDraft: CycleSalesDraft; salesResult: CycleSalesReview | null;
  rejectedLimits: Readonly<Record<LimitField, boolean>>; funding: LaterFundingDraft;
}>;
const initial = (purchase: PurchaseDraft, open = false): Form =>
  ({ open, purchase, draft: emptyCycle(), result: null, changedQuote: false, rejectedLimits: { cap: false, availableCash: false },
    salesDraft: blankCycleSales, salesResult: null, funding: blankLaterFunding });

export function FirstCycleEstimate({ locale, basis, purchase, accepted, founder, isCurrent, retireQuote, estimateRevision,
    reviewCurrent, onCycleReview, salesSelected, onSelectSales, outputUnit, revisedSalesPrice,
    comparisonPlaces, comparisonAuthority, onComparedRoute, quoteReader = currentProcurementQuoteReader, openRequest }: {
  locale: CanvasLocale; basis: TrialCostBasis; purchase: PurchaseDraft; accepted: AcceptedPurchase | null;
  founder: FounderQuotePreview | null; isCurrent: () => boolean; retireQuote: (kind: "quote" | "founderQuote") => void;
  estimateRevision: number; reviewCurrent: boolean;
  onCycleReview: (authority: FirstCycleAuthority | null) => void;
  salesSelected: boolean; onSelectSales: () => void; outputUnit: string | null; revisedSalesPrice?: string;
  comparisonPlaces: ComparisonPlaces; comparisonAuthority: FirstCycleAuthority | null;
  onComparedRoute: (comparison: RouteComparison, route: ComparisonRoute) => void;
  quoteReader?: IndependentlyStewardedQuoteReader; openRequest?:object;
}) {
  const [form, setForm] = useState(() => {
    const blank = initial(purchase);
    return salesSelected && revisedSalesPrice !== undefined
      ? { ...blank, salesDraft: { ...blankCycleSales, unitPrice: revisedSalesPrice } } : blank;
  });
  const lease = useRef<Form | null>(null);
  const requestSeen=useRef<object|null>(null), focusPending=useRef(false), capField=useRef<HTMLInputElement>(null);
  useLayoutEffect(()=>{
    if(openRequest&&requestSeen.current!==openRequest){requestSeen.current=openRequest;focusPending.current=true; if(!form.open)setForm(previous=>({...previous,open:true}));}
    if(focusPending.current&&form.open){focusPending.current=false;capField.current?.focus();}
  },[openRequest,form.open]);
  const named = form.draft.rows.namedPurchase;
  const retiredPurchase = form.purchase !== purchase;
  const retiredQuote = !quoteRowIsCurrent(named, accepted, founder);
  const retireNamed = retiredQuote || retiredPurchase && (isQuotedCycleRow(named) || named.kind === "wholeCycle");
  const paidWork = form.draft.rows.paidWork;
  const includesLater = paidWork.kind === "laterCommitment";
  const result = retiredPurchase || retiredQuote || form.result?.status === "complete" && !reviewCurrent ? null : form.result;
  useLayoutEffect(() => {
    if (retiredPurchase || retiredQuote) {
      const next: Form = { ...form, purchase, result: null, salesResult: null, changedQuote: retiredQuote, funding: blankLaterFunding,
        draft: { ...form.draft, complete: false, rows: { ...form.draft.rows,
          ...(retireNamed ? { namedPurchase: { kind: "unknown" as const } } : {}),
          ...(paidWork.kind === "laterCommitment" ? { paidWork: { ...paidWork, confirmed: false } } : {}) } } };
      lease.current = next;
      setForm(next);
    } else lease.current = form;
    return () => { lease.current = null; };
  }, [form, purchase, retiredPurchase, retiredQuote, retireNamed]);
  const c = cycleEstimateCopy[locale], written = founderQuoteCycleCopy[locale], later = laterFeeCopy[locale];
  const laterLine = result?.status === "complete" ? result.lines.find(line => line.when === "afterFirstPayment") : undefined;
  const schedule = result?.status === "complete" ? result.laterFunding : null;
  const fundingCopy = laterFundingCopy[locale];

  function update(project: () => Form, reviewedAuthority?: () => FirstCycleAuthority | null, selectSales = false, confirmingFunding = false) {
    if (lease.current !== form || !isCurrent()) return;
    const projected = project();
    const next = reviewedAuthority ? projected : { ...projected, salesResult: null,
      funding: confirmingFunding ? projected.funding : { ...projected.funding, reserved: false } };
    lease.current = next;
    setForm(next);
    if (selectSales) onSelectSales();
    else onCycleReview(reviewedAuthority ? reviewedAuthority() : null);
  }
  const writeRow = (field: CycleField, row: CycleRow): Form => ({ ...form, result: null, changedQuote: false, funding: blankLaterFunding,
    draft: { ...form.draft, complete: false, rows: { ...form.draft.rows, [field]: row } } });
  const changeLimit = (which: LimitField, value: string) => update(() => {
    const valid = safeCycleAmount(value);
    return { ...form, result: null, rejectedLimits: { ...form.rejectedLimits, [which]: !valid },
      draft: { ...form.draft, [which]: valid ? value : "" } };
  });
  function review() {
    let authority: FirstCycleAuthority | null = null;
    update(() => {
      const rejected = form.rejectedLimits.cap ? "invalidCap" : form.rejectedLimits.availableCash ? "invalidCash" : null;
      if (rejected) return { ...form, result: { status: "incomplete", issue: rejected }, salesResult: null, changedQuote: false };
      const { result: checked, authority: reviewed, sales } = reviewFirstCycleDecision(
        basis, estimateRevision, form.draft, purchase, locale, accepted, quoteReader, founder,
        salesSelected ? form.salesDraft : undefined, form.funding);
      authority = reviewed;
      if (checked.status === "incomplete" && checked.issue === "quoteChanged") {
        if (isQuotedCycleRow(named)) retireQuote(named.kind);
        return { ...writeRow("namedPurchase", { kind: "unknown" }), result: checked, salesResult: sales, changedQuote: true };
      }
      return { ...form, result: checked, salesResult: sales, changedQuote: false };
    }, () => authority);
  }

  return <section className="space-y-2 border-t border-borderSubtle pt-3" data-testid={id("check")}>
    <button type="button" className={btn} data-testid={id("toggle")} aria-expanded={form.open}
      aria-controls={form.open ? id("body") : undefined} onClick={() => update(() => ({ ...form, open: !form.open, result: null, funding: blankLaterFunding }))}>
      {form.open ? c.close : c.title}
    </button>
    {form.open && <form id={id("body")} noValidate className="space-y-3" onSubmit={event => { event.preventDefault(); review(); }}>
      <p>{c.scope}</p>
      <p className="text-sm">{c.separate}</p>
      {cycleFields.map(field => {
        const row = retireNamed && field === "namedPurchase" ? { kind: "unknown" as const } : form.draft.rows[field];
        const fieldId = id(field + "-basis");
        return <div key={field} className="space-y-1 border-t border-borderSubtle pt-2">
          <label className="block font-semibold" htmlFor={fieldId}>{c.fields[field]}</label>
          <select className={input} id={fieldId} data-testid={fieldId} value={row.kind} onChange={event => {
            const kind = event.currentTarget.value as CycleChoice;
            if (manualChoices.includes(kind)) update(() => writeRow(field, manualRow(field, kind)));
          }}>
            {manualChoices.filter(kind => (kind !== "perOutput" || field !== "namedPurchase") &&
              (kind !== "laterCommitment" || field === "paidWork" && !basis.cash.noSpend))
              .map(kind => <option key={kind} value={kind}>{c.choice[kind]}</option>)}
            {isQuotedCycleRow(row) && <option value={row.kind} disabled>{row.kind === "quote" ? c.choice.quote : written.selected}</option>}
          </select>
          {row.kind === "laterCommitment" && <>
            <label htmlFor={id("later-role")}>{later.role}</label>
            <select className={input} id={id("later-role")} data-testid={id("later-role")} value={row.role} onChange={event => {
              const choice = event.currentTarget.value as LaterCycleRole;
              update(() => writeRow(field, { ...row, amount: "", label: "", confirmed: false,
                role: allowedCycleCharges.paidWork.includes(choice) ? choice : "" }));
            }}>
              <option value="">{c.chooseCharge}</option>
              {allowedCycleCharges.paidWork.map(role => <option key={role} value={role}>{c.charges[role]}</option>)}
            </select>
            <label htmlFor={id("later-label")}>{later.label}</label>
            <input id={id("later-label")} data-testid={id("later-label")} className={input} maxLength={70}
              autoComplete="off" spellCheck={false} value={row.label} onChange={event => {
                const label = checkPurchaseText("item", event.currentTarget.value) ?? "";
                update(() => writeRow(field, { ...row, label, confirmed: false }));
              }} />
            <label htmlFor={id("later-amount")}>{c.amount}</label>
            <input id={id("later-amount")} data-testid={id("later-amount")} className={input}
              type="text" inputMode="decimal" maxLength={10} autoComplete="off" value={row.amount} onChange={event => {
                const amount = event.currentTarget.value;
                update(() => writeRow(field, { ...row, amount: safeCycleAmount(amount) ? amount : "", confirmed: false }));
              }} />
            <label className="flex min-h-[48px] items-start gap-2">
              <input type="checkbox" className="mt-1 size-5" data-testid={id("later-confirm")} checked={row.confirmed}
                onChange={event => {
                  const confirmed = event.currentTarget.checked;
                  update(() => writeRow(field, { ...row, confirmed }));
                }} />
              <span>{later.confirm}</span>
            </label>
          </>}
          {(row.kind === "wholeCycle" || row.kind === "perOutput") && <>
            {field !== "namedPurchase" && (includesLater || isQuotedCycleRow(named) && !retireNamed) && <>
              <label htmlFor={id(field + "-charge")}>{includesLater ? later.disjoint : c.chargeRole}</label>
              <select className={input} id={id(field + "-charge")} data-testid={id(field + "-charge")}
                value={row.charge?.role ?? ""} onChange={event => {
                  const role = event.currentTarget.value as CycleChargeRole;
                  const bare = { kind: row.kind, amount: "" };
                  update(() => writeRow(field, !(allowedCycleCharges[field] as readonly CycleChargeRole[]).includes(role) ? bare
                    : { ...bare, charge: role === "additionalGoods" ? { role, item: "", spec: "" } : { role } }));
                }}>
                <option value="">{c.chooseCharge}</option>
                {allowedCycleCharges[field].map(role => <option key={role} value={role}>{c.charges[role]}</option>)}
              </select>
              {row.charge?.role === "additionalGoods" && ["item", "spec"].map(key => {
                const fieldName = key as "item" | "spec";
                const details = row.charge;
                if (details?.role !== "additionalGoods") return null;
                return <div key={key}>
                  <label htmlFor={id("separate-" + key)}>{c.distinctGoods[fieldName]}</label>
                  <input className={input} id={id("separate-" + key)} data-testid={id("separate-" + key)}
                    autoComplete="off" spellCheck={false} maxLength={key === "item" ? 70 : 100} value={details[fieldName]}
                    onChange={event => {
                      const value = checkPurchaseText(fieldName, event.currentTarget.value) ?? "";
                      update(() => writeRow(field, { ...row, amount: "", charge: { ...details, [fieldName]: value } }));
                    }} />
                </div>;
              })}
            </>}
            <label htmlFor={id(field + "-amount")}>{c.amount}</label>
            <input className={input} id={id(field + "-amount")} data-testid={id(field + "-amount")} type="text"
              inputMode="decimal" maxLength={10} autoComplete="off" value={row.amount} onChange={event => {
                const value = event.currentTarget.value;
                update(() => writeRow(field, { ...row, amount: safeCycleAmount(value) ? value : "" }));
              }} />
          </>}
          {field === "namedPurchase" && accepted && row.kind !== "quote" && <button type="button" className={btn}
            data-testid={id("replace-quote")} onClick={() => update(() => {
              const replacement = replaceNamedCycleCost(basis, accepted, quoteReader);
              if (replacement) return writeRow(field, replacement);
              retireQuote("quote");
              return { ...form, result: null, changedQuote: true };
            })}>{c.useQuote}</button>}
          {field === "namedPurchase" && founder && row.kind !== "founderQuote" && <button type="button" className={btn}
            data-testid={id("replace-founder-quote")} onClick={() => update(() => {
              const replacement = replaceNamedFounderQuote(basis, founder);
              if (replacement) return writeRow(field, replacement);
              retireQuote("founderQuote");
              return { ...form, result: null, changedQuote: true };
            })}>{written.replace}</button>}
        </div>;
      })}
      <div className="space-y-1">
        <label htmlFor={id("cap")}>{includesLater ? later.cap : c.cap}</label>
        <input ref={capField} className={input} id={id("cap")} data-testid={id("cap")} type="text" inputMode="decimal" maxLength={10}
          autoComplete="off" value={form.draft.cap} onChange={event => changeLimit("cap", event.currentTarget.value)} />
      </div>
      <div className="space-y-1">
        <label htmlFor={id("cash")}>{includesLater ? later.cashBefore : c.cash}</label>
        <input className={input} id={id("cash")} data-testid={id("cash")} type="text" inputMode="decimal" maxLength={10}
          autoComplete="off" value={form.draft.availableCash} onChange={event => changeLimit("availableCash", event.currentTarget.value)} />
      </div>
      {includesLater && !basis.cash.noSpend && <fieldset className="max-w-full min-w-0 space-y-2 border-t border-borderSubtle pt-3">
        <legend className="max-w-full min-w-0 whitespace-normal break-words [overflow-wrap:anywhere] font-semibold">{fundingCopy.title}</legend>
        <p className="text-sm">{fundingCopy.notIncluded}</p>
        <label className="block" htmlFor={id("funding-first-day")}>{fundingCopy.firstLabel}</label>
        <input type="date" className={input} id={id("funding-first-day")} data-testid={id("funding-first-day")}
          min={basis.asOf ?? undefined} value={form.funding.firstDay} onChange={event => {
            const firstDay = event.currentTarget.value;
            update(() => ({ ...form, result: null, funding: { ...form.funding, firstDay } }));
          }} />
        <label className="block" htmlFor={id("funding-later-day")}>{fundingCopy.laterLabel}</label>
        <input type="date" className={input} id={id("funding-later-day")} data-testid={id("funding-later-day")}
          value={form.funding.laterDay} onChange={event => {
            const laterDay = event.currentTarget.value;
            update(() => ({ ...form, result: null, funding: { ...form.funding, laterDay } }));
          }} />
        <label className="flex min-h-[48px] items-start gap-2">
          <input type="checkbox" className="mt-1 size-5" data-testid={id("funding-confirm")} checked={form.funding.reserved}
            onChange={event => {
              const reserved = event.currentTarget.checked;
              update(() => ({ ...form, result: null, funding: { ...form.funding, reserved } }), undefined, false, true);
            }} />
          <span>{fundingCopy.reserve}</span>
        </label>
      </fieldset>}
      <label className="flex min-h-[48px] items-start gap-2">
        <input type="checkbox" className="mt-1 size-5" data-testid={id("coverage")} checked={form.draft.complete}
          onChange={event => {
            const complete = event.currentTarget.checked;
            update(() => ({ ...form, result: null, draft: { ...form.draft, complete } }));
          }} />
        <span>{c.coverage}</span>
      </label>
      {!basis.cash.noSpend && <FirstCycleSales locale={locale} selected={salesSelected} draft={form.salesDraft}
        review={result ? form.salesResult : null} includesLaterFee={includesLater} outputCount={basis.plannedQuantity} outputUnit={outputUnit}
        onSelect={() => update(() => ({ ...form, result: null }), undefined, true)}
        onEdit={(field, value) => update(() => ({ ...form, result: null, salesDraft: { ...form.salesDraft, [field]: value } }))} />}
      <button type="submit" className={btn} data-testid={id("review")}>{c.review}</button>
      {result?.status === "incomplete" && <p role="status" data-testid={id("result")} data-status="incomplete"
        data-reason={result.issue} data-row={result.row}>
        {result.row && <strong>{c.fields[result.row]}: </strong>}{includesLater && result.issue === "chargeScope" ? later.disjoint : c.issues[result.issue]}
      </p>}
      {!result && form.changedQuote && <p role="status" data-testid={id("result")} data-status="incomplete"
        data-reason="quoteChanged">{c.issues.quoteChanged}</p>}
      {result?.status === "complete" && <div role="status" className="space-y-2" data-testid={id("result")} data-status="complete"
        data-cap={result.cap} data-cash={result.cash}>
        <p data-testid={id("total")}><strong>{laterLine ? later.upfront : c.total}:</strong> {formatPaise(result.upfrontPaise, locale)}</p>
        {laterLine && <>
          <p data-testid={id("later-fee")}><strong>{later.knownFee}:</strong> {laterLine.label} · {formatPaise(result.laterPaise, locale)}</p>
          <p data-testid={id("all-committed")}><strong>{later.committed}:</strong> {formatPaise(result.allCommittedPaise, locale)}</p>
          {schedule?.state === "reviewed" ? <div data-testid={id("later-funding")}
            data-status={schedule.byLaterGapPaise === 0 ? "covered" : "short"}>
            <p data-testid={id("funding-first-gap")}><time dateTime={schedule.firstDay}>{schedule.firstDay}</time>:{" "}
              {fundingCopy.firstGap}: {formatPaise(schedule.firstGapPaise, locale)}</p>
            <p data-testid={id("funding-later-gap")}><time dateTime={schedule.laterDay}>{schedule.laterDay}</time>:{" "}
              {fundingCopy.byLaterGap}: {formatPaise(schedule.byLaterGapPaise, locale)}</p>
            <p>{schedule.byLaterGapPaise === 0 ? fundingCopy.covered : fundingCopy.short}</p>
          </div> : <div data-testid={id("later-funding")} data-status={schedule?.state} data-reason={schedule?.reason}>
            <p>{schedule ? fundingCopy[schedule.reason] : later.notice}</p>
          </div>}
        </>}
        {result.lines.map(line => line.paise === null || line.when ? null :
          <p key={line.field} data-testid={id("priced-" + line.field)} data-source={line.source} data-charge-role={line.chargeRole}>
            {line.source === "oneReviewedQuote" ? c.lineBasis : line.source === "founderEnteredQuote" ? written.line : c.estimate}
            {" · "}{c.fields[line.field]}: {formatPaise(line.paise, locale)}
          </p>)}
        <p data-testid={id("cap-check")}>{laterLine ? later.cap : c.cap}: {result.capPaise === null ? c.limits.unknown
          : formatPaise(result.capPaise, locale) + " · " + c.limits[result.cap]}</p>
        <p data-testid={id("cash-check")}>{laterLine ? later.cashBefore : c.cash}: {result.availableCashPaise === null ? c.limits.unknown
          : formatPaise(result.availableCashPaise, locale) + " · " + c.limits[result.cash]}</p>
        {result.capOveragePaise !== null && <p data-testid={id("cap-overage")}>
          <strong>{c.capOverage}:</strong> {formatPaise(result.capOveragePaise, locale)}
        </p>}
        {result.cashGapPaise !== null && <p data-testid={id("cash-gap")}>
          <strong>{c.cashGap}:</strong> {formatPaise(result.cashGapPaise, locale)}
        </p>}
        {(!salesSelected || result.next !== "fitsThisCycle") &&
          <p data-testid={id("next")} data-next={result.next}>{c.next[result.next]}</p>}
      </div>}
    </form>}
    {form.open && !basis.cash.noSpend && !includesLater && <SellingRouteComparison key={estimateRevision} locale={locale}
      places={comparisonPlaces} authority={comparisonAuthority} cycle={result} sales={result ? form.salesResult : null}
      isCurrent={() => lease.current === form && isCurrent()} onChoose={onComparedRoute} />}
  </section>;
}
