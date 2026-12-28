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
import { acceptDemoTransfer, demoWords, demoLatestTransfer, type DemoTransfer } from "./demo/joinedDecision";

// Only the explicitly chosen owner branch imports and mounts legacy services.
const AdultOwnerEntry = lazy(() => import("./App").then(module => ({ default: module.AdultOwnerEntry })));
type Theme = "light" | "dark" | "high-contrast";
// Build-time containment for the public, fictional Render staging artifact.
const fictionalStage = import.meta.env.VITE_RENDER_READ_ONLY_STAGING === "true";
const authTestStage = import.meta.env.VITE_RENDER_AUTH_TEST === "true";
const testNotice={"en":"Test accounts only. Reviewed test records really save to the isolated test database. Start invented labels and notes with Test; never use real personal, customer or business details. No live AI, uploads, money transfer or outreach.","te":"పరీక్ష ఖాతాలు మాత్రమే. పరిశీలించిన పరీక్ష రికార్డులు ప్రత్యేక పరీక్ష డేటాబేస్‌లో సేవ్ అవుతాయి. కల్పిత పేర్లు, గమనికలు Test తో ప్రారంభించండి. నిజమైన వ్యక్తిగత, కస్టమర్ లేదా వ్యాపార వివరాలు వద్దు. ప్రత్యక్ష AI, ఫైళ్లు, డబ్బు పంపడం లేదా సందేశాలు లేవు.","hi":"केवल परीक्षण खाते। समीक्षा किए गए परीक्षण रिकॉर्ड अलग परीक्षण डेटाबेस में सच में सहेजे जाते हैं। काल्पनिक नाम और नोट Test से शुरू करें; वास्तविक निजी, ग्राहक या कारोबार के विवरण न दें। लाइव AI, फ़ाइल, पैसे भेजना या संदेश नहीं।"} as const;
function TestNotice({locale}:{locale:CanvasLocale}) {return <aside role="note" data-testid="authenticated-test-notice" className="stage-preview-note" lang={locale}><p>{testNotice[locale]}</p></aside>;}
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
type Frame = Readonly<{ step: Step; locale: CanvasLocale; visit: number }>;

const isPilot = (v: Language): v is CanvasLocale => v === "te" || v === "hi" || v === "en";

// Actual application entry. Unknown/learning audiences cannot reach an adult
// provider through URL, history or a stale button handler. No account or
// preferences are read before a deliberate adult owner selection.
export function BlueprintApp() {
  const [frame, setFrame] = useState<Frame>({ step: "language", locale: "te", visit: 0 });
  const active = useRef(frame);
  const [theme, setTheme] = useState<Theme>("light");
  const move = useCallback((basis: Frame, step: Step, locale = basis.locale, ownerRecords = false) => {
    if (active.current !== basis) return;
    const next: Frame = { step, locale, visit: basis.visit + 1 };
    active.current = next;
    // Never use a hash as proof of adult intent. No private data in history.
    window.history.replaceState(null, "", window.location.pathname + window.location.search + (ownerRecords ? "#/business" : ""));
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
      {authTestStage && <TestNotice locale={frame.locale}/>}
      <AdultOwnerEntry key={frame.visit} locale={frame.locale} onExit={fictionalStage ? () => window.location.replace("/") : back} />
    </Suspense>;
  }

  return <div className={"min-h-dvh w-full min-w-0 bg-canvas text-ink"+(fictionalStage?" stage-entry":"")} data-testid="blueprint-entry">
    {fictionalStage && <StagePreviewNotice locale={frame.locale} allLanguages={frame.step==="language"} />}
    {authTestStage && frame.step!=="language" && <TestNotice locale={frame.locale}/>}
    {frame.step !== "language" && <header className="trial-utility"><span className="trial-wordmark"><BrandMark/><strong>SahayakAI</strong></span>
      <DisplayChoice key={frame.step} c={c} theme={theme} choose={value=>{if(active.current===frame)setTheme(value);}}/>
    </header>}
    {frame.step === "language" && <LanguageStart key={frame.visit} showBetaLanguages={false} silentMode={fictionalStage || authTestStage} onSelectLanguage={language => {
      if (isPilot(language)) move(frame, "audience", language);
    }} />}
    {frame.step === "audience" && <AudienceGate key={frame.visit} locale={frame.locale}
      onAdult={() => move(frame, authTestStage || fictionalStage ? "adultChoice" : "journey")} onLearning={() => move(frame, "learning")} onLanguage={() => move(frame, "language")} />}
    {authTestStage && frame.step==="adultChoice" && <main data-testid="authenticated-test-choice" lang={frame.locale} className="practice-page">
      <header className="practice-heading"><h1>{({en:"Sign in or explore a business idea",te:"ప్రవేశించండి లేదా వ్యాపార ఆలోచనను పరిశీలించండి",hi:"प्रवेश करें या कारोबार का विचार देखें"})[frame.locale]}</h1><p>{testNotice[frame.locale]}</p></header>
      <div className="practice-choices">
        <button type="button" className="practice-choice" data-testid="auth-test-sign-in" onClick={()=>move(frame,"owner")}><BriefcaseBusiness aria-hidden="true" focusable="false"/><span>{({en:"Sign in with your test account",te:"పరీక్ష ఖాతాతో ప్రవేశించండి",hi:"परीक्षण खाते से प्रवेश करें"})[frame.locale]}</span><ChevronRight className="practice-arrow" aria-hidden="true"/></button>
        <button type="button" className="practice-choice" data-testid="auth-test-guided" onClick={()=>move(frame,"journey")}><BookOpen aria-hidden="true" focusable="false"/><span>{demoWords(frame.locale).guided}</span><ChevronRight className="practice-arrow" aria-hidden="true"/></button>
      </div>
      <button type="button" className="practice-back" onClick={back}><ArrowLeft aria-hidden="true"/>{stageCompact[frame.locale].back}</button>
    </main>}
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
    {frame.step === "journey" && <FounderLocalJourney key={frame.visit} initialLocale={frame.locale} presentation="guided" adultConfirmed
      onExit={back} onOpenOwner={() => move(frame, "owner")}
      onOpenRecords={() => move(frame, "owner", frame.locale, true)}
      onDemoTransfer={fictionalStage ? (t:DemoTransfer)=>{if(active.current===frame&&acceptDemoTransfer(t))move(frame,"owner",frame.locale,true)} : undefined} />}</Suspense>}
  </div>;
}
