import {pickDisplayText} from "../../i18n/displayText";
import beta from "../../i18n/beta-profile.json";
import {
  Briefcase,
  FlaskConical,
  KeyRound,
} from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { ApiError, apiClient, type BusinessProfileResponse, type BusinessProfileReviewRequest, type DomainPackConfig } from "../../api/client";
import { useSession } from "../../app/SessionProvider";
import { ListenPill } from "../../components/ListenPill";
import type { Language, TranslationBundle } from "../../i18n";
import { exactNumber } from "../../i18n/localNumbers";
import { useRegisterVoiceFields } from "../../voice/VoiceFieldContext";
import { BudgetBasis } from "./budget-basis";

export interface FounderOnboardingState {
  businessCategory: DomainPackConfig["business_category"];
  entryMode: "start_new" | "already_running";
  offeringName: string;
  unitLabel: string;
  skills: string[];
  dailyHours: number;
  reportedDailyHours?: number|null;
  equipment: string[];
  totalSavingsInr: number;
  householdReserveInr: number;
  businessLimitInr: number;
  confirmed: boolean;
}

interface F01UnderstandProps {
  t: TranslationBundle;
  language: Language;
  silentMode: boolean;
  hideAmounts: boolean;
  authToken: string | null;
  domainPacks: DomainPackConfig[];
  activePack: DomainPackConfig;
  onboarding: FounderOnboardingState;
  onUpdateOnboarding: (next: FounderOnboardingState) => void;
  onSelectCategory: (category: DomainPackConfig["business_category"]) => void;
  onStartPractice100: () => void;
  onCaptionUpdate: (caption: string) => void;
}

const HOUR_CHOICES = [2, 3, 4, 5, 6, 8] as const;

type ConsentPurposeKey =
  | "voice_transcription"
  | "business_analytics"
  | "referral_sharing"
  | "document_processing";

