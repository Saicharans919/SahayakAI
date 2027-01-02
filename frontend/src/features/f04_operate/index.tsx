import { MaterialLineCheck } from "./MaterialLineCheck";
import type { LinkedMaterialTarget } from "./material-line-review";
import {nextFounderActionDay} from "../../api/client";
import {RecordedDailyActions} from "./RecordedDailyActions";
import {debtCopy,PrivateReceiptCheck} from "./private-receipt-check";
import {recordedSchedule} from "./recorded-operation-date";
import {
  ListChecks,
  Mic,
  Boxes,
  Store,
  Wallet,
} from "lucide-react";
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import {
  apiClient,
  type DailyActionItem,
  type DomainPackConfig,
  type OrderResponse,
} from "../../api/client";
import { formatApiError } from "../../api/requestPolicy";
import { useSession } from "../../app/SessionProvider";
import { ListenPill } from "../../components/ListenPill";
import type { Language, TranslationBundle } from "../../i18n";
import { formatInr, humanizeOrderStatus } from "../../i18n/humanize";
import { interpolate, pickLocalized } from "../../i18n/localize";
import { exactNumber, formatPaise } from "../../i18n/localNumbers";
import { flushPendingOperations } from "../../offline/syncWorker";
import { PublicStorefrontShell } from "../storefront";
import { RecordedDayPrep } from "./recorded-day-prep";

// Only the internal build switch can construct the lazy preview.
const CustomerOfferPreview = import.meta.env.VITE_ENABLE_CUSTOMER_OFFER_PREVIEW === "true"
  ? lazy(() => import("./customer-offer"))
  : null;

const RepeatCustomerReviewPreview = import.meta.env.VITE_ENABLE_REPEAT_CUSTOMER_REVIEW_PREVIEW === "true"
  ? lazy(() => import("../repeat_customer_review"))
  : null;

interface F04OperateProps {
  t: TranslationBundle;
  language: Language;
  silentMode?: boolean;
  hideAmounts?: boolean;
  privateCustomerOfferSlot?: boolean;
  privateRepeatCustomerReviewSlot?: boolean;
  authTestRecords?: boolean;
  stockOnly?: boolean;
  initialLinkedMaterial?: LinkedMaterialTarget;
  authToken: string | null;
  founderName?: string;
  domainPack: DomainPackConfig;
  sliceFlags: Record<string, boolean>;
  onPendingSyncChange: (count: number) => void;
  onOpenEntryModal?: () => void;
  onCaptionUpdate?: (caption: string) => void;
}

const moneyIntentCopy = {
  title: { en: "Check what happened with the money", te: "డబ్బు విషయంలో ఏం జరిగిందో చూసుకోండి", hi: "पैसे के बारे में क्या हुआ, जाँचें" },
  private: { en: "This is a private check. Nothing here is sent, saved or added to the ledger.", te: "ఇది మీ కోసం మాత్రమే. ఇక్కడ రాసింది పంపించము, దాచము, లెక్కల్లో చేర్చము.", hi: "यह जाँच सिर्फ आपके लिए है। यहाँ की बात न भेजी जाएगी, न सहेजी जाएगी, न खाते में जुड़ेगी।" },
  note: { en: "Your own words (optional)", te: "మీ మాటల్లో (రాయాలనుకుంటే)", hi: "अपने शब्दों में (चाहें तो)" },
  noteHint: { en: "Your words stay as typed. Enter the amount separately. Please leave out names or contact details.", te: "మీ మాటలు రాసినట్టే ఉంటాయి. మొత్తాన్ని విడిగా రాయండి. పేర్లు, ఫోన్ నంబర్లు రాయకండి.", hi: "आपके शब्द वैसे ही रहेंगे। रकम अलग से लिखें। नाम या संपर्क की जानकारी न लिखें।" },
  noteLong: { en: "Shorten your note to 180 characters or less, or leave it blank.", te: "మీ మాటలను 180 అక్షరాలకు తగ్గించండి లేదా ఖాళీగా వదలండి.", hi: "अपनी बात 180 अक्षरों तक रखें या खाली छोड़ दें।" },
  choose: { en: "Choose what happened", te: "ఏం జరిగిందో ఎంచుకోండి", hi: "क्या हुआ, चुनें" },
  paid: { en: "I paid", te: "నేను చెల్లించాను", hi: "मैंने पैसे दिए" },
  received: { en: "I received money", te: "నాకు డబ్బు అందింది", hi: "मुझे पैसे मिले" },
  owed: { en: "I delivered, but the customer still owes me", te: "నేను ఇచ్చేశాను, కానీ కస్టమర్ ఇంకా డబ్బు ఇవ్వాలి", hi: "मैंने सामान या काम दे दिया, लेकिन ग्राहक से पैसे बाकी हैं" },
  planned: { en: "Only planned; nothing to record", te: "అనుకున్నాను మాత్రమే; లెక్కల్లో రాయాల్సింది ఏమీ లేదు", hi: "सिर्फ सोचा है; दर्ज करने को कुछ नहीं है" },
  unknown: { en: "I'm not sure what happened", te: "ఏం జరిగిందో నాకు ఖచ్చితంగా తెలియదు", hi: "पक्का नहीं कि क्या हुआ" },
  paidAmount: { en: "Amount you paid (₹)", te: "మీరు చెల్లించిన మొత్తం (₹)", hi: "आपने कितने पैसे दिए (₹)" },
  receivedAmount: { en: "Amount you actually received (₹)", te: "మీకు నిజంగా అందిన మొత్తం (₹)", hi: "आपको कितने पैसे सच में मिले (₹)" },
  owedAmount: { en: "Amount still unpaid for what you delivered (₹)", te: "ఇచ్చిన దానికి ఇంకా అందాల్సిన మొత్తం (₹)", hi: "जो दे चुके हैं, उसके कितने पैसे बाकी हैं (₹)" },
  review: { en: "Review what I entered", te: "నేను రాసిన వివరాలు చూసుకోండి", hi: "मैंने जो लिखा, उसकी जाँच करें" },
  clear: { en: "Clear this check", te: "ఈ వివరాలు తొలగించండి", hi: "यह जाँच साफ़ करें" },
  reviewed: { en: "Your private readback", te: "మీరు చెప్పిన వివరాలు", hi: "आपने जो बताया" },
  missingIntent: { en: "Choose what happened first. Your words do not select an answer.", te: "ముందు ఏం జరిగిందో ఎంచుకోండి. మీ మాటలను బట్టి సమాధానం ఎంచుకోము.", hi: "पहले चुनें कि क्या हुआ। आपके लिखे शब्दों से जवाब नहीं चुना जाएगा।" },
  missingAmount: { en: "Enter the exact amount for the option you chose.", te: "మీరు ఎంచుకున్న దానికి సరైన మొత్తాన్ని రాయండి.", hi: "जो चुना है, उसकी सही रकम लिखें।" },
  invalidAmount: { en: "Enter an amount greater than zero, with up to two decimal places.", te: "సున్నా కంటే ఎక్కువ మొత్తం రాయండి. చుక్క తర్వాత రెండు అంకెల వరకు రాయొచ్చు.", hi: "शून्य से बड़ी रकम लिखें। दशमलव के बाद दो अंक तक लिख सकते हैं।" },
  notReceived: { en: "This amount is still owed. It is not money received.", te: "ఇది ఇంకా అందాల్సిన మొత్తం. మీకు అందిన డబ్బు కాదు.", hi: "यह रकम बाकी है। यह आपको मिली हुई रकम नहीं है।" },
  plannedNext: { en: "Keep this as a plan. Do not record it as money paid, received or owed.", te: "దీన్ని ప్రణాళికగానే ఉంచండి. చెల్లించినట్లు, అందినట్లు లేదా బాకీగా రాయకండి.", hi: "इसे योजना ही रहने दें। इसे दिए, मिले या बाकी पैसे के रूप में दर्ज न करें।" },
  unknownNext: { en: "Check what happened before recording anything.", te: "లెక్కల్లో రాసే ముందు ఏం జరిగిందో చూసుకోండి.", hi: "कुछ दर्ज करने से पहले देख लें कि क्या हुआ।" },
  ledger: { en: "To record it separately, open {business} → {ledger}. This check does not move any details there or change an existing draft.", te: "విడిగా నమోదు చేయాలంటే {business} → {ledger} తెరవండి. ఈ వివరాలు అక్కడికి వెళ్లవు. ఇప్పటికే రాసుకున్న వివరాలు మారవు.", hi: "अलग से दर्ज करने के लिए {business} → {ledger} खोलें। इस जाँच की जानकारी वहाँ नहीं जाएगी और पुराना ड्राफ़्ट नहीं बदलेगा।" },
} as const;
const moneyIntents = ["paid", "received", "owed", "planned", "unknown"] as const;
type MoneyIntent = typeof moneyIntents[number];
const amountLabels = { paid: "paidAmount", received: "receivedAmount", owed: "owedAmount" } as const;
type MoneyIntentCheck = {
  note: string; intent: MoneyIntent | ""; amount: string;
  result: null | { issue: "missingIntent" | "missingAmount" | "invalidAmount" | "noteLong" } | { paise: number | null };
};
const blankMoneyIntent = (): MoneyIntentCheck => ({ note: "", intent: "", amount: "", result: null });
const isMoneyDirection = (choice: MoneyIntent | ""): choice is keyof typeof amountLabels =>
  choice === "paid" || choice === "received" || choice === "owed";

