import { Building2, FileText, ImagePlus, ListChecks, MessageCircle } from "lucide-react";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

import { apiClient, type CoFounderActiveBusinessInput, type CoFounderContextInput,
  type CoFounderRehearsalRequest, type CoFounderRehearsalResponse } from "../api/client";
import type { Language } from "../i18n";
import { audioController } from "../voice/audioController";
import { ListenPill } from "./ListenPill";
import { allowedBusiness, checkedDraft, positivePrice, safeText, type CheckedDraft } from "./founder-tools/safety";
import { TOOL_TEXT, type ToolsCopy } from "./founder-tools/text";

export interface FounderToolsProps {
  language: Language;
  hideAmounts: boolean;
  activeBusiness?: CoFounderActiveBusinessInput | null;
  founderContext?: CoFounderContextInput | null;
  confirmedPrice?: {amountInr: string; unitLabel?: string | null} | null;
  token?: string | null;
  onPrompt: (topic: "office"|"document") => void;
  silentMode?: boolean;
}

type OpenTool = "poster" | "catalog" | "rehearse";
type Ready = { title: string; price: string; unit: string; invitation: string } | null;
const target = "inline-flex min-h-[48px] min-w-[48px] max-w-full items-center justify-center gap-2 rounded-xl border border-borderStrong px-3 py-2 text-left text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-65";
const soft = `${target} bg-surfaceSubtle text-primary`;
const strong = `${target} bg-primary text-primaryInk`;
const field = "min-h-[48px] w-full min-w-0 rounded-xl border border-borderStrong bg-surface px-3 py-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary";
const roles = ["bank", "block_nrlm", "csc"] as const;
type Role = typeof roles[number];

