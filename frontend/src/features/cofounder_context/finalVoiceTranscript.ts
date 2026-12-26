import {openLocalReview,isReviewLanguage,type ReviewLanguage} from "./review.ts";

export type FinalVoiceCandidate=Readonly<{turnId:string;locale:ReviewLanguage;literal:string}>;
export type ReturnedVoiceScope=Readonly<{source:"voice_final";locale:ReviewLanguage;current:boolean;permitted:boolean;duplicate:boolean}>;
const record=(x:unknown):Record<string,unknown>|null=>typeof x==="object"&&x!==null&&!Array.isArray(x)?x as Record<string,unknown>:null;
const admissibleIntents=["explore_business","plan_profit","record_money","check_schemes","scan_bill","business_playbook_guide","locate_office","generate_document","clarify"];

/** Only a bounded safe local review text, not language interpretation or proof that ASR was correct. */
export function safeFinalVoiceDraft(text:unknown,locale:ReviewLanguage):text is string{
  return typeof text==="string"&&text.length<=300&&!/[\r\n\u2028\u2029]/u.test(text)&&
    openLocalReview(text,locale,null).kind==="ready";
}

/** Called only by the currently permitted, already-completed voice-stream request.
 * Do not use chat history, partial frames, assistant reply or a fallback label. */
export function admitReturnedVoiceText(payload:unknown,scope:ReturnedVoiceScope,redacted:unknown):FinalVoiceCandidate|null{
  if(!scope||scope.source!=="voice_final"||scope.current!==true||scope.permitted!==true||scope.duplicate!==false||!isReviewLanguage(scope.locale))return null;
  const reply=record(payload),turn=record(reply?.turn);
  if(!reply||reply.error!==null||!turn||typeof turn.turn_id!=="string"||!/^[A-Za-z0-9_-]{1,128}$/.test(turn.turn_id)||
    (turn.language_code!==scope.locale&&turn.language_code!==scope.locale+"-IN")||
    typeof turn.intent!=="string"||!admissibleIntents.includes(turn.intent))return null;
  // The original privacy filter has already been applied for ordinary chat.
  // Do not recreate a removed detail or silently present changed Unicode as verbatim.
  if(turn.transcript!==redacted||!safeFinalVoiceDraft(turn.transcript,scope.locale))return null;
  return Object.freeze({turnId:turn.turn_id,locale:scope.locale,literal:turn.transcript});
}