function RecordedMoneyIntent({ t, language, canRecord }: { t: TranslationBundle; language: Language; canRecord: boolean }) {
  const label = (key: keyof typeof moneyIntentCopy) => pickLocalized(language, moneyIntentCopy[key]);
  const [draft, setDraft] = useState(blankMoneyIntent);
  const active = useRef(false);
  const current = useRef(draft);
  useLayoutEffect(() => {
    active.current = true;
    const forget = () => {
      if (!active.current) return;
      const next = blankMoneyIntent();
      current.current = next;
      setDraft(next);
    };
    // Browser history restoration is not a fresh confirmation of the private check.
    window.addEventListener("pagehide", forget);
    return () => {
      active.current = false;
      window.removeEventListener("pagehide", forget);
    };
  }, []);

  function change(parts: Partial<MoneyIntentCheck>) {
    if (!active.current || current.current !== draft) return;
    const next = { ...draft, result: null, ...parts };
    current.current = next;
    setDraft(next);
  }
  function review() {
    if (draft.note.length > 180) return change({ result: { issue: "noteLong" } });
    if (!draft.intent) return change({ result: { issue: "missingIntent" } });
    if (!isMoneyDirection(draft.intent)) return change({ result: { paise: null } });
    const parsed = exactNumber({ text: draft.amount, locale: language }, "rupees");
    if (parsed.status === "missing") return change({ result: { issue: "missingAmount" } });
    if (parsed.status !== "ok" || parsed.value <= 0) return change({ result: { issue: "invalidAmount" } });
    change({ result: { paise: parsed.value } });
  }
  const field = "min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceSubtle px-3 py-2 text-base text-ink";
  const result = draft.result;
  return <div data-testid="f04-money-intent" className="space-y-3">
    <p>{label("private")}</p>
    <label className="block">{label("note")}
      <input data-testid="f04-money-note" className={field} type="text" value={draft.note} autoComplete="off"
        spellCheck={false} aria-describedby="f04-money-note-hint" onChange={event => change({ note: event.currentTarget.value })} />
    </label>
    <p className="text-sm text-inkMuted" id="f04-money-note-hint">{label("noteHint")}</p>
    <label className="block">{label("choose")}
      <select data-testid="f04-money-direction" className={field} value={draft.intent} onChange={event => {
        const value = event.currentTarget.value;
        const intent = moneyIntents.find(option => option === value) ?? "";
        if (intent !== draft.intent) change({ intent, amount: "" });
      }}>
        <option value="">{label("choose")}</option>
        {moneyIntents.map(intent => <option key={intent} value={intent}>{label(intent)}</option>)}
      </select>
    </label>
    {isMoneyDirection(draft.intent) && <label className="block">{label(amountLabels[draft.intent])}
      <input data-testid="f04-money-amount" className={field} type="text" inputMode="decimal" autoComplete="off"
        value={draft.amount} onChange={event => change({ amount: event.currentTarget.value })} />
    </label>}
    <div className="flex flex-wrap gap-2">
      <button type="button" data-testid="f04-money-review" onClick={review}
        className="min-h-[48px] rounded-xl bg-primary px-4 py-2 font-bold text-primaryInk">{label("review")}</button>
      <button type="button" data-testid="f04-money-clear" onClick={() => change(blankMoneyIntent())}
        className="min-h-[48px] rounded-xl border border-borderStrong px-4 py-2 font-bold text-ink">{label("clear")}</button>
    </div>
    {result && "issue" in result && <p role="status" data-testid="f04-money-clarify" data-reason={result.issue}>
      {label(result.issue)}
    </p>}
    {result && "paise" in result && draft.intent && <div role="status" data-testid="f04-money-readback"
      className="space-y-1 rounded-xl border border-borderSubtle bg-surfaceSubtle p-3">
      <h3 className="font-bold">{label("reviewed")}</h3>
      <p data-testid="f04-money-reviewed-direction">{label(draft.intent)}</p>
      {draft.note && <p data-testid="f04-money-reviewed-note" className="whitespace-pre-wrap break-words text-inkMuted">{draft.note}</p>}
      {result.paise !== null && <p data-testid="f04-money-reviewed-amount" data-amount="true">{formatPaise(result.paise, language)}</p>}
      {draft.intent === "owed" && <p>{label("notReceived")}</p>}
      {draft.intent === "planned" && <p>{label("plannedNext")}</p>}
      {draft.intent === "unknown" && <p>{label("unknownNext")}</p>}
      {result.paise !== null && canRecord && <p data-testid="f04-money-ledger-direction">
        {interpolate(label("ledger"), { business: t.navMyBusiness, ledger: t.myBusiness.tabLedger })}
      </p>}
    </div>}
  </div>;
}

type ReadResult<T> = { status: "loading" | "unavailable" } | { status: "ready"; data: T };

const operatingCopy = {
  actions: { en: "Your dated actions", te: "తేదీల వారీగా మీ పనులు", hi: "तारीख के हिसाब से आपके काम" },
  loading: { en: "Loading…", te: "తెస్తున్నాం…", hi: "जानकारी आ रही है…" },
  unavailable: { en: "Couldn’t load this information.", te: "ఈ వివరాలు రాలేదు.", hi: "यह जानकारी नहीं मिल सकी।" },
  practice: { en: "Practice only. This changes the example, not business records.", te: "ఇది సాధన మాత్రమే. ఉదాహరణ మాత్రమే మారుతుంది, మీ వ్యాపార లెక్కలు మారవు.", hi: "यह सिर्फ़ अभ्यास है। सिर्फ़ उदाहरण बदलेगा, कारोबार का रिकॉर्ड नहीं।" },
} as const;

