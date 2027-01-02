import { lazy, Suspense, useCallback, useLayoutEffect, useRef, useState } from "react";
import { AudienceGate, audienceCopy } from "./screens/AudienceGate";
import { LanguageStart } from "./screens/LanguageStart";
// The audience screen uses these header/display styles before either practice module loads.
import "./features/founder_local_journey/guided-intake.css";
const OfflineLearningPractice=lazy(()=>import("./features/child_learning/OfflineLearningPractice").then(m=>({default:m.OfflineLearningPractice})));
const FounderLocalJourney=lazy(()=>import("./features/founder_local_journey"));
import { ScreenLoading } from "./components/ScreenLoading";
import { BrandMark } from "./components/BrandMark";
import { ArrowLeft, BookOpen, BriefcaseBusiness, ChevronRight } from "lucide-react";
import type { CanvasLocale } from "./features/founder_canvas/model";
import type { Language } from "./i18n";
import type {AuthTestTask} from "./app/authTestTasks";
import { takeAuthTestPlanHandoff, type AuthTestPlanEnvelope } from "./features/founder_local_journey/auth-test-plan-handoff";
import { acceptDemoTransfer, demoWords, demoLatestTransfer, type DemoTransfer } from "./demo/joinedDecision";

// Only the explicitly chosen owner branch imports and mounts legacy services.
const AdultOwnerEntry = lazy(() => import("./App").then(module => ({ default: module.AdultOwnerEntry })));
type Theme = "light" | "dark" | "high-contrast";
// Build-time containment for the public, fictional Render staging artifact.
const fictionalStage = import.meta.env.VITE_RENDER_READ_ONLY_STAGING === "true";
const authTestStage = import.meta.env.VITE_RENDER_AUTH_TEST === "true";
const ownerPlannerEntryProfile=import.meta.env.MODE==="authenticated-owner-planner"&&import.meta.env.VITE_ENABLE_FOUNDER_PLANNER_AUTHENTICATED_LIVE==="true"?"live" as const:import.meta.env.MODE==="owner-planner-contract-test"&&import.meta.env.VITE_ENABLE_FOUNDER_PLANNER_OWNER_CONTRACT_TEST==="true"?"test" as const:null;
const privateSession = import.meta.env.VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_SESSION === "true";
const privatePlanner = import.meta.env.VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_LIVE === "true";
const testNotice={"en":"Test accounts only. Reviewed test records really save to the isolated test database. Start invented labels and notes with Test; never use real personal, customer or business details. No live AI, uploads, money transfer or outreach.","te":"పరీక్ష ఖాతాలు మాత్రమే. పరిశీలించిన పరీక్ష రికార్డులు ప్రత్యేక పరీక్ష డేటాబేస్‌లో సేవ్ అవుతాయి. కల్పిత పేర్లు, గమనికలు Test తో ప్రారంభించండి. నిజమైన వ్యక్తిగత, కస్టమర్ లేదా వ్యాపార వివరాలు వద్దు. ప్రత్యక్ష AI, ఫైళ్లు, డబ్బు పంపడం లేదా సందేశాలు లేవు.","hi":"केवल परीक्षण खाते। समीक्षा किए गए परीक्षण रिकॉर्ड अलग परीक्षण डेटाबेस में सच में सहेजे जाते हैं। काल्पनिक नाम और नोट Test से शुरू करें; वास्तविक निजी, ग्राहक या कारोबार के विवरण न दें। लाइव AI, फ़ाइल, पैसे भेजना या संदेश नहीं।"} as const;
function TestNotice({locale,owner=false}:{locale:CanvasLocale;owner?:boolean}) {
 const compact=({en:{owner:"Test account records are saved. Use invented Test labels only. No real identities, payments, uploads or outreach.",guest:"Use invented examples. Private practice does not save.",details:"Test account details"},te:{owner:"పరీక్ష ఖాతాలో మీరు రాసిన లెక్కలు సేవ్ అవుతాయి. Test తో మొదలయ్యే కల్పిత వివరాలే వాడండి. నిజమైన వివరాలు, డబ్బు, ఫైళ్లు వద్దు.",guest:"కల్పిత ఉదాహరణలే వాడండి. ఇక్కడ మీరు చెప్పినవి సేవ్ చేయం.",details:"పరీక్ష ఖాతా గురించి"},hi:{owner:"टेस्ट खाते का हिसाब सेव होता है। Test से शुरू होने वाली बनाई हुई जानकारी दें। असली पहचान, पैसा या फ़ाइल न भेजें।",guest:"बनाए हुए उदाहरण लें। यहाँ आपके जवाब सेव नहीं होते।",details:"टेस्ट खाते की जानकारी"}} as const)[locale];
 if(privateSession)return <aside role="note" data-testid="authenticated-test-notice" className="stage-preview-note" lang={locale}>{locale==="hi"?"निजी जाँच: तय काल्पनिक किराना उदाहरण। असली जानकारी या व्यापार रिकॉर्ड नहीं।":locale==="te"?"వ్యక్తిగత పరీక్ష: కల్పిత కిరాణా ఉదాహరణపై గరిష్ఠంగా మూడు AI జవాబులు. నిర్ణయించిన ఎంపికలే పంపండి. నిజమైన వివరాలు లేదా వ్యాపార రికార్డులు వద్దు.":"Private synthetic test: at most three AI turns for one approved Hindi shop example. No real details or business records."}</aside>;
 if(privatePlanner)return <aside role="note" data-testid="authenticated-test-notice" className="stage-preview-note" lang={locale}>{locale==="hi"?"केवल निजी जाँच। पहले से तय काल्पनिक किराना उदाहरण पर AI का एक जवाब जाँचेंगे। असली जानकारी न दें; कोई व्यापार रिकॉर्ड नहीं बनेगा।":locale==="te"?"ఇది వ్యక్తిగత పరీక్ష మాత్రమే. ముందే నిర్ణయించిన కల్పిత కిరాణా వివరాలతో ఒక AI జవాబు పరీక్షిస్తాం. నిజమైన వివరాలు వద్దు; వ్యాపార రికార్డు సేవ్ కాదు.":"Private test only. One approved invented shop example may be sent to AI. No real details or business records."}</aside>;
 return <aside role="note" data-testid="authenticated-test-notice" className="stage-preview-note auth-test-notice" lang={locale}><p>{owner?compact.owner:compact.guest}</p><details className="stage-preview-details"><summary>{compact.details}</summary><p>{testNotice[locale]}</p></details></aside>;
}
const stageNotice = {
  en: "Fictional demo. Explore the full app using invented details. Changes reset when you leave or reload. No real accounts, money, uploads or live advice.",
  te: "నమూనా మాత్రమే. ఊహాత్మక వివరాలతో యాప్ చూడండి. బయటకు వెళితే లేదా పేజీ తెరిస్తే వివరాలు తొలగుతాయి. నిజమైన ఖాతాలు, చెల్లింపులు, ఫైళ్లు, ప్రస్తుత సలహాలు లేవు.",
  hi: "केवल नमूना। काल्पनिक जानकारी से ऐप देखें। बाहर जाने या पेज दोबारा खोलने पर बदलाव मिट जाएंगे। असली खाते, पैसे, फ़ाइलें या लाइव सलाह उपलब्ध नहीं हैं।",
} as const;
const stageCompact={
 en:{before:"Fictional demo. Use invented details.",short:"Fictional only. No real accounts, money, uploads or live advice. Exit or reload clears.",details:"Demo details",title:"How would you like to begin?",intro:"Try a business idea or explore a separate fictional workspace. Nothing becomes a real record.",back:"Back"},
 te:{before:"నమూనా మాత్రమే. ఊహాత్మక వివరాలు వాడండి.",short:"నమూనా మాత్రమే. నిజమైన ఖాతాలు, డబ్బు, ఫైళ్లు, ప్రస్తుత సలహా లేవు. బయటకు వెళ్తే లేదా మళ్లీ తెరిస్తే వివరాలు పోతాయి.",details:"నమూనా వివరాలు",title:"ఎలా మొదలు పెట్టాలి?",intro:"వ్యాపార ఆలోచనను ప్రయత్నించండి లేదా వేరే నమూనా వ్యాపారం చూడండి. నిజమైన రికార్డు కాదు.",back:"వెనక్కి"},
 hi:{before:"काल्पनिक अभ्यास। बनाई हुई जानकारी दें।",short:"केवल काल्पनिक अभ्यास। असली खाते, पैसे, फ़ाइलें, लाइव सलाह नहीं। बाहर जाने या फिर खोलने पर मिटेगा।",details:"अभ्यास का विवरण",title:"कैसे शुरू करें?",intro:"कारोबार की सोच जांचें या अलग काल्पनिक कारोबार देखें। असल रिकॉर्ड नहीं बनेगा।",back:"वापस"},
} as const;
function StagePreviewNotice({locale,allLanguages=false,owner=false}:{locale:CanvasLocale;allLanguages?:boolean;owner?:boolean}){
 const languages:CanvasLocale[]=allLanguages?["te","hi","en"]:[locale];
 return <aside role="note" data-testid={owner?"fictional-demo-owner":"fictional-stage-notice"} className="stage-preview-note" data-all-languages={allLanguages} lang={locale}>
  <div className="stage-preview-content"><div className={allLanguages?"stage-preview-languages":"stage-preview-one"}>{languages.map(l=><p lang={l} key={l}>{allLanguages?stageCompact[l].before:stageCompact[l].short}</p>)}</div>
  <details className="stage-preview-details"><summary>{allLanguages?"వివరాలు / विवरण / Details":stageCompact[locale].details}</summary>{languages.map(l=><p key={l} lang={l}>{stageNotice[l]}</p>)}</details>
  {owner&&demoLatestTransfer()&&<p data-testid="demo-joined-case" className="stage-preview-joined">{demoWords(locale).copied}</p>}</div>
  {owner&&<button type="button" className="stage-preview-exit" data-testid="exit-fictional-demo" onClick={()=>window.location.replace("/")}>{({en:"Exit and clear demo",te:"నమూనాను ముగించి తొలగించండి",hi:"नमूना बंद करके साफ़ करें"})[locale]}</button>}
 </aside>}
