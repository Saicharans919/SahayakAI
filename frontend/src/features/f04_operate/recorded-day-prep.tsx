import {useLayoutEffect,useMemo,useRef,useState} from "react";
import type {OrderResponse} from "../../api/client";
import type {Language} from "../../i18n";
import {interpolate,pickLocalized} from "../../i18n/localize";
import {exactNumber} from "../../i18n/localNumbers";
import {recordedCivilDay} from "./recorded-operation-date";
import {LineReplan} from "./line-replan";
import {DayOverloadRecovery,type DayTimeBasis} from "./day-overload-recovery";
export type RecordedPrepOrder=Pick<OrderResponse,"id"|"status"|"scheduled_for"|"customer_label"|"unit_label"|"items"|"record_version">;
const dayPrepCopy = {
  open: { en: "Prepare orders by recorded date", te: "నమోదైన తేదీ బట్టి ఆర్డర్లు చూడండి", hi: "दर्ज तारीख के हिसाब से ऑर्डर देखें" },
  day: { en: "Choose a recorded date", te: "నమోదైన తేదీని ఎంచుకోండి", hi: "दर्ज तारीख चुनें" },
  note: { en: "This list uses the date on the order record. It is not a booking or a promised arrival.", te: "ఇది ఆర్డర్‌లో నమోదైన తేదీ మాత్రమే. బుకింగ్ లేదా సరుకు చేరే హామీ కాదు.", hi: "यह ऑर्डर में दर्ज तारीख है। यह बुकिंग या सामान पहुँचने का वादा नहीं है।" },
  count: { en: "Confirmed orders with this recorded date", te: "ఈ తేదీతో నమోదైన ఖరారు ఆర్డర్లు", hi: "इस दर्ज तारीख के पक्के ऑर्डर" },
  unassigned: { en: "Confirmed orders with no usable recorded date", te: "స్పష్టమైన తేదీ లేని ఖరారు ఆర్డర్లు", hi: "साफ़ दर्ज तारीख के बिना पक्के ऑर्डर" },
  unclear: { en: "Confirmed rows that need an identity or version check", te: "గుర్తింపు లేదా వెర్షన్ చెక్ చేయాల్సిన ఖరారు ఆర్డర్ల వరుసలు", hi: "पक्की पंक्तियाँ जिनकी पहचान या संस्करण जाँचना है" },
  order: { en: "Order", te: "ఆర్డర్", hi: "ऑर्डर" },
  orderUnit: { en: "Recorded order unit", te: "ఆర్డర్‌లో నమోదైన యూనిట్", hi: "ऑर्डर में दर्ज इकाई" },
  item: { en: "Item not recorded clearly", te: "వస్తువు వివరాలు స్పష్టంగా లేవు", hi: "सामान का नाम साफ़ नहीं है" },
  qty: { en: "Item quantity needs checking", te: "వస్తువు పరిమాణం చెక్ చేయాలి", hi: "सामान की मात्रा जाँचें" },
  unit: { en: "Item unit not recorded", te: "వస్తువు యూనిట్ నమోదు కాలేదు", hi: "सामान की इकाई दर्ज नहीं है" },
  lines: { en: "No item details were recorded clearly.", te: "వస్తువుల వివరాలు స్పష్టంగా నమోదు కాలేదు.", hi: "सामान का विवरण साफ़ तौर पर दर्ज नहीं है।" },
  close: { en: "Close preparation view", te: "ఈ జాబితా మూసేయండి", hi: "तैयारी की सूची बंद करें" },
} as const;