const stockCopy = {
  heading: { en: "Check one material", te: "ఒక సరుకు లెక్క చూద్దాం", hi: "एक सामान का हिसाब देखें" },
  recorded: { en: "Last recorded on hand", te: "చివరిసారి రాసిన నిల్వ", hi: "पिछली बार दर्ज स्टॉक" },
  countedNote: { en: "The record is not a count of what you can use now.", te: "ఇది పాత లెక్క. ఇప్పుడు ఉన్న సరుకు లెక్క కాదు.", hi: "यह पुराना हिसाब है, आज गिना हुआ स्टॉक नहीं।" },
  loading: { en: "Loading recorded materials.", te: "సేవ్ చేసిన సరుకు లెక్కలు చూస్తున్నాం.", hi: "सेव किए स्टॉक का हिसाब देख रहे हैं।" },
  unavailable: { en: "Recorded materials are unavailable.", te: "సరుకు పాత లెక్కలు చూడలేకపోయాం.", hi: "स्टॉक का दर्ज हिसाब नहीं देख पाए।" },
  noRows: { en: "No materials with a clear name and unit were found.", te: "పేరు, కొలత రెండూ ఉన్న సరుకు కనిపించలేదు.", hi: "नाम और माप दोनों वाला सामान नहीं मिला।" },
  skipped: { en: "Some records need a name, unit or record check before use.", te: "కొన్ని పాత లెక్కల్లో పేరు లేదా కొలత మళ్లీ చూడాలి.", hi: "कुछ पुराने रिकॉर्ड में नाम या माप फिर जाँचना है।" },
  unknown: { en: "Not recorded clearly", te: "పాత లెక్కలో స్పష్టంగా లేదు", hi: "पुराने हिसाब में साफ़ नहीं" },
  practice: { en: "Fictional practice only. These are not your materials.", te: "ఇది ఊహించి చూసే సాధన. మీ నిజమైన సరుకు కాదు.", hi: "यह बनाया हुआ उदाहरण है, आपका असली स्टॉक नहीं।" },
  example: { en: "Thread", te: "దారం", hi: "धागा" },
  exampleUnit: { en: "spools", te: "కండెలు", hi: "रील" },
  masked: { en: "Material details are hidden.", te: "సరుకు వివరాలు కనిపించకుండా ఉన్నాయి.", hi: "सामान की जानकारी छिपी है।" },
  choose: { en: "Choose a material and its unit", te: "ఏ సరుకు? దాన్ని ఏ కొలతలో లెక్కిస్తారు?", hi: "कौन सा सामान और किस माप में?" },
  none: { en: "Choose one", te: "ఒకటి ఎంచుకోండి", hi: "एक चुनें" },
  needed: { en: "Amount needed", te: "ఎంత సరుకు కావాలి?", hi: "कितना सामान चाहिए?" },
  usable: { en: "Amount you counted as usable now", te: "ఇప్పుడు వాడగలిగేది ఎంత లెక్కపెట్టారు?", hi: "आज गिना हुआ इस्तेमाल लायक सामान कितना है?" },
  attest: { en: "Both amounts use the selected unit. I left out stock already set aside, damaged, or not counted.", te: "రెండు లెక్కలూ ఒకే కొలతలో ఉన్నాయి. వేరే పనికి పక్కన పెట్టినవి, పాడైనవి, లెక్కించనివి తీసేశాను.", hi: "दोनों रकम एक ही माप में हैं। अलग रखा, खराब और न गिना सामान निकाल दिया है।" },
  review: { en: "Review the difference", te: "ఎంత తక్కువ ఉందో చూడండి", hi: "कितना कम है, देखें" },
  missing: { en: "Enter both amounts. If you counted none, enter 0.", te: "రెండు లెక్కలూ రాయండి. ఏమీ లేదని లెక్కలో తేలితేనే 0 రాయండి.", hi: "दोनों मात्रा लिखें। गिनने पर कुछ नहीं मिला तभी 0 लिखें।" },
  invalid: { en: "Enter numbers in the selected unit, without a sign or unit text, with up to 3 decimal places.", te: "ఎంచుకున్న కొలతలో అంకెలే రాయండి. దశాంశం తర్వాత మూడు అంకెల వరకు.", hi: "चुने हुए माप में सिर्फ़ संख्या लिखें। दशमलव के बाद अधिकतम तीन अंक।" },
  check: { en: "Confirm the unit and what you counted first.", te: "కొలత, వాడగల సరుకు లెక్క సరిగ్గా ఉందో చూడండి.", hi: "पहले माप और इस्तेमाल लायक गिने स्टॉक की पुष्टि करें।" },
  gap: { en: "Short by", te: "ఇంకా కావాల్సింది", hi: "इतना कम है" },
  enough: { en: "No shortfall for what you entered.", te: "మీరు రాసిన లెక్క ప్రకారం కొరత లేదు.", hi: "आपकी लिखी मात्रा के हिसाब से कमी नहीं है।" },
  local: { en: "This compares only this material. It saves nothing and does not tell you to buy.", te: "ఈ లెక్క సేవ్ కాదు, సరుకు మారదు. కొనమని అనుమతి కాదు.", hi: "इस जाँच से कुछ सेव या स्टॉक नहीं बदलता। यह खरीद की मंज़ूरी नहीं।" },
} as const;

type RecordedMaterial = { id: string; name: string; unit: string; recorded: number | null; version:number };
const noMaterials: RecordedMaterial[] = [];
// Nonnegative integer thousandths, matching the inventory quantity precision, never money.
function stockQuantity(text: unknown, language: Language): number | null {
  if (typeof text !== "string" || text.length > 20) return null;
  const zero = language === "te" ? 0x0c66 : language === "hi" ? 0x0966 : 0x30;
  if (zero !== 0x30 && /[0-9]/u.test(text) &&
      [...text].some(c => c.charCodeAt(0) >= zero && c.charCodeAt(0) <= zero + 9)) return null;
  const ascii = [...text].map(c => {
    const digit = c.charCodeAt(0) - zero;
    return digit >= 0 && digit <= 9 ? String(digit) : c;
  }).join("");
  const match = /^(\d{1,9})(?:\.(\d{1,3}))?$/u.exec(ascii);
  if (!match || match[0] !== ascii) return null;
  return Number(match[1]) * 1000 + Number((match[2] ?? "").padEnd(3, "0"));
}

function stockDisplay(value: number, language: Language): string {
  // Format integer thousandths without reinterpreting the decimal input.
  const fraction = String(value % 1000).padStart(3, "0").replace(/0+$/u, "");
  const ascii = String(Math.floor(value / 1000)) + (fraction ? "." + fraction : "");
  const zero = language === "te" ? 0x0c66 : language === "hi" ? 0x0966 : 0x30;
  return ascii.replace(/[0-9]/gu, digit => String.fromCharCode(zero + Number(digit)));
}

function recordedMaterials(input: unknown): { rows: RecordedMaterial[]; skipped: boolean } | null {
  if (!Array.isArray(input)) return null;
  const ids = new Map<string, number>();
  for (const row of input) {
    if (row && typeof row === "object" && typeof row.id === "string") {
      ids.set(row.id, (ids.get(row.id) ?? 0) + 1);
    }
  }
  const named = new Map<string, number>();
  const result: RecordedMaterial[] = [];
  for (const row of input) {
    if (!row || typeof row !== "object" || typeof row.id !== "string" ||
        !/^[a-zA-Z0-9_-]{1,80}$/u.test(row.id) || ids.get(row.id) !== 1 ||
        !Number.isSafeInteger(row.record_version) || row.record_version < 1 ||
        typeof row.ingredient_name !== "string" || !row.ingredient_name.trim() ||
        row.ingredient_name.length > 120 || /[\p{Cc}\p{Cf}]/u.test(row.ingredient_name) ||
        typeof row.unit !== "string" || !/^[\p{L}][\p{L}\p{M}\p{N}]*(?:[ -][\p{L}\p{M}\p{N}]+)*$/u.test(row.unit) ||
        row.unit.length > 30) continue;
    const name = row.ingredient_name.trim();
    const key = JSON.stringify([name, row.unit]);
    named.set(key, (named.get(key) ?? 0) + 1);
    result.push({ id: row.id, name, version:row.record_version, unit: row.unit, recorded: stockQuantity(row.stock_on_hand, "en") });
  }
  // Indistinguishable or repeated records cannot be chosen or pooled.
  const rows = result.filter(row => named.get(JSON.stringify([row.name, row.unit])) === 1);
  return { rows, skipped: rows.length !== input.length };
}

type StockDraft = {
  scope: object;
  selected: string;
  needed: string;
  usable: string;
  attested: boolean;
  result: { gap: number } | { issue: "missing" | "invalid" | "check" } | null;
};

