
import { useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import type { Language } from "../../i18n";
import { exactNumber, formatPaise } from "../../i18n/localNumbers";
import { identifierFreeText } from "../../offline/privacy";

const scoped = ["item", "unit", "area", "day", "source", "terms"] as const;
const fields = [...scoped, "price"] as const;
type Field = (typeof fields)[number];
type Draft = Record<Field, string>;
type Row = "a" | "b";
type PriceNote = Readonly<Record<(typeof scoped)[number], string> & { price: number }>;
type Outcome = { a: PriceNote; b?: PriceNote; delta?: number };
type Issue =
  | { status: "sameScope" }
  | { status: "missing" | "invalid" | "different"; field: Field; row?: Row };

const copy = {
  en: {
    title: "Note a price you came across", intro: "Your note only. Nothing is checked, sent or saved. It doesn’t tell you what people will buy or what to charge.",
    fields: { item: "Item and grade", unit: "Unit or pack size", area: "Selling area", day: "Date you saw or heard the price",
      source: "Which source? Give it a short label", terms: "Sale terms and what is included", price: "Price for that unit (₹)" },
    help: "Use short labels, not names, phone numbers, addresses or links. For the source, use a label you’ll recognize, such as ‘price board A’. Note terms such as pickup, tax and any conditions; don’t assume them.",
    dates: "Write dates as YYYY-MM-DD using digits 0–9. Leave unknowns blank. Enter 0 only if the reported price was zero.",
    a: "First note", b: "Second note", add: "Compare a second note", remove: "Keep only the first note",
    attest: "I checked that both notes refer to the same item, unit, selling area, day, source and terms.",
    review: "Review price note", compare: "Compare the two notes", clear: "Clear notes",
    missing: "Enter or clarify this detail first", invalid: "Check the entry for", different: "These notes differ on",
    sameScope: "First confirm that the two notes refer to the same details.",
    reported: "Prices you reported, not verified", difference: "Second price minus first price",
    differentHelp: "Keep the notes separate unless these details really match.",
  },
  te: {
    title: "మీరు చూసిన ధరను రాసుకోండి", intro: "ఇది మీ నోట్ మాత్రమే. ఏదీ నిర్ధారించం, పంపం లేదా సేవ్ చేయం. గిరాకీని లేదా మీరు పెట్టాల్సిన ధరను ఇది చెప్పదు.",
    fields: { item: "వస్తువు, రకం", unit: "యూనిట్ లేదా ప్యాక్ పరిమాణం", area: "అమ్మే ప్రాంతం", day: "ధర చూసిన లేదా విన్న తేదీ",
      source: "ధర ఎక్కడ తెలిసింది? గుర్తుపట్టే చిన్న పేరు", terms: "అమ్మకం షరతులు, ధరలో ఏవి ఉన్నాయి", price: "ఆ యూనిట్ ధర (₹)" },
    help: "చిన్న పేర్లు వాడండి. వ్యక్తుల పేర్లు, ఫోన్, చిరునామా లేదా లింకులు వద్దు. ధర ఎక్కడ తెలిసిందో గుర్తుకు ‘ధరల బోర్డు A’ లాంటి పేరు వాడండి. పన్ను, తీసుకెళ్లే పద్ధతి, ఇతర షరతులను ఊహించకుండా రాయండి.",
    dates: "తేదీని 0–9 అంకెలతో YYYY-MM-DDలా రాయండి. తెలియనివి ఖాళీగా ఉంచండి. ధర సున్నా అయితేనే 0 రాయండి.",
    a: "మొదటి నోట్", b: "రెండో నోట్", add: "మరో నోట్‌తో పోల్చండి", remove: "మొదటి నోట్ మాత్రమే ఉంచండి",
    attest: "వస్తువు, యూనిట్, అమ్మే ప్రాంతం, తేదీ, ధర తెలిసిన చోటు, షరతులు రెండింటికీ ఒకటేనని చూసుకున్నాను.",
    review: "ధర నోట్ చూసుకోండి", compare: "రెండు నోట్లు పోల్చండి", clear: "నోట్లు తొలగించండి",
    missing: "ముందు ఈ వివరాన్ని రాయండి లేదా తెలుసుకోండి", invalid: "ఈ వివరాన్ని సరిచూడండి", different: "రెండు నోట్లలో ఇది వేరుగా ఉంది",
    sameScope: "రెండు నోట్లలో వివరాలు ఒకటేనని ముందుగా చెప్పండి.",
    reported: "మీరు ఇచ్చిన ధరలు, నిర్ధారించినవి కావు", difference: "రెండో ధర నుంచి మొదటి ధర తీసేస్తే",
    differentHelp: "ఈ వివరాలు నిజంగా ఒకటే కాకపోతే నోట్లను వేరుగానే ఉంచండి.",
  },
  hi: {
    title: "जो दाम देखा या सुना, उसे लिखें", intro: "यह सिर्फ़ आपका नोट है। कोई जाँच नहीं होती, कुछ भेजा या सहेजा नहीं जाता। इससे माँग या आपका दाम तय नहीं होता।",
    fields: { item: "चीज़ और उसकी किस्म", unit: "इकाई या पैक का आकार", area: "बेचने का इलाक़ा", day: "जिस तारीख़ को दाम देखा या सुना",
      source: "दाम कहाँ से पता चला? छोटा-सा नाम दें", terms: "बिक्री की शर्तें और दाम में क्या शामिल है", price: "उस इकाई का दाम (₹)" },
    help: "छोटे नाम लिखें, किसी व्यक्ति का नाम, फ़ोन, पता या लिंक नहीं। स्रोत को ‘दाम का बोर्ड A’ जैसा नाम दें। कर, सामान लेने का तरीक़ा और शर्तें पता हों तभी लिखें।",
    dates: "0–9 अंकों से तारीख़ YYYY-MM-DD में लिखें। नहीं पता तो खाली छोड़ें। सच में शून्य दाम हो तभी 0 लिखें।",
    a: "पहला नोट", b: "दूसरा नोट", add: "दूसरे नोट से तुलना करें", remove: "सिर्फ़ पहला नोट रखें",
    attest: "मैंने जाँचा कि चीज़, इकाई, बेचने का इलाक़ा, तारीख़, स्रोत और शर्तें दोनों में एक जैसी हैं।",
    review: "दाम का नोट देखें", compare: "दोनों नोट की तुलना करें", clear: "नोट मिटाएँ",
    missing: "पहले यह जानकारी लिखें या पता करें", invalid: "यह जानकारी जाँचें", different: "दोनों नोट में यह जानकारी अलग है",
    sameScope: "पहले पक्का करें कि दोनों नोट में यही जानकारियाँ एक जैसी हैं।",
    reported: "आपने जो दाम बताए हैं, उनकी पुष्टि नहीं हुई", difference: "दूसरे दाम में से पहला दाम घटाएँ",
    differentHelp: "ये बातें सच में एक जैसी न हों तो नोट अलग रखें।",
  },
} as const;
type Locale = keyof typeof copy;
const empty = (): Draft => ({ item: "", unit: "", area: "", day: "", source: "", terms: "", price: "" });
const digits = { en: /^[0-9.]*$/u, te: /^[0-9౦-౯.]*$/u, hi: /^[0-9०-९.]*$/u } as const;
function allowed(field: Field, value: string, locale: Locale) {
  if (field === "price") return value.length <= 32 && digits[locale].test(value);
  if (field === "day") return value.length <= 10 && /^[0-9-]*$/u.test(value);
  return value.length <= 80 && /^[\p{L}\p{M}\p{Nd} .,'’()&-]*$/u.test(value) &&
    !/(?:\bwww\b|\.(?:com|org|net|in)\b)/iu.test(value) && identifierFreeText(value, 80) === value;
}
function civilDay(text: string) {
  if (text.length !== 10 || !/^\d{4}-\d{2}-\d{2}$/u.test(text)) return false;
  const [y, m, d] = text.split("-").map(Number);
  if (y < 1 || m < 1 || m > 12 || d < 1) return false;
  const leap = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
  return d <= (m === 2 ? (leap ? 29 : 28) : [4, 6, 9, 11].includes(m) ? 30 : 31);
}
function matchNote(row: Row, draft: Draft, bad: Record<string, boolean>, locale: Locale): { note: PriceNote } | { issue: Issue } {
  for (const field of fields) {
    if (bad[row + field]) return { issue: { status: "invalid", field, row } };
    if (!draft[field].trim()) return { issue: { status: "missing", field, row } };
  }
  if (!civilDay(draft.day)) return { issue: { status: "invalid", field: "day", row } };
  const money = exactNumber({ text: draft.price, locale }, "rupees");
  if (money.status !== "ok") return { issue: { status: "invalid", field: "price", row } };
  return { note: {
    item: draft.item.trim(), unit: draft.unit.trim(), area: draft.area.trim(), day: draft.day,
    source: draft.source.trim(), terms: draft.terms.trim(), price: money.value,
  } };
}

export function PriceNotes({ language }: { language: Language }) {
  const locale = language === "te" || language === "hi" ? language : "en";
  const c = copy[locale];
  const id = useId();
  const [notes, setNotes] = useState(() => ({ a: empty(), b: empty() }));
  const [adding, setAdding] = useState(false);
  const [attested, setAttested] = useState(false);
  const [bad, setBad] = useState<Record<string, boolean>>({});
  const [issue, setIssue] = useState<Issue | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const latest = useRef(0);
  const [rendered, setRendered] = useState(0);
  const live = useRef(false);
  useLayoutEffect(() => {
    live.current = true;
    return () => { live.current = false; };
  }, []);
  function retire() {
    setAttested(false);
    setIssue(null);
    setOutcome(null);
  }
  function clear() {
    setRendered(++latest.current);
    setNotes({ a: empty(), b: empty() });
    setAdding(false);
    setBad({});
    retire();
  }
  useEffect(() => {
    const visibility = () => { if (document.visibilityState !== "visible") clear(); };
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", clear);
    return () => {
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pagehide", clear);
    };
  }, []);
  function current() {
    return live.current && latest.current === rendered && document.visibilityState === "visible";
  }
  function step() {
    if (!current()) return false;
    setRendered(++latest.current);
    return true;
  }
  function edit(row: Row, field: Field, text: string) {
    if (!step()) return;
    const accept = allowed(field, text, locale);
    setNotes(previous => ({ ...previous, [row]: { ...previous[row], [field]: accept ? text : "" } }));
    setBad(previous => ({ ...previous, [row + field]: !accept }));
    retire();
  }
  function toggleSecond() {
    if (!step()) return;
    setAdding(!adding);
    if (adding) {
      setNotes(previous => ({ ...previous, b: empty() }));
      setBad(previous => Object.fromEntries(Object.entries(previous).filter(([key]) => !key.startsWith("b"))));
    }
    retire();
  }
  function review(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!step()) return;
    setOutcome(null);
    setIssue(null);
    const first = matchNote("a", notes.a, bad, locale);
    if ("issue" in first) { setIssue(first.issue); return; }
    if (!adding) { setOutcome({ a: first.note }); return; }
    const second = matchNote("b", notes.b, bad, locale);
    if ("issue" in second) { setIssue(second.issue); return; }
    const mismatch = scoped.find(field => first.note[field] !== second.note[field]);
    if (mismatch) { setIssue({ status: "different", field: mismatch }); return; }
    if (!attested) { setIssue({ status: "sameScope" }); return; }
    setOutcome({ a: first.note, b: second.note, delta: second.note.price - first.note.price });
  }
  function noteFields(row: Row) {
    return <fieldset className="space-y-2 min-w-0">
      <legend className="font-bold">{c[row]}</legend>
      <div className="grid min-w-0 gap-2 sm:grid-cols-2">
        {fields.map(field => {
          const inputId = id + "-" + row + "-" + field;
          const error = bad[row + field] || (issue && "field" in issue && issue.field === field && issue.row === row);
          return <div key={field} className="space-y-1">
            <label htmlFor={inputId} className="block font-semibold">{c.fields[field]}</label>
            <input id={inputId} type="text" data-testid={"f02-price-" + row + "-" + field} autoComplete="off" spellCheck={false}
              inputMode={field === "price" ? "decimal" : "text"} aria-invalid={error ? true : undefined}
              aria-describedby={id + (field === "day" || field === "price" ? "-dates" : "-help")}
              className="min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2"
              value={notes[row][field]} onChange={event => edit(row, field, event.currentTarget.value)} />
            {bad[row + field] && <p role="alert" data-testid={"f02-price-" + row + "-" + field + "-invalid"}>{c.invalid}: {c.fields[field]}.</p>}
          </div>;
        })}
      </div>
    </fieldset>;
  }

  return <section lang={locale} data-testid="f02-price-notes" className="space-y-3 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4">
    <h3 className="text-base font-bold">{c.title}</h3>
    <p>{c.intro}</p>
    <p id={id + "-help"} className="text-sm text-inkMuted">{c.help}</p>
    <p id={id + "-dates"} className="text-sm text-inkMuted">{c.dates}</p>
    <form noValidate autoComplete="off" onSubmit={review} className="space-y-3">
      {noteFields("a")}
      <button type="button" data-testid="f02-price-second-toggle" onClick={toggleSecond} aria-expanded={adding}
        className="min-h-[48px] rounded-xl border border-borderStrong px-4 py-2 font-semibold">{adding ? c.remove : c.add}</button>
      {adding && <>
        {noteFields("b")}
        <label className="flex min-h-[48px] items-start gap-2 rounded-xl border border-borderSubtle p-3">
          <input type="checkbox" data-testid="f02-price-attest" checked={attested} className="mt-1 h-5 w-5 shrink-0"
            onChange={event => {
              if (!step()) return;
              setAttested(event.currentTarget.checked);
              setIssue(null);
              setOutcome(null);
            }} />
          <span>{c.attest}</span>
        </label>
      </>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" data-testid="f02-price-review" className="min-h-[48px] rounded-xl bg-primary px-4 py-2 font-semibold text-primaryInk">
          {adding ? c.compare : c.review}
        </button>
        <button type="button" data-testid="f02-price-clear" className="min-h-[48px] rounded-xl border border-borderStrong px-4 py-2 font-semibold"
          onClick={() => { if (current()) clear(); }}>{c.clear}</button>
      </div>
    </form>
    {issue && <p role="status" data-testid="f02-price-clarify" data-reason={issue.status} data-field={"field" in issue ? issue.field : undefined}>
      {"field" in issue
        ? <>{c[issue.status]}: {c.fields[issue.field]}. {issue.status === "different" ? c.differentHelp : null}</>
        : c.sameScope}
    </p>}
    {outcome && <section data-testid="f02-price-reported" className="space-y-2 rounded-xl bg-surfaceSubtle p-3">
      <h4 className="font-bold">{c.reported}</h4>
      <dl className="grid min-w-0 gap-2 sm:grid-cols-2">
        {scoped.map(field => <div key={field}><dt>{c.fields[field]}</dt><dd className="break-words">{outcome.a[field]}</dd></div>)}
        <div><dt>{c.a}</dt><dd data-testid="f02-price-a-readback">{formatPaise(outcome.a.price, locale)}</dd></div>
        {outcome.b && <div><dt>{c.b}</dt><dd data-testid="f02-price-b-readback">{formatPaise(outcome.b.price, locale)}</dd></div>}
        {outcome.delta !== undefined && <div><dt>{c.difference}</dt><dd data-testid="f02-price-delta" className="font-semibold tabular-nums">
          {outcome.delta < 0 ? "−" : outcome.delta > 0 ? "+" : ""}{formatPaise(Math.abs(outcome.delta), locale)}
        </dd></div>}
      </dl>
    </section>}
  </section>;
}