const dayTimeCopy = {
  heading: { en: "Check time for these listed orders", te: "జాబితాలోని ఈ ఆర్డర్లకు సమయం చూడండి", hi: "सूची के इन ऑर्डरों के लिए समय जाँचें" },
  scope: { en: "Use your totals for only the confirmed orders listed on this date. Other dates and orders with unclear dates or records are not included.", te: "ఈ తేదీకి జాబితాలో చూపిన నిర్ధారిత ఆర్డర్ల సమయం మాత్రమే ఇవ్వండి. ఇతర తేదీల ఆర్డర్లు, తేదీ లేదా రికార్డు స్పష్టంగా లేనివి ఇందులో లేవు.", hi: "इस तारीख पर सूची में दिख रहे पक्के ऑर्डरों का कुल समय ही भरें। दूसरी तारीख वाले और अस्पष्ट तारीख या रिकॉर्ड वाले ऑर्डर शामिल नहीं हैं।" },
  prep: { en: "Total preparation minutes for these orders", te: "ఈ ఆర్డర్లు సిద్ధం చేయడానికి మొత్తం నిమిషాలు", hi: "इन ऑर्डरों की तैयारी के कुल मिनट" },
  packing: { en: "Does that total include packing and handover?", te: "ఆ మొత్తంలో ప్యాకింగ్, అందించే సమయం కూడా ఉందా?", hi: "क्या कुल समय में पैकिंग और सौंपने का समय शामिल है?" },
  choose: { en: "Choose one", te: "ఒకటి ఎంచుకోండి", hi: "एक चुनें" },
  included: { en: "Already included in preparation minutes", te: "సిద్ధం చేసే నిమిషాల్లో ఇప్పటికే ఉంది", hi: "तैयारी के मिनटों में पहले से शामिल है" },
  separate: { en: "Not included: count packing and handover separately", te: "చేర్చలేదు: ప్యాకింగ్, అందించే నిమిషాలు విడిగా లెక్కించండి", hi: "शामिल नहीं: पैकिंग और सौंपने के मिनट अलग गिनें" },
  unknown: { en: "Not sure, or only partly included", te: "స్పష్టంగా తెలియదు లేదా కొంత మాత్రమే చేర్చాను", hi: "पता नहीं या सिर्फ कुछ समय शामिल है" },
  extra: { en: "Additional packing and handover minutes", te: "ప్యాకింగ్, అందించడానికి అదనపు నిమిషాలు", hi: "पैकिंग और सौंपने के अतिरिक्त मिनट" },
  available: { en: "Minutes you have available for these orders that day", te: "ఆ రోజు ఈ ఆర్డర్లకు మీకు అందుబాటులో ఉన్న నిమిషాలు", hi: "उस दिन इन ऑर्डरों के लिए आपके पास उपलब्ध मिनट" },
  review: { en: "Review this time check", te: "ఈ సమయం లెక్కను చూడండి", hi: "समय की यह गणना देखें" },
  missing: { en: "Enter the needed and available minutes. Enter 0 only if you mean none.", te: "కావాల్సిన, అందుబాటులో ఉన్న నిమిషాలు ఇవ్వండి. ఏమీ లేనప్పుడే 0 ఇవ్వండి.", hi: "ज़रूरी और उपलब्ध मिनट भरें। 0 तभी भरें जब समय बिल्कुल न हो।" },
  overlap: { en: "First check whether packing and handover are fully included or fully separate. Do not count the same time twice.", te: "ప్యాకింగ్, అందించే సమయం పూర్తిగా కలిసిందా లేదా విడిగా ఉందా ముందుగా చూడండి. అదే సమయాన్ని రెండుసార్లు లెక్కించవద్దు.", hi: "पहले जाँचें कि पैकिंग और सौंपने का समय पूरा शामिल है या पूरा अलग। एक ही समय दो बार न गिनें।" },
  invalid: { en: "Use whole minutes from 0 to 1440 for each amount, without units or signs.", te: "ప్రతి మొత్తానికి 0 నుంచి 1440 వరకు పూర్తి నిమిషాలను ఇవ్వండి. పేర్లు లేదా గుర్తులు వద్దు.", hi: "हर मात्रा के लिए 0 से 1440 तक पूरे मिनट भरें, इकाई या चिह्न नहीं।" },
  need: { en: "Minutes needed for the listed orders", te: "జాబితాలోని ఆర్డర్లకు కావాల్సిన నిమిషాలు", hi: "सूची के ऑर्डरों के लिए ज़रूरी मिनट" },
  spare: { en: "Minutes short for these listed orders", te: "జాబితాలోని ఈ ఆర్డర్లకు తక్కువైన నిమిషాలు", hi: "सूची के इन ऑर्डरों के लिए कम पड़ने वाले मिनट" },
  noShortfall: { en: "No time shortfall for these listed orders from the minutes you entered.", te: "మీరు ఇచ్చిన నిమిషాల ప్రకారం జాబితాలోని ఈ ఆర్డర్లకు సమయం తక్కువ కాదు.", hi: "आपके भरे मिनटों के हिसाब से सूची के इन ऑर्डरों के लिए समय कम नहीं पड़ता।" },
  nonAction: { en: "This is a private check, not a schedule, booking or promise. No orders were changed.", te: "ఇది మీ లెక్క కోసం మాత్రమే. షెడ్యూల్, బుకింగ్ లేదా మాట ఇవ్వడం కాదు. ఆర్డర్లు మారలేదు.", hi: "यह सिर्फ निजी जाँच है, समय तय करना, बुकिंग या वादा नहीं। कोई ऑर्डर नहीं बदला।" },
} as const;