function StockCheck({ token, practice, language, orders, currentOrders, initialLinkedMaterial }: { token: string | null; practice: boolean; language: Language; orders:readonly OrderResponse[]|null;currentOrders:()=>boolean;initialLinkedMaterial?:LinkedMaterialTarget }) {
  const text = (key: keyof typeof stockCopy) => pickLocalized(language, stockCopy[key]);
  const [inventoryRevision,setInventoryRevision]=useState(0);
  const lease = useMemo(() => ({}), [token, practice, language,inventoryRevision]);
  const live = useRef<object | null>(null);
  const [read, setRead] = useState<{ lease: object; data: ReturnType<typeof recordedMaterials> }>();
  useLayoutEffect(()=>{if(import.meta.env.VITE_RENDER_READ_ONLY_STAGING!=="true"||!token||practice)return;const retire=()=>{live.current=null;setRead(undefined);setInventoryRevision(n=>n+1)};window.addEventListener("sahayak:fictional-inventory-changed",retire);return()=>window.removeEventListener("sahayak:fictional-inventory-changed",retire)},[token,practice]);
  const sample = useMemo<RecordedMaterial[]>(() => [{
    id: "practice-thread", version:1, name: pickLocalized(language, stockCopy.example), unit: pickLocalized(language, stockCopy.exampleUnit), recorded: 2000,
  }], [language]);
  const currentRead = read?.lease === lease ? read : null;
  const materialRows = practice ? sample : currentRead?.data?.rows ?? noMaterials;
  const blank = useMemo<StockDraft>(() => ({
    scope: {}, selected: "", needed: "", usable: "", attested: false, result: null,
  }), [lease, materialRows]);
  const [issued, setIssued] = useState<StockDraft | null>(null);
  const draft = issued?.scope === blank.scope ? issued : blank;
  const current = useRef<StockDraft | null>(null);
  useLayoutEffect(() => {
    live.current = lease;
    return () => { if (live.current === lease) live.current = null; };
  }, [lease]);
  useLayoutEffect(() => {
    current.current = blank;
    return () => { current.current = null; };
  }, [blank]);
  useEffect(() => {
    if (!token || practice || live.current !== lease) return;
    let accepted = true;
    void (async () => {
      try {
        const response = await apiClient.listInventory(token);
        if (accepted && live.current === lease) setRead({ lease, data: recordedMaterials(response) });
      } catch {
        if (accepted && live.current === lease) setRead({ lease, data: null });
      }
    })();
    return () => { accepted = false; };
  }, [token, lease, practice]);

  const selected = materialRows.find(row => row.id === draft.selected);
  function change(changes: Partial<Omit<StockDraft, "scope">>) {
    if (live.current !== lease || current.current !== draft) return;
    const next = { ...draft, result: null, ...changes };
    current.current = next;
    setIssued(next);
  }
  function review() {
    if (!selected || live.current !== lease || current.current !== draft) return;
    const needed = stockQuantity(draft.needed, language);
    const usable = stockQuantity(draft.usable, language);
    if (!draft.needed || !draft.usable) return change({ result: { issue: "missing" } });
    if (needed === null || usable === null) return change({ result: { issue: "invalid" } });
    if (!draft.attested) return change({ result: { issue: "check" } });
    change({ result: { gap: Math.max(needed - usable, 0) } });
  }

  if(initialLinkedMaterial){
    const directAllowed=import.meta.env.VITE_RENDER_AUTH_TEST!=="true"&&import.meta.env.VITE_RENDER_READ_ONLY_STAGING!=="true";
    return <div data-testid="linked-material-route" className="space-y-3 text-sm">
      {directAllowed&&!practice&&token&&orders&&currentRead?.data?<MaterialLineCheck token={token}
        language={language==="te"||language==="hi"?language:"en"} materials={materialRows} orders={orders}
        initialLinkedMaterial={initialLinkedMaterial} current={()=>live.current===lease&&currentOrders()}/>:
        <p role="status">{pickLocalized(language,{en:"Checking the current linked order line and your recorded materials. If either cannot be verified, return to the saved plan and refresh.",te:"కలిపిన ఆర్డర్ వస్తువు, మీ ఖాతా సరుకు లెక్క చూస్తున్నాం. నిర్ధారణ కాకపోతే సేవ్ చేసిన ప్లాన్‌కు తిరిగి వెళ్లి మళ్లీ చూడండి.",hi:"जुड़े ऑर्डर की चीज़ और दर्ज सामान जाँच रहे हैं। पुष्टि न हो तो सेव किए प्लान में लौटकर फिर देखें।"})}</p>}
    </div>;
  }
  const fieldStyle = "min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceSubtle px-3 py-2 text-base text-ink";
  return <div className="space-y-3 text-sm">
    <p>{text(practice ? "practice" : "countedNote")}</p>
    {currentRead?.data?.skipped && <p role="status">{text("skipped")}</p>}
    {!materialRows.length ? <p role="status">{text(!currentRead ? "loading" : currentRead.data ? "noRows" : "unavailable")}</p> : <>
      <ul data-testid="f04-stock-records" className="space-y-1">
        {materialRows.map(row => <li key={row.id} className="rounded-xl bg-surfaceSubtle px-3 py-2">
          <strong>{row.name} ({row.unit})</strong><br />
          {text("recorded")}: {row.recorded === null ? text("unknown") : stockDisplay(row.recorded, language) + " " + row.unit}
        </li>)}
      </ul>
      <label className="block">
        {text("choose")}
        <select className={fieldStyle} data-testid="f04-stock-material" value={draft.selected}
          onChange={event => {
            const id = event.currentTarget.value;
            if (!id || materialRows.some(row => row.id === id)) change({ selected: id, needed: "", usable: "", attested: false });
          }}>
          <option value="">{text("none")}</option>
          {materialRows.map(row => <option key={row.id} value={row.id}>{row.name} ({row.unit})</option>)}
        </select>
      </label>
    </>}
    {selected && <>
      <div className="grid gap-2 sm:grid-cols-2">
        <label>{text("needed")} ({selected.unit})
          <input data-testid="f04-stock-needed" className={fieldStyle} type="text" inputMode="decimal"
            autoComplete="off" value={draft.needed}
            onChange={event => change({ needed: event.currentTarget.value, attested: false })} />
        </label>
        <label>{text("usable")} ({selected.unit})
          <input data-testid="f04-stock-usable" className={fieldStyle} type="text" inputMode="decimal"
            autoComplete="off" value={draft.usable}
            onChange={event => change({ usable: event.currentTarget.value, attested: false })} />
        </label>
      </div>
      <label className="flex min-h-[48px] items-center gap-2">
        <input type="checkbox" data-testid="f04-stock-attest" checked={draft.attested}
          onChange={event => change({ attested: event.currentTarget.checked })} />
        <span>{text("attest")}</span>
      </label>
      <button type="button" data-testid="f04-stock-review" onClick={review}
        className="min-h-[48px] rounded-xl bg-primary px-4 py-2.5 font-bold text-primaryInk">{text("review")}</button>
      {draft.result && ("issue" in draft.result
        ? <p data-testid="f04-stock-clarify" data-reason={draft.result.issue} role="status">{text(draft.result.issue)}</p>
        : <div data-testid="f04-stock-result" role="status" className="rounded-xl bg-surfaceSubtle p-3">
            <p>{draft.result.gap > 0 ? text("gap") + ": " : text("enough") + " "}
              <strong data-testid="f04-stock-gap">{stockDisplay(draft.result.gap, language)} {selected.unit}</strong>
            </p>
            <p>{text("local")}</p>
          </div>)}
    </>}
    {!practice && token && orders && currentRead?.data && <MaterialLineCheck token={token} language={language==="te"||language==="hi"?language:"en"} materials={materialRows} orders={orders} current={()=>live.current===lease&&currentOrders()}/>}
  </div>;
}

