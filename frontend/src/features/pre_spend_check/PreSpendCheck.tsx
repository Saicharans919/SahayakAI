import { useId, useLayoutEffect, useRef, useState } from "react";
import { RegionalPublicLinks } from "../f05_support/RegionalPublicLinks";
import type { CanvasLocale } from "../founder_canvas/model";
import { preSpendCopy, reportCopy } from "./copy";
import { emptyCheckReport, preSpendQuestion, reportOutcomes, reportSources, reviewCheckReport, type CheckReportDraft, type PaperReport, type PaperQuestion, type PreSpendInput } from "./model";

export type PreSpendCheckProps = PreSpendInput & Readonly<{ locale: CanvasLocale; currentVisit?: () => boolean; openRequest?: object }>;

function ReportedCheck({ locale }: { locale: CanvasLocale }) {
  const [draft, setDraft] = useState<CheckReportDraft | null>(null);
  const [result, setResult] = useState<PaperReport | null>(null);
  const c = reportCopy[locale], id = useId();
  const token = {}, live = useRef<object | null>(null);
  useLayoutEffect(() => { live.current = token; return () => { live.current = null; }; }, [token]);
  function adjust(next: CheckReportDraft | null) {
    if (live.current !== token) return;
    live.current = null; setDraft(next); setResult(null);
  }
  return <div className="space-y-2 pt-2">
    <label className="flex min-h-[48px] items-center gap-2">
      <input type="checkbox" checked={draft !== null}
        onChange={e => adjust(e.currentTarget.checked ? { ...emptyCheckReport } : null)} />{c.open}
    </label>
    {draft && <>
      <label className="block">{c.source}
        <select className="block min-h-[48px] w-full" value={draft.source}
          onChange={e => adjust({ ...draft, source: reportSources.find(s => s === e.currentTarget.value) ?? "" })}>
          <option value="">{c.choose}</option>{reportSources.map(s => <option key={s} value={s}>{c.labels[s]}</option>)}
        </select>
      </label>
      <label className="block">{c.day}<input className="block min-h-[48px] w-full" type="date"
        autoComplete="off" aria-describedby={id} value={draft.checkedOn}
        onChange={e => adjust({ ...draft, checkedOn: e.currentTarget.value })} /></label>
      <p id={id} className="text-sm">{c.dayHint}</p>
      <label className="block">{c.outcome}
        <select className="block min-h-[48px] w-full" value={draft.outcome}
          onChange={e => adjust({ ...draft, outcome: reportOutcomes.find(s => s === e.currentTarget.value) ?? "" })}>
          <option value="">{c.choose}</option>{reportOutcomes.map(s => <option key={s} value={s}>{c.labels[s]}</option>)}
        </select>
      </label>
      <button type="button" className="min-h-[48px] rounded-xl border border-borderStrong px-3"
        onClick={() => { if (live.current === token) setResult(reviewCheckReport(draft)); }}>{c.review}</button>
      {result && <div role="status" className="space-y-1">
        {result.kind === "selfReport" ? <><p>{c.summary(c.labels[result.source], result.checkedOn, c.labels[result.outcome])}</p>
          <p>{c.next[result.outcome]}</p></> : <p>{c.gap[result.kind]}</p>}
      </div>}
    </>}
  </div>;
}

function Topic({ locale, question, currentVisit, openRequest }: { locale: CanvasLocale; question: PaperQuestion; currentVisit: () => boolean; openRequest?:object }) {
  const [open, setOpen] = useState(false);
  const requestSeen=useRef<object|null>(null), focusPending=useRef(false), topicButton=useRef<HTMLButtonElement>(null);
  useLayoutEffect(()=>{
    if(openRequest&&requestSeen.current!==openRequest){requestSeen.current=openRequest;focusPending.current=true;if(!open)setOpen(true);}
    if(focusPending.current&&open){focusPending.current=false;topicButton.current?.focus();}
  },[openRequest,open]);
  const id = useId();
  const visit = useRef({}).current;
  const c = preSpendCopy[locale];
  const token = {};
  const live = useRef<object | null>(null);
  useLayoutEffect(() => {
    live.current = token;
    return () => { live.current = null; };
  }, [token]);
  const wording = question.kind === "askWorkArea" ? c.areaQuestion(question.activity)
    : question.kind === "noWorkArea" ? c.noAreaQuestion(question.activity)
    : question.day ? c.dated(question.activity, question.work, question.day)
    : c.undated(question.activity, question.work);
  return <section aria-labelledby={id + "-heading"} className="space-y-2 rounded-xl border border-borderSubtle p-3">
    <h3 id={id + "-heading"} className="font-semibold">{c.title}</h3>
    <p className="text-sm">{c.skip}</p>
    <button type="button" ref={topicButton} data-testid="local-founder-permit-topic" aria-expanded={open} aria-controls={id + "-body"}
      className="min-h-[48px] rounded-xl border border-borderStrong px-3 py-2 text-left"
      onClick={() => { if (live.current === token) setOpen(!open); }}>{open ? c.close : c.topic}</button>
    <div id={id + "-body"} aria-live="polite">
      {open && <div className="space-y-1 break-words">
        <p>{c.basis} {c.notVerified}</p>
        {question.kind === "askWorkArea" ? <p>{c.workMissing}</p>
          : question.kind === "noWorkArea" ? <p>{c.noWork}</p> : null}
        <p>{c.paper}</p>
        <p className="font-semibold">{wording}</p>
        <RegionalPublicLinks language={locale} purpose="establishment" visit={visit} currentVisit={() => live.current === token && currentVisit()} />
        {question.kind === "askRequirements" && <ReportedCheck locale={locale} />}
      </div>}
    </div>
  </section>;
}

// One in-memory disclosure. A different case/visit, edit or mask/reveal
// remounts the local choice, including when a previous case is revisited.
// The parent passes an opaque blank plan token, not the case, source or money.
export function PreSpendCheck(props: PreSpendCheckProps) {
  const { reviewIdentity, caseRevision, displayRevision } = props;
  const [seen, setSeen] = useState({ reviewIdentity, caseRevision, displayRevision, epoch: 0 });
  if (seen.reviewIdentity !== reviewIdentity || !Object.is(seen.caseRevision, caseRevision) ||
      !Object.is(seen.displayRevision, displayRevision)) {
    setSeen({ reviewIdentity, caseRevision, displayRevision, epoch: seen.epoch + 1 });
    return null;
  }
  const question = preSpendQuestion(props);
  return question ? <Topic key={seen.epoch} locale={props.locale} question={question} currentVisit={props.currentVisit ?? (() => true)} openRequest={props.openRequest} /> : null;
}