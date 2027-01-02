import { Handshake } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import {
  apiClient,
  type DomainPackConfig,
} from "../../api/client";
import { useSession } from "../../app/SessionProvider";
import { WorkAreaDeskPreview } from "./work-area-desk-preview";
import { SchemePublicNavigation, type SavedCaseSchemeScope } from "./SchemePublicNavigation";
import { PrivateHelpSheet, PrivateHelpSheetClosed } from "./PrivateHelpSheet";
import type { Language, TranslationBundle } from "../../i18n";
import {
  humanizeReferralStep,
} from "../../i18n/humanize";
import { pickLocalized } from "../../i18n/localize";
import { localSchemeHeading, SchemePreparation } from "./scheme-preparation";
import type { FounderOnboardingState } from "../f01_understand";

interface F05SupportProps {
  t: TranslationBundle;
  language: Language;
  silentMode: boolean;
  hideAmounts?: boolean;
  authToken: string | null;
  founderName?: string;
  domainPack: DomainPackConfig;
  sliceFlags: Record<string, boolean>;
  initialSection?: "support" | "connect";
  savedCaseScope?: SavedCaseSchemeScope;
  onboarding?: FounderOnboardingState;
  businessLimitInr: number;
  onCaptionUpdate: (caption: string) => void;
}

const REFERRAL_STEPS = [
  "prepared",
  "consent_confirmed",
  "shared",
  "scheduled",
  "visited",
  "outcome_logged",
  "closed",
] as const;