function download(data: Blob, name: string) {
  const url = URL.createObjectURL(data);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function button(label: string, icon: ReactNode, action: () => void, disabled = false) {
  return <button type="button" className={soft} onClick={action} disabled={disabled}>{icon}{label}</button>;
}

export function FounderTools(props: FounderToolsProps) {
  const lang = props.language === "hi" || props.language === "te" ? props.language : "en";
  return <ToolsBody key={`${props.language}:${props.hideAmounts}:${props.activeBusiness?.business_key ?? ""}:${safeText(props.activeBusiness?.title ?? "")}`}
    {...props} lang={lang} copy={TOOL_TEXT[props.language]} />;
}

function ToolsBody({lang, copy, language, hideAmounts, activeBusiness, founderContext,
  confirmedPrice, token, onPrompt, silentMode = false}: FounderToolsProps & {
  lang: "en"|"hi"|"te"; copy: ToolsCopy;
}) {
  const [open, setOpen] = useState<OpenTool | null>(null);
  const [price, setPrice] = useState("");
  const [approved, setApproved] = useState(false);
  const [ready, setReady] = useState<Ready>(null);
  const [posterDrawn, setPosterDrawn] = useState(false);
  const [catalog, setCatalog] = useState<CheckedDraft | null>(null);
  const [rehearsal, setRehearsal] = useState<CoFounderRehearsalResponse | null>(null);
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const canvas = useRef<HTMLCanvasElement>(null);
  const running = useRef<AbortController | null>(null);
  const spoken = useRef("");
  const sectionTitle = useRef<HTMLHeadingElement>(null);
  const lastControl = useRef<HTMLElement | null>(null);
  const closing = useRef(false);
  const businessKey = allowedBusiness(activeBusiness?.business_key);
  const title = safeText(activeBusiness?.title ?? "", 96);

  function stopPlayback() {
    if (spoken.current && audioController.getSnapshot().lastText === spoken.current) audioController.stop(true);
    spoken.current = "";
  }
  function erasePreview() {
    if (canvas.current) canvas.current.width = 1;
    running.current?.abort();
    running.current = null;
    stopPlayback();
  }
  function clearView() {
    erasePreview();
    setOpen(null);
    setReady(null);
    setPosterDrawn(false);
    setCatalog(null);
    setRehearsal(null);
    setAnswer("");
    setPrice("");
    setApproved(false);
    setBusy(false);
    setNotice("");
  }

  useLayoutEffect(() => {
    clearView();
    return erasePreview;
    // Token changes mean the old owner's artifacts must be cleared before paint.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);
  useLayoutEffect(() => {
    if (open) sectionTitle.current?.focus();
    else if (closing.current) {
      lastControl.current?.focus();
      closing.current = false;
    }
  }, [open]);
  useLayoutEffect(() => {
    if (!ready || !canvas.current || hideAmounts) return;
    const abort = new AbortController();
    const target = canvas.current;
    void import("./founder-tools/canvas").then(
      (module) => module.makePoster(target, lang, ready, abort.signal),
    ).then((ok) => {
      if (!abort.signal.aborted) {
        setPosterDrawn(ok);
        if (!ok) setNotice(copy.taskFailed);
      }
    }).catch(() => {
      if (!abort.signal.aborted) setNotice(copy.taskFailed);
    });
    return () => {
      abort.abort();
      target.width = 1;
    };
  }, [copy.taskFailed, hideAmounts, lang, ready]);

  function selectTool(tool: OpenTool) {
    if (hideAmounts) return;
    lastControl.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    clearView();
    setOpen(tool);
    if (tool !== "rehearse") setPrice(positivePrice(confirmedPrice?.amountInr ?? "") ?? "");
  }
  function launchPrompt(prompt: "office"|"document") {
    clearView();
    onPrompt(prompt);
  }
  function track(task: (abort: AbortController) => Promise<void>) {
    if (hideAmounts || running.current) return;
    const abort = new AbortController();
    running.current = abort;
    setBusy(true);
    setNotice("");
    void task(abort).catch(() => {
      if (!abort.signal.aborted) setNotice(copy.taskFailed);
    }).finally(() => {
      if (running.current === abort) {
        running.current = null;
        setBusy(false);
      }
    });
  }
  function make() {
    if (!open || hideAmounts || !approved || running.current) return;
    const amount = positivePrice(price);
    if (!amount) {
      setNotice(copy.needPrice);
      return;
    }
    if (open === "poster" && title) {
      setNotice("");
      setPosterDrawn(false);
      setReady({
        title, price: `₹${amount}`, invitation: copy.askCustomer,
        unit: positivePrice(confirmedPrice?.amountInr ?? "") === amount ? safeText(confirmedPrice?.unitLabel ?? "", 42) : "",
      });
      return;
    }
    if (open !== "catalog" || !businessKey) return;
    track(async (abort) => {
      const res = await apiClient.coFounderCatalogDraft({
        business_key: businessKey, approved: true, price_inr: amount, hide_amounts: false, language_code: lang,
      }, token ?? undefined, abort.signal);
      if (abort.signal.aborted) return;
      const safe = checkedDraft(res, businessKey, amount);
      if (safe) setCatalog(safe);
      else setNotice(copy.taskFailed);
    });
  }
  function practise(role: Role, step: 1 | 2 | 3) {
    // No customer/case identifiers, local finance fields, or raw voice transcript are sent.
    const category = activeBusiness?.business_category ?? founderContext?.business_category;
    const minimalBusiness: CoFounderRehearsalRequest["active_business"] = category || businessKey
      ? {current_stage: activeBusiness?.current_stage, business_category: category, business_key: businessKey}
      : undefined;
    track(async (abort) => {
      stopPlayback();
      const out = await apiClient.coFounderRehearse({
        role, step, language_code: lang, hide_amounts: false,
        active_business: minimalBusiness, utterance: safeText(answer, 220) || null,
      }, token ?? undefined, abort.signal);
      if (abort.signal.aborted) return;
      if (out.role !== role || out.step !== step || (out.complete ? out.next_step !== null : step === 3 || out.next_step !== step + 1)) {
        setNotice(copy.taskFailed);
        return;
      }
      setRehearsal({...out, prompt: safeText(out.prompt, 650), coaching_tip: safeText(out.coaching_tip, 650),
        anti_scam_tip: safeText(out.anti_scam_tip, 650)});
      setAnswer("");
    });
  }
  function savePoster() {
    const current = canvas.current;
    if (current && current.width > 1 && ready && !hideAmounts) {
      track((abort) => new Promise<void>((resolve) => current.toBlob((blob) => {
        if (!abort.signal.aborted) {
          if (blob) download(blob, "price-poster.png");
          else setNotice(copy.taskFailed);
        }
        resolve();
      }, "image/png")));
    }
  }

  const iconClass = "h-4 w-4 shrink-0";
  const pitch = ready && !hideAmounts ? [ready.title, ready.price, ready.unit, ready.invitation].filter(Boolean).join("\n") : "";
  const turnText = rehearsal && `${rehearsal.prompt} ${rehearsal.coaching_tip}`;
  const amount = positivePrice(price);
  return <section aria-label={copy.title} lang={language} className="mt-4 min-w-0 space-y-3 border-t border-border pt-4">
    <h3 className="text-sm font-bold">{copy.title}</h3>
    {lang !== language && <p className="text-xs text-muted">{copy.english}</p>}
    {hideAmounts && <p className="text-sm text-muted">{copy.hidden}</p>}
    {!open && <div className="grid min-w-0 grid-cols-1 gap-2 min-[450px]:grid-cols-2">
      {button(copy.poster, <ImagePlus aria-hidden="true" className={iconClass} />, () => selectTool("poster"), hideAmounts)}
      {button(copy.rehearse, <MessageCircle aria-hidden="true" className={iconClass} />, () => selectTool("rehearse"), hideAmounts)}
      {button(copy.catalog, <ListChecks aria-hidden="true" className={iconClass} />, () => selectTool("catalog"), hideAmounts)}
      {button(copy.offices, <Building2 aria-hidden="true" className={iconClass} />, () => launchPrompt("office"))}
      {button(copy.pdf, <FileText aria-hidden="true" className={iconClass} />, () => launchPrompt("document"), hideAmounts)}
    </div>}
    {open && !hideAmounts && <div aria-busy={busy} className="min-w-0 space-y-3 rounded-2xl border border-border bg-surface p-3 [overflow-wrap:anywhere]">
      <div className="flex flex-wrap items-center justify-between gap-1">
        <h4 className="font-bold focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary" ref={sectionTitle} tabIndex={-1}>{copy[open]}</h4>
        <button className={soft} type="button" onClick={() => {closing.current = true; clearView();}}>{copy.back}</button>
      </div>
      {open === "rehearse" && <>
        <p className="text-sm text-muted">{copy.rehearsalIntro}</p>
        {!rehearsal && <div className="grid gap-2">{roles.map((role) => <button type="button" key={role}
          className={soft} disabled={busy} onClick={() => practise(role, 1)}>{copy[role]}</button>)}</div>}
        {rehearsal && <>
          <div className="rounded-xl bg-surfaceSubtle p-3 text-sm">
            <p className="font-semibold" lang={lang}>{rehearsal.prompt}</p>
            <p className="mt-2">{copy.tip}: <span lang={lang}>{rehearsal.coaching_tip}</span></p>
            <p className="mt-2">{copy.scam}: <span lang={lang}>{rehearsal.anti_scam_tip}</span></p>
          </div>
          {turnText && <ListenPill text={turnText} label={copy.listen} stopLabel={copy.stop} ariaLabel={copy.listen}
            language={lang} silentMode={silentMode} hideAmounts={hideAmounts} onSpoken={(text) => { spoken.current = text; }} />}
          {rehearsal.next_step !== null ? <>
            <label className="block space-y-1 text-sm font-semibold">{copy.say}
              <input className={field} value={answer} maxLength={220} autoComplete="off"
                onChange={(event) => setAnswer(safeText(event.target.value, 220).concat(/ $/u.test(event.target.value) ? " " : ""))} disabled={busy} />
            </label>
            <p className="text-xs text-muted">{copy.idWarning}</p>
            <button type="button" className={strong} disabled={busy}
              onClick={() => {if (rehearsal.next_step !== null) practise(rehearsal.role, rehearsal.next_step);}}>{copy.move}</button>
          </> : rehearsal.step === 3 && <p className="text-sm font-semibold">{copy.done}</p>}
        </>}
      </>}
      {(open === "poster" || open === "catalog") && <>
        <p className="text-sm text-muted">{open === "poster" ? copy.posterIntro : businessKey === "home_tuition" ? copy.eduIntro : copy.catalogIntro}</p>
        {open === "poster" && !title && <p className="text-sm">{copy.needBusiness}</p>}
        {open === "catalog" && !businessKey && <p className="text-sm">{copy.needCatalog}</p>}
        {((open === "poster" && title) || (open === "catalog" && businessKey)) && <>
          <label className="block space-y-1 text-sm font-semibold">{copy.price}
            <input className={field} value={price} inputMode="decimal" placeholder={copy.example} maxLength={11} disabled={busy}
              onChange={(event) => {
                setPrice(event.target.value);
                setApproved(false); setReady(null); setCatalog(null);
              }} />
          </label>
          <label className="flex min-h-[48px] cursor-pointer items-center gap-2 text-sm">
            <input type="checkbox" checked={approved} disabled={!amount || busy}
              className="h-5 w-5 shrink-0 accent-primary" onChange={(event) => {
                setApproved(event.target.checked);
                if (!event.target.checked) {setReady(null); setCatalog(null);}
              }} />{copy.approve}
          </label>
          <button className={strong} type="button" disabled={busy || !approved || !amount} onClick={make}>
            {open === "poster" ? copy.makePoster : catalog ? copy.adjustDraft : copy.makeDraft}
          </button>
        </>}
        {ready && <figure className="space-y-2">
          <canvas ref={canvas} aria-hidden="true" width={1} height={1} className="aspect-[64/45] w-full rounded-lg border border-border bg-surfaceSubtle" />
          <figcaption className="text-sm">{copy.preview}: {ready.title} · {ready.price}{ready.unit ? ` · ${ready.unit}` : ""}</figcaption>
          <div className="flex flex-wrap gap-2">
            <button className={soft} type="button" onClick={savePoster} disabled={busy || !posterDrawn}>{copy.print}</button>
            <button className={soft} type="button" disabled={busy} onClick={() => {
              if (pitch && navigator.clipboard) track(async (abort) => {
                await navigator.clipboard.writeText(pitch);
                if (!abort.signal.aborted) setNotice(copy.copied);
              });
              else setNotice(copy.taskFailed);
            }}>{copy.copy}</button>
            {pitch && <a className={soft} target="_blank" rel="noopener noreferrer"
              href={`https://wa.me/?text=${encodeURIComponent(pitch)}`}>{copy.share}</a>}
          </div>
        </figure>}
        {catalog && <div className="space-y-2 rounded-xl bg-surfaceSubtle p-3 text-sm">
          <p className="font-semibold">{copy.catalogReady}: {catalog.name}</p>
          <p>{catalog.track === "education_local" ? copy.localOnly : copy.unverified}</p>
          <p className="font-semibold">{copy.remaining}</p>
          <ul className="list-disc space-y-1 pl-5">{[...new Set(catalog.missing.map((key) =>
            typeof key === "string" && MISSING_KEYS.has(key) ? copy[key as keyof ToolsCopy] : copy.genericChecklist))].map((text) => <li key={text}>{text}</li>)}</ul>
          <button type="button" className={soft} onClick={() => {
            if (!hideAmounts && approved && !busy)
              download(new Blob([JSON.stringify(catalog.download, null, 2)], {type: "application/json"}), "catalog-draft.json");
          }}>{copy.downloadDraft}</button>
        </div>}
      </>}
    </div>}
    <p role="status" className="text-sm text-muted">{busy ? copy.busy : notice}</p>
  </section>;
}

const MISSING_KEYS = new Set([
  "operator_onboarding", "seller_and_item_identifiers", "verified_category", "permitted_service_area",
  "quantity_and_unit", "fulfillment_terms", "applicable_food_declarations", "official_schema_validation",
  "audience", "duration", "teaching_mode", "applicable_education_schema", "confirmed_price",
]);

export default FounderTools;