const cancelReviewCopy = {
  review: { en: "Review cancellation", te: "రద్దు చేసే ముందు చూడండి", hi: "रद्द करने से पहले देखें" },
  close: { en: "Close review", te: "మూసేయండి", hi: "समीक्षा बंद करें" },
  refresh: { en: "Refresh orders", te: "ఆర్డర్లు మళ్లీ చూడండి", hi: "ऑर्डर फिर से देखें" },
  recordedStatus: { en: "Recorded status", te: "నమోదైన స్థితి", hi: "दर्ज स्थिति" },
  date: { en: "Scheduled for (as recorded)", te: "ఆర్డర్‌కు నమోదు చేసిన తేదీ", hi: "ऑर्डर की दर्ज तारीख" },
  advance: { en: "Recorded advance", te: "నమోదైన అడ్వాన్స్", hi: "दर्ज अग्रिम" },
  paid: { en: "Recorded amount paid", te: "చెల్లించినట్లు నమోదైన మొత్తం", hi: "दर्ज भुगतान" },
  due: { en: "Recorded amount owed", te: "బాకీగా నమోదైన మొత్తం", hi: "दर्ज बकाया" },
  missing: { en: "Not recorded clearly", te: "వివరం స్పష్టంగా లేదు", hi: "साफ़ तौर पर दर्ज नहीं है" },
  questions: { en: "Which payment belongs to this order? Is any refund due? What stock was used or can still be used?", te: "ఏ చెల్లింపు ఈ ఆర్డర్‌ది? డబ్బు ఏమైనా తిరిగి ఇవ్వాలా? ఏ సరుకు వాడారు, ఏది ఇంకా వాడవచ్చు?", hi: "कौन-सा भुगतान इस ऑर्डर का है? क्या कुछ वापस देना है? कितना सामान इस्तेमाल हुआ और कितना अभी काम आ सकता है?" },
  unchanged: { en: "Read only. Nothing is cancelled, refunded or returned to stock here. Do not add the advance to the paid amount.", te: "ఇక్కడ వివరాలు చూడటం మాత్రమే. ఆర్డర్ రద్దు కాదు, డబ్బు తిరిగి వెళ్లదు, స్టాక్ మారదు. చెల్లించిన మొత్తానికి అడ్వాన్స్ మళ్లీ కలపొద్దు.", hi: "यहाँ सिर्फ़ जानकारी देखें। ऑर्डर रद्द नहीं होगा, पैसा वापस नहीं जाएगा और स्टॉक नहीं बदलेगा। भुगतान में अग्रिम दोबारा न जोड़ें।" },
} as const;

function eligibleCancellation(order: OrderResponse) {
  return (order.status === "draft" || order.status === "confirmed") && typeof order.id === "string" &&
    !!order.id.trim() && Number.isSafeInteger(order.record_version) && order.record_version > 0;
}

function CancellationReview({ order, language }: { order: OrderResponse; language: Language }) {
  const [opened, setOpened] = useState(false);
  const visit = useMemo(() => ({}), [opened, order, language]);
  const current = useRef<object | null>(null);
  useLayoutEffect(() => { current.current = visit; return () => { current.current = null; }; }, [visit]);
  const toggle = () => { if (current.current === visit) { current.current = null; setOpened(!opened); } };
  const copy = (key: keyof typeof cancelReviewCopy) => pickLocalized(language, cancelReviewCopy[key]);
  // Use only the recorded decimal string, without summing fields or treating missing as zero.
  const amount = (v: unknown) => typeof v === "string" && /^(?:0|[1-9]\d{0,14})(?:\.\d{1,2})?$/.test(v) ? "₹" + v : copy("missing");
  return <div className="w-full space-y-2">
    {!opened ? <button type="button" className="min-h-[48px] rounded-xl border px-3.5 py-2 text-sm font-bold"
      onClick={toggle}>{copy("review")}</button> :
      <section aria-label={copy("review")} className="space-y-2 rounded-xl border border-borderSubtle p-3">
        <dl>{([["recordedStatus", humanizeOrderStatus(order.status, language)], ["date", recordedSchedule(order.scheduled_for) ?? copy("missing")],
          ["advance", amount(order.advance_paid_inr)], ["paid", amount(order.amount_paid_inr)], ["due", amount(order.udhaar_due_inr)]] as const)
          .map(([term, value]) => <div key={term}><dt className="font-bold">{copy(term)}</dt><dd>{value}</dd></div>)}</dl>
        <p>{copy("questions")}</p><p>{copy("unchanged")}</p>
        <button type="button" className="min-h-[48px] px-3.5 py-2" onClick={toggle}>{copy("close")}</button>
      </section>}
  </div>;
}

const orderDraftCopy = {
  title: { en: "Draft an order on paper", te: "ఆర్డర్ వివరాలు రాసి చూసుకోండి", hi: "ऑर्डर का मसौदा बनाएँ" },
  note: { en: "Only for this private review. Nothing is booked, saved or collected.", te: "ఇది మీరు చూసుకోవడానికి మాత్రమే. ఆర్డర్ బుక్ కాదు, సేవ్ కాదు, డబ్బు వసూలు కాదు.", hi: "सिर्फ़ आपके देखने के लिए। न बुकिंग होगी, न कुछ सहेजा जाएगा, न पैसे लिए जाएँगे।" },
  customer: { en: "Customer label (optional)", te: "కస్టమర్ పేరు (ఇష్టమైతే)", hi: "ग्राहक का नाम (वैकल्पिक)" },
  item: { en: "Which item or service?", te: "ఏ వస్తువు లేదా సేవ?", hi: "कौन सा सामान या सेवा?" },
  unit: { en: "What unit are you counting?", te: "దేన్ని ఒక్క యూనిట్‌గా లెక్కిస్తారు?", hi: "किस इकाई में गिन रहे हैं?" },
  qty: { en: "How many whole units?", te: "మొత్తం ఎన్ని యూనిట్లు?", hi: "कितनी पूरी इकाइयाँ?" },
  total: { en: "Total you are quoting (₹)", te: "మీరు చెప్పే మొత్తం ధర (₹)", hi: "आपकी बताई कुल कीमत (₹)" },
  advance: { en: "What do you know about an advance?", te: "అడ్వాన్స్ గురించి మీకు ఏం తెలుసు?", hi: "अग्रिम रकम के बारे में क्या पता है?" },
  choose: { en: "Choose one", te: "ఒకటి ఎంచుకోండి", hi: "एक चुनें" },
  unknown: { en: "I don’t know yet", te: "ఇంకా తెలియదు", hi: "अभी पता नहीं" },
  none: { en: "No advance received", te: "అడ్వాన్స్ రాలేదు", hi: "कोई अग्रिम रकम नहीं मिली" },
  received: { en: "I received an advance", te: "నాకు అడ్వాన్స్ వచ్చింది", hi: "मुझे अग्रिम रकम मिली" },
  value: { en: "Advance you say you received (₹)", te: "మీరు తీసుకున్నట్టు చెబుతున్న అడ్వాన్స్ (₹)", hi: "आपके अनुसार मिली अग्रिम रकम (₹)" },
  review: { en: "Review my draft", te: "నా వివరాలు చూసుకోండి", hi: "मेरा मसौदा देखें" },
  readback: { en: "Your order draft, not an order", te: "ఇవి మీరు రాసిన వివరాలే, బుక్ చేసిన ఆర్డర్ కాదు", hi: "आपका मसौदा, पक्का ऑर्डर नहीं" },
  summary: { en: "Your figures, not a payment receipt.", te: "ఇవి మీరు చెప్పిన లెక్కలు. చెల్లింపు రసీదు కాదు.", hi: "ये आपके बताए आँकड़े हैं, भुगतान की रसीद नहीं।" },
  reset: { en: "Clear draft", te: "వివరాలు తీసేయండి", hi: "मसौदा साफ़ करें" },
  missing: { en: "Enter an item, its unit, a positive whole count and a total. For the advance, “I don’t know yet” is fine.", te: "వస్తువు, యూనిట్, కనీసం ఒక్కటి, మొత్తం ధర రాయండి. అడ్వాన్స్ తెలియకపోతే “ఇంకా తెలియదు” అనొచ్చు.", hi: "सामान, इकाई, कम से कम एक पूरी इकाई और कुल कीमत लिखें। अग्रिम के लिए “अभी पता नहीं” भी ठीक है।" },
  invalid: { en: "Use whole rupees or up to two paise digits; use a whole quantity. No commas or exponents.", te: "ధరలో రూపాయలు, పైసలకు గరిష్ఠంగా రెండు అంకెలు రాయండి. సంఖ్య పూర్ణాంకంగా రాయండి. కామాలు వద్దు.", hi: "रुपये और अधिकतम दो पैसे के अंक लिखें। मात्रा पूरी संख्या हो। कॉमा न लगाएँ।" },
} as const;

type OrderAdvanceDraft = "" | "unknown" | "none" | "received";
type OrderPaperState = { owner: object; customer: string; item: string; unit: string; qty: string;
  total: string; advance: OrderAdvanceDraft; amount: string; reviewed: boolean };
