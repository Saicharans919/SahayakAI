import { useId, useLayoutEffect, useRef, useState } from "react";
import type { CanvasLocale } from "../founder_canvas/model";
import { supplyCopy } from "./copy";
import { assessSupply, reviewRequirement, usableScope, type Count, type Requirement, type StockDraft,
  type StockField, type SupplyResult, type SupplyReviewScope } from "./model";

export type StockQuoteSeed = Readonly<{
  item: string; unit: string; quantity: number; reviewIdentity: object; caseRevision: number;
  displayRevision: number; estimateRevision: number; isCurrent: () => boolean;
}>;
type StockNotice = { onGap?: (seed: StockQuoteSeed | null) => void };
export type UsableSupplyProps = SupplyReviewScope & { locale: CanvasLocale } & StockNotice;
const control = "min-h-[48px] min-w-[48px] max-w-full rounded-xl border border-borderStrong px-3 py-2";
type ReqDraft = { item: string; unit: string; needed: Count };
type View = { step: "closed" } | { step: "name"; draft: ReqDraft; invalid: boolean } |
  { step: "count"; requirement: Requirement; draft: ReqDraft; fields: StockDraft; result: SupplyResult | null };
const blank = (locale: CanvasLocale): Count => ({ text: "", locale });
const counts = (locale: CanvasLocale): StockDraft => ({
  onHand: blank(locale), reserved: blank(locale), unusable: blank(locale), same: false, piles: "",
});
const keys: StockField[] = ["onHand", "reserved", "unusable"];

function StockForm({ locale, onGap, reviewIdentity, caseRevision, displayRevision, estimateRevision }: UsableSupplyProps) {
  const [v, setView] = useState<View>({ step: "closed" });
  const id = useId(), c = supplyCopy[locale], token = {}, live = useRef<object | null>(null);
  // Discard a previously displayed form's Edit/Review even if it was
  // retained or fired again in the same event turn, before the commit.
  useLayoutEffect(() => { live.current = token; return () => { live.current = null; }; }, [token]);
  const reviewed = useRef<View | null>(null);
  useLayoutEffect(() => () => { reviewed.current = null; }, []);
  const change = (next: View) => {
    if (live.current !== token) return;
    live.current = null; reviewed.current = next; setView(next);
    if (!onGap) return;
    if (next.step !== "count" || next.result?.kind !== "short" || next.result.shortage < 1)
      onGap(null);
    else onGap({
      item: next.requirement.item, unit: next.requirement.unit, quantity: next.result.shortage,
      reviewIdentity, caseRevision, displayRevision, estimateRevision,
      isCurrent: () => reviewed.current === next,
    });
  };
  const number = (n: number) => new Intl.NumberFormat(locale, {
    numberingSystem: locale === "te" ? "telu" : locale === "hi" ? "deva" : "latn", useGrouping: false,
  }).format(n);
  const text = (label: string, value: string, maxLength: number, edit: (s: string) => void, numeric = false) =>
    <label className="block space-y-1" key={label}><span className="block">{label}</span>
      <input className={control + " w-full"} autoComplete="off" inputMode={numeric ? "numeric" : "text"}
        maxLength={maxLength} value={value} onChange={e => edit(e.currentTarget.value)} /></label>;
  const editCount = (field: StockField, raw: string) => {
    if (v.step !== "count") return;
    change({ ...v, result: null, fields: { ...v.fields, [field]: { text: raw, locale }, same: false, piles: "" } });
  };
  return <section aria-labelledby={id + "-heading"} className="space-y-2 rounded-xl border border-borderSubtle p-3">
    <h3 id={id + "-heading"} className="font-semibold">{c.title}</h3>
    <p>{c.intro}</p>
    <button type="button" className={control} aria-controls={id + "-form"} aria-expanded={v.step !== "closed"}
      onClick={() => change(v.step === "closed" ? { step: "name", draft: { item: "", unit: "", needed: blank(locale) }, invalid: false }
        : { step: "closed" })}>{v.step === "closed" ? c.open : c.close}</button>
    <div id={id + "-form"} className="space-y-2">
      {v.step === "name" && <>
        {text(c.item, v.draft.item, 70, item => change({ ...v, draft: { ...v.draft, item }, invalid: false }))}
        {text(c.unit, v.draft.unit, 28, unit => change({ ...v, draft: { ...v.draft, unit }, invalid: false }))}
        {text(c.needed, v.draft.needed.text, 8, raw => change({ ...v, draft: { ...v.draft, needed: { text: raw, locale } }, invalid: false }), true)}
        {v.invalid && <p role="status">{c.invalidReq}</p>}
        <button className={control} type="button" onClick={() => {
          const requirement = reviewRequirement(v.draft.item, v.draft.unit, v.draft.needed);
          change(requirement ? { step: "count", requirement, draft: v.draft, fields: counts(locale), result: null }
            : { ...v, invalid: true });
        }}>{c.accept}</button>
      </>}
      {v.step === "count" && <>
        <p>{c.requirement(v.requirement.item, number(v.requirement.needed), v.requirement.unit)}</p>
        <button type="button" className={control} onClick={() => change({ step: "name", draft: v.draft, invalid: false })}>{c.edit}</button>
        {keys.map(k => text(c.counts[k], v.fields[k].text, 8, value => editCount(k, value), true))}
        <label className="flex min-h-[48px] items-center gap-2"><input type="checkbox" checked={v.fields.same}
          onChange={e => change({ ...v, fields: { ...v.fields, same: e.currentTarget.checked }, result: null })} />{c.same}</label>
        <label className="block"><span>{c.piles}</span>
          <select className={control + " block w-full"} value={v.fields.piles} onChange={e => {
            const value = e.currentTarget.value;
            change({ ...v, result: null, fields: { ...v.fields, piles: value === "separate" || value === "overlap" ? value : "" } });
          }}>
            <option value="">{c.unconfirmed}</option><option value="separate">{c.separate}</option><option value="overlap">{c.overlap}</option>
          </select>
        </label>
        <button className={control} type="button"
          onClick={() => change({ ...v, result: assessSupply(v.requirement, v.fields) })}>{c.review}</button>
        {v.result && <div role="status" className="space-y-1">
          {"available" in v.result && <p>{c.available(number(v.result.available), v.requirement.unit)}</p>}
          {v.result.kind === "short" && <p>{c.shortBy(number(v.result.shortage), v.requirement.unit)}</p>}
          <p>{c.status[v.result.kind]}</p>
        </div>}
      </>}
    </div>
  </section>;
}
function Scoped(props: UsableSupplyProps) {
  const { reviewIdentity, caseRevision, displayRevision, estimateRevision } = props;
  const [seen, setSeen] = useState({ reviewIdentity, caseRevision, displayRevision, estimateRevision, epoch: 0 });
  if (seen.reviewIdentity !== reviewIdentity || seen.caseRevision !== caseRevision ||
      seen.displayRevision !== displayRevision || seen.estimateRevision !== estimateRevision) {
    setSeen({ reviewIdentity, caseRevision, displayRevision, estimateRevision, epoch: seen.epoch + 1 }); return null;
  }
  return <StockForm key={seen.epoch} {...props} />;
}
// The optional local handoff exposes only an uncommitted input shortage; no stock, price, order or money write.
// The host projects its accepted identity and revisions only while unmasked.
export function UsableSupplyCheck(props: UsableSupplyProps) {
  return usableScope(props) ? <Scoped {...props} /> : null;
}