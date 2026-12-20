import { useEffect, useId, useRef, useState } from "react";
import type { CanvasLocale } from "./model";
import { OperatingStockRehearsal } from "./operating-stock-rehearsal";
import { closeCopy } from "./operating-order-close-copy";
import { amounts, checkClose, rupees, type Handover } from "./operating-order-close-model";

const id = (part: string) => "founder-canvas-order-close-" + part;
const control = "min-h-[48px] min-w-[48px] max-w-full rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2 text-base text-ink";
const button = control + " whitespace-normal break-words text-left font-semibold";
const countOptions = [0, 3500, 3999, 4000, 4001] as const;
const stages = ["pending", "cancelled", "handed"] as const;
const splits = ["mixed", "digital", "unpaid"] as const;
const isChoice = <T extends string>(values: readonly T[], value: string): value is T =>
  values.some(v => v === value);

// Only locale crosses the boundary. The sample cannot read or write the founder's real plan.
export function OperatingOrderClose({ locale }: { locale: CanvasLocale }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const sectionId = useId();
  useEffect(() => { if (open) title.current?.focus(); }, [open]);
  const c = closeCopy[locale];
  return <div className="min-w-0 space-y-2">
    <button type="button" className={button} ref={trigger} aria-expanded={open}
      aria-controls={open ? sectionId : undefined} data-testid={id("entry")}
      onClick={() => setOpen(!open)}>{c.entry}</button>
    {open && <section id={sectionId} aria-labelledby={sectionId + "-heading"} data-testid={id("panel")}
      className="min-w-0 space-y-3 rounded-xl border border-borderSubtle bg-surfaceRaised p-3">
      <h3 ref={title} tabIndex={-1} id={sectionId + "-heading"} className="text-lg font-bold">{c.title}</h3>
      <p>{c.intro}</p>
      <Example locale={locale} />
      <button type="button" className={button} data-testid={id("leave")}
        onClick={() => { setOpen(false); trigger.current?.focus(); }}>{c.close}</button>
    </section>}
  </div>;
}

function Example({ locale }: { locale: CanvasLocale }) {
  const c = closeCopy[locale];
  const [stage, setStage] = useState<Handover | "">("");
  const [split, setSplit] = useState<keyof typeof amounts | "">("");
  const [count, setCount] = useState<number | null>(null);
  const [report, setReport] = useState<ReturnType<typeof checkClose> | null>(null);
  const [checkNumber, setCheckNumber] = useState(0);
  const resultTitle = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (report) resultTitle.current?.focus(); }, [report]);
  function line(key: "sale" | "received" | "cash" | "digital" | "unpaid" | "expected" | "counted" | "difference", n: number | null) {
    return <div className="flex flex-wrap justify-between gap-x-4">
      <dt>{c[key]}</dt><dd className="font-bold" data-testid={id(key)}>{n === null ? (key === "counted" ? c.unknown : c.noCount) : rupees(n)}</dd>
    </div>;
  }
  return <>
    <label className="block space-y-1"><span className="block font-semibold">{c.handover}</span>
      <select className={control + " w-full"} data-testid={id("stage")} value={stage} onChange={e => {
        const next = e.target.value;
        setStage(isChoice(stages, next) ? next : ""); setSplit(""); setCount(null); setReport(null);
      }}>
        <option value="">{c.choose}</option>
        {stages.map(s => <option key={s} value={s}>{c[s]}</option>)}
      </select>
    </label>
    {stage && <p data-testid={id("terms")}>{c.terms}</p>}
    {stage === "handed" && <label className="block space-y-1"><span className="block font-semibold">{c.split}</span>
      <select className={control + " w-full"} data-testid={id("split")} value={split} onChange={e => {
        const next = e.target.value;
        setSplit(isChoice(splits, next) ? next : ""); setCount(null); setReport(null);
      }}>
        <option value="">{c.choose}</option>
        <option value="mixed">{c.mixed}</option>
        <option value="digital">{c.digitalOnly}</option>
        <option value="unpaid">{c.allUnpaid}</option>
      </select>
    </label>}
    {stage === "handed" && split && <label className="block space-y-1"><span className="block font-semibold">{c.count}</span>
      <select className={control + " w-full"} data-testid={id("count")} value={count ?? ""} onChange={e => {
        const next = e.target.value;
        setCount(countOptions.find(amount => String(amount) === next) ?? null); setReport(null);
      }}>
        <option value="">{c.unknown}</option>
        {countOptions.map(amount => <option key={amount} value={amount}>{rupees(amount)}</option>)}
      </select>
    </label>}
    {stage && <button type="button" className={button} data-testid={id("check")} onClick={() => {
      setCheckNumber(n => n + 1); setReport(checkClose(stage, split ? amounts[split] : null, count));
    }}>{c.check}</button>}
    {report && <div data-testid={id("result")} className="space-y-2 rounded-xl bg-surfaceSubtle p-3">
      <h4 ref={resultTitle} tabIndex={-1} className="font-bold">{c.result}</h4>
      {report.kind === "noHandover" ? <p>{report.handover === "pending" ? c.waiting : c.stopped}</p> :
        report.kind === "noSplit" ? <p>{c.needSplit}</p> : report.kind !== "checked" ? <p>{c.invalid}</p> : <>
          <dl className="space-y-1">
            {line("sale", report.total)}{line("received", report.received)}{line("cash", report.cash)}{line("digital", report.digital)}
            {line("unpaid", report.unpaid)}{line("expected", report.expected)}{line("counted", report.count)}{line("difference", report.difference)}
          </dl>
          <p>{c.why}</p>
          {report.difference !== null && <p>{report.difference === 0 ? c.match : c.recount}</p>}
          {report.count !== null && report.difference === 0 && <OperatingStockRehearsal key={checkNumber} locale={locale} />}
        </>}
    </div>}
  </>;
}