const connectCopy = {
  intro: { en: "Prepare a private question. Nothing is sent, booked or shared here.", te: "మీ కోసం ఒక ప్రశ్న సిద్ధం చేసుకోండి. ఇక్కడ ఏదీ పంపం, బుక్ చేయం, పంచుకోం.", hi: "अपने लिए एक सवाल तैयार करें। यहाँ कुछ भेजा, बुक या साझा नहीं किया जाता।" },
  heading: { en: "Prepare for local help", te: "స్థానిక సహాయం కోసం సిద్ధం అవ్వండి", hi: "स्थानीय मदद के लिए तैयारी करें" },
  chooser: { en: "Choose one listing or continue without one", te: "జాబితాలో ఒకటి ఎంచుకోండి లేదా ఏదీ ఎంచుకోకుండా కొనసాగండి", hi: "सूची से एक जगह चुनें या बिना चुने आगे बढ़ें" },
  blank: { en: "Choose how to prepare", te: "ఎలా సిద్ధం కావాలో ఎంచుకోండి", hi: "तैयारी का तरीका चुनें" },
  generic: { en: "No listing selected: prepare a general question", te: "జాబితాలో ఏదీ వద్దు: ఒక సాధారణ ప్రశ్న సిద్ధం చేయండి", hi: "कोई जगह नहीं चुनी: एक सामान्य सवाल तैयार करें" },
  loading: { en: "Loading directory listings.", te: "జాబితాను చూస్తున్నాం.", hi: "सूची लोड हो रही है।" },
  unavailable: { en: "The directory is unavailable. You can still prepare a general question.", te: "జాబితా అందుబాటులో లేదు. అయినా సాధారణ ప్రశ్న సిద్ధం చేయవచ్చు.", hi: "सूची उपलब्ध नहीं है। आप फिर भी एक सामान्य सवाल तैयार कर सकते हैं।" },
  empty: { en: "No usable listing was returned. You can prepare a general question.", te: "వాడగలిగే నమోదు దొరకలేదు. సాధారణ ప్రశ్న సిద్ధం చేయవచ్చు.", hi: "कोई इस्तेमाल करने लायक जगह नहीं मिली। आप एक सामान्य सवाल तैयार कर सकते हैं।" },
  source: { en: "Source: SahayakAI directory, as listed. Location, availability and contact details were not checked here.", te: "మూలం: సహాయక్‌ఏఐ జాబితాలో ఉన్న వివరాలు. స్థలం, అందుబాటు, సంప్రదింపు వివరాలు ఇక్కడ తనిఖీ కాలేదు.", hi: "स्रोत: सहायकएआई की सूची में दर्ज जानकारी। जगह, उपलब्धता और संपर्क की जानकारी यहाँ जाँची नहीं गई है।" },
  location: { en: "Location as listed", te: "జాబితాలో ఉన్న స్థలం", hi: "सूची में दर्ज जगह" },
  unknownLocation: { en: "Location not clear in the listing", te: "జాబితాలో స్థలం స్పష్టంగా లేదు", hi: "सूची में जगह साफ नहीं है" },
  locationWithheld: { en: "Location withheld; it was not checked here", te: "స్థల వివరాలు చూపడం లేదు. వాటిని ఇక్కడ తనిఖీ చేయలేదు", hi: "जगह नहीं दिखाई गई है। इसकी यहाँ जाँच नहीं हुई है" },
  topic: { en: "What do you want to ask about?", te: "దేని గురించి అడగాలనుకుంటున్నారు?", hi: "आप किस बारे में पूछना चाहते हैं?" },
  topicBlank: { en: "Choose a topic", te: "ఒక విషయం ఎంచుకోండి", hi: "एक विषय चुनें" },
  documents: { en: "Which papers are needed", te: "ఏ పత్రాలు కావాలి", hi: "कौन से कागज़ चाहिए" },
  method: { en: "How to check the right contact method", te: "ఎలా సంప్రదించాలో తెలుసుకోవడం", hi: "संपर्क का सही तरीका कैसे पता करें" },
  question: { en: "Write one question in your own words", te: "మీ మాటల్లో ఒక ప్రశ్న రాయండి", hi: "अपने शब्दों में एक सवाल लिखें" },
  hint: { en: "Leave out amounts, phone numbers, links, IDs and private details.", te: "డబ్బు మొత్తాలు, ఫోన్ నంబర్లు, లింకులు, గుర్తింపు సంఖ్యలు, వ్యక్తిగత వివరాలు రాయవద్దు.", hi: "रकम, फ़ोन नंबर, लिंक, पहचान नंबर और निजी जानकारी न लिखें।" },
  review: { en: "Review private question", te: "మీ ప్రశ్నను చూసుకోండి", hi: "निजी सवाल की जाँच करें" },
  missing: { en: "Choose a listing or the general option, a topic, and one question.", te: "జాబితాలో ఒకటి లేదా సాధారణ ఎంపికను ఎంచుకోండి. ఒక విషయం, ఒక ప్రశ్న ఇవ్వండి.", hi: "एक जगह या सामान्य विकल्प चुनें, फिर विषय चुनकर एक सवाल लिखें।" },
  edit: { en: "Use a short question without amounts, numbers, links or private details.", te: "మొత్తాలు, సంఖ్యలు, లింకులు లేదా వ్యక్తిగత వివరాలు లేకుండా చిన్న ప్రశ్న రాయండి.", hi: "रकम, नंबर, लिंक या निजी जानकारी के बिना छोटा सवाल लिखें।" },
  pause: { en: "Pause and clear this question", te: "ఆపి ఈ ప్రశ్నను తీసేయండి", hi: "रुकें और यह सवाल मिटाएँ" },
  paused: { en: "Paused. Your question and choice were cleared.", te: "ఆపాం. మీ ప్రశ్న, ఎంపిక తీసేశాం.", hi: "रुक गए। आपका सवाल और चुनाव हटा दिया गया।" },
  resume: { en: "Prepare a new question", te: "కొత్త ప్రశ్న సిద్ధం చేయండి", hi: "नया सवाल तैयार करें" },
  masked: { en: "Private Connect preparation is hidden.", te: "మీ స్థానిక సహాయం ప్రశ్న దాచబడింది.", hi: "स्थानीय मदद की निजी तैयारी छिपी है।" },
  historical: { en: "Previous referral status, as recorded", te: "గత రిఫరల్‌లో నమోదైన స్థితి", hi: "पिछले रेफ़रल की दर्ज स्थिति" },
  historyUnavailable: { en: "Previous referral status is unavailable.", te: "గత రిఫరల్ స్థితి అందుబాటులో లేదు.", hi: "पिछले रेफ़रल की स्थिति उपलब्ध नहीं है।" },
  historyEmpty: { en: "No previous referral status was returned.", te: "గత రిఫరల్ స్థితి ఏదీ రాలేదు.", hi: "पिछले रेफ़रल की कोई स्थिति नहीं मिली।" },
} as const;

