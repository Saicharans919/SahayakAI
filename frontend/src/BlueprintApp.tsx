import { lazy, Suspense, useCallback, useLayoutEffect, useRef, useState } from "react";
import { AudienceGate, audienceCopy } from "./screens/AudienceGate";
import { LanguageStart } from "./screens/LanguageStart";
// The audience screen uses these header/display styles before either practice module loads.
import "./features/founder_local_journey/guided-intake.css";
const OfflineLearningPractice=lazy(()=>import("./features/child_learning/OfflineLearningPractice").then(m=>({default:m.OfflineLearningPractice})));
const FounderLocalJourney=lazy(()=>import("./features/founder_local_journey"));
import { ScreenLoading } from "./components/ScreenLoading";
import type { CanvasLocale } from "./features/founder_canvas/model";
import type { Language } from "./i18n";
import { acceptDemoTransfer, demoWords, demoLatestTransfer, type DemoTransfer } from "./demo/joinedDecision";

// Only the explicitly chosen owner branch imports and mounts legacy services.
const AdultOwnerEntry = lazy(() => import("./App").then(module => ({ default: module.AdultOwnerEntry })));
type Theme = "light" | "dark" | "high-contrast";
// Build-time containment for the public, fictional Render staging artifact.
const fictionalStage = import.meta.env.VITE_RENDER_READ_ONLY_STAGING === "true";
const stageNotice = {
  en: "Fictional demo. Explore the full app using invented details. Changes reset when you leave or reload. No real accounts, money, uploads or live advice.",
  te: "నమూనా మాత్రమే. ఊహాత్మక వివరాలతో యాప్ చూడండి. బయటకు వెళితే లేదా పేజీ తెరిస్తే వివరాలు తొలగుతాయి. నిజమైన ఖాతాలు, చెల్లింపులు, ఫైళ్లు, ప్రస్తుత సలహాలు లేవు.",
  hi: "केवल नमूना। काल्पनिक जानकारी से ऐप देखें। बाहर जाने या पेज दोबारा खोलने पर बदलाव मिट जाएंगे। असली खाते, पैसे, फ़ाइलें या लाइव सलाह उपलब्ध नहीं हैं।",
} as const;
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
      {fictionalStage && <aside className="mx-auto max-w-3xl p-3 border-2 border-accent text-sm font-semibold" data-testid="fictional-demo-owner">
        {stageNotice[frame.locale]} {demoLatestTransfer() && <p data-testid="demo-joined-case">{demoWords(frame.locale).copied}</p>} <button type="button" className="min-h-[48px] underline" data-testid="exit-fictional-demo" onClick={() => window.location.replace("/")}>{({en:"Exit and clear demo",te:"నమూనాను ముగించి తొలగించండి",hi:"नमूना बंद करके साफ़ करें"})[frame.locale]}</button>
      </aside>}
      <AdultOwnerEntry key={frame.visit} locale={frame.locale} onExit={fictionalStage ? () => window.location.replace("/") : back} />
    </Suspense>;
  }

  return <div className="min-h-dvh w-full min-w-0 bg-canvas text-ink" data-testid="blueprint-entry">
    {fictionalStage && <aside data-testid="fictional-stage-notice" role="note" lang={frame.locale} className="mx-auto max-w-3xl px-4 py-3 border-2 border-accent rounded-xl text-sm font-semibold">{frame.step === "language" ? <>{stageNotice.te}<br />{stageNotice.hi}<br />{stageNotice.en}</> : stageNotice[frame.locale]}</aside>}
    {frame.step !== "language" && <header className="trial-utility"><strong>SahayakAI</strong>
      <DisplayChoice key={frame.step} c={c} theme={theme} choose={value=>{if(active.current===frame)setTheme(value);}}/>
    </header>}
    {frame.step === "language" && <LanguageStart key={frame.visit} showBetaLanguages={false} onSelectLanguage={language => {
      if (isPilot(language)) move(frame, "audience", language);
    }} />}
    {frame.step === "audience" && <AudienceGate key={frame.visit} locale={frame.locale}
      onAdult={() => move(frame, fictionalStage ? "adultChoice" : "journey")} onLearning={() => move(frame, "learning")} onLanguage={() => move(frame, "language")} />}
    {fictionalStage && frame.step === "adultChoice" && <main data-testid="demo-adult-choice" className="mx-auto max-w-lg p-4 space-y-4">
      <button type="button" className="w-full min-h-[64px] rounded-xl p-4 border-2 border-primary bg-primarySoft font-bold text-left" data-testid="demo-start-guided" onClick={()=>move(frame,"journey")}>{demoWords(frame.locale).guided}</button>
      <button type="button" className="w-full min-h-[64px] rounded-xl p-4 border-2 border-borderStrong bg-surfaceRaised font-bold text-left" data-testid="demo-open-workspace" onClick={()=>move(frame,"owner")}>{demoWords(frame.locale).operating}</button>
      <button type="button" className="min-h-[48px] underline" data-testid="demo-adult-back" onClick={back}>{({en:"Back",te:"వెనక్కి",hi:"वापस"})[frame.locale]}</button>
      </main>}
    {(frame.step === "learning" || frame.step === "journey") && <Suspense key={"practice-" + frame.visit} fallback={<ScreenLoading language={frame.locale} />}>
    {frame.step === "learning" && <OfflineLearningPractice key={frame.visit} locale={frame.locale} onExit={back} />}
    {frame.step === "journey" && <FounderLocalJourney key={frame.visit} initialLocale={frame.locale} presentation="guided" adultConfirmed
      onExit={back} onOpenOwner={() => move(frame, "owner")}
      onOpenRecords={() => move(frame, "owner", frame.locale, true)}
      onDemoTransfer={fictionalStage ? (t:DemoTransfer)=>{if(active.current===frame&&acceptDemoTransfer(t))move(frame,"owner",frame.locale,true)} : undefined} />}</Suspense>}
  </div>;
}