type PackingMode = "" | "included" | "separate" | "unknown";
type DayTimeDraft = { scope: object; prep: string; packing: PackingMode; extra: string; available: string;
  result: { issue: "missing" | "overlap" | "invalid" } | DayTimeBasis | null };

function exactDayMinutes(value: string, language: Language): number | null {
  // The existing exact zero-capable digit grammar is used only as a scale of 100.
  if (value.includes(".")) return null;
  const result = exactNumber({ text: value, locale: language }, "rupees");
  if (result.status !== "ok" || result.value > 144000) return null;
  return result.value / 100;
}

function RecordedDayTimeCheck({ day, language, scope, isCurrent, orders }: {
  day: string; language: Language; scope: object; isCurrent: () => boolean; orders:readonly RecordedPrepOrder[];
}) {
  const text = (key: keyof typeof dayTimeCopy) => pickLocalized(language, dayTimeCopy[key]);
  const number = (n: number) => new Intl.NumberFormat(language, {
    useGrouping: false, numberingSystem: language === "te" ? "telu" : language === "hi" ? "deva" : "latn",
  }).format(n);
  const blank = useMemo<DayTimeDraft>(() => ({
    scope, prep: "", packing: "", extra: "", available: "", result: null,
  }), [scope]);
  const [issued, setIssued] = useState<DayTimeDraft | null>(null);
  const draft = issued?.scope === scope ? issued : blank;
  const current = useRef<DayTimeDraft | null>(null);
  useLayoutEffect(() => {
    current.current = blank;
    return () => { current.current = null; };
  }, [blank]);

  function change(parts: Partial<Omit<DayTimeDraft, "scope">>) {
    if (!isCurrent() || current.current !== draft) return;
    const next = { ...draft, result: null, ...parts };
    current.current = next;
    setIssued(next);
  }
  function review() {
    if (!isCurrent() || current.current !== draft) return;
    if (draft.packing === "" || draft.packing === "unknown") return change({ result: { issue: "overlap" } });
    if (!draft.prep || !draft.available || draft.packing === "separate" && !draft.extra) return change({ result: { issue: "missing" } });
    const prep = exactDayMinutes(draft.prep, language);
    const extra = draft.packing === "included" ? 0 : exactDayMinutes(draft.extra, language);
    const available = exactDayMinutes(draft.available, language);
    if (prep === null || extra === null || available === null) return change({ result: { issue: "invalid" } });
    const need = prep + extra;
    change({ result: { need, available, gap: Math.max(0, need - available) } });
  }

  const fieldClass = "min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceSubtle px-3 py-2 text-base text-ink";
  const field = (key: "prep" | "extra" | "available") => <label className="block">{text(key)}
    <input data-testid={"f04-day-time-" + key} className={fieldClass} type="text" inputMode="numeric" autoComplete="off"
      value={draft[key]} onChange={event => change({ [key]: event.currentTarget.value })} />
  </label>;
  return <section data-testid="f04-day-time" className="space-y-2 rounded-xl border border-borderSubtle p-3">
    <h3 className="font-bold">{text("heading")}</h3>
    <p>{text("scope")}</p>
    {field("prep")}
    <label className="block">{text("packing")}
      <select data-testid="f04-day-time-packing" className={fieldClass} value={draft.packing} onChange={event => {
        const packing = event.currentTarget.value;
        if (packing === "" || packing === "included" || packing === "separate" || packing === "unknown") {
          change({ packing, extra: "" });
        }
      }}>
        <option value="">{text("choose")}</option>
        <option value="included">{text("included")}</option>
        <option value="separate">{text("separate")}</option>
        <option value="unknown">{text("unknown")}</option>
      </select>
    </label>
    {draft.packing === "separate" && field("extra")}
    {field("available")}
    <button type="button" data-testid="f04-day-time-review" onClick={review}
      className="min-h-[48px] rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primaryInk">{text("review")}</button>
    {draft.result && ("issue" in draft.result
      ? <p role="status" data-testid="f04-day-time-clarify" data-reason={draft.result.issue}>{text(draft.result.issue)}</p>
      : <div role="status" data-testid="f04-day-time-result" className="rounded-xl bg-surfaceSubtle p-3">
          <p><time dateTime={day}>{day}</time></p>
          <p>{text("need")}: <strong data-testid="f04-day-time-needed">{number(draft.result.need)}</strong></p>
          <p>{text("available")}: {number(draft.result.available)}</p>
          <p>{draft.result.gap ? text("spare") + ": " : text("noShortfall") + " "}
            <strong data-testid="f04-day-time-gap">{number(draft.result.gap)}</strong>
          </p>
          <p>{text("nonAction")}</p>
        </div>)}
    {draft.result && "gap" in draft.result && draft.result.gap>0 &&
      (language==="en"||language==="te"||language==="hi") &&
      <DayOverloadRecovery basis={draft.result} orders={orders} language={language}
        isCurrent={()=>isCurrent()&&current.current===draft} />}
  </section>;
}