function blankOrderPaper(owner: object): OrderPaperState {
  return { owner, customer: "", item: "", unit: "", qty: "", total: "", advance: "", amount: "", reviewed: false };
}
// Parse text exactly. Even at the largest supported amount, no binary float or rounding is involved.
function paperAmountInr(raw: string): string | null {
  const parts = /^(0|[1-9]\d{0,11})(?:\.(\d{1,2}))?$/.exec(raw.trim());
  return parts ? parts[1] + "." + (parts[2] ?? "").padEnd(2, "0") : null;
}

function PrivateOrderDraft({ owner, language }: { owner: object; language: Language }) {
  const [draft, setDraft] = useState(() => blankOrderPaper(owner));
  const current = useRef<OrderPaperState | null>(null);
  useLayoutEffect(() => {
    current.current = draft.owner === owner ? draft : null;
    return () => { current.current = null; };
  }, [draft, owner]);
  if (draft.owner !== owner) { setDraft(blankOrderPaper(owner)); return null; }
  const change = (next: OrderPaperState) => {
    if (current.current !== draft) return;
    current.current = null;
    setDraft(next);
  };
  const edit = (edits: Partial<Omit<OrderPaperState, "owner" | "reviewed">>) =>
    change({ ...draft, ...edits, reviewed: false });
  const text = (key: keyof typeof orderDraftCopy) => pickLocalized(language, orderDraftCopy[key]);
  const qtyValid = /^[1-9]\d{0,11}$/.test(draft.qty.trim());
  const total = paperAmountInr(draft.total), advanceAmount = paperAmountInr(draft.amount);
  const complete = !!draft.item.trim() && !!draft.unit.trim() && qtyValid && total !== null && (
    draft.advance === "unknown" || draft.advance === "none" ||
    (draft.advance === "received" && advanceAmount !== null && advanceAmount !== "0.00")
  );
  const field = (key: "customer"|"item"|"unit"|"qty"|"total"|"amount", maxLength: number,
    mode?: "numeric"|"decimal") => (
    <label className="grid gap-1 text-sm font-semibold text-ink">{text(key === "amount" ? "value" : key)}
      <input type="text" inputMode={mode} autoComplete="off" maxLength={maxLength} value={draft[key]}
        data-testid={"f04-order-" + key + "-input"} onChange={e => edit({ [key]: e.currentTarget.value })}
        className="min-h-[48px] rounded-xl border border-borderStrong bg-surfaceSubtle px-3 text-base text-ink" />
    </label>
  );
  const advanceLabel = draft.advance ? text(draft.advance) : "";
  return <section data-testid="f04-order-paper" className="space-y-3 rounded-xl border border-borderSubtle p-3">
    <h3 className="text-base font-bold">{text("title")}</h3><p>{text("note")}</p>
    <div className="grid gap-2 sm:grid-cols-2">
      {field("customer", 100)}{field("item", 120)}{field("unit", 40)}
      {field("qty", 13, "numeric")}{field("total", 16, "decimal")}
      <label className="grid gap-1 text-sm font-semibold text-ink">{text("advance")}
        <select className="min-h-[48px] rounded-xl border border-borderStrong bg-surfaceSubtle px-3 text-base text-ink" value={draft.advance} data-testid="f04-order-advance-kind"
          onChange={e => {
            const v = e.currentTarget.value;
            if (v === "" || v === "unknown" || v === "none" || v === "received") edit({ advance: v, amount: "" });
          }}>
          {(["", "unknown", "none", "received"] as const).map(v => <option key={v} value={v}>{text(v || "choose")}</option>)}
        </select>
      </label>
      {draft.advance === "received" && field("amount", 16, "decimal")}
    </div>
    {!complete && <p>{text("missing")} {text("invalid")}</p>}
    <button type="button" data-testid="f04-order-review" disabled={!complete || draft.reviewed}
      onClick={() => { if (complete && !draft.reviewed) change({ ...draft, reviewed: true }); }}
      className="min-h-[48px] rounded-xl bg-primary px-4 font-bold text-primaryInk">{text("review")}</button>
    <button type="button" onClick={() => change(blankOrderPaper(owner))} className="min-h-[48px] px-3 font-bold">
      {text("reset")}</button>
    {draft.reviewed && complete && <div role="status" data-testid="f04-order-readback" className="space-y-1 rounded-xl border p-3">
      <h4 className="font-bold">{text("readback")}</h4>
      {draft.customer.trim() && <p>{text("customer")}: {draft.customer.trim()}</p>}
      <p>{draft.item.trim()}: {draft.qty.trim()} {draft.unit.trim()}</p><p>{text("total")}: ₹{total}</p>
      <p>{advanceLabel}{draft.advance === "received" ? ": ₹" + advanceAmount : ""}</p><p>{text("summary")}</p>
    </div>}
  </section>;
}

export function F04OperateShell(props: F04OperateProps) {
  const session = useSession();
  // A new owner, session or sign-in starts a new screen, not the previous ledger's drafts.
  const key = JSON.stringify([session.generation, session.founderId, session.phase, session.hydrating, !!props.authToken, props.authToken === session.authToken]);
  return <OperatingSession key={key} {...props} />;
}