function DisplayChoice({c,theme,choose}:{c:typeof audienceCopy[CanvasLocale];theme:Theme;choose:(v:Theme)=>void}){
 const [open,setOpen]=useState(false),toggle=useRef<HTMLButtonElement>(null);
 const close=()=>{setOpen(false);toggle.current?.focus();};
 return <div className="trial-appearance" onKeyDown={e=>{if(e.key==="Escape"&&open){e.preventDefault();close();}}}>
   <button ref={toggle} type="button" aria-expanded={open} aria-controls="appearance-options" data-testid="blueprint-display-toggle"
     onClick={()=>setOpen(v=>!v)}>{c.appearance}</button>
   {open&&<div id="appearance-options" role="group" aria-label={c.appearance} className="trial-display-panel">
     {([["light",c.light],["dark",c.dark],["high-contrast",c.contrast]] as const).map(([value,label])=>
       <button key={value} type="button" data-testid={"blueprint-theme-"+value} aria-pressed={theme===value}
         className="min-h-[48px] min-w-[48px] rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2 text-ink"
         onClick={()=>{choose(value);close();}}>{label}</button>)}
   </div>}
 </div>;
}
type Step = "language" | "audience" | "learning" | "adultChoice" | "journey" | "owner";
type Frame = Readonly<{ step: Step; locale: CanvasLocale; visit: number; ownerTask?:AuthTestTask; ownerAuthMode?:"login"|"register" }>;