const finishedLineCopy = {
  open: { en: "Check finished items for this line", te: "ఈ వస్తువులో సిద్ధంగా ఉన్నవి లెక్కించండి", hi: "इस लाइन का तैयार माल गिनें" },
  manual: { en: "This order line does not give a clear item, unit and whole quantity. For a separate manual check, use Stock below. Nothing is copied there.", te: "ఈ ఆర్డర్ లైనులో వస్తువు, కొలత, పూర్తి సంఖ్య స్పష్టంగా లేవు. వేరుగా లెక్క చూసేందుకు కింద ఉన్న స్టాక్‌ను వాడండి. ఇక్కడి వివరాలు అక్కడికి వెళ్లవు.", hi: "इस लाइन में वस्तु, इकाई और पूरी संख्या साफ़ दर्ज नहीं हैं। अलग से गिनने के लिए नीचे स्टॉक देखें। यहाँ से कुछ भी वहाँ नहीं जाएगा।" },
  line: { en: "Line {line} in listed order {order}", te: "జాబితాలో ఆర్డర్ {order}, లైను {line}", hi: "सूची में ऑर्डर {order}, लाइन {line}" },
  needed: { en: "Needed for this line", te: "ఈ లైనుకు కావాల్సినవి", hi: "इस लाइन के लिए चाहिए" },
  available: { en: "Finished items you counted for this line", te: "ఈ లైను కోసం మీరు లెక్కించిన సిద్ధమైన వస్తువులు", hi: "इस लाइन के लिए आपने जितना तैयार माल गिना" },
  attest: { en: "I counted only this exact finished item in the displayed unit, excluding damaged items and anything already committed elsewhere.", te: "చూపిన కొలతలో ఇదే సిద్ధమైన వస్తువును లెక్కించాను. పాడైనవి, వేరే పనికి ఇప్పటికే కేటాయించినవి చేర్చలేదు.", hi: "मैंने इसी तैयार वस्तु को दिखाई गई इकाई में गिना। खराब या पहले से किसी और काम के लिए रखी वस्तुएँ नहीं जोड़ीं।" },
  review: { en: "Review this count", te: "ఈ లెక్కను చూడండి", hi: "इस गिनती की जाँच करें" },
  close: { en: "Close this count", te: "ఈ లెక్కను మూసేయండి", hi: "यह गिनती बंद करें" },
  missing: { en: "Enter your count. Enter 0 only if none of this item is available for this line.", te: "మీ లెక్క ఇవ్వండి. ఈ లైను కోసం ఈ వస్తువు ఏదీ లేకుంటేనే 0 ఇవ్వండి.", hi: "अपनी गिनती भरें। इस लाइन के लिए कुछ भी उपलब्ध न हो तभी 0 लिखें।" },
  invalid: { en: "Enter a whole count with no decimal, signs or unit text.", te: "పూర్తి సంఖ్య ఇవ్వండి. దశాంశం, గుర్తులు లేదా కొలత మాటలు వద్దు.", hi: "बिना दशमलव, चिह्न या इकाई लिखे पूरी संख्या भरें।" },
  scope: { en: "Confirm the count is for this exact finished item and leaves out damaged and already committed stock.", te: "సిద్ధమైన ఇదే వస్తువును మాత్రమే లెక్కించారని, పాడైనవి లేదా ఇప్పటికే కేటాయించినవి చేర్చలేదని నిర్ధారించండి.", hi: "पक्का करें कि आपने इसी तैयार वस्तु को गिना है और खराब या पहले से तय माल को शामिल नहीं किया।" },
  short: { en: "Short for this line", te: "ఈ లైనుకు ఇంకా తక్కువ ఉన్నవి", hi: "इस लाइन के लिए कमी" },
  enough: { en: "No shortfall for this line from what you counted.", te: "మీ లెక్క ప్రకారం ఈ లైనుకు కొరత లేదు.", hi: "आपकी गिनती के अनुसार इस लाइन के लिए कमी नहीं है।" },
  note: { en: "Private check for this one line only. It does not reserve or update stock, change an order or plan a purchase.", te: "ఇది ఈ ఒక్క లైనుకు మాత్రమే మీ వ్యక్తిగత లెక్క. స్టాక్‌ను కేటాయించదు, మార్చదు; ఆర్డర్‌ను మార్చదు, కొనుగోలును సూచించదు.", hi: "यह सिर्फ इस लाइन की निजी जाँच है। इससे स्टॉक अलग नहीं रखा जाता, न स्टॉक या ऑर्डर बदलता है, न खरीद तय होती है।" },
} as const;

