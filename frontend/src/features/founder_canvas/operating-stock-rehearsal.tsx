import { useEffect, useId, useRef, useState } from "react";
import type { CanvasLocale } from "./model";
import { stockCopy } from "./operating-stock-rehearsal-copy";
import { reviewStock, type Piles, type StockCount } from "./operating-stock-rehearsal-model";

const id = (part: string) => "founder-canvas-stock-" + part;
const control = "min-h-[48px] min-w-[48px] max-w-full rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2 text-base text-ink";
const button = control + " whitespace-normal break-words text-left font-semibold";
const options = { total: [0, 8], reserved: [0, 2, 8], unusable: [0, 1, 8] } as const;
type Field = keyof typeof options;

export function OperatingStockRehearsal({ locale }: { locale: CanvasLocale }) {
  const [open, setOpen] = useState(false);
  const entry = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const c = stockCopy[locale];
  return <div className="min-w-0 space-y-2">
    <button ref={entry} type="button" className={button} data-testid={id("entry")}
      aria-expanded={open} aria-controls={open ? panelId : undefined} onClick={() => setOpen(!open)}>{c.entry}</button>
    {open && <StockExample locale={locale} panelId={panelId} onClose={() => {
      setOpen(false); entry.current?.focus();
    }} />}
  </div>;
}

function StockExample({ locale, panelId, onClose }: { locale: CanvasLocale; panelId: string; onClose: () => void }) {
  const c = stockCopy[locale];
  const [counts, setCounts] = useState<Record<Field, StockCount>>({ total: null, reserved: null, unusable: null });
  const [piles, setPiles] = useState<Piles>("");
  const [report, setReport] = useState<ReturnType<typeof reviewStock> | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const resultHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  useEffect(() => { if (report) resultHeading.current?.focus(); }, [report]);
  function count(key: Field) {
    return <label key={key} className="block space-y-1"><span className="block font-semibold">{c[key]}</span>
      <select className={control + " w-full"} data-testid={id(key)} value={counts[key] ?? ""} onChange={e => {
        const n = options[key].find(v => String(v) === e.currentTarget.value) ?? null;
        setCounts(prev => ({ ...prev, [key]: n })); setPiles(""); setReport(null);
      }}>
        <option value="">{c.unknown}</option>
        {options[key].map(n => <option key={n} value={n}>{n}</option>)}
      </select>
    </label>;
  }
  return <section id={panelId} aria-labelledby={panelId + "-heading"} data-testid={id("panel")} className="min-w-0 space-y-3 rounded-xl border border-borderSubtle p-3">
    <h5 ref={heading} tabIndex={-1} id={panelId + "-heading"} className="font-bold">{c.title}</h5>
    <p>{c.intro}</p>
    {count("total")}{count("reserved")}{count("unusable")}
    <label className="block space-y-1"><span className="block font-semibold">{c.piles}</span>
      <select className={control + " w-full"} data-testid={id("piles")} value={piles} onChange={e => {
        const next = e.currentTarget.value;
        setPiles(next === "separate" || next === "overlap" ? next : ""); setReport(null);
      }}>
        <option value="">{c.unknown}</option><option value="separate">{c.separate}</option><option value="overlap">{c.overlap}</option>
      </select>
    </label>
    <button type="button" className={button} data-testid={id("review")}
      onClick={() => setReport(reviewStock(counts.total, counts.reserved, counts.unusable, piles))}>{c.review}</button>
    {report && <div data-testid={id("result")} className="space-y-1">
      <h6 tabIndex={-1} ref={resultHeading} className="font-bold">{c.result}</h6>
      {report.kind === "available"
        ? <dl><dt>{c.available}</dt><dd data-testid={id("available")} className="font-bold">{report.available}</dd></dl>
        : <p>{report.kind === "overlap" ? c.double : c[report.kind]}</p>}
    </div>}
    <button type="button" className={button} data-testid={id("close")} onClick={onClose}>{c.close}</button>
  </section>;
}