function OperatingSession({
  t,
  language,
  silentMode = false,
  hideAmounts = false,
  privateCustomerOfferSlot = false,
  privateRepeatCustomerReviewSlot = false,
  authTestRecords=false, stockOnly=false, initialLinkedMaterial,
  authToken,
  founderName = "",
  domainPack,
  sliceFlags,
  onPendingSyncChange,
  onOpenEntryModal,
  onCaptionUpdate,
}: F04OperateProps) {
  const session = useSession();

  const udhaarEnabled = sliceFlags.ENABLE_UDHAAR !== false;
  const storefrontEnabled = sliceFlags.ENABLE_STOREFRONT !== false;
  const offlineSyncEnabled = sliceFlags.ENABLE_OFFLINE_SYNC !== false;

  const [guest] = useState(() => !authToken && session.phase === "guest");
  const practice = guest && !session.hydrating && !session.authToken;
  const ownerToken = session.phase === "authenticated" && session.founderId && !session.hydrating &&
    session.authToken === authToken ? authToken : null;
  const mounted = useRef(false);
  const actionRequest = useRef(0);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; ++actionRequest.current; };
  }, []);

  const [cancelledPostShop, setCancelledPostShop] = useState(false);
  const [showStorefront, setShowStorefront] = useState(false);
  const [syncFlushStatus, setSyncFlushStatus] = useState("");

  // Live Orders state
  const orderRequest = useRef(0);
  const orderAuthority = useMemo(() => ({}), [ownerToken, session.founderId, session.generation]);
  const currentOrderAuthority = useRef<object | null>(null);
  useLayoutEffect(() => {
    currentOrderAuthority.current = orderAuthority;
    return () => { if (currentOrderAuthority.current === orderAuthority) currentOrderAuthority.current = null; };
  }, [orderAuthority]);
  const [orderRead, setOrderRead] = useState<ReadResult<{ rows: OrderResponse[]; revision: number; authority: object }>>({ status: "loading" });
  const orders = ownerToken && orderRead.status === "ready" ? orderRead.data.rows : [];
  const duplicateOrderIds = useMemo(() => {
    const seen = new Set<string>(), duplicate = new Set<string>();
    if (orderRead.status === "ready") for (const row of orderRead.data.rows) {
      if (seen.has(row.id)) duplicate.add(row.id); else seen.add(row.id);
    }
    return duplicate;
  }, [orderRead]);
  const reviewVisible = !!ownerToken && !session.practiceMode && !session.hideAmounts && !hideAmounts;
  const orderDraftOwner = useMemo(() => ({}), [ownerToken, session.generation, session.founderId, domainPack.business_category, language]);

  // Live Daily Actions state
  const [actions, setActions] = useState<ReadResult<{rows:DailyActionItem[];day:string}>>({ status: "loading" });
  const dailyActions = ownerToken && actions.status === "ready" ? actions.data.rows : [];

  const refreshOrders = useCallback(async () => {
    if (!ownerToken || !mounted.current || currentOrderAuthority.current !== orderAuthority) return;
    const id = ++orderRequest.current;
    setOrderRead({ status: "loading" });
    try {
      const rows = await apiClient.listOrders(ownerToken);
      if (!mounted.current || id !== orderRequest.current || currentOrderAuthority.current !== orderAuthority) return;
      setOrderRead(Array.isArray(rows) && rows.every(row => row && typeof row === "object")
        ? { status: "ready", data: { rows, revision: id, authority: orderAuthority } } : { status: "unavailable" });
    } catch {
      if (mounted.current && id === orderRequest.current && currentOrderAuthority.current === orderAuthority) setOrderRead({ status: "unavailable" });
    }
  }, [ownerToken, orderAuthority]);

  const refreshDailyActions = useCallback(async () => {
    if (!ownerToken || !mounted.current) return;
    const id = ++actionRequest.current;
    setActions({ status: "loading" });
    try {
      const day=nextFounderActionDay();
      const data = await apiClient.getDailyActions(ownerToken,day);
      if (mounted.current && id === actionRequest.current) {
        setActions(Array.isArray(data) ? { status: "ready", data:{day,rows:data} } : { status: "unavailable" });
      }
    } catch {
      if (mounted.current && id === actionRequest.current) setActions({ status: "unavailable" });
    }
  }, [ownerToken]);

  useEffect(() => {
    if (!authToken) return;
    void refreshOrders();
    void refreshDailyActions();
  }, [
    authToken,
    refreshOrders,
    refreshDailyActions,
  ]);

  useEffect(()=>{
    if((import.meta.env.VITE_RENDER_READ_ONLY_STAGING!=="true"&&!authTestRecords)||!ownerToken)return;
    const changed=()=>{void refreshOrders()};
    const event=authTestRecords?"sahayak:auth-test-records-changed":"sahayak:fictional-ledger-changed";
    window.addEventListener(event,changed);
    return ()=>window.removeEventListener(event,changed);
  },[ownerToken,refreshOrders,authTestRecords]);
  // A rehearsal is advice about what to check, not a guessed order or loss.
  const guestTomorrowActions = (cancelledPostShop ? [
    { en: "Check which order was cancelled and whether materials have already been bought.", te: "ఏ ఆర్డర్ రద్దయిందో, దానికి సరుకు ఇప్పటికే కొనుగోలు చేశారో చూసుకోండి.", hi: "कौन-सा ऑर्डर रद्द हुआ और उसके लिए सामान खरीदा जा चुका है या नहीं, जाँचें।" },
    { en: "Check whether any advance must be returned and whether unused materials can be kept.", te: "ముందస్తు డబ్బు తిరిగి ఇవ్వాలా, మిగిలిన సరుకు ఉంచుకోవచ్చా అని చూసుకోండి.", hi: "जाँचें कि कोई अग्रिम लौटाना है या नहीं और बचा सामान रखा जा सकता है या नहीं।" },
    { en: "Review your remaining orders before buying or spending again.", te: "మళ్లీ ఖర్చు చేసే ముందు మిగిలిన ఆర్డర్లను చూసుకోండి.", hi: "दोबारा खर्च करने से पहले बाकी ऑर्डर जाँचें।" },
  ] : [
    { en: "Check tomorrow's orders and confirm delivery times.", te: "రేపటి ఆర్డర్లు, అందించే సమయాలు చూసుకోండి.", hi: "कल के ऑर्डर और देने का समय पक्का करें।" },
    { en: "Check which materials you actually need before buying.", te: "కొనే ముందు నిజంగా ఏ సరుకు కావాలో చూసుకోండి.", hi: "खरीदने से पहले जाँचें कि वास्तव में क्या सामान चाहिए।" },
    { en: "Set aside time to record what was sold, paid or still owed.", te: "అమ్మకాలు, చెల్లింపులు, రావాల్సిన బాకీలు రాయడానికి సమయం పెట్టుకోండి.", hi: "बिक्री, मिली रकम और बाकी उधार लिखने के लिए समय रखें।" },
  ]).map(copy => pickLocalized(language, copy));

  async function handleFlushOfflineSync() {
    if (!authToken || !session.founderId) {
      setSyncFlushStatus(t.entries.signInToSave);
      return;
    }
    try {
      const res = await flushPendingOperations(authToken, session.founderId);
      onPendingSyncChange(res.remainingCount);
      if (res.syncedCount > 0) {
        void session.refreshCapitalFirewall();
      }
      setSyncFlushStatus(
        interpolate(t.sync.syncedSummary, {
          synced: res.syncedCount,
          remaining: res.remainingCount,
        }),
      );
    } catch (err) {
      setSyncFlushStatus(formatApiError(err, language));
    }
  }

  function rehearseCancellation() {
    if (!practice || !mounted.current) return;
    const next = !cancelledPostShop;
    setCancelledPostShop(next);
  }

  const displayName = founderName || t.appTitle;
  const stockMasked = session.hideAmounts || hideAmounts;
  const readMessage = (status: "loading" | "unavailable") =>
    pickLocalized(language, operatingCopy[ownerToken ? status : "unavailable"]);

  return (
    <div className="space-y-4" data-testid="f04-flow">
      {!stockOnly&&<>
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4">
        <div className="min-w-0">
          <h1 className="text-lg font-extrabold text-ink">{t.cards.f04.title}</h1>
          <p className="text-sm text-inkMuted">{t.cards.f04.desc}</p>
        </div>
        {storefrontEnabled && !authTestRecords && (
          <button
            type="button"
            data-testid="toggle-storefront-preview"
            onClick={() => setShowStorefront((prev) => !prev)}
            className="inline-flex min-h-[48px] items-center gap-2 rounded-xl border border-primary bg-primarySoft px-3.5 py-2 text-sm font-bold text-primary"
          >
            <Store className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              {showStorefront ? t.flows.f04.hideOfferCard : t.flows.f04.showOfferCard}
            </span>
          </button>
        )}
      </div>

      {storefrontEnabled && !authTestRecords && showStorefront && (
        <PublicStorefrontShell
          t={t}
          language={language}
          authToken={authToken}
          domainPack={domainPack}
          founderName={displayName}
        />
      )}

      {/* 1. Private money check and separate ordinary EntryEditor action. */}
      {!authTestRecords&&<section className="space-y-3 rounded-2xl border-2 border-primary bg-surfaceRaised p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primarySoft text-primary">
              <Mic className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
            </span>
            <h2 className="text-base font-bold text-ink" data-testid="f04-compiler-heading">
              {pickLocalized(language, moneyIntentCopy.title)}
            </h2>
          </div>
          <ListenPill
            variant="icon"
            text={pickLocalized(language, moneyIntentCopy.title)}
            ariaLabel={[t.repeatAudio, pickLocalized(language, moneyIntentCopy.title)].join(": ")}
            language={language}
            silentMode={silentMode}
            hideAmounts={hideAmounts}
            onSpoken={onCaptionUpdate}
          />
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            data-testid="f04-mic-record-btn"
            onClick={() => onOpenEntryModal?.()}
            className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-voiceAccent px-3.5 py-2.5 text-sm font-bold text-voiceAccentInk hover:bg-voiceAccentHover"
          >
            <Mic className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t.flows.f04.recordMicBtn} / {t.voice.uploadClipBtn}</span>
          </button>

        </div>

        {!stockMasked && !session.hydrating && (ownerToken || practice) && !session.practiceMode && (
          <RecordedMoneyIntent key={JSON.stringify([language, domainPack.business_category])}
            t={t} language={language} canRecord={!!ownerToken} />
        )}

        {offlineSyncEnabled && (
          <button
            type="button"
            data-testid="compiler-flush-sync"
            onClick={() => void handleFlushOfflineSync()}
            className="min-h-[52px] rounded-2xl border border-primary bg-primarySoft px-4 py-3 text-sm font-bold text-primary"
          >
            {t.flushSyncBtn}
          </button>
        )}
        {syncFlushStatus && (
          <div role="status" className="text-sm font-semibold text-primary">
            {syncFlushStatus}
          </div>
        )}
      </section>}

      {/* 2. Customer Orders + Cancel (with visible <label>s on every input) */}
      {authToken && (
        <section
          data-testid="f04-orders-card"
          className="space-y-3 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4"
        >
          <h2 className="text-base font-bold text-ink">{t.flows.f04.ordersHeading}</h2>
          {ownerToken && <button type="button" className="min-h-[48px] px-3 text-sm font-semibold"
            onClick={() => void refreshOrders()}>{pickLocalized(language, cancelReviewCopy.refresh)}</button>}
          {CustomerOfferPreview !== null && privateCustomerOfferSlot &&
            session.phase === "authenticated" && session.founderId && authToken === session.authToken &&
            !session.practiceMode && !session.hydrating && !session.hideAmounts && !hideAmounts &&
            (language === "te" || language === "hi" || language === "en") && (
            <Suspense fallback={null}>
              <CustomerOfferPreview key={session.generation} locale={language} hideAmounts={hideAmounts} />
            </Suspense>
          )}
          {RepeatCustomerReviewPreview !== null && privateRepeatCustomerReviewSlot &&
            session.phase === "authenticated" && session.founderId && authToken === session.authToken &&
            !session.practiceMode && !session.hydrating && !session.hideAmounts && !hideAmounts &&
            session.effectiveLanguage === language && (language === "te" || language === "hi" || language === "en") && (
            <Suspense fallback={null}>
              <RepeatCustomerReviewPreview key={session.generation} locale={language} hideAmounts={hideAmounts} />
            </Suspense>
          )}
          {reviewVisible && <PrivateOrderDraft owner={orderDraftOwner} language={language} />}

          {reviewVisible && orderRead.status === "ready" && orderRead.data.authority === orderAuthority &&
            <RecordedDayPrep key={orderRead.data.revision} rows={orderRead.data.rows} duplicateIds={duplicateOrderIds} language={language}
              isCurrentRead={() => mounted.current && currentOrderAuthority.current === orderAuthority &&
                orderRequest.current === orderRead.data.revision} />}
          {!ownerToken || orderRead.status !== "ready" ? (
            <p role="status" className="text-sm text-inkMuted">{readMessage(orderRead.status === "loading" ? "loading" : "unavailable")}</p>
          ) : orders.length === 0 ? (
            <p className="text-sm text-inkMuted">{t.flows.f04.noOrdersYet}</p>
          ) : (
            <div className="space-y-2">
              {orders.map((order, position) => (
                <div
                  key={duplicateOrderIds.has(order.id) ? JSON.stringify([order.id, position]) : order.id}
                  data-testid="f04-order-row"
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-borderSubtle bg-surfaceSubtle p-3 text-sm"
                >
                  <div className="min-w-0">
                    <div className="font-bold tabular-nums text-ink">
                      {stockMasked ? "••••" : order.customer_label} — {formatInr(order.total_amount_inr, { hideAmounts: hideAmounts || session.hideAmounts })}
                    </div>
                    <div className="text-sm text-inkMuted">
                      {interpolate(t.flows.f04.orderStatusLabel, {
                        status: humanizeOrderStatus(order.status, language),
                      })}
                      {!hideAmounts && !session.hideAmounts && Number(order.advance_paid_inr) > 0
                        ? ` · ${interpolate(t.flows.f04.orderAdvanceLabel, {
                            amount: order.advance_paid_inr,
                          })}`
                        : ""}
                    </div>
                  </div>
                  {reviewVisible && eligibleCancellation(order) && !duplicateOrderIds.has(order.id) && (
                    <CancellationReview key={JSON.stringify([order.id, order.status, order.record_version, orderRead.data.revision])}
                      order={order} language={language} />
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {udhaarEnabled && (
        <section data-testid="udhaar-tracker-card" className="space-y-3 rounded-2xl border border-accent bg-surfaceRaised p-4">
          <h2 className="flex items-center gap-2.5 text-base font-bold text-ink">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-practiceBg text-practiceInk">
              <Wallet className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
            </span>
            {t.flows.f04.udhaarHeading}
          </h2>
          {hideAmounts || session.hideAmounts
            ? <p data-testid="f04-due-masked" role="status">{pickLocalized(language, debtCopy.masked)}</p>
            : reviewVisible && ownerToken
              ? <>{authTestRecords&&<p role="note" data-testid="test-order-credit-separated" className="text-sm text-inkMuted">{pickLocalized(language,{en:"These older credit sales are separate from order balances. For an order, use its payment history; do not record the same money twice.",te:"ఇవి పాత అరువు అమ్మకాలు. ఆర్డర్ బాకీ కోసం ఆ ఆర్డర్ చెల్లింపులు చూడండి. ఒకే డబ్బు రెండుసార్లు నమోదు చేయకండి.",hi:"ये पुराने उधार की बिक्री के रिकॉर्ड हैं। ऑर्डर का बकाया उसके भुगतान में देखें। एक ही पैसा दो बार दर्ज न करें।"})}</p>}<PrivateReceiptCheck token={ownerToken} language={language} allowWrite={!authTestRecords} /></>
              : <p role="status">{pickLocalized(language, debtCopy[practice ? "practice" : "unavailable"])}</p>}
        </section>
      )}

      </>}
      <section data-testid="f04-stock-check" className="space-y-3 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4">
        <h2 className="flex items-center gap-2.5 text-base font-bold text-ink">
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primarySoft text-primary">
            <Boxes className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
          </span>
          {pickLocalized(language, stockCopy.heading)}
        </h2>
        {stockMasked
          ? <p data-testid="f04-stock-masked" role="status">{pickLocalized(language, stockCopy.masked)}</p>
          : practice || ownerToken && !session.practiceMode
            ? <StockCheck token={ownerToken} practice={practice} language={language} initialLinkedMaterial={initialLinkedMaterial} orders={orderRead.status==="ready"&&orderRead.data.authority===orderAuthority?orderRead.data.rows:null} currentOrders={()=>mounted.current && orderRead.status==="ready" && currentOrderAuthority.current===orderAuthority && orderRequest.current===orderRead.data.revision} />
            : <p role="status">{pickLocalized(language, stockCopy.unavailable)}</p>}
      </section>

      {/* 5. Tomorrow's 3 Steps (Plan Repair) */}
      {!stockOnly&&<section
        data-testid="plan-repair-card"
        className="space-y-3 rounded-2xl border border-accent bg-surfaceRaised p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2.5 text-base font-bold text-ink">
            <span
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
              style={{ backgroundColor: "var(--tint-ochre-bg)", color: "var(--tint-ochre-fg)" }}
            >
              <ListChecks className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
            </span>
            <span>{practice ? t.flows.f04.planRepairHeading : pickLocalized(language, operatingCopy.actions)}</span>
          </h2>

          {practice && <button
            type="button"
            data-testid="trigger-cancel-plan-repair"
            onClick={rehearseCancellation}
            className="min-h-[48px] rounded-xl border border-accent bg-practiceBg px-4 py-2.5 text-sm font-bold text-practiceInk"
          >
            {cancelledPostShop ? t.flows.f04.normalPlanBtn : pickLocalized(language, {
              en: "If a customer cancels", te: "కస్టమర్ ఆర్డర్ రద్దు చేస్తే", hi: "अगर ग्राहक ऑर्डर रद्द करे",
            })}
          </button>}
        </div>

        {practice && <p className="text-sm text-inkMuted">{pickLocalized(language, operatingCopy.practice)}</p>}
        {!practice ? (
          dailyActions.length > 0 ? (
            <RecordedDailyActions rows={dailyActions} day={actions.status==="ready"?actions.data.day:""} language={language==="te"||language==="hi"?language:"en"}/>
          ) : (
            <p className="text-sm text-inkMuted" role="status">{ownerToken && actions.status === "ready" ? t.flows.f04.noDailyActions : readMessage(actions.status === "loading" ? "loading" : "unavailable")}</p>
          )
        ) : (
          <ul className="space-y-2.5 text-sm">
            {guestTomorrowActions.map((line) => (
              <li
                key={line}
                className="rounded-xl border border-borderSubtle bg-surfaceSubtle px-3.5 py-3 font-semibold text-ink"
              >
                {line}
              </li>
            ))}
          </ul>
        )}
      </section>}
    </div>
  );
}