type FinishedLine = Readonly<{
  row: string; version: number; lineIndex: number; listedOrder: number;
  name: string; unit: string; needed: number;
}>;

function finishedLineLabel(value: unknown, max: number): string | null {
  return typeof value === "string" && !!value && value.length <= max && value.trim() === value &&
    /[\p{L}\p{Nd}]/u.test(value) && !/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(value) ? value : null;
}

function recordedFinishedLine(row: RecordedPrepOrder, raw: unknown, lineIndex: number, listedOrder: number): FinishedLine | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const line = raw as Record<string, unknown>;
  if (!["name", "unit", "qty"].every(key => Object.hasOwn(line, key))) return null;
  const name = finishedLineLabel(line.name, 160), unit = finishedLineLabel(line.unit, 40);
  const needed = line.qty;
  // No textual parsing, order unit, inventory, or sibling line may backfill this requirement.
  if (!name || !unit || typeof needed !== "number" || !Number.isSafeInteger(needed) || needed <= 0) return null;
  return { row: row.id, version: row.record_version, lineIndex, listedOrder, name, unit, needed };
}

type FinishedLineDraft = {
  amount: string; attested: boolean;
  result: { issue: "missing" | "invalid" | "scope" } | { count: number; gap: number } | null;
};

function RecordedFinishedLineCheck({ day, line, language, isCurrent, close }: {
  day: string; line: FinishedLine; language: Language; isCurrent: () => boolean; close: () => void;
}) {
  const text = (key: keyof typeof finishedLineCopy) => pickLocalized(language, finishedLineCopy[key]);
  const number = (n: number) => new Intl.NumberFormat(language, {
    useGrouping: false, numberingSystem: language === "te" ? "telu" : language === "hi" ? "deva" : "latn",
  }).format(n);
  const [draft, setDraft] = useState<FinishedLineDraft>({ amount: "", attested: false, result: null });
  const current = useRef<FinishedLineDraft | null>(null);
  const replanVisit = useRef(0);
  useLayoutEffect(() => { current.current = draft; return () => { current.current = null; }; }, [draft]);
  function change(parts: Partial<FinishedLineDraft>) {
    if (!isCurrent() || current.current !== draft) return;
    replanVisit.current += 1;
    const next = { ...draft, result: null, ...parts };
    current.current = next;
    setDraft(next);
  }
  function review() {
    if (!isCurrent() || current.current !== draft) return;
    if (draft.amount === "") return change({ result: { issue: "missing" } });
    // Reuse the strict native-digit grammar's exact zero support without accepting decimals.
    const parsed = exactNumber({ text: draft.amount, locale: language }, "rupees");
    if (draft.amount.includes(".") || parsed.status !== "ok") return change({ result: { issue: "invalid" } });
    if (!draft.attested) return change({ result: { issue: "scope" } });
    const count = parsed.value / 100;
    change({ result: { count, gap: Math.max(0, line.needed - count) } });
  }
  const count = (n: number, id?: string) => <><strong data-testid={id}>{number(n)}</strong> {line.unit}</>;

  return <section data-testid="f04-day-stock-check" className="space-y-2 rounded-xl border border-borderSubtle p-3">
    <h3 className="font-bold">{text("open")}</h3>
    <p>{interpolate(text("line"), { line: number(line.lineIndex + 1), order: number(line.listedOrder) })}</p>
    <p><time dateTime={day}>{day}</time> · <strong data-testid="f04-day-stock-item">{line.name}</strong></p>
    <p>{text("needed")}: {count(line.needed, "f04-day-stock-needed")}</p>
    <label className="block">{text("available")} ({line.unit})
      <input type="text" data-testid="f04-day-stock-count" inputMode="numeric" autoComplete="off" maxLength={32}
        className="block min-h-[48px] w-full rounded-xl border px-3" value={draft.amount}
        onChange={e => change({ amount: e.currentTarget.value, attested: false })} />
    </label>
    <label className="flex min-h-[48px] items-center gap-2">
      <input type="checkbox" data-testid="f04-day-stock-attest" checked={draft.attested}
        onChange={e => change({ attested: e.currentTarget.checked })} />
      {text("attest")}
    </label>
    <div className="flex flex-wrap gap-2">
      <button type="button" data-testid="f04-day-stock-review" onClick={review}
        className="min-h-[48px] rounded-xl bg-primary px-4 font-bold text-primaryInk">{text("review")}</button>
      <button type="button" data-testid="f04-day-stock-close" onClick={close}
        className="min-h-[48px] rounded-xl border px-3">{text("close")}</button>
    </div>
    {draft.result && ("issue" in draft.result
      ? <p data-testid="f04-day-stock-clarify" data-reason={draft.result.issue} role="status">{text(draft.result.issue)}</p>
      : <div data-testid="f04-day-stock-result" role="status" className="rounded-xl bg-surfaceSubtle p-3">
          <p>{text("available")}: {count(draft.result.count, "f04-day-stock-counted")}</p>
          <p>{draft.result.gap > 0 ? text("short") + ": " : text("enough") + " "}
            {count(draft.result.gap, "f04-day-stock-gap")}
          </p>
          <p>{text("note")}</p>
        </div>)}
    {draft.result && "gap" in draft.result && draft.result.gap > 0 && <LineReplan key={replanVisit.current}
      gap={draft.result.gap} counted={draft.result.count} unit={line.unit} language={language} day={day}
      validateLaterDay={v => v.length === 10 && recordedCivilDay(v) === v && v > day}
      isCurrent={() => isCurrent() && current.current === draft} />}
  </section>;
}