type ConnectResource = { id: string; name: string; location: string | null; locationWithheld: boolean };
type DirectoryResult = { kind: "unavailable" } | { kind: "ready"; resources: ConnectResource[] };
type HistoryResult = { kind: "unavailable" | "empty" } | { kind: "ready"; status: typeof REFERRAL_STEPS[number] };
type ConnectTopic = "" | "documents" | "method";
type ConnectDraft = {
  scope: object; choice: string; topic: ConnectTopic; question: string;
  phase: "draft" | "reviewed" | "paused"; issue: "missing" | "edit" | null;
};

type DirectoryLabel =
  | { kind: "listed"; value: string }
  | { kind: "missing" | "withheld" };

function directoryLabel(value: unknown, limit: number): DirectoryLabel {
  if (value == null || typeof value === "string" && !value.trim()) return { kind: "missing" };
  if (typeof value !== "string" || value.length > limit) return { kind: "withheld" };

  // Check compatibility characters and remove joining marks for the test only.
  // An admitted label keeps its original words and script; a rejected one is not repaired.
  const screened = value.normalize("NFKC").replace(/[\u200c\u200d]/gu, "").trim();
  if (!/\p{L}/u.test(screened) || !/^[\p{L}\p{M}\p{Nd}\p{Zs} .,'’()&·\-–]+$/u.test(screened)) {
    return { kind: "withheld" };
  }
  // Allow ordinary titles and separated initials: "Dr. B. R." is not a hostname.
  // Any other period (including in arbitrary suffixes or full-width equivalents) is withheld.
  const withoutInitialDots = screened.replace(/(?:^|\s)(?:Dr|Mr|Mrs|Ms|St|Sri|Shri|\p{L}\p{M}*)\.(?=\s|$)/giu,
    match => match.slice(0, -1));
  const digits = screened.match(/\p{Nd}/gu)?.length ?? 0;
  if (withoutInitialDots.includes(".") || digits >= 6 ||
      digits > 0 && /\b(?:phone|tel|mobile|call|fax|whatsapp|ext)\b/iu.test(screened)) {
    return { kind: "withheld" };
  }
  return { kind: "listed", value: value.trim() };
}

function directoryRows(value: unknown): DirectoryResult {
  if (!Array.isArray(value)) return { kind: "unavailable" };
  const ids = new Map<string, number>();
  for (const row of value) {
    if (row && typeof row === "object" && typeof row.id === "string") ids.set(row.id, (ids.get(row.id) ?? 0) + 1);
  }
  const resources: ConnectResource[] = [];
  for (const row of value) {
    if (!row || typeof row !== "object" || row.is_active !== true ||
        typeof row.id !== "string" || !/^[a-zA-Z0-9_-]{1,80}$/u.test(row.id) ||
        row.id === "general" || ids.get(row.id) !== 1) continue;
    const name = directoryLabel(row.name, 120);
    if (name.kind !== "listed") continue;
    const labels = [directoryLabel(row.district, 80), directoryLabel(row.state, 80)];
    const locationWithheld = labels.some(label => label.kind === "withheld");
    const parts = labels.flatMap(label => label.kind === "listed" ? [label.value] : []);
    const location = locationWithheld ? null : [...new Set(parts)].join(", ") || null;
    resources.push({ id: row.id, name: name.value, location, locationWithheld });
  }
  return { kind: "ready", resources };
}

function historicalStatus(value: unknown): HistoryResult {
  if (!Array.isArray(value)) return { kind: "unavailable" };
  const row = value[0];
  if (!value.length) return { kind: "empty" };
  if (!row || typeof row !== "object" || !REFERRAL_STEPS.includes(row.status)) return { kind: "unavailable" };
  return { kind: "ready", status: row.status };
}

function ConnectPreparation({ language, token, scope, currentVisit }: {
  language: Language; token: string | null; scope: object; currentVisit: () => boolean;
}) {
  const text = (key: keyof typeof connectCopy) => pickLocalized(language, connectCopy[key]);
  const lease = useMemo(() => ({}), [token, language, scope]);
  const live = useRef<object | null>(null);
  const latestDraft = useRef<ConnectDraft | null>(null);
  const [directory, setDirectory] = useState<{ lease: object; result: DirectoryResult }>();
  const [history, setHistory] = useState<{ lease: object; result: HistoryResult }>();
  const currentDirectory = directory?.lease === lease ? directory.result : null;
  const currentHistory = history?.lease === lease ? history.result : null;
  const resources = currentDirectory?.kind === "ready" ? currentDirectory.resources : [];
  const blank = useMemo<ConnectDraft>(() => ({
    scope: {}, choice: "", topic: "", question: "", phase: "draft", issue: null,
  }), [lease]);
  const [issued, setIssued] = useState<ConnectDraft | null>(null);
  const draft = issued?.scope === blank.scope ? issued : blank;

  useLayoutEffect(() => {
    live.current = lease;
    return () => { if (live.current === lease) live.current = null; };
  }, [lease]);
  useLayoutEffect(() => {
    latestDraft.current = blank;
    return () => { latestDraft.current = null; };
  }, [blank]);

  useEffect(() => {
    if (!currentVisit() || live.current !== lease) return;
    let accepted = true;
    const canRead = () => accepted && live.current === lease && currentVisit();
    void (async () => {
      try {
        const list = await apiClient.listSupportResources();
        if (canRead()) setDirectory({ lease, result: directoryRows(list) });
      } catch {
        if (canRead()) setDirectory({ lease, result: { kind: "unavailable" } });
      }
    })();
    if (token) void (async () => {
      try {
        const records = await apiClient.listReferrals(token);
        if (canRead()) setHistory({ lease, result: historicalStatus(records) });
      } catch {
        if (canRead()) setHistory({ lease, result: { kind: "unavailable" } });
      }
    })();
    return () => { accepted = false; };
  }, [token, lease, currentVisit]);

  const chosen = resources.find(resource => resource.id === draft.choice);
  function update(changes: Partial<Omit<ConnectDraft, "scope">>) {
    if (!currentVisit() || live.current !== lease || latestDraft.current !== draft) return;
    const next = { ...draft, phase: "draft" as const, issue: null, ...changes };
    latestDraft.current = next;
    setIssued(next);
  }

  function review() {
    if ((!chosen && draft.choice !== "general") || !draft.topic || !draft.question.trim()) return update({ issue: "missing" });
    if (draft.question.length > 180 || !/\p{L}/u.test(draft.question) ||
        /[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069\p{N}\p{Sc}@<>{}]|https?:|www\.|\.(?:com|org|gov|in)\b/iu.test(draft.question)) {
      return update({ issue: "edit" });
    }
    update({ phase: "reviewed" });
  }

  const fieldClass = "min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceSubtle px-3 py-2 text-base text-ink";
  return <div className="space-y-4 text-sm">
    {token && currentHistory && <p data-testid="f05-connect-history" role="status">
      {currentHistory.kind === "ready"
        ? text("historical") + ": " + humanizeReferralStep(currentHistory.status, language)
        : text(currentHistory.kind === "empty" ? "historyEmpty" : "historyUnavailable")}
    </p>}
    {draft.phase === "paused" ? <div>
      <p data-testid="f05-connect-paused" role="status">{text("paused")}</p>
      <button type="button" data-testid="f05-connect-resume" className="min-h-[48px] font-bold text-primary"
        onClick={() => update({})}>{text("resume")}</button>
    </div> : <>
      <div data-testid="connect-resources-list" className="space-y-2">
        {(!currentDirectory || currentDirectory.kind === "unavailable" || resources.length === 0) &&
          <p data-testid="f05-connect-directory-status" role="status">
            {text(!currentDirectory ? "loading" : currentDirectory.kind === "unavailable" ? "unavailable" : "empty")}
          </p>}
        <label className="block">{text("chooser")}
          <select data-testid="f05-connect-choice" className={fieldClass} value={draft.choice} onChange={event => {
            const id = event.currentTarget.value;
            if (!id || id === "general" || resources.some(resource => resource.id === id)) {
              update({ choice: id, topic: "", question: "" });
            }
          }}>
            <option value="">{text("blank")}</option>
            <option value="general">{text("generic")}</option>
            {resources.map(resource => <option key={resource.id} value={resource.id}>
              {resource.name}{resource.location ? " · " + resource.location : ""}
            </option>)}
          </select>
        </label>
        {chosen && <div data-testid="f05-connect-listed" className="rounded-xl bg-surfaceSubtle p-3">
          <p className="font-bold">{chosen.name}</p>
          <p>{chosen.location ? text("location") + ": " + chosen.location : text(chosen.locationWithheld ? "locationWithheld" : "unknownLocation")}</p>
          <p>{text("source")}</p>
        </div>}
      </div>
      {(chosen || draft.choice === "general") && <>
        <label className="block">{text("topic")}
          <select data-testid="f05-connect-topic" className={fieldClass} value={draft.topic} onChange={event => {
            const topic = event.currentTarget.value;
            if (topic === "" || topic === "documents" || topic === "method") update({ topic, question: "" });
          }}>
            <option value="">{text("topicBlank")}</option>
            <option value="documents">{text("documents")}</option>
            <option value="method">{text("method")}</option>
          </select>
        </label>
        {draft.topic && <label className="block">
          {text("question")}
          <input data-testid="f05-connect-question" className={fieldClass} type="text" autoComplete="off"
            aria-describedby="f05-connect-private-text-hint" value={draft.question}
            onChange={event => update({ question: event.currentTarget.value })} />
          <span id="f05-connect-private-text-hint">{text("hint")}</span>
        </label>}
        <button type="button" data-testid="f05-connect-review" onClick={review}
          className="min-h-[48px] rounded-xl bg-primary px-4 py-2.5 font-bold text-primaryInk">{text("review")}</button>
        {draft.issue && <p data-testid="f05-connect-clarify" data-reason={draft.issue} role="status">{text(draft.issue)}</p>}
        {draft.phase === "reviewed" && <div data-testid="f05-connect-preview" role="status" className="rounded-xl bg-surfaceSubtle p-3">
          <p className="font-bold">{chosen ? chosen.name : text("generic")}</p>
          <p>{text(draft.topic || "topic")}</p>
          <p data-testid="f05-connect-preview-question" className="whitespace-pre-wrap break-words">{draft.question}</p>
          <p>{text("intro")}</p>
        </div>}
      </>}
      <button type="button" data-testid="f05-connect-pause" className="min-h-[48px] rounded-xl border border-borderStrong px-3 py-2 font-bold"
        onClick={() => update({ phase: "paused", choice: "", topic: "", question: "" })}>{text("pause")}</button>
    </>}
  </div>;
}

/**
 * Cleanly tabbed Schemes & Local Help screen (OCR/Read a Bill moved to its own 3-step ReadBillView).
 * Zero raw snake_case enums, zero 13x13px bare checkboxes, >=48px targets everywhere.
 */
export function F05SupportShell(props: F05SupportProps) {
  return <SupportVisit key={(props.initialSection ?? "support")+":"+(props.savedCaseScope?.id??"general")+":"+(props.savedCaseScope?.revision??"")+":"+(props.savedCaseScope?.ownerGeneration??"")} {...props} />;
}

function SupportVisit({
  t,
  language,
  hideAmounts = false,
  authToken,
  initialSection = "support",
  savedCaseScope,
}: F05SupportProps) {
  const session = useSession();
  const [navigation, setNavigation] = useState<{ tab: "schemes" | "connect" }>(() => ({
    tab: initialSection === "connect" ? "connect" : "schemes",
  }));
  const tabBasis = useRef<typeof navigation | null>(navigation);
  useLayoutEffect(() => {
    tabBasis.current = navigation;
    return () => { if (tabBasis.current === navigation) tabBasis.current = null; };
  }, [navigation]);
  const activeTab = navigation.tab;
  function setActiveTab(tab: typeof activeTab) {
    if (tabBasis.current !== navigation || tab === activeTab) return;
    const next = { tab };
    tabBasis.current = next;
    setNavigation(next);
  }
  const currentVisit = useCallback(() => tabBasis.current === navigation && activeTab === "connect", [navigation, activeTab]);
  const currentDeskVisit = useCallback(() => tabBasis.current === navigation && activeTab === "schemes", [navigation, activeTab]);
  const ownerToken = session.phase === "authenticated" && !session.hydrating && !session.practiceMode && session.founderId &&
    session.authToken === authToken ? authToken : null;
  const guest = session.phase === "guest" && !session.hydrating && !session.authToken && !authToken;
  const scope = useMemo(() => ({}), [navigation, session.generation, session.founderId, session.phase]);
  const maskedConnect = hideAmounts || session.hideAmounts;
  const sheetVisit = useMemo(() => ({}), [scope, ownerToken, guest, language]);

  const schemeHeading = localSchemeHeading(language);
  const savedScopeOwned = !savedCaseScope || Boolean(ownerToken) &&
    savedCaseScope.ownerId===session.founderId && savedCaseScope.ownerGeneration===session.generation;
  const directoryAvailable = import.meta.env.VITE_RENDER_READ_ONLY_STAGING !== "true" &&
    !maskedConnect && !session.practiceMode && Boolean(ownerToken || guest) &&
    savedScopeOwned && session.effectiveLanguage === language &&
    (language === "en" || language === "te" || language === "hi");

  return (
    <div className="space-y-4" data-testid="f05-flow">
      <div className="flex items-center justify-between gap-2 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4">
        <div className="min-w-0">
          <h1 className="text-lg font-extrabold text-ink">
            {activeTab === "connect" ? t.cards.connect.title : t.flows.f05.tabSchemes}
          </h1>
          <p className="text-sm text-inkMuted" lang={activeTab === "schemes" ? schemeHeading.locale : undefined}>
            {activeTab === "connect" ? pickLocalized(language, connectCopy.intro) : schemeHeading.text}
          </p>
        </div>
      </div>

      {import.meta.env.VITE_RENDER_READ_ONLY_STAGING==="true"&&!maskedConnect&&<p role="note" data-testid="f05-demo-no-live-policy" className="rounded-xl border border-borderSubtle bg-surfaceSubtle p-3">{pickLocalized(language,{en:"No real current schemes, eligibility or local contact data are verified in this fictional demo. You can practice checking evidence below or prepare a general question; nothing is submitted.",te:"ఈ ఊహాత్మక అభ్యాసంలో నిజమైన ప్రస్తుత పథకాలు, అర్హత లేదా స్థానిక సంప్రదింపులు నిర్ధారణ కాలేదు. ఆధారాలను చూసే అభ్యాసం చేయవచ్చు లేదా సాధారణ ప్రశ్న సిద్ధం చేసుకోవచ్చు. ఏదీ పంపం.",hi:"इस काल्पनिक अभ्यास में असल मौजूदा योजनाएं, पात्रता या स्थानीय संपर्क सत्यापित नहीं हैं। नीचे स्रोत जांच का अभ्यास करें या सामान्य सवाल तैयार करें। कुछ जमा नहीं होता."})}</p>}

      {/* Clean 2-Tab Split: Schemes vs Local Contacts & Summary */}
      <div className="grid grid-cols-2 gap-2" role="tablist">
        <button
          type="button"
          role="tab"
          data-testid="f05-tab-schemes"
          aria-selected={activeTab === "schemes"}
          onClick={() => setActiveTab("schemes")}
          className={`min-h-[48px] rounded-xl border px-3 py-2 text-sm font-bold ${
            activeTab === "schemes"
              ? "border-primary bg-primary text-primaryInk"
              : "border-borderStrong bg-surfaceRaised text-ink"
          }`}
        >
          {t.flows.f05.tabSchemes}
        </button>
        <button
          type="button"
          role="tab"
          data-testid="f05-tab-connect"
          aria-selected={activeTab === "connect"}
          onClick={() => setActiveTab("connect")}
          className={`min-h-[48px] rounded-xl border px-3 py-2 text-sm font-bold ${
            activeTab === "connect"
              ? "border-primary bg-primary text-primaryInk"
              : "border-borderStrong bg-surfaceRaised text-ink"
          }`}
        >
          {t.flows.f05.tabLocalHelp}
        </button>
      </div>

      {activeTab === "schemes" && savedCaseScope && !savedScopeOwned && !maskedConnect &&
        <p role="status" data-testid="official-source-saved-case-owner-held">{pickLocalized(language,{en:"Could not confirm the selected saved plan for this account. Return to your plan and choose the current one.",te:"ఈ ఖాతాలో ఎంచుకున్న సేవ్ చేసిన ప్లాన్‌ను నిర్ధారించలేకపోయాం. మీ ప్లాన్‌కు తిరిగి వెళ్లి ఇప్పటి ప్లాన్ ఎంచుకోండి.",hi:"इस खाते के लिए चुना हुआ सेव किया प्लान पक्का नहीं हुआ। अपने प्लान पर वापस जाएँ और मौजूदा प्लान चुनें।"})}</p>}
      {activeTab === "schemes" && directoryAvailable &&
        (language === "en" || language === "te" || language === "hi") &&
        <SchemePublicNavigation language={language} visit={sheetVisit} currentVisit={currentDeskVisit} savedCaseScope={ownerToken?savedCaseScope:undefined} />}

      {activeTab === "schemes" && (
        <SchemePreparation key={`${language}:${hideAmounts}`} language={language} hideAmounts={hideAmounts}
          financeVisit={ownerToken && !maskedConnect && session.effectiveLanguage === language &&
            (language === "en" || language === "te" || language === "hi") ? sheetVisit : undefined}
          financeCurrent={currentDeskVisit} />
      )}

      {activeTab === "schemes" && ownerToken && !maskedConnect && (language === "en" || language === "te" || language === "hi") && (
        <WorkAreaDeskPreview language={language} token={ownerToken} visit={sheetVisit} currentVisit={currentDeskVisit} />
      )}

      {/* Tab 2: Local Contacts & Business Summary */}
      {activeTab === "connect" && (
        <div className="space-y-4">
          <section
            data-testid="business-pack-card"
            className="space-y-3 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4"
          >
            {!maskedConnect && (ownerToken || guest)
              ? <PrivateHelpSheet language={language} visit={sheetVisit} currentVisit={currentVisit} />
              : <PrivateHelpSheetClosed language={language} />}
          </section>

          <section data-testid="connect-referral-card" className="space-y-3 rounded-2xl border-2 border-primary bg-surfaceRaised p-4">
            <h2 className="flex items-center gap-2.5 text-base font-bold text-ink">
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primarySoft text-primary">
                <Handshake className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
              </span>
              {pickLocalized(language, connectCopy.heading)}
            </h2>
            {maskedConnect
              ? <p data-testid="f05-connect-masked" role="status">{pickLocalized(language, connectCopy.masked)}</p>
              : ownerToken || guest
                ? <ConnectPreparation language={language} token={ownerToken} scope={scope} currentVisit={currentVisit} />
                : <p role="status">{pickLocalized(language, connectCopy.intro)}</p>}
          </section>
        </div>
      )}
    </div>
  );
}