const profileCopy = {
  stage: { en: "Business stage", te: "వ్యాపార దశ", hi: "कारोबार का चरण" },
  category: { en: "Type of work", te: "పని రకం", hi: "काम का प्रकार" },
  choose: { en: "Choose one", te: "ఒకటి ఎంచుకోండి", hi: "एक चुनें" },
  offer: { en: "What do you plan to offer?", te: "ఏది అందించాలనుకుంటున్నారు?", hi: "आप क्या देना या बेचना चाहते हैं?" },
  unit: { en: "Your exact output unit (for example, one bag)", te: "మీరు లెక్కించే అసలు కొలత (ఉదాహరణకు ఒక సంచి)", hi: "आपकी सही इकाई (जैसे एक थैला)" },
  hours: { en: "Hours available each day", te: "రోజుకు మీకు అందుబాటులో ఉన్న గంటలు", hi: "रोज़ उपलब्ध घंटे" },
  intro: { en: "Enter the details you want to review. Examples or older screen values are not selected for you.", te: "మీరు చూసుకోవాలనుకున్న వివరాలు ఇవ్వండి. ఉదాహరణలు, పాత స్క్రీన్ వివరాలు మీ కోసం ఎంచుకోలేదు.", hi: "जिन बातों की जाँच करनी है, उन्हें भरें। उदाहरण या स्क्रीन की पुरानी जानकारी अपने-आप नहीं चुनी गई है।" },
  privacy: { en: "Use your own words. Leave out contact details and identity numbers.", te: "మీ మాటల్లో రాయండి. సంప్రదింపు వివరాలు, గుర్తింపు సంఖ్యలు రాయవద్దు.", hi: "अपने शब्दों में लिखें। संपर्क की जानकारी और पहचान नंबर न लिखें।" },
  review: { en: "Review these profile details", te: "ఈ వ్యాపార వివరాలు చూసుకోండి", hi: "प्रोफ़ाइल की यह जानकारी जाँचें" },
  reviewNote: { en: "Only the details shown here will be saved. Unlisted skills or tools won't be carried into this profile. Spending limits are checked separately.", te: "ఇక్కడ చూపిన వివరాలు మాత్రమే సేవ్ అవుతాయి. జాబితాలో లేని నైపుణ్యాలు లేదా పనిముట్లు ఈ ప్రొఫైల్‌లో చేర్చం. ఖర్చు పరిమితి లెక్క వేరుగా ఉంటుంది.", hi: "सिर्फ यहाँ दिख रही जानकारी सहेजी जाएगी। सूची में नहीं दिए गए कौशल या औज़ार इस प्रोफ़ाइल में नहीं आएँगे। खर्च की सीमा अलग तरह से जाँची जाती है।" },
  missing: { en: "Choose a stage and type of work, then enter an offer, its unit and your hours.", te: "దశ, పని రకం ఎంచుకుని మీరు అందించేది, దాని కొలత, మీ గంటలు ఇవ్వండి.", hi: "चरण और काम का प्रकार चुनें, फिर अपना ऑफ़र, उसकी इकाई और घंटे भरें।" },
  invalid: { en: "Use short offer and unit labels without contact details. Hours may have up to two decimal places and cannot be more than 16.", te: "సంప్రదింపు వివరాలు లేకుండా అందించేది, కొలత చిన్నగా రాయండి. గంటలు 16 మించకూడదు; దశాంశం తర్వాత రెండు అంకెల వరకు ఇవ్వవచ్చు.", hi: "ऑफ़र और इकाई का नाम छोटा रखें, बिना संपर्क की जानकारी के। घंटे 16 से ज़्यादा न हों। दशमलव के बाद अधिकतम दो अंक।" },
  noTime: { en: "You entered zero hours. No profile will be saved. You can pause or keep working on paper.", te: "మీరు సున్నా గంటలు ఇచ్చారు. ప్రొఫైల్ సేవ్ కాదు. ఆపవచ్చు లేదా కాగితం మీద కొనసాగవచ్చు.", hi: "आपने शून्य घंटे भरे हैं। प्रोफ़ाइल सहेजी नहीं जाएगी। आप रुक सकते हैं या कागज़ पर काम जारी रख सकते हैं।" },
  unlisted: { en: "Not listed", te: "పేర్కొనలేదు", hi: "नहीं बताए" },
  save: { en: "Save this reviewed profile", te: "చూసుకున్న ఈ ప్రొఫైల్‌ను సేవ్ చేయండి", hi: "जाँची हुई यह प्रोफ़ाइल सहेजें" },
  previewing: { en: "Checking this draft. Nothing has been saved.", te: "ఈ వివరాలు చూస్తున్నాం. ఇంకా ఏమీ భద్రపరచలేదు.", hi: "इन जानकारियों की जाँच हो रही है। अभी कुछ सहेजा नहीं गया है।" },
  saving: { en: "Saving the reviewed profile.", te: "చూసుకున్న ప్రొఫైల్ సేవ్ అవుతోంది.", hi: "जाँची हुई प्रोफ़ाइल सहेजी जा रही है।" },
  saved: { en: "Saved and checked against your reviewed details.", te: "సేవ్ అయింది, మీరు చూసుకున్న వివరాలతో సరిపోల్చాం.", hi: "सहेज लिया और आपकी जाँची हुई जानकारी से मिला लिया।" },
  unconfirmed: { en: "The response did not confirm these exact details. Check the profile before trying again.", te: "ఇచ్చిన సమాధానం ఈ వివరాలనే నిర్ధారించలేదు. మళ్లీ ప్రయత్నించే ముందు ప్రొఫైల్ చూడండి.", hi: "जवाब ने इन्हीं बातों की पुष्टि नहीं की। फिर कोशिश करने से पहले प्रोफ़ाइल देखें।" },
  protected: { en: "The account did not accept this profile change. Recheck the plan.", te: "ఈ ప్రొఫైల్ మార్పును ఖాతా అంగీకరించలేదు. ప్రణాళిక మళ్లీ చూసుకోండి.", hi: "खाते ने प्रोफ़ाइल का यह बदलाव स्वीकार नहीं किया। योजना फिर से देखें।" },
  busy: { en: "A prior profile save is still finishing. Review again after it finishes.", te: "ముందటి ప్రొఫైల్ సేవ్ ఇంకా పూర్తవుతోంది. అది అయ్యాక మళ్లీ చూసుకోండి.", hi: "पिछली प्रोफ़ाइल अभी सहेजी जा रही है। उसके पूरा होने पर फिर जाँचें।" },
  pause: { en: "Pause and clear this draft", te: "ఆపి ఈ ముసాయిదాను తీసేయండి", hi: "रुकें और यह मसौदा हटाएँ" },
  paused: { en: "Draft cleared. You can keep working on paper without a saved profile.", te: "ముసాయిదా తీసేశాం. ప్రొఫైల్ సేవ్ చేయకుండా కాగితం మీద కొనసాగవచ్చు.", hi: "मसौदा हटा दिया। प्रोफ़ाइल सहेजे बिना कागज़ पर काम जारी रख सकते हैं।" },
  resume: { en: "Enter a new profile draft", te: "కొత్త ప్రొఫైల్ వివరాలు ఇవ్వండి", hi: "नई प्रोफ़ाइल का मसौदा भरें" },
  mask: { en: "Private profile review is hidden.", te: "ప్రైవేట్ ప్రొఫైల్ వివరాలు దాచబడ్డాయి.", hi: "निजी प्रोफ़ाइल की जाँच छिपी है।" },
  paper: { en: "Paper practice only. Nothing was confirmed on an account.", te: "కాగితం మీద సాధన మాత్రమే. ఖాతాలో ఏదీ నిర్ధారించలేదు.", hi: "सिर्फ कागज़ पर अभ्यास। खाते में किसी जानकारी की पुष्टि नहीं हुई।" },
  paperAction: { en: "Keep these choices on paper", te: "ఈ ఎంపికలను కాగితం మీదే ఉంచండి", hi: "इन विकल्पों को कागज़ पर रखें" },
} as const;