export function RecordedDayPrep({ rows, duplicateIds, language, isCurrentRead, dates }: {
  rows: RecordedPrepOrder[]; duplicateIds: ReadonlySet<string>; language: Language; isCurrentRead: () => boolean;
  dates?:{days:readonly string[];choose:string;blank:string;noMatch:string};
}) {
  const [selection, setSelection] = useState<{ day: string } | null>(null);
  const [picked, setPicked] = useState<{ dateVisit: object; line: FinishedLine; revision: number } | null>(null);
  const nextLineRevision = useRef(0);
  const visit = useMemo(() => ({}), [selection, rows, language]);
  const activePick = picked?.dateVisit === visit ? picked : null;
  const lineVisit = useMemo(() => ({}), [activePick, visit]);
  const currentLine = useRef<object | null>(null);
  useLayoutEffect(() => {
    currentLine.current = lineVisit;
    return () => { currentLine.current = null; };
  }, [lineVisit]);
  const current = useRef<object | null>(null);
  useLayoutEffect(() => { current.current = visit; return () => { current.current = null; }; }, [visit]);
  const day = recordedCivilDay(selection?.day);
  const isCurrentSelection = () => current.current === visit && isCurrentRead();
  const isCurrentLine = () => isCurrentSelection() && currentLine.current === lineVisit;
  const sameRecord = (line: FinishedLine) => {
    const row = rows.find(candidate => candidate.id === line.row);
    if (!day || !row || row.status !== "confirmed" || recordedCivilDay(row.scheduled_for) !== day ||
        duplicateIds.has(row.id) || row.record_version !== line.version || !Array.isArray(row.items)) return false;
    const current = recordedFinishedLine(row, row.items[line.lineIndex], line.lineIndex, line.listedOrder);
    return current?.name === line.name && current.unit === line.unit && current.needed === line.needed;
  };
  const pick = (line: FinishedLine | null) => {
    if (!isCurrentLine() || line && !sameRecord(line)) return;
    if (line && activePick?.line.row === line.row && activePick.line.version === line.version &&
        activePick.line.lineIndex === line.lineIndex && sameRecord(activePick.line)) return;
    currentLine.current = null;
    setPicked(line ? { dateVisit: visit, line, revision: ++nextLineRevision.current } : null);
  };
  const change = (next: { day: string } | null) => {
    if (!isCurrentSelection()) return;
    current.current = null;
    currentLine.current = null;
    setPicked(null);
    setSelection(next);
  };
  const copy = (key: keyof typeof dayPrepCopy) => pickLocalized(language, dayPrepCopy[key]);
  const finished = (key: keyof typeof finishedLineCopy) => pickLocalized(language, finishedLineCopy[key]);
  const clean = (value: unknown) => typeof value === "string" && value.trim() ? value.trim() : null;
  if (!selection) return <button type="button" className="min-h-[48px] rounded-xl border px-3.5 text-sm font-bold"
    data-testid="f04-day-open" onClick={() => change({ day: "" })}>{copy("open")}</button>;
  const matched: RecordedPrepOrder[] = [];
  let unassigned = 0, unclear = 0;
  if (day) for (const row of rows) {
    if (row.status !== "confirmed") continue;
    if (!clean(row.id) || !Number.isSafeInteger(row.record_version) || row.record_version < 1 || duplicateIds.has(row.id)) {
      unclear++; continue;
    }
    const recorded = recordedCivilDay(row.scheduled_for);
    if (!recorded) unassigned++; else if (recorded === day) matched.push(row);
  }
  return <section className="space-y-3 rounded-xl border border-borderSubtle p-3" aria-label={copy("open")}>
    <p>{copy("note")}</p>
    {dates&&<label className="block font-bold">{dates.choose}<select className="min-h-[48px] rounded-xl border px-3" data-testid="owner-handover-dates"
      value={dates.days.includes(selection.day)?selection.day:""} onChange={e=>{const v=e.currentTarget.value;if(v===""||dates.days.includes(v))change({day:v});}}>
      <option value="">{dates.blank}</option>{dates.days.map(d=><option key={d} value={d}>{d}</option>)}</select></label>}
    <label className="block font-bold">{copy("day")} <input type="date" value={selection.day} data-testid="f04-day-date"
      className="min-h-[48px] rounded-xl border px-3" onChange={event => change({ day: event.currentTarget.value })} /></label>
    {day && <>
      <p className="font-bold">{copy("count")}: {matched.length}</p>
      {dates&&!matched.length&&<p data-testid="owner-handover-no-match">{dates.noMatch}</p>}
      {unassigned > 0 && <p>{copy("unassigned")}: {unassigned}</p>}
      {unclear > 0 && <p>{copy("unclear")}: {unclear}</p>}
      {matched.map((row, i) => <article key={row.id} className="space-y-1 rounded-xl border p-3">
        <h3 className="font-bold">{copy("order")} {i+1}{clean(row.customer_label) ? ": " + clean(row.customer_label) : ""}</h3>
        {clean(row.unit_label) && <p>{copy("orderUnit")}: {clean(row.unit_label)}</p>}
        {Array.isArray(row.items) && row.items.length ? <ul className="list-disc pl-5">
          {row.items.map((raw, j) => {
            const line = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
            const name = clean(line.name), unit = clean(line.unit), q = line.qty;
            const valid = typeof q === "number" && Number.isSafeInteger(q) && q > 0;
            const eligible = recordedFinishedLine(row, raw, j, i + 1);
            const selected = eligible && activePick?.line.row === eligible.row &&
              activePick.line.version === eligible.version && activePick.line.lineIndex === j;
            return <li key={j}>
              {name ?? copy("item")}: {valid && name ? q : copy("qty")}{unit ? " · " + unit : " · " + copy("unit")}
              {eligible ? <button type="button" data-testid="f04-day-stock-select"
                aria-pressed={!!selected} className="ml-2 min-h-[48px] rounded-xl border px-3"
                onClick={() => pick(eligible)}>{finished("open")}</button>
                : <p data-testid="f04-day-stock-manual" className="text-sm text-inkMuted">{finished("manual")}</p>}
            </li>;
          })}
        </ul> : <>
          <p>{copy("lines")}</p>
          <p data-testid="f04-day-stock-manual" className="text-sm text-inkMuted">{finished("manual")}</p>
        </>}
      </article>)}
      {activePick && sameRecord(activePick.line) && <RecordedFinishedLineCheck key={activePick.revision}
        day={day} line={activePick.line} language={language}
        isCurrent={() => isCurrentLine() && sameRecord(activePick.line)} close={() => pick(null)} />}
      {matched.length > 0 && <RecordedDayTimeCheck day={day} language={language} scope={visit} isCurrent={isCurrentSelection} orders={matched} />}
    </>}
    <button type="button" data-testid="f04-day-close" className="min-h-[48px] rounded-xl border px-3.5" onClick={() => change(null)}>{copy("close")}</button>
  </section>;
}