const isPilot = (v: Language): v is CanvasLocale => v === "te" || v === "hi" || v === "en";
const LEGACY_OWNER_LOCALE_PARAM="owner_locale";
const ordinaryLegacyEntry=!fictionalStage&&!authTestStage&&!ownerPlannerEntryProfile;
function rememberedLegacyOwnerLocale():CanvasLocale|null{
  // A non-sensitive URL language hint is navigation only, never identity,
  // consent or an adult grant. Unknown/private entry reads no browser storage.
  if(!ordinaryLegacyEntry||typeof window==="undefined"||window.location.hash!=="#/business")return null;
  const values=new URLSearchParams(window.location.search).getAll(LEGACY_OWNER_LOCALE_PARAM);
  const value=values.length===1?values[0]:null;
  return value==="en"||value==="te"||value==="hi"?value:null;
}

// Actual application entry. Unknown/learning audiences cannot reach an adult
// provider through URL, history or a stale button handler. No account or
// preferences are read before a deliberate adult owner selection.
export function BlueprintApp() {
  const [frame, setFrame] = useState<Frame>(()=>{const remembered=rememberedLegacyOwnerLocale();return {step:remembered?"audience":"language",locale:remembered??"te",visit:0};});
  // A route-only hint is not an identity or an adult grant. It changes only copy;
  // the owner data stays unmounted until an explicit fresh sign-in choice.
  const [ownerReturnHint,setOwnerReturnHint]=useState(()=>(ownerPlannerEntryProfile!==null||!fictionalStage&&!authTestStage)&&window.location.hash==="#/business");
  const active = useRef(frame);
  const [theme, setTheme] = useState<Theme>("light");
  // The draft exists only in this live entry visit, never in a URL or storage.
  const [planHandoff,setPlanHandoff]=useState<AuthTestPlanEnvelope|null>(null);
  const move = useCallback((basis: Frame, step: Step, locale = basis.locale, ownerRecords = false, ownerTask?:AuthTestTask, handoff?:AuthTestPlanEnvelope, ownerAuthMode?:"login"|"register") => {
    if (active.current !== basis) return;
    if(step==="owner"||step==="learning"||step==="journey"||step==="adultChoice")setOwnerReturnHint(false);
    const next: Frame = { step, locale, visit: basis.visit + 1, ...(ownerTask?{ownerTask}:{}), ...(ownerAuthMode?{ownerAuthMode}:{}) };
    active.current = next;
    setPlanHandoff(authTestStage&&step==="owner"&&handoff?handoff:null);
    // Never use a hash as proof of adult intent. No private data in history.
    let search=window.location.search;
    if(ordinaryLegacyEntry){
      const params=new URLSearchParams(search);
      if(step==="owner")params.set(LEGACY_OWNER_LOCALE_PARAM,locale);
      else params.delete(LEGACY_OWNER_LOCALE_PARAM);
      const encoded=params.toString();search=encoded?"?"+encoded:"";
    }
    window.history.replaceState(null, "", window.location.pathname + search + (ownerRecords ? "#/business" : ""));
    setFrame(next);
  }, []);
  useLayoutEffect(() => {
    if (frame.step !== "owner") {
      document.documentElement.lang = frame.locale;
      document.documentElement.dataset.theme = theme;
    }
  }, [frame.step, frame.locale, theme]);
  useLayoutEffect(() => {
    const fresh = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      const current = active.current;
      move(current, "language", "te");
    };
    window.addEventListener("pageshow", fresh);
    return () => window.removeEventListener("pageshow", fresh);
  }, [move]);

  const c = audienceCopy[frame.locale];
  const back = () => move(frame, "audience");
  if (frame.step === "owner") {
    return <Suspense fallback={<ScreenLoading language={frame.locale} />}>
      {fictionalStage && <StagePreviewNotice locale={frame.locale} owner />}
      {authTestStage && <TestNotice locale={frame.locale} owner/>}
      <AdultOwnerEntry key={frame.visit} locale={frame.locale} initialTask={authTestStage?frame.ownerTask:undefined} initialAuthMode={!authTestStage&&!fictionalStage?frame.ownerAuthMode:undefined}
        planHandoff={authTestStage?planHandoff:null}
        onPlanHandoffRetired={authTestStage?()=>{if(active.current===frame)setPlanHandoff(null)}:undefined}
        onExit={fictionalStage ? () => window.location.replace("/") : back} />
    </Suspense>;
  }

  return <div className={"min-h-dvh w-full min-w-0 bg-canvas text-ink"+(fictionalStage?" stage-entry":"")} data-testid="blueprint-entry">
    {fictionalStage && <StagePreviewNotice locale={frame.locale} allLanguages={frame.step==="language"} />}
    {authTestStage && frame.step!=="language" && frame.step!=="journey" && <TestNotice locale={frame.locale}/>}
    {frame.step !== "language" && <header className="trial-utility"><span className="trial-wordmark"><BrandMark/><strong>SahayakAI</strong></span>
      <DisplayChoice key={frame.step} c={c} theme={theme} choose={value=>{if(active.current===frame)setTheme(value);}}/>
    </header>}
    {frame.step === "language" && <LanguageStart key={frame.visit} showBetaLanguages={false} silentMode={fictionalStage || authTestStage} onSelectLanguage={language => {
      if (isPilot(language)) move(frame, "audience", language);
    }} />}
    {frame.step === "audience" && <AudienceGate key={frame.visit} locale={frame.locale}
      ownerPlannerProfile={ownerPlannerEntryProfile??undefined} ownerReturnHint={ownerReturnHint} legacyOwnerEntry={!fictionalStage&&!authTestStage&&!ownerPlannerEntryProfile} onSignIn={ownerPlannerEntryProfile?()=>move(frame,"owner",frame.locale,true):authTestStage?()=>move(frame,"owner"):!fictionalStage?()=>move(frame,"owner",frame.locale,false,undefined,undefined,"register"):undefined} onOpenSavedBusiness={!fictionalStage&&!authTestStage&&!ownerPlannerEntryProfile?()=>move(frame,"owner",frame.locale,true,undefined,undefined,"login"):undefined} onAdult={() => move(frame, ownerPlannerEntryProfile?"owner":fictionalStage ? "adultChoice" : "journey")} onLearning={() => move(frame, "learning")} onLanguage={() => move(frame, "language")} />}
    {fictionalStage && frame.step === "adultChoice" && <main data-testid="demo-adult-choice" lang={frame.locale} className="practice-page">
      <header className="practice-heading"><h1>{stageCompact[frame.locale].title}</h1><p>{stageCompact[frame.locale].intro}</p></header>
      <div className="practice-choices">
        <button type="button" className="practice-choice" data-testid="demo-start-guided" onClick={()=>move(frame,"journey")}><BookOpen aria-hidden="true" focusable="false"/><span>{demoWords(frame.locale).guided}</span><ChevronRight className="practice-arrow" aria-hidden="true" focusable="false"/></button>
        <button type="button" className="practice-choice" data-testid="demo-open-workspace" onClick={()=>move(frame,"owner")}><BriefcaseBusiness aria-hidden="true" focusable="false"/><span>{demoWords(frame.locale).operating}</span><ChevronRight className="practice-arrow" aria-hidden="true" focusable="false"/></button>
      </div>
      <button type="button" className="practice-back" data-testid="demo-adult-back" onClick={back}><ArrowLeft aria-hidden="true" focusable="false"/>{stageCompact[frame.locale].back}</button>
    </main>}

    {(frame.step === "learning" || frame.step === "journey") && <Suspense key={"practice-" + frame.visit} fallback={<ScreenLoading language={frame.locale} />}>
    {frame.step === "learning" && <OfflineLearningPractice key={frame.visit} locale={frame.locale} onExit={back} />}
    {frame.step === "journey" && <FounderLocalJourney key={frame.visit} initialLocale={frame.locale} presentation={authTestStage?"focused":"guided"} adultConfirmed
      onExit={back} onOpenOwner={() => move(frame, "owner",frame.locale)} onOpenOwnerTask={authTestStage?(target:AuthTestTask)=>move(frame,"owner",frame.locale,false,target):undefined}
      onOpenRecords={() => move(frame, "owner", frame.locale, true)}
      onTestPlanHandoff={authTestStage?(handoff:AuthTestPlanEnvelope)=>{
        if(active.current===frame&&takeAuthTestPlanHandoff(handoff))move(frame,"owner",handoff.locale,true,"plan",handoff);
      }:undefined}
      onDemoTransfer={fictionalStage ? (t:DemoTransfer)=>{if(active.current===frame&&acceptDemoTransfer(t))move(frame,"owner",frame.locale,true)} : undefined} />}</Suspense>}
  </div>;
}