type ProfileChoice = Pick<FounderOnboardingState, "businessCategory" | "entryMode" | "offeringName" | "unitLabel" | "dailyHours" | "skills" | "equipment">;
type ProfileInput = Omit<ProfileChoice, "businessCategory" | "entryMode" | "dailyHours"> & {
  businessCategory: ProfileChoice["businessCategory"] | ""; entryMode: ProfileChoice["entryMode"] | ""; hours: string;
};
type ProfileIssue = "missing" | "invalid" | "noTime" | "unconfirmed" | "protected" | "busy";
type ReviewedProfile = { choice: ProfileChoice; hours: string; hoursLabel: string; hoursHundredths: number; body: BusinessProfileReviewRequest; reviewKey: string; expiry: number };
type ProfileDraft = {
  basis: object; input: ProfileInput; phase: "draft" | "previewing" | "reviewed" | "queued" | "saving" | "saved" | "paused";
  review: ReviewedProfile | null; issue: ProfileIssue | null; saveOrigin?: ProfileDraft;
};
const pendingProfileSaves = new Set<string>();

function freshProfileInput(): ProfileInput {
  return { businessCategory: "", entryMode: "", offeringName: "", unitLabel: "", hours: "", skills: [], equipment: [] };
}
function profileLabel(value: string, max: number) {
  return value.length <= max && value.trim() === value && /[\p{L}\p{Nd}]/u.test(value) &&
    !/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069<>@]|https?:|www\./iu.test(value) &&
    (value.normalize("NFKC").match(/\p{Nd}/gu)?.length ?? 0) < 6;
}

function echoedProfile(actual: BusinessProfileReviewRequest, expected: BusinessProfileReviewRequest) {
  if (!actual || Object.keys(actual).length !== 7) return false;
  const list = (a: unknown, b: string[]) => Array.isArray(a) && a.length === b.length && b.every((v, i) => a[i] === v);
  return actual.business_category === expected.business_category && actual.entry_mode === expected.entry_mode &&
    actual.offering_name === expected.offering_name && actual.unit_label === expected.unit_label &&
    actual.daily_hours === expected.daily_hours && list(actual.skills, expected.skills) && list(actual.equipment, expected.equipment);
}

function ownerProfileMatches(response: BusinessProfileResponse, review: ReviewedProfile) {
  if (!response || typeof response.daily_hours !== "string" || response.status !== "confirmed" ||
      !Number.isSafeInteger(response.version) || response.version < 1) return false;
  const { choice } = review;
  const hours = exactNumber({ text: response.daily_hours, locale: "en" }, "rupees");
  const same = (returned: unknown, authored: string[]) => Array.isArray(returned) &&
    returned.length === authored.length && returned.every((value, index) => value === authored[index]);
  return response.business_category === choice.businessCategory && response.entry_mode === choice.entryMode &&
    response.offering_name === choice.offeringName && response.unit_label === choice.unitLabel &&
    hours.status === "ok" && hours.value === review.hoursHundredths &&
    same(response.skills, choice.skills) && same(response.equipment, choice.equipment);
}

