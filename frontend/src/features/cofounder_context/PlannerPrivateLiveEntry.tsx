// Private authenticated diagnostic entry. Reuses the actual owner login and
// canonical planner surface, but intentionally mounts no task/voice/ops shell.
import {useLayoutEffect,useMemo,useRef,useState} from "react";
import {useSession} from "../../app/SessionProvider";
import {redactFounderText} from "../../screens/CoFounderWorkspace";
import {BrandMark} from "../../components/BrandMark";
import {cashReviewDay} from "./cash-review-day";
import {createPrivateLivePort} from "./planner-private-live-api";
import {createPrivateSessionPort,type PlannerPrivateSessionPort} from "./planner-private-session-port";
import {createPrivateSessionHttpTransport,privateSessionLocalOrigin} from "./planner-private-session-http";
import {createPrivateVoiceBridge} from "./planner-private-voice-api";
import {COOKIE_SESSION_SENTINEL,getActiveCsrfToken,getClientAudienceMode,isCookieSessionMode} from "../../api/client";
import PlannerConversationSurface from "./PlannerConversationSurface";
const privateSessionMode=import.meta.env.VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_SESSION==="true";
let sessionPageClaimed=false;
const claimSessionPage=()=>{if(sessionPageClaimed)return false;sessionPageClaimed=true;return true};
export default function PlannerPrivateLiveEntry({onExit}:{onExit?:()=>void}){
 const session=useSession(),language=session.effectiveLanguage;
 const [retired,setRetired]=useState(false),ready=useRef<object|null>(null),[readyScope,setReadyScope]=useState<object|null>(null);
 const scope=useMemo(()=>!retired&&session.phase==="authenticated"&&!session.hydrating&&!session.practiceMode&&!session.hideAmounts&&session.founderId&&session.authToken&&language==="hi"?{}:null,
 [retired,session.phase,session.hydrating,session.practiceMode,session.hideAmounts,session.founderId,session.authToken,session.generation,language]);
 const initialDay=useRef(cashReviewDay()),currentPort=useRef<PlannerPrivateSessionPort|null>(null),exiting=useRef(false),mismatchedOwner=useRef(false);
 const retire=()=>{ready.current=null;currentPort.current?.retire();setRetired(true)};
 useLayoutEffect(()=>{
  ready.current=scope;setReadyScope(scope);
  return()=>{ready.current=null};
 },[scope]);
 useLayoutEffect(()=>{
  const privacy=()=>{if(document.visibilityState!=="visible")retire()};
  const checkDay=()=>{if(cashReviewDay()!==initialDay.current)retire()};
  const pageHide=()=>retire();
  document.addEventListener("visibilitychange",privacy);window.addEventListener("pagehide",pageHide);
  const timer=window.setInterval(checkDay,1000);
  privacy();checkDay();
  return()=>{document.removeEventListener("visibilitychange",privacy);window.removeEventListener("pagehide",pageHide);window.clearInterval(timer)};
 },[]);
 const port=useMemo(()=>{
  if(!scope||readyScope!==scope||!session.founderId||!session.authToken)return null;
  const ownerMismatch=()=>{mismatchedOwner.current=true;ready.current=null;currentPort.current?.retire();setRetired(true);void session.retireMismatchedOwner?.()};
  if(!privateSessionMode)return createPrivateLivePort({ownerId:session.founderId,sessionGeneration:session.generation,authToken:session.authToken,locale:language,isCurrent:()=>ready.current===scope&&document.visibilityState==="visible",onOwnerMismatch:ownerMismatch});
  if(session.authToken!==COOKIE_SESSION_SENTINEL)return null;
  const transport=createPrivateSessionHttpTransport();if(!transport)return null;
  return createPrivateSessionPort({ownerId:session.founderId,sessionGeneration:session.generation,locale:language,authMode:"cookie",snapshotDay:initialDay.current,claimRun:claimSessionPage,isCurrent:()=>ready.current===scope&&document.visibilityState==="visible"&&privateSessionLocalOrigin()&&isCookieSessionMode()&&getClientAudienceMode()==="adult",readCsrf:getActiveCsrfToken,dayNow:cashReviewDay,monotonicNow:()=>performance.now(),onOwnerMismatch:ownerMismatch,sanitize:redactFounderText,transport});
 },[scope,readyScope,session.founderId,session.authToken,session.generation,language,session.retireMismatchedOwner]);
 const voiceBridge=useMemo(()=>import.meta.env.VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_VOICE==="true"&&port?.mode==="private_live_session"?createPrivateVoiceBridge(port,redactFounderText):null,[port]);
 useLayoutEffect(()=>{currentPort.current=port?.mode==="private_live_session"?port:null;return()=>{if(currentPort.current===port)currentPort.current=null}},[port]);
 async function exit(){
  if(exiting.current||mismatchedOwner.current)return;exiting.current=true;
  const closingPort=currentPort.current,exitScope=scope,exitCsrf=getActiveCsrfToken();
  if(privateSessionMode&&closingPort){
   const controller=new AbortController();const timer=window.setTimeout(()=>controller.abort(),3000);
   try{await closingPort.close(controller.signal)}finally{window.clearTimeout(timer)}
   // The close preflight may have discovered a replacement cookie/owner.
   // Never let the old async Exit log out that newer identity.
   if(mismatchedOwner.current||ready.current!==exitScope||currentPort.current!==closingPort||getActiveCsrfToken()!==exitCsrf){retire();exiting.current=false;return}
  }
  if(mismatchedOwner.current)return;
  retire();void session.logoutAndPurge().finally(()=>onExit?.());
 }
 return <main className="mx-auto w-full max-w-2xl min-w-0 space-y-3 px-3 py-3" lang={language} data-testid="private-planner-entry">
  <header className="flex flex-wrap items-center justify-between gap-2"><span className="flex items-center gap-2"><BrandMark size="sm"/><strong>{session.founderId==="a1000000-0000-4000-8000-000000000001"?(privateSessionMode?"Test A":"Test A · SahayakAI"):"SahayakAI"}</strong></span>
   <div className="flex flex-wrap gap-2"><button type="button" className="min-h-[48px] rounded-xl border px-3" data-testid="private-planner-hide" onClick={retire}>{language==="hi"?"छिपाएँ":"Hide"}</button>
    <button type="button" className="min-h-[48px] rounded-xl border px-3" data-testid="private-planner-exit" onClick={()=>void exit()}>{language==="hi"?"बाहर जाएँ":"Exit"}</button></div>
  </header>
  {port?<PlannerConversationSurface key={port.owner_id+":"+port.session_generation} locale="hi" port={port} hideAmounts={retired||session.hideAmounts} sanitizeText={redactFounderText} privateVoiceBridge={voiceBridge??undefined}/>:<p role="status" data-testid="private-planner-unavailable">{retired?"परीक्षण बंद है। कोई नया अनुरोध नहीं भेजा जाएगा।":language==="hi"?"निजी परीक्षण का खाता या अनुमति उपलब्ध नहीं है।":"Private test requires the approved Hindi synthetic account. No request was sent."}</p>}
 </main>;
}