function OwnerProfileReview({ t, language, owner, token, basis, packs, onAccepted }: {
  t: TranslationBundle; language: Language; owner: string; token: string; basis: object;
  packs: DomainPackConfig[]; onAccepted: (profile: ProfileChoice) => void;
}) {
  const c = (key: keyof typeof profileCopy) => pickDisplayText(language,key,profileCopy[key],beta.profileCopy);
  const blank = useMemo<ProfileDraft>(() => ({ basis, input: freshProfileInput(), phase: "draft", review: null, issue: null }), [basis]);
  const [stored, setStored] = useState<ProfileDraft | null>(null);
  const draft = stored?.basis === basis ? stored : blank;
  const current = useRef<ProfileDraft | null>(null);
  const activeBasis = useRef<object | null>(null);
  const claimed = useRef(new WeakSet<ProfileDraft>());
  useLayoutEffect(() => {
    activeBasis.current = basis;
    current.current = blank;
    return () => { activeBasis.current = null; current.current = null; };
  }, [basis, blank]);
  function issue(next: ProfileDraft) {
    current.current = next;
    setStored(next);
  }
  useEffect(() => {
    const clear = () => { if (activeBasis.current === basis) issue({ ...blank, phase: "paused" }); };
    const visibility = () => { if (document.visibilityState !== "visible") clear(); };
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", clear);
    return () => {
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pagehide", clear);
    };
  }, [basis, blank]);

  const live = (candidate: ProfileDraft) => activeBasis.current === basis && current.current === candidate &&
    document.visibilityState === "visible";
  const { input } = draft;
  const pack = packs.find(option => option.business_category === input.businessCategory);
  const packLabel = (option: DomainPackConfig) => option.display_names[language] ?? option.display_names.en ?? option.business_category;
  const stageLabel = (stage: ProfileChoice["entryMode"]) => stage === "start_new" ? t.entryStartNew : t.entryAlreadyRunning;

  function edit(next: Partial<ProfileInput>) {
    if (!live(draft) || (draft.phase !== "draft" && draft.phase !== "previewing")) return;
    issue({ ...draft, phase: "draft", review: null, input: { ...input, ...next }, issue: null });
  }
  function review() {
    if (!live(draft) || draft.phase !== "draft") return;
    const hours = exactNumber({ text: input.hours, locale: language }, "rupees");
    if (hours.status === "ok" && hours.value === 0) return issue({ ...draft, issue: "noTime" });
    if (!input.businessCategory || !pack || !input.entryMode || !input.offeringName.trim() || !input.unitLabel.trim() ||
        hours.status === "missing") return issue({ ...draft, issue: "missing" });
    if (!profileLabel(input.offeringName, 160) || !profileLabel(input.unitLabel, 40) ||
        hours.status !== "ok" || hours.value > 1600) return issue({ ...draft, issue: "invalid" });
    const choice: ProfileChoice = { businessCategory: input.businessCategory, entryMode: input.entryMode,
      offeringName: input.offeringName, unitLabel: input.unitLabel, dailyHours: hours.value / 100,
      skills: [...input.skills], equipment: [...input.equipment] };
    const exactHours = (Math.floor(hours.value / 100)) + "." + String(hours.value % 100).padStart(2, "0");
    const body: BusinessProfileReviewRequest = {
      business_category: choice.businessCategory, entry_mode: choice.entryMode,
      unit_label: choice.unitLabel, offering_name: choice.offeringName, daily_hours: exactHours,
      skills: [...choice.skills], equipment: [...choice.equipment],
    };
    const sent: ProfileDraft = { ...draft, phase: "previewing", review: null, issue: null };
    issue(sent);
    void (async () => {
      try {
        const response = await apiClient.previewBusinessProfile(body, token);
        if (!live(sent)) return;
        if (!response || response.saved !== false || !echoedProfile(response.reviewed, body) ||
            typeof response.review_key !== "string" || !response.review_key.trim() ||
            !Number.isSafeInteger(response.expires_at_epoch_s) || response.expires_at_epoch_s <= Math.floor(Date.now() / 1000)) {
          issue({ ...sent, phase: "draft", issue: "unconfirmed" });
          return;
        }
        issue({ ...sent, phase: "reviewed", review: { choice, body, hours: exactHours, hoursLabel: input.hours,
          hoursHundredths: hours.value, reviewKey: response.review_key, expiry: response.expires_at_epoch_s }, issue: null });
      } catch {
        if (live(sent)) issue({ ...sent, phase: "draft", issue: "unconfirmed" });
      }
    })();
  }
  function save() {
    if (!live(draft) || draft.phase !== "reviewed" || !draft.review) return;
    if (draft.review.expiry <= Math.floor(Date.now() / 1000)) {
      issue({ ...draft, phase: "draft", review: null, issue: "unconfirmed" }); return;
    }
    issue({ ...draft, phase: "queued", saveOrigin: draft });
  }
  function pause() {
    const now = current.current;
    if (!now || !live(now) || now !== draft && now.saveOrigin !== draft) return;
    issue({ ...blank, phase: "paused" });
  }

  useEffect(() => {
    if (draft.phase !== "reviewed" || !draft.review) return;
    const timer = window.setTimeout(() => {
      if (live(draft)) issue({ ...draft, phase: "draft", review: null, issue: "unconfirmed" });
    }, Math.min(300_000, Math.max(0, draft.review.expiry * 1000 - Date.now())));
    return () => window.clearTimeout(timer);
  }, [draft]);

  // Only committed current queued work may leave the editor. Same-turn edits,
  // Cancel/Hide or a new owner retire it before an effect can dispatch.
  useEffect(() => {
    if (draft.phase !== "queued" || !draft.review || !live(draft) || claimed.current.has(draft)) return;
    claimed.current.add(draft);
    if (pendingProfileSaves.has(owner)) {
      issue({ ...draft, phase: "draft", review: null, issue: "busy", saveOrigin: undefined });
      return;
    }
    const checked = draft.review;
    const { choice } = checked;
    if (checked.expiry <= Math.floor(Date.now() / 1000)) {
      issue({ ...draft, phase: "draft", review: null, saveOrigin: undefined, issue: "unconfirmed" }); return;
    }
    pendingProfileSaves.add(owner);
    const sent: ProfileDraft = { ...draft, phase: "saving", saveOrigin: undefined };
    issue(sent);
    void (async () => {
      try {
        const response = await apiClient.saveReviewedBusinessProfile(checked.body, token, checked.reviewKey);
        if (!live(sent)) return;
        if (!ownerProfileMatches(response, checked)) {
          issue({ ...sent, phase: "draft", review: null, issue: "unconfirmed" });
          return;
        }
        onAccepted(choice);
        issue({ ...sent, phase: "saved", review: { ...checked, reviewKey: "", expiry: 0 } });
      } catch (error) {
        if (live(sent)) issue({ ...sent, phase: "draft", review: null,
          issue: error instanceof ApiError && error.status === 409 ? "protected" : "unconfirmed" });
      } finally {
        pendingProfileSaves.delete(owner);
      }
    })();
  }, [draft, basis, owner, token, onAccepted]);

  const fieldClass = "min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceSubtle px-3 py-2 text-base text-ink";
  const chips = (key: "skills" | "equipment") => key === "skills" ? pack?.skill_chips ?? [] : pack?.equipment_chips ?? [];
  const listed = (key: "skills" | "equipment", ids: string[]) => ids.map(id => {
    const chip = chips(key).find(ch => ch.id === id);
    return chip?.[language] ?? chip?.en ?? id;
  }).join(", ") || c("unlisted");
  const line = (label: string, value: string, id: string) => (
    <div><dt className="font-semibold">{label}</dt><dd data-testid={id} className="whitespace-pre-wrap break-words">{value}</dd></div>
  );
  const button = "min-h-[48px] rounded-xl border border-borderStrong px-4 py-2 text-sm font-bold";
  return <section data-testid="f01-profile-review-card" className="space-y-3 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4">
    <h2 className="text-lg font-bold text-ink">{t.flows.f01.businessStageHeading}</h2>
    <p>{c("intro")}</p>
    {(draft.phase === "draft" || draft.phase === "previewing") && <>
      <div className="grid gap-2 sm:grid-cols-2">
        <label>{c("stage")}
          <select className={fieldClass} data-testid="f01-profile-stage" value={input.entryMode} onChange={event => {
            const entryMode = event.currentTarget.value;
            if (entryMode === "" || entryMode === "start_new" || entryMode === "already_running") edit({ entryMode });
          }}>
            <option value="">{c("choose")}</option>
            <option value="start_new">{t.entryStartNew}</option>
            <option value="already_running">{t.entryAlreadyRunning}</option>
          </select>
        </label>
        <label>{c("category")}
          <select className={fieldClass} data-testid="f01-profile-category" value={input.businessCategory} onChange={event => {
            const requested = event.currentTarget.value;
            const option = packs.find(row => row.business_category === requested);
            if (option || !requested) edit({ businessCategory: option?.business_category ?? "", skills: [], equipment: [] });
          }}>
            <option value="">{c("choose")}</option>
            {packs.map(option => <option key={option.business_category} value={option.business_category}>{packLabel(option)}</option>)}
          </select>
        </label>
      </div>
      <label className="block">{c("offer")}
        <input type="text" maxLength={160} data-testid="f01-profile-offer" value={input.offeringName} autoComplete="off"
          className={fieldClass} onChange={event => edit({ offeringName: event.currentTarget.value })} />
      </label>
      <label className="block">{c("unit")}
        <input type="text" maxLength={40} data-testid="f01-profile-unit" value={input.unitLabel} autoComplete="off"
          className={fieldClass} onChange={event => edit({ unitLabel: event.currentTarget.value })} />
      </label>
      <p className="text-sm text-inkMuted">{c("privacy")}</p>
      <label className="block">{c("hours")}
        <input type="text" inputMode="decimal" maxLength={32} data-testid="f01-profile-hours" value={input.hours} autoComplete="off"
          className={fieldClass} onChange={event => edit({ hours: event.currentTarget.value })} />
      </label>
      {pack && (["skills", "equipment"] as const).map(key => chips(key).length ? <fieldset key={key} className="space-y-1">
        <legend className="font-bold">{key === "skills" ? t.flows.f01.skillsLabel : t.flows.f01.toolsLabel}</legend>
        <div className="flex flex-wrap gap-2">{chips(key).map(chip => !chip.id ? null :
          <button type="button" className={button} key={chip.id} data-testid={"f01-profile-" + key + "-" + chip.id}
            aria-pressed={input[key].includes(chip.id)}
            onClick={() => {
              const id = chip.id;
              if (id) edit({ [key]: input[key].includes(id) ? input[key].filter(item => item !== id) : [...input[key], id] });
            }}>{chip[language] ?? chip.en ?? chip.id}</button>)}</div>
      </fieldset> : null)}
      <button type="button" data-testid="f01-profile-review" disabled={draft.phase === "previewing"} className={button} onClick={review}>{c("review")}</button>
    </>}
    {draft.phase === "previewing" && <p role="status">{c("previewing")}</p>}
    {draft.review && pack && <div data-testid="f01-profile-readback" className="space-y-2 rounded-xl bg-surfaceSubtle p-3">
      <dl className="grid gap-2 sm:grid-cols-2">
        {line(c("stage"), stageLabel(draft.review.choice.entryMode), "f01-profile-reviewed-stage")}
        {line(c("category"), packLabel(pack), "f01-profile-reviewed-category")}
        {line(c("offer"), draft.review.choice.offeringName, "f01-profile-reviewed-offer")}
        {line(c("unit"), draft.review.choice.unitLabel, "f01-profile-reviewed-unit")}
        {line(c("hours"), draft.review.hoursLabel, "f01-profile-reviewed-hours")}
        {line(t.flows.f01.skillsLabel, listed("skills", draft.review.choice.skills), "f01-profile-reviewed-skills")}
        {line(t.flows.f01.toolsLabel, listed("equipment", draft.review.choice.equipment), "f01-profile-reviewed-tools")}
      </dl>
      {draft.phase !== "saved" && <p>{c("reviewNote")}</p>}
      {draft.phase === "reviewed" && <div className="flex flex-wrap gap-2">
        <button type="button" data-testid="f01-profile-save" className={button} onClick={save}>{c("save")}</button>
        <button type="button" data-testid="f01-profile-edit" className={button} onClick={() => {
          if (live(draft)) issue({ ...draft, phase: "draft", review: null });
        }}>{t.myBusiness.editManuallyBtn}</button>
      </div>}
      {(draft.phase === "queued" || draft.phase === "saving") && <p role="status">{c("saving")}</p>}
      {draft.phase === "saved" && <p role="status" data-testid="f01-profile-saved">{c("saved")}</p>}
    </div>}
    {draft.issue && <p role="status" data-testid={draft.issue === "protected" ? "f01-a20-protected-alert" : "f01-profile-clarify"} data-reason={draft.issue}>{c(draft.issue)}</p>}
    {draft.phase === "paused" && <p role="status" data-testid="f01-profile-paused">{c("paused")}</p>}
    {draft.phase === "saved" || draft.phase === "paused"
      ? <button type="button" data-testid="f01-profile-resume" className={button} onClick={() => {
          if (live(draft)) issue({ ...blank });
        }}>{c("resume")}</button>
      : draft.phase !== "saving" && <button type="button" data-testid="f01-profile-pause" className={button} onClick={pause}>{c("pause")}</button>}
  </section>;
}


export function F01UnderstandShell({
  t,
  language,
  silentMode,
  hideAmounts,
  authToken,
  domainPacks,
  activePack,
  onboarding,
  onUpdateOnboarding,
  onSelectCategory,
  onStartPractice100,
  onCaptionUpdate,
}: F01UnderstandProps) {
  const session = useSession();

  const [consents, setConsents] = useState<Record<ConsentPurposeKey, boolean>>({
    voice_transcription: true,
    business_analytics: true,
    referral_sharing: false,
    document_processing: false,
  });
  const [paperNoted, setPaperNoted] = useState(false);
  const ownerToken = session.phase === "authenticated" && !session.hydrating && !session.practiceMode &&
    !!session.founderId && authToken && session.authToken === authToken ? authToken : null;
  const localPlan = (session.phase === "guest" && !session.authToken && !session.hydrating) || session.practiceMode;
  const maskedProfile = hideAmounts || session.hideAmounts || session.phase === "locked";
  const visibleDomainPacks = useMemo(() => domainPacks.filter(
    pack => session.bootstrap?.domains_enabled?.[pack.business_category] !== false,
  ), [domainPacks, session.bootstrap?.domains_enabled]);
  const ownerBasis = useMemo(() => ({}), [ownerToken, session.founderId, session.generation, language, maskedProfile,
    visibleDomainPacks, session.capitalFirewall]);
  const latestOnboarding = useRef(onboarding);
  const paperVisit = useMemo(() => ({}), [localPlan, session.generation, session.founderId, maskedProfile, onboarding]);
  const currentPaper = useRef<object | null>(null);
  useLayoutEffect(() => { latestOnboarding.current = onboarding; }, [onboarding]);
  useLayoutEffect(() => {
    currentPaper.current = localPlan && !maskedProfile ? paperVisit : null;
    return () => { currentPaper.current = null; };
  }, [paperVisit, localPlan, maskedProfile]);
  const acceptOwnerProfile = useCallback((values: ProfileChoice) => {
    onUpdateOnboarding({ ...latestOnboarding.current, ...values, reportedDailyHours:values.dailyHours,confirmed: true });
  }, [onUpdateOnboarding]);

  // The paper practice can still use the old hours control; it cannot author an account profile.
  const hoursRevision = useRef(0);
  useRegisterVoiceFields("f01_understand", {
    screenId: "f01_understand",
    priority: 10,
    fields: localPlan && !maskedProfile ? [{ name: "daily_hours", label: t.flows.f01.dailyHoursLabel, type: "number" }] : [],
    getFieldRevisions: () => ({ daily_hours: hoursRevision.current }),
    applyVoiceUpdates: (updates, baseRevs) => {
      if (updates.daily_hours === null || updates.daily_hours === undefined) return { applied: [], skipped: [] };
      if (currentPaper.current !== paperVisit || hoursRevision.current > (baseRevs.daily_hours ?? 0)) {
        return { applied: [], skipped: ["daily_hours"] };
      }
      const value = Number(String(updates.daily_hours).replace(/[^\d.]/g, ""));
      if (!Number.isFinite(value) || value < 1 || value > 16) return { applied: [], skipped: ["daily_hours"] };
      ++hoursRevision.current;
      onUpdateOnboarding({ ...onboarding, dailyHours: value,reportedDailyHours:value });
      return { applied: ["daily_hours"], skipped: [] };
    },
  });

  const consentItems: ReadonlyArray<{ key: ConsentPurposeKey; label: string }> = [
    { key: "voice_transcription", label: t.preferences.consentVoice },
    { key: "business_analytics", label: t.preferences.consentAnalytics },
    { key: "referral_sharing", label: t.preferences.consentReferral },
    { key: "document_processing", label: t.preferences.consentDocuments },
  ];

  // Hydrate consents when authenticated
  useEffect(() => {
    if (!authToken) return;
    let active = true;
    void apiClient
      .listConsents(authToken)
      .then((res) => {
        if (!active) return;
        const next: Record<ConsentPurposeKey, boolean> = {
          voice_transcription: true,
          business_analytics: true,
          referral_sharing: false,
          document_processing: false,
        };
        const seen = new Set<string>();
        for (const row of res.consents) {
          if (!seen.has(row.purpose) && row.purpose in next) {
            seen.add(row.purpose);
            next[row.purpose as ConsentPurposeKey] = row.status === "granted";
          }
        }
        setConsents(next);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [authToken]);

  function toggleChip(list: string[], item: string): string[] {
    return list.includes(item) ? list.filter((x) => x !== item) : [...list, item];
  }

  async function handleConsentToggle(purpose: ConsentPurposeKey, checked: boolean) {
    setConsents((prev) => ({ ...prev, [purpose]: checked }));
    if (authToken) {
      try {
        await apiClient.updateConsent(
          { purpose, action: checked ? "grant" : "withdraw", policy_version: "2025-11-13" },
          authToken,
        );
        await session.refreshConsents();
      } catch {
        setConsents((prev) => ({ ...prev, [purpose]: !checked }));
      }
    }
  }

  return (
    <div className="space-y-4" data-testid="f01-flow">
      {maskedProfile ? <p role="status" data-testid="f01-profile-masked">{pickDisplayText(language,"mask",profileCopy.mask,beta.profileCopy)}</p> :
        ownerToken && session.founderId ? <OwnerProfileReview t={t} language={language} owner={session.founderId}
          token={ownerToken} basis={ownerBasis} packs={visibleDomainPacks} onAccepted={acceptOwnerProfile} /> : null}
      {localPlan && !maskedProfile && <>
      {/* Entry Fork & Type of Work, for local paper practice only */}
      <section className="space-y-4 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primarySoft text-primary">
              <Briefcase className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
            </span>
            <h2 className="break-words text-lg font-bold text-ink" data-testid="f01-domain-heading">
              {t.entryForkTitle} · {t.flows.f01.businessStageHeading}
            </h2>
          </div>

          <ListenPill
            variant="icon"
            text={`${t.entryForkTitle}. ${t.flows.f01.businessStageHeading}`}
            ariaLabel={`${t.repeatAudio}: ${t.flows.f01.businessStageHeading}`}
            language={language}
            silentMode={silentMode}
            slowMode={true}
            onSpoken={onCaptionUpdate}
          />
        </div>

        <div className="grid grid-cols-2 gap-2" role="group" aria-label={t.entryForkTitle}>
          <button
            type="button"
            data-testid="entry-mode-start-new"
            aria-pressed={onboarding.entryMode === "start_new"}
            onClick={() => { if (currentPaper.current === paperVisit) onUpdateOnboarding({ ...onboarding, entryMode: "start_new" }); }}
            className={`min-h-[52px] rounded-xl border-2 px-3.5 py-3 text-sm font-bold transition-colors ${
              onboarding.entryMode === "start_new"
                ? "border-primary bg-primary text-primaryInk"
                : "border-borderSubtle bg-surfaceSubtle text-ink"
            }`}
          >
            {t.entryStartNew}
          </button>
          <button
            type="button"
            data-testid="entry-mode-already-running"
            aria-pressed={onboarding.entryMode === "already_running"}
            onClick={() => { if (currentPaper.current === paperVisit) onUpdateOnboarding({ ...onboarding, entryMode: "already_running" }); }}
            className={`min-h-[52px] rounded-xl border-2 px-3.5 py-3 text-sm font-bold transition-colors ${
              onboarding.entryMode === "already_running"
                ? "border-primary bg-primary text-primaryInk"
                : "border-borderSubtle bg-surfaceSubtle text-ink"
            }`}
          >
            {t.entryAlreadyRunning}
          </button>
        </div>

        <div className="flex flex-wrap gap-2" role="group" aria-label={t.a11y.businessCategories}>
          {visibleDomainPacks.map((pack) => {
            const selected = onboarding.businessCategory === pack.business_category;
            const label =
              pack.display_names[language] ?? pack.display_names.en ?? pack.business_category;
            return (
              <button
                key={pack.business_category}
                type="button"
                data-testid={`domain-pack-${pack.business_category}`}
                aria-pressed={selected}
                onClick={() => { if (currentPaper.current === paperVisit) onSelectCategory(pack.business_category); }}
                className={`min-h-[48px] rounded-xl border-2 px-3.5 py-2.5 text-sm font-bold transition-colors ${
                  selected
                    ? "border-primary bg-primary text-primaryInk"
                    : "border-borderSubtle bg-surfaceSubtle text-ink"
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      </section>

      {/* Skills, Hours & Tools (Tap Only — No Typing) */}
      <section className="space-y-4 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-ink">{t.cards.f01.title}</h2>
            <p className="text-base text-inkMuted">{t.flows.f01.tapHint}</p>
          </div>
          <ListenPill
            text={t.flows.f01.tapHint}
            label={t.repeatAudio}
            ariaLabel={`${t.repeatAudio}: ${t.cards.f01.title}`}
            language={language}
            silentMode={silentMode}
            hideAmounts={hideAmounts}
            onSpoken={onCaptionUpdate}
          />
        </div>

        {/* Skills */}
        <div className="space-y-2">
          <p className="text-sm font-bold text-inkMuted">{t.flows.f01.skillsLabel}</p>
          <div className="flex flex-wrap gap-2">
            {activePack.skill_chips.map((opt) => {
              const id = opt.id ?? "";
              const selected = onboarding.skills.includes(id);
              const label = opt[language] ?? opt.en ?? id;
              return (
                <button
                  key={id}
                  type="button"
                  data-testid={`skill-${id}`}
                  aria-pressed={selected}
                  onClick={() => {
                    if (currentPaper.current === paperVisit) onUpdateOnboarding({
                      ...onboarding,
                      skills: toggleChip(onboarding.skills, id),
                    });
                  }}
                  className={`min-h-[48px] rounded-xl border-2 px-3.5 py-2.5 text-sm font-bold ${
                    selected
                      ? "border-primary bg-primary text-primaryInk"
                      : "border-borderSubtle bg-surfaceSubtle text-ink"
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Daily Hours */}
        <div className="space-y-2">
          <p className="text-sm font-bold text-inkMuted">{t.flows.f01.dailyHoursLabel}</p>
          <div className="flex flex-wrap gap-2">
            {HOUR_CHOICES.map((hrs) => (
              <button
                key={hrs}
                type="button"
                data-testid={`hours-${hrs}`}
                aria-pressed={onboarding.dailyHours === hrs}
                onClick={() => { if (currentPaper.current === paperVisit) { ++hoursRevision.current; onUpdateOnboarding({ ...onboarding, dailyHours: hrs,reportedDailyHours:hrs }); } }}
                className={`min-h-[48px] min-w-[64px] rounded-xl border-2 px-3.5 py-2.5 text-sm font-bold tabular-nums ${
                  onboarding.dailyHours === hrs
                    ? "border-primary bg-primary text-primaryInk"
                    : "border-borderSubtle bg-surfaceSubtle text-ink"
                }`}
              >
                {hrs} {t.flows.f01.hourUnit}
              </button>
            ))}
          </div>
        </div>

        {/* Equipment */}
        <div className="space-y-2">
          <p className="text-sm font-bold text-inkMuted">{t.flows.f01.toolsLabel}</p>
          <div className="flex flex-wrap gap-2">
            {activePack.equipment_chips.map((eq) => {
              const id = eq.id ?? "";
              const selected = onboarding.equipment.includes(id);
              const label = eq[language] ?? eq.en ?? id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => {
                    if (currentPaper.current === paperVisit) onUpdateOnboarding({
                      ...onboarding,
                      equipment: toggleChip(onboarding.equipment, id),
                    });
                  }}
                  className={`min-h-[48px] rounded-xl border-2 px-3.5 py-2.5 text-sm font-bold ${
                    selected
                      ? "border-primary bg-primary text-primaryInk"
                      : "border-borderSubtle bg-surfaceSubtle text-ink"
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      <section className="space-y-2 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4">
        <button type="button" data-testid="confirm-onboarding-btn"
          onClick={() => { if (currentPaper.current === paperVisit) setPaperNoted(true); }}
          className="min-h-[48px] w-full rounded-xl border border-borderStrong px-4 py-3 font-bold">
          {pickDisplayText(language,"paperAction",profileCopy.paperAction,beta.profileCopy)}
        </button>
        {paperNoted && <p role="status">{pickDisplayText(language,"paper",profileCopy.paper,beta.profileCopy)}</p>}
      </section>
      </>}

      <BudgetBasis language={language} authToken={authToken} hideAmounts={hideAmounts}
        planScope={JSON.stringify([onboarding.businessCategory, onboarding.entryMode])} />

      {/* ₹100 Practice & Keypad Backup */}
      <section className="space-y-3 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4">
        <div className="flex items-center gap-2.5">
          <span
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
            style={{ backgroundColor: "var(--tint-marigold-bg)", color: "var(--tint-marigold-fg)" }}
          >
            <FlaskConical className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
          </span>
          <h3 className="text-base font-bold text-ink">{t.flows.f01.practiceHeading}</h3>
        </div>

        <button
          type="button"
          data-testid="f01-practice-100-btn"
          onClick={onStartPractice100}
          className="min-h-[52px] w-full rounded-2xl bg-accent px-4 py-3.5 text-base font-bold text-accentInk"
        >
          {t.flows.f01.practice100Btn}
        </button>
      </section>

      {/* Privacy & Shared-Phone PIN */}
      <section className="space-y-3 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primarySoft text-primary">
            <KeyRound className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
          </span>
          <h3 className="text-base font-bold text-ink">{t.flows.f01.consentsHeading}</h3>
        </div>
        <p className="text-sm text-inkMuted">{t.flows.f01.consentsHint}</p>

        <div className="space-y-2.5">
          {consentItems.map((item) => (
          <button
            key={item.key}
            type="button"
            data-testid={`f01-consent-${item.key}`}
            role="switch"
            aria-checked={Boolean(consents[item.key])}
            onClick={() => void handleConsentToggle(item.key, !consents[item.key])}
            className={`flex min-h-[52px] w-full items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left text-sm font-bold ${
              consents[item.key]
                ? "border-primary bg-primarySoft text-ink"
                : "border-borderStrong bg-surfaceSubtle text-inkMuted"
            }`}
          >
            <span>{item.label}</span>
            <span className={consents[item.key] ? "text-primary" : "text-inkMuted"}>
              {consents[item.key] ? t.preferences.consentGranted : t.preferences.consentWithdrawn}
            </span>
          </button>
          ))}
        </div>
      </section>
    </div>
  );
}